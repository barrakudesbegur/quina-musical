// The sheets over the main window (HIG Sheets: title, content, «Cancel·la» and the default button trailing) and the
// Settings window's form. Lifted from the mockups' Sheets.swift; the words come from the view.
import AppKit
import CoreImage.CIFilterBuiltins
import SwiftUI

/// The sheet frame every sheet uses.
struct SheetFrame<Content: View, Buttons: View>: View {
  let title: String
  var width: CGFloat = 520
  @ViewBuilder let content: Content
  @ViewBuilder let buttons: Buttons
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(title).font(.title3.weight(.semibold)).padding([.top, .horizontal], 20).padding(.bottom, 4)
      content
      HStack(spacing: 8) { buttons }
        .padding(20)
    }
    .frame(width: width)
  }
}

/// Whichever sheet the store has open; the sheet closes itself when its content leaves the view.
struct SheetContent: View {
  let store: AppStore
  var body: some View {
    if let v = store.view, let sheet = store.sheet {
      sheetBody(v, sheet).modifier(KeyLook(on: store.drawsAsKey))
    }
  }

  @ViewBuilder func sheetBody(_ v: AppView, _ sheet: AppSheetRef) -> some View {
    switch sheet {
    case .start:
      if let s = v.sheets.start { StartSheet(s: s, store: store) }
    case .qr(let qr):
      QRSheet(qr: qr, common: v.common, store: store)
    case .calibrate(let n):
      if let screen = v.pantalles.screens.first(where: { $0.n == n }) { CalibrateSheet(c: screen.calibrateSheet, screen: n, store: store) }
    case .addProjector:
      AddProjectorSheet(s: v.sheets.addProjector, store: store)
    }
  }
}

struct StartSheet: View {
  let s: AppStartSheet
  let store: AppStore
  var body: some View {
    SheetFrame(title: s.title) {
      Form {
        Picker(s.label, selection: Binding(get: { store.startChoice }, set: { store.startChoice = $0 })) {
          ForEach(s.options, id: \.game) { o in
            VStack(alignment: .leading, spacing: 2) {
              Text(o.title)
              Text(o.detail).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .tag(o.game)
          }
        }
        .pickerStyle(.radioGroup)
        .labelsHidden()
        if let w = s.warning {
          Label { Text(w).fixedSize(horizontal: false, vertical: true) } icon: { LevelSymbol(level: .warn) }
        }
      }
      .formStyle(.grouped)
      .scrollDisabled(true)
      .fixedSize(horizontal: false, vertical: true)
    } buttons: {
      Spacer()
      Button(s.cancel, role: .cancel) { store.sheet = nil }.keyboardShortcut(.cancelAction)
      Button(s.confirm) {
        store.sheet = nil
        store.send(.start(game: store.startChoice))
      }
      .keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
    }
  }
}

/// A QR code drawn by CoreImage from the address (D338).
func qrImage(_ s: String) -> NSImage? {
  let f = CIFilter.qrCodeGenerator()
  f.message = Data(s.utf8)
  f.correctionLevel = "M"
  guard let out = f.outputImage?.transformed(by: .init(scaleX: 12, y: 12)),
        let cg = CIContext().createCGImage(out, from: out.extent) else { return nil }
  return NSImage(cgImage: cg, size: NSSize(width: out.extent.width, height: out.extent.height))
}

struct QRSheet: View {
  let qr: AppQr
  let common: AppView.Common
  let store: AppStore
  var body: some View {
    SheetFrame(title: qr.title, width: 440) {
      VStack(spacing: 12) {
        if let img = qrImage(qr.url) {
          Image(nsImage: img).interpolation(.none).resizable().frame(width: 260, height: 260)
            .padding(10).background(.white, in: RoundedRectangle(cornerRadius: 8))
            .accessibilityLabel(qr.title)
        }
        Text(qr.url).font(.body.monospaced()).textSelection(.enabled).multilineTextAlignment(.center)
        if let note = qr.note {
          Label(note, systemImage: "key.fill").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
      }
      .frame(maxWidth: .infinity)
      .padding(.horizontal, 20).padding(.top, 12)
    } buttons: {
      Button(common.copy) { store.perform(.copy(qr.url)) }
      Spacer()
      Button(common.close) { store.sheet = nil }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
    }
  }
}

struct CalibrateSheet: View {
  let c: AppCalibrateSheet
  let screen: Int
  let store: AppStore
  var body: some View {
    SheetFrame(title: c.title, width: 560) {
      Form {
        Section {
          Label(c.clicks, systemImage: "speaker.wave.2.fill")
          LabeledContent(c.distance.label) { ViewField(field: c.distance, store: store, width: 48) }
          HStack {
            Text(c.explanation).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            Button(c.toggle.title) {
              if case .cmd(let cmd, let confirm) = c.toggle.action {
                store.perform(.cmd(cmd.withFilmDistance(store.calibrateDistance(screen: screen)), confirm: confirm))
              } else {
                store.perform(c.toggle.action)
              }
            }
            .disabled(!c.toggle.enabled)
          }
        }
        Section {
          Text(c.instruction).fixedSize(horizontal: false, vertical: true)
          Text(c.rule).fixedSize(horizontal: false, vertical: true)
          LabeledContent(c.value.label) {
            HStack(spacing: 8) {
              ViewButton(button: c.minus, store: store)
              Text(c.value.value).monospacedDigit().frame(minWidth: 52)
              ViewButton(button: c.plus, store: store)
            }
          }
        } footer: {
          Text(c.footer).foregroundStyle(.secondary)
        }
      }
      .formStyle(.grouped)
      .scrollDisabled(true)
      .frame(height: 360)
    } buttons: {
      ViewButton(button: c.saveAsPreset, store: store)
      Spacer()
      Button(c.cancel.title, role: .cancel) {
        store.sheet = nil
        store.edits[c.distance.edit] = nil
        store.perform(c.cancel.action)
      }
      .keyboardShortcut(.cancelAction).disabled(!c.cancel.enabled)
      Button(c.save.title) {
        store.sheet = nil
        store.edits[c.distance.edit] = nil
        store.perform(c.save.action)
      }
      .keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent).disabled(!c.save.enabled)
    }
  }
}

struct AddProjectorSheet: View {
  let s: AppAddProjectorSheet
  let store: AppStore
  var lag: Int? { Int(store.addProjector.lag.trimmingCharacters(in: .whitespaces)) }
  var body: some View {
    SheetFrame(title: s.title, width: 500) {
      Form {
        Section {
          TextField(s.name.label, text: Binding(get: { store.addProjector.name }, set: { store.addProjector.name = $0 }), prompt: Text(s.name.placeholder))
          TextField(s.lag.label, text: Binding(get: { store.addProjector.lag }, set: { store.addProjector.lag = $0 }), prompt: Text(s.lag.placeholder))
          TextField(s.includes.label, text: Binding(get: { store.addProjector.includes }, set: { store.addProjector.includes = $0 }), prompt: Text(s.includes.placeholder))
        } footer: {
          Text(s.footer).foregroundStyle(.secondary)
        }
      }
      .formStyle(.grouped)
      .scrollDisabled(true)
      .frame(height: 200)
    } buttons: {
      Spacer()
      Button(s.cancel, role: .cancel) { store.sheet = nil }.keyboardShortcut(.cancelAction)
      Button(s.save) {
        let d = store.addProjector
        store.sheet = nil
        store.addProjector = AddProjectorDraft()
        if let lag { store.send(.addPreset(name: d.name.trimmingCharacters(in: .whitespaces), lagMs: lag, includes: d.includes)) }
      }
      .keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
      .disabled(store.addProjector.name.trimmingCharacters(in: .whitespaces).isEmpty || lag == nil)
    }
  }
}

// MARK: Settings window

/// «Configuració de Quina Musical» (D369 (3)): mini switches in a grouped form; each flip goes back as `setSetting`.
struct SettingsContent: View {
  let store: AppStore
  var body: some View {
    if let v = store.view {
      let s = v.settings
      Form {
        Section {
          ViewPicker(picker: s.repertoire, store: store)
          ForEach(s.toggles) { t in toggle(t) }
        } footer: {
          Text(s.footer).foregroundStyle(.secondary)
        }
        Section {
          toggle(s.testMode.toggle)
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
    } else {
      OwnMessagePane(message: store.ownMessage)
    }
  }

  func toggle(_ t: AppToggle) -> some View {
    Toggle(t.title, isOn: Binding(get: { t.value }, set: { store.send(.setSetting(t.id, $0)) }))
      .controlSize(.mini)
      .disabled(!t.enabled)
  }
}
