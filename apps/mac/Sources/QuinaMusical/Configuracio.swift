// The «Configuració» pane, the sidebar's last and apart from the show's (the user, 17 Dec: in the main window, never a
// window of its own; amends D369 (3)): Sparkle's updates first (the menus' «Cerca actualitzacions…» and the badge lead
// to them), then the settings' form. Every word comes from the view, but which of the updates' shows (UpdateModel.swift).
import SwiftUI

struct ConfiguracioPane: View {
  let v: AppView
  let store: AppStore
  var body: some View {
    let s = v.settings
    Form {
      UpdatesSection(updates: v.updates, cancel: v.common.cancel, store: store)
      Section {
        ForEach(s.toggles) { t in
          if !BundlePaths.isDevelopment || t.id != "openAtLogin" { SettingToggle(toggle: t, store: store) }
        }
      } footer: {
        Text(s.footer).foregroundStyle(.secondary)
      }
      Section {
        SettingToggle(toggle: s.testMode.toggle, store: store)
      } footer: {
        Text(s.testMode.footer).foregroundStyle(.secondary)
      }
      Section(s.cloud.title) {
        ForEach(Array(s.cloud.rows.enumerated()), id: \.offset) { _, r in ValueRowView(row: r) }
        // «Vincula amb el núvol» or «Desvincula aquest portàtil…» (D382), trailing as a form's action row.
        if let b = s.cloud.button {
          HStack {
            Spacer()
            ViewButton(button: b, store: store)
          }
        }
      }
    }
    .formStyle(.grouped)
  }
}

/// A mini switch of the form; each flip goes back as `setSetting`.
struct SettingToggle: View {
  let toggle: AppToggle
  let store: AppStore
  var body: some View {
    Toggle(toggle.title, isOn: Binding(get: { toggle.value }, set: { store.send(.setSetting(toggle.id, $0)) }))
      .controlSize(.mini)
      .disabled(!toggle.enabled)
  }
}

/// «Actualitzacions»: the installed version, what's going on with its button, and the new version's notes. While the
/// view doesn't allow updates the buttons are dimmed and its note says why.
struct UpdatesSection: View {
  let updates: AppUpdates
  let cancel: String
  let store: AppStore
  var body: some View {
    FormSection(header: updates.words.title, footer: updates.allowed ? nil : updates.refused) {
      LabeledContent(updates.words.version, value: BundlePaths.isDevelopment ? "\(store.updates.installed) · Compilació de desenvolupament (DEV)" : store.updates.installed)
      if BundlePaths.isLocalBuild {
        Text("Aquesta compilació local no rep actualitzacions automàtiques.").foregroundStyle(.secondary)
      } else {
        UpdateRowView(row: updateRow(phase: store.updates.phase, found: store.updates.found, checkedAt: store.updates.checkedAt, words: updates.words, cancel: cancel),
                      allowed: updates.allowed, perform: store.performUpdate)
      }
      if let notes = store.updates.found?.notes {
        VStack(alignment: .leading, spacing: 3) {
          Text(updates.words.notes)
          Text(notes).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        }
      }
    }
  }
}

struct UpdateRowView: View {
  let row: UpdateRow
  let allowed: Bool
  let perform: (UpdateStep) -> Void
  var body: some View {
    HStack(alignment: .center, spacing: 10) {
      if row.mark != .none { UpdateMark(mark: row.mark).frame(width: 20) }
      VStack(alignment: .leading, spacing: 3) {
        Text(row.title).fixedSize(horizontal: false, vertical: true)
        if let p = row.progress { ProgressView(value: p).frame(maxWidth: 360).accessibilityLabel(row.title) }
        if let detail = row.detail {
          // A download's size changes many times a second: its digits keep their width.
          Text(detail).font(.callout).monospacedDigit().foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
      }
      Spacer(minLength: 8)
      if let b = row.button {
        Button(b.title) { perform(b.step) }.disabled(!allowed)
      }
    }
    .padding(.vertical, 1)
  }
}

/// The row's symbol: its title says the same in words.
struct UpdateMark: View {
  let mark: UpdateRow.Mark
  var body: some View {
    switch mark {
    case .none: EmptyView()
    case .ok: LevelSymbol(level: .ok).accessibilityHidden(true)
    case .update: UpdateSymbol().accessibilityHidden(true)
    case .busy: LevelSymbol(level: .busy).accessibilityHidden(true)
    case .warn: LevelSymbol(level: .warn).accessibilityHidden(true)
    }
  }
}

/// A new version: in the section, and as the sidebar's badge. An arrow, not one of the levels' shapes: nothing is wrong.
struct UpdateSymbol: View {
  var body: some View {
    Image(systemName: "arrow.down.circle.fill").symbolRenderingMode(.palette).foregroundStyle(.white, .blue)
  }
}
