// The main window's content (D357, D369): a sidebar with grouped-Form panes, like System Settings. Lifted from
// the mockups' throwaway Views.swift (temp/mac-app/mockups/render/src), their scenario data replaced by the AppView.
// Standard controls, but for the toolbar's button (ToolbarButtonStyle); every word, symbol and enabled flag comes from
// the view.
import AppKit
import SwiftUI

// MARK: Shared pieces

extension AppLevel {
  var symbol: String {
    switch self {
    case .ok: "checkmark.circle.fill"
    case .warn: "exclamationmark.triangle.fill"
    case .fail: "xmark.octagon.fill"
    case .off: "minus.circle"
    case .busy, .pending: "circle.dashed"
    }
  }

  /// The symbol's colour where it is drawn in one colour (inside a line of text, where palettes don't reach).
  var color: Color {
    switch self {
    case .ok: .green
    case .warn: .orange
    case .fail: .red
    case .off, .busy, .pending: .secondary
    }
  }
}

/// A status symbol in its own colour; the shape, colour and word rule (HIG Accessibility: never colour alone).
/// `label` is the level's word for VoiceOver (the view's, when it gives one).
struct LevelSymbol: View {
  let level: AppLevel
  var label = ""
  var body: some View {
    switch level {
    case .ok, .fail:
      Image(systemName: level.symbol).symbolRenderingMode(.palette).foregroundStyle(.white, level == .ok ? Color.green : Color.red)
        .accessibilityLabel(label)
    case .warn:
      Image(systemName: level.symbol).symbolRenderingMode(.palette).foregroundStyle(.black, .yellow)
        .accessibilityLabel(label)
    case .off:
      Image(systemName: level.symbol).foregroundStyle(.secondary).accessibilityLabel(label)
    case .busy:
      ProgressView().controlSize(.small)
    case .pending:
      Image(systemName: level.symbol).foregroundStyle(.secondary).accessibilityLabel(label)
    }
  }
}

struct StatusLabel: View {
  let text: String
  let level: AppLevel
  var body: some View { Label { Text(text) } icon: { LevelSymbol(level: level) } }
}

/// One AppButton in a pane or a sheet: a standard push button (prominent: the accent-coloured one), its title (and
/// symbol) and enabled flag; clicking performs its action. Its size comes from the surroundings (`.controlSize`), so a
/// group of buttons is one size. `fill`: the label takes the width it's offered (buttons stacked at one width).
struct ViewButton: View {
  let button: AppButton
  let store: AppStore
  var fill = false
  var body: some View {
    let b = Button(role: button.style == .destructive ? .destructive : nil) { store.perform(button.action) } label: {
      ButtonLabel(button: button).frame(maxWidth: fill ? .infinity : nil)
    }
    .disabled(!button.enabled)
    if button.style == .prominent { b.buttonStyle(.borderedProminent) } else { b }
  }
}

struct ButtonLabel: View {
  let button: AppButton
  var body: some View {
    if let s = button.symbol { Label(button.title, systemImage: s) } else { Text(button.title) }
  }
}

/// A toolbar action (D369 (2)) in the app's own style. On macOS 26 every toolbar item sits on a
/// shared glass background: the standard button that was inside it drew its own, smaller pill when pressed, a button
/// inside a button, with almost no room either side of its words (the user, 5 Dec). The item's shared background is
/// off (MainToolbar) and this button is the item's only shape.
struct ToolbarButton: View {
  let button: AppButton
  let store: AppStore
  var body: some View {
    Button(role: button.style == .destructive ? .destructive : nil) { store.perform(button.action) } label: { ButtonLabel(button: button) }
      .buttonStyle(ToolbarButtonStyle(style: button.style))
      .disabled(!button.enabled)
  }
}

/// A capsule as tall as the toolbar's own items (the big button the user likes), its words 16 pt from either end. The
/// whole capsule is the hit area and darkens when pressed; disabled, the words dim and the accent goes. The toolbar's
/// own material: Liquid Glass on macOS 26, the accent colour as its tint when prominent; a plain capsule before. The
/// focus ring, where macOS draws one (keyboard navigation on), follows the capsule.
struct ToolbarButtonStyle: ButtonStyle {
  let style: AppButton.Style
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    let prominent = style == .prominent && isEnabled
    configuration.label
      .labelStyle(.titleAndIcon)
      .fontWeight(prominent ? .semibold : .regular)
      .foregroundStyle(words)
      .padding(.horizontal, 16)
      .frame(height: 36)
      .background { ToolbarCapsule(tint: prominent ? Color.accentColor : nil, pressed: configuration.isPressed) }
      .contentShape([.interaction, .focusEffect], Capsule())
  }

  private var words: AnyShapeStyle {
    guard isEnabled else { return AnyShapeStyle(.tertiary) }
    switch style {
    case .prominent: return AnyShapeStyle(.white)
    case .destructive: return AnyShapeStyle(.red)
    case .plain: return AnyShapeStyle(.primary)
    }
  }
}

/// The capsule behind a toolbar button: the accent colour (prominent) or clear, a shade deeper while pressed.
struct ToolbarCapsule: View {
  let tint: Color?
  let pressed: Bool
  var body: some View {
    let fill: Color? = switch (tint, pressed) {
    case (let t?, true): t.mix(with: .black, by: 0.2)
    case (let t?, false): t
    case (nil, true): Color.primary.opacity(0.14)
    case (nil, false): nil
    }
    if #available(macOS 26, *) {
      Color.clear.glassEffect(.regular.tint(fill).interactive(), in: .capsule)
    } else {
      Capsule().fill(fill ?? Color.primary.opacity(0.06)).overlay { Capsule().strokeBorder(.separator) }
    }
  }
}

/// A pop-up button (AppPicker): choosing an option performs its action; the selection stays the view's until the
/// supervisor changes it. `extra` items come after a divider.
struct ViewPicker: View {
  let picker: AppPicker
  let store: AppStore
  var body: some View {
    Picker(picker.label, selection: Binding(
      get: { picker.selected ?? "" },
      set: { id in
        if id == picker.selected { return }
        if let o = picker.options.first(where: { $0.id == id }) { store.perform(o.action); return }
        if id.hasPrefix("extra:"), let i = Int(id.dropFirst(6)), picker.extra.indices.contains(i) { store.perform(picker.extra[i].action) }
      }
    )) {
      ForEach(Array(picker.sections.enumerated()), id: \.offset) { _, section in
        if let title = section.title {
          Section(title) { options(section.options) }
        } else {
          options(section.options)
        }
      }
      if !picker.extra.isEmpty {
        Divider()
        ForEach(Array(picker.extra.enumerated()), id: \.offset) { i, b in
          Text(b.title).tag("extra:\(i)").selectionDisabled(!b.enabled)
        }
      }
    }
    .disabled(!picker.enabled)
  }

  @ViewBuilder func options(_ options: [AppPickerOption]) -> some View {
    ForEach(options) { o in Text(o.title).tag(o.id).selectionDisabled(!o.enabled) }
  }
}

/// An editable field (AppField): typed text stays in the store until Return or leaving the field, then goes back as
/// `editCommand`. Integer fields with a step get a stepper, which sends at once.
struct ViewField: View {
  let field: AppField
  let store: AppStore
  var width: CGFloat? = nil
  var body: some View {
    HStack(spacing: 6) {
      TextField(field.placeholder, text: Binding(get: { store.text(field) }, set: { store.edits[field.edit] = $0 }),
                onEditingChanged: { editing in if !editing { store.commit(field) } })
        .labelsHidden()
        .multilineTextAlignment(.trailing)
        .frame(width: width ?? (field.kind == .integer ? 56 : nil))
        .frame(maxWidth: field.kind == .text ? 240 : nil)
        .disabled(!field.enabled)
        .onSubmit { store.commit(field) }
      if field.kind == .integer, let step = field.step {
        Stepper(field.label, value: Binding(
          get: { Int(store.text(field)) ?? Int(field.value) ?? 0 },
          set: { n in
            let clamped = min(max(n, field.min ?? Int.min), field.max ?? Int.max)
            store.edits[field.edit] = String(clamped)
            store.commit(field)
          }
        ), step: step)
        .labelsHidden()
        .disabled(!field.enabled)
      }
      if let s = field.suffix { Text(s).foregroundStyle(.secondary) }
    }
  }
}

/// A form section with a header and, when the view has one, a footer. A grouped Form styles a footer that is plain
/// Text as a note (leading, small); an optional view there would be laid out like a footer button (trailing).
struct FormSection<Content: View>: View {
  let header: String
  let footer: String?
  @ViewBuilder let content: Content
  var body: some View {
    if let footer {
      Section { content } header: { Text(header) } footer: { Text(footer).foregroundStyle(.secondary) }
    } else {
      Section { content } header: { Text(header) }
    }
  }
}

// MARK: The window

struct MainContent: View {
  let store: AppStore
  var body: some View {
    NavigationSplitView {
      List(selection: Binding(get: { Optional(store.pane) }, set: { if let p = $0 { store.pane = p } })) {
        if let v = store.view {
          // One list of panes, Configuració last as one more row (the user, 18 Dec: not set apart). The badge leads to
          // it: on the pane itself its first section says it, and the selection's own colour would swallow the badge's.
          let update = store.pane == .configuracio ? nil : v.updates.words.available(store.updates.found)
          ForEach(v.sidebar) { SidebarRow(item: $0, update: $0.pane == .configuracio ? update : nil) }
        }
      }
      .navigationSplitViewColumnWidth(min: 190, ideal: 200)
    } detail: {
      Group {
        if let v = store.view {
          switch store.pane {
          case .estat: EstatPane(v: v, store: store)
          case .pantalles: PantallesPane(v: v, store: store)
          case .adreces: AdrecesPane(v: v, store: store)
          case .comandament: ComandamentPane(v: v, store: store)
          case .so: SoPane(v: v, store: store)
          case .comprovacions: ComprovacionsPane(v: v, store: store)
          case .cancons:
            if let c = v.cancons { CanconsPane(c: c, store: store) } else { EstatPane(v: v, store: store) }
          case .configuracio: ConfiguracioPane(v: v, store: store)
          }
        } else {
          OwnMessagePane(message: store.ownMessage)
        }
      }
      .navigationTitle((store.view?.sidebar.first(where: { $0.pane == store.pane })?.title ?? "") + (BundlePaths.isDevelopment ? " · DEV" : ""))
      .navigationSubtitle(subtitle)
      .toolbar { MainToolbar(store: store) }
    }
    .sheet(isPresented: Binding(get: { store.sheet != nil }, set: { if !$0 { store.sheet = nil } })) {
      SheetContent(store: store)
    }
  }

  /// The state, after its level's symbol when the view gives one (the window's subtitle is a line of text, so the
  /// symbol goes in as text, in its colour).
  var subtitle: Text {
    guard let v = store.view else { return Text(verbatim: "") }
    guard let level = v.subtitleLevel else { return Text(verbatim: v.subtitle) }
    return Text("\(Text(Image(systemName: level.symbol)).foregroundStyle(level.color)) \(v.subtitle)")
  }
}

struct SidebarRow: View {
  let item: AppView.SidebarItem
  /// A new version's words (Configuració only): the badge.
  var update: String? = nil
  var body: some View {
    HStack {
      Label(item.title, systemImage: item.symbol)
      Spacer()
      if let mark = item.mark { LevelSymbol(level: mark).imageScale(.small) }
      if let update { UpdateSymbol().imageScale(.small).accessibilityLabel(update) }
    }
    .tag(item.pane)
  }
}

/// Keep both actions in one toolbar item. macOS owns secondary clicks on the
/// toolbar, so opening the game chooser must be a visible primary click.
struct MainToolbar: ToolbarContent {
  let store: AppStore
  var body: some ToolbarContent {
    if let toolbar = store.view?.toolbar {
      if #available(macOS 26, *) {
        ToolbarItem(placement: .primaryAction) { actions(toolbar) }
          .sharedBackgroundVisibility(.hidden)
      } else {
        ToolbarItem(placement: .primaryAction) { actions(toolbar) }
      }
    }
  }

  private func actions(_ toolbar: AppView.Toolbar) -> some View {
    HStack(spacing: 6) {
      ToolbarButton(button: toolbar.primary, store: store)
      if let options = toolbar.options {
        ToolbarButton(button: options, store: store)
      }
    }
    .fixedSize()
  }
}

/// Before the first view: one of Swift's two messages, or nothing while the supervisor answers.
struct OwnMessagePane: View {
  let message: OwnMessage?
  var body: some View {
    Form {
      if let m = message {
        Section {
          HStack(alignment: .center, spacing: 12) {
            Image(systemName: "xmark.octagon.fill").font(.largeTitle).foregroundStyle(.red).frame(width: 44).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
              Text(m.title).font(.title2.weight(.semibold))
              Text(m.detail).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            }
            Spacer(minLength: 8)
          }
          .padding(.vertical, 4)
        }
      } else {
        HStack { Spacer(); ProgressView().controlSize(.small); Spacer() }
      }
    }
    .formStyle(.grouped)
  }
}

// MARK: Estat

struct EstatPane: View {
  let v: AppView
  let store: AppStore
  var e: AppEstat { v.estat }

  var body: some View {
    Form {
      Section {
        HStack(alignment: .center, spacing: 12) {
          Image(systemName: e.header.symbol)
            .font(.largeTitle)
            .foregroundStyle(headerColor)
            .frame(width: 44)
            .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 3) {
            Text(e.header.title).font(.title2.weight(.semibold))
            if let line = e.header.testModeLine {
              Label(line, systemImage: "testtube.2").fontWeight(.semibold)
            }
            if let note = e.header.note { Text(note).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
            if let since = e.header.since { Text(since).font(.callout).foregroundStyle(.secondary) }
          }
          Spacer(minLength: 8)
          if !e.header.buttons.isEmpty {
            // The header's buttons are large, stacked at one width.
            VStack(spacing: 6) {
              ForEach(Array(e.header.buttons.enumerated()), id: \.offset) { _, b in ViewButton(button: b, store: store, fill: true) }
            }
            .controlSize(.large)
            .fixedSize()
          }
        }
        .padding(.vertical, 4)
      }

      if !e.banners.isEmpty {
        Section {
          ForEach(e.banners) { b in
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              LevelSymbol(level: b.level)
              VStack(alignment: .leading, spacing: 2) {
                Text(b.title).fontWeight(.semibold).fixedSize(horizontal: false, vertical: true)
                if !b.detail.isEmpty { Text(b.detail).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
              }
              Spacer(minLength: 8)
              if let a = b.action { ViewButton(button: a, store: store) }
            }
            .accessibilityElement(children: .contain)
          }
        }
      }

      ForEach(Array(e.steps.enumerated()), id: \.offset) { _, group in
        FormSection(header: group.title, footer: group.footer) {
          ForEach(group.steps) { s in StepRow(s: s, store: store) }
        }
      }

      if let title = e.lightsTitle {
        Section(title) {
          ForEach(e.lights) { l in
            Button { store.pane = l.pane } label: {
              LabeledContent {
                HStack(spacing: 8) {
                  if !l.message.isEmpty { Text(l.message).foregroundStyle(.secondary).lineLimit(1) }
                  if !l.word.isEmpty {
                    Text(l.word).font(.callout.weight(.semibold)).foregroundStyle(l.level == .off ? .secondary : .primary)
                      .frame(minWidth: 44, alignment: .trailing)
                  }
                  Image(systemName: "chevron.forward").font(.callout.weight(.semibold)).foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
                }
              } label: {
                Label { Text(l.name) } icon: { LevelSymbol(level: l.level, label: l.word) }
              }
              .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
          }
          if let spotify = store.spotify, spotify.connected {
            Button { store.pane = .so } label: {
              LabeledContent {
                HStack(spacing: 8) {
                  Text(spotify.label).foregroundStyle(.secondary)
                  Image(systemName: "chevron.forward").font(.callout.weight(.semibold)).foregroundStyle(.tertiary)
                }
              } label: {
                Label { Text("Spotify") } icon: { LevelSymbol(level: spotify.level, label: spotify.label) }
              }.contentShape(Rectangle())
            }.buttonStyle(.plain)
          }
        }
      }

      if let game = e.game {
        FormSection(header: game.title, footer: game.footer) {
          ForEach(Array(game.rows.enumerated()), id: \.offset) { _, row in
            LabeledContent(row.label) { Text(row.value).multilineTextAlignment(.trailing) }
          }
        }
      }
    }
    .formStyle(.grouped)
  }

  var headerColor: Color {
    switch e.header.tone {
    case .secondary: .secondary
    case .ok: .green
    case .warn: .orange
    case .fail: .red
    }
  }
}

struct StepRow: View {
  let s: AppStep
  let store: AppStore
  var body: some View {
    HStack(alignment: .center, spacing: 10) {
      Group {
        switch s.state {
        case .done: LevelSymbol(level: .ok)
        case .running: ProgressView().controlSize(.small)
        case .pending: LevelSymbol(level: .pending)
        case .failed: LevelSymbol(level: .fail)
        case .needsYou: LevelSymbol(level: .warn)
        }
      }
      .frame(width: 20)
      VStack(alignment: .leading, spacing: 3) {
        Text(s.name).foregroundStyle(s.state == .pending ? .secondary : .primary)
        if !s.detail.isEmpty { Text(s.detail).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
        if let p = s.progress {
          ProgressView(value: p).frame(maxWidth: 360).accessibilityLabel(s.progressLabel ?? s.name)
        }
      }
      Spacer(minLength: 8)
      if let b = s.button { ViewButton(button: b, store: store) }
    }
    .padding(.vertical, 1)
  }
}

// MARK: Pantalles

struct AddressRowView: View {
  let row: AppAddressRow
  let store: AppStore
  let common: AppView.Common
  var body: some View {
    HStack(alignment: .center, spacing: 10) {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        if let page = row.pageSymbol, let place = row.placeSymbol { AddressSymbols(page: page, place: place) }
        VStack(alignment: .leading, spacing: 2) {
          Text(row.title)
          Text(row.url).font(.callout.monospaced()).foregroundStyle(.secondary).textSelection(.enabled).lineLimit(1).truncationMode(.middle)
          if let n = row.note { Text(n).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
          if case .copy(let text) = row.copy.action, store.copiedText == text {
            Label(common.copied, systemImage: "checkmark").font(.callout).foregroundStyle(.secondary)
          }
        }
      }
      Spacer(minLength: 8)
      HStack(spacing: 6) {
        ViewButton(button: row.open, store: store)
        ViewButton(button: row.copy, store: store)
        ViewButton(button: row.qr, store: store)
      }
    }
  }
}

/// What an address opens (the Console, Admin, a screen; in the accent colour) and where (the tablet, this laptop,
/// online; in grey), read at a glance before its title (the user, 5 Dec); in columns of one width, so the titles line
/// up. The title says the same in words, so VoiceOver reads only the title.
struct AddressSymbols: View {
  let page: String
  let place: String
  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: page).foregroundStyle(.tint).frame(width: 26)
      Image(systemName: place).foregroundStyle(.secondary).frame(width: 26)
    }
    .imageScale(.large)
    .accessibilityHidden(true)
  }
}

struct PantallesPane: View {
  let v: AppView
  let store: AppStore
  var body: some View {
    Form {
      ForEach(v.pantalles.screens) { s in
        FormSection(header: s.header, footer: s.footer) {
          LabeledContent(s.name.label) { ViewField(field: s.name, store: store) }
          LabeledContent(s.connection.label) {
            HStack(spacing: 6) {
              ViewPicker(picker: s.connection.where, store: store).labelsHidden().fixedSize()
              StatusLabel(text: s.connection.status.text, level: s.connection.status.level)
            }
          }
          ViewPicker(picker: s.delay, store: store)
          if let lag = s.lag {
            LabeledContent(lag.label) { ViewField(field: lag, store: store) }
          }
          LabeledContent(s.distance.label) { ViewField(field: s.distance, store: store, width: 48) }
          LabeledContent(s.total.label) {
            HStack(spacing: 6) {
              if let p = s.total.pending { Text(p).font(.callout).foregroundStyle(.secondary) }
              Text(s.total.value).monospacedDigit()
            }
          }
          ForEach(s.addresses) { a in AddressRowView(row: a, store: store, common: v.common) }
          HStack(spacing: 8) {
            ViewButton(button: s.calibrate, store: store)
            ViewButton(button: s.identify, store: store)
            Spacer()
            ViewButton(button: s.remove, store: store)
          }
        }
      }
      Section {
        HStack { Spacer(); ViewButton(button: v.pantalles.add, store: store) }
      }
    }
    .formStyle(.grouped)
  }
}

// MARK: Adreces

struct AdrecesPane: View {
  let v: AppView
  let store: AppStore
  var body: some View {
    Form {
      ForEach(Array(v.adreces.sections.enumerated()), id: \.offset) { _, section in
        FormSection(header: section.title, footer: section.footer) {
          ForEach(section.rows) { r in AddressRowView(row: r, store: store, common: v.common) }
        }
      }
    }
    .formStyle(.grouped)
  }
}

// MARK: Cançons

/// «Cançons» (D623, D630): the two review pages the app serves, each as Adreces lists an address (its symbol, title,
/// address, note and «Obre»), then where their saves stand: this Mac's journal against the cloud.
struct CanconsPane: View {
  let c: AppCancons
  let store: AppStore
  var body: some View {
    Form {
      Section {
        ForEach(c.pages.rows) { r in
          HStack(alignment: .center, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Image(systemName: r.symbol).foregroundStyle(.tint).imageScale(.large).frame(width: 26).accessibilityHidden(true)
              VStack(alignment: .leading, spacing: 2) {
                Text(r.title)
                Text(r.url).font(.callout.monospaced()).foregroundStyle(.secondary).textSelection(.enabled).lineLimit(1).truncationMode(.middle)
                Text(r.note).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
              }
            }
            Spacer(minLength: 8)
            ViewButton(button: r.open, store: store)
          }
        }
      } footer: {
        Text(c.pages.footer).foregroundStyle(.secondary)
      }
      FormSection(header: c.saves.title, footer: c.saves.footer) {
        VStack(alignment: .leading, spacing: 3) {
          StatusLabel(text: c.saves.status.text, level: c.saves.status.level)
          if let d = c.saves.detail {
            Text(d).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
          }
        }
      }
    }
    .formStyle(.grouped)
  }
}

// MARK: Comandament

struct ValueRowView: View {
  let row: AppValueRow
  var body: some View {
    LabeledContent(row.label) {
      if let level = row.level {
        StatusLabel(text: row.value, level: level)
      } else if let symbol = row.symbol {
        Label(row.value, systemImage: symbol).symbolRenderingMode(.multicolor)
      } else {
        Text(row.value)
      }
    }
  }
}

struct ComandamentPane: View {
  let v: AppView
  let store: AppStore
  var c: AppComandament { v.comandament }
  var body: some View {
    Form {
      Section {
        ForEach(Array(c.rows.enumerated()), id: \.offset) { _, r in ValueRowView(row: r) }
        if let text = c.text {
          HStack(alignment: .firstTextBaseline) {
            Text(text).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            ForEach(Array(c.buttons.enumerated()), id: \.offset) { _, b in ViewButton(button: b, store: store) }
          }
        } else if !c.buttons.isEmpty {
          HStack {
            Spacer()
            ForEach(Array(c.buttons.enumerated()), id: \.offset) { _, b in ViewButton(button: b, store: store) }
          }
        }
      } header: { Text(c.title) }
      if let w = c.warning {
        Section { StatusLabel(text: w.text, level: w.level) }
      }
      Section(c.lost.title) {
        ForEach(Array(c.lost.lines.enumerated()), id: \.offset) { _, line in Text(line) }
      }
      Section {
        ForEach(Array(c.keys.rows.enumerated()), id: \.offset) { _, k in
          LabeledContent { Text(k.value) } label: { Label(k.label, systemImage: k.symbol) }
        }
      } header: { Text(c.keys.title) } footer: {
        Text(c.keys.footer).foregroundStyle(.secondary)
      }
    }
    .formStyle(.grouped)
  }
}

// MARK: So

/// The live level (HIG Gauges: NSLevelIndicator, continuous capacity).
struct LevelMeter: NSViewRepresentable {
  var value: Double
  func makeNSView(context: Context) -> NSLevelIndicator {
    let v = NSLevelIndicator()
    v.levelIndicatorStyle = .continuousCapacity
    v.minValue = 0; v.maxValue = 1
    v.warningValue = 0.8; v.criticalValue = 0.95
    v.doubleValue = value
    return v
  }
  func updateNSView(_ v: NSLevelIndicator, context: Context) { v.doubleValue = value }
}

struct SoPane: View {
  let v: AppView
  let store: AppStore
  var s: AppSo { v.so }
  var body: some View {
    Form {
      Section {
        ViewPicker(picker: s.output, store: store)
        LabeledContent(s.level.label) {
          // No level while the show doesn't run: its word, as the audio clock's row, never an empty meter.
          if let off = s.level.off {
            StatusLabel(text: off, level: .off)
          } else {
            LevelMeter(value: s.level.value ?? 0).frame(width: 200, height: 16).fixedSize()
              // A meter has no text: its middle sits on the label's line, not its top on the label's baseline.
              .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 4 }
              .alignmentGuide(.lastTextBaseline) { $0[VerticalAlignment.center] + 4 }
              .accessibilityLabel(s.level.accessibilityLabel).accessibilityValue(s.level.accessibilityValue)
          }
        }
        LabeledContent(s.volume.label, value: s.volume.value)
        LabeledContent(s.clock.label) { StatusLabel(text: s.clock.text, level: s.clock.level) }
      } header: { Text(s.title) } footer: {
        Text(s.footer).foregroundStyle(.secondary)
      }
      if let spotify = store.spotify { SpotifySection(setup: spotify, store: store) }
    }
    .formStyle(.grouped)
  }
}

// MARK: Comprovacions

struct ComprovacionsPane: View {
  let v: AppView
  let store: AppStore
  var c: AppComprovacions { v.comprovacions }
  var body: some View {
    Form {
      // «Preparació» (F1): checkboxes ticked by hand, before the checks the app runs itself.
      FormSection(header: c.checklist.title, footer: c.checklist.footer) {
        ForEach(c.checklist.items) { item in
          Toggle(isOn: Binding(get: { item.done }, set: { store.send(.checklist(item.id, done: $0)) })) {
            Text(item.title).fixedSize(horizontal: false, vertical: true)
          }
          .toggleStyle(.checkbox)
          .disabled(!item.enabled)
        }
      }
      Section {
        HStack(alignment: .center) {
          VStack(alignment: .leading, spacing: 2) {
            Text(c.summary.title).font(.headline)
            Text(c.summary.detail).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
          }
          Spacer()
          if c.running { ProgressView().controlSize(.small) }
          ViewButton(button: c.run, store: store)
        }
      }
      ForEach(Array(c.groups.enumerated()), id: \.offset) { _, g in
        Section(g.title) {
          if let empty = g.empty {
            Text(empty).foregroundStyle(.secondary)
          } else {
            ForEach(Array(g.rows.enumerated()), id: \.offset) { _, row in
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                LevelSymbol(level: row.level, label: row.word)
                Text(row.name)
                Spacer(minLength: 12)
                Text(row.detail).foregroundStyle(.secondary).multilineTextAlignment(.trailing).fixedSize(horizontal: false, vertical: true)
                Text(row.word).font(.callout.weight(.semibold)).frame(minWidth: 44, alignment: .trailing)
              }
              .accessibilityElement(children: .combine)
            }
          }
        }
      }
    }
    .formStyle(.grouped)
    .defaultScrollAnchor(store.scrolledToBottom ? .bottom : .top)
  }
}
