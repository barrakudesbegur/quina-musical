// The socket protocol's types (packages/protocol/app.ts), as Codable. app.ts is the source of truth: these mirror it
// field by field, and `swift test` decodes every fixture in apps/mac/fixtures against them. Commands stay JSON values:
// Swift sends back the ones the view carries untouched and builds only the few the person types (AppCommand's helpers).
import Foundation

let appProtocolVersion = 1

// MARK: JSON values

/// Any JSON value, kept exactly as it came (commands pass through Swift without being reinterpreted).
enum JSONValue: Codable, Equatable, Sendable {
  case null
  case bool(Bool)
  case number(Double)
  case string(String)
  case array([JSONValue])
  case object([String: JSONValue])

  init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if c.decodeNil() { self = .null }
    else if let b = try? c.decode(Bool.self) { self = .bool(b) }
    else if let n = try? c.decode(Double.self) { self = .number(n) }
    else if let s = try? c.decode(String.self) { self = .string(s) }
    else if let a = try? c.decode([JSONValue].self) { self = .array(a) }
    else { self = .object(try c.decode([String: JSONValue].self)) }
  }

  func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .null: try c.encodeNil()
    case .bool(let b): try c.encode(b)
    case .number(let n):
      // Integers stay integers on the wire (screen numbers, ids).
      if n.rounded() == n, abs(n) < 1e15 { try c.encode(Int64(n)) } else { try c.encode(n) }
    case .string(let s): try c.encode(s)
    case .array(let a): try c.encode(a)
    case .object(let o): try c.encode(o)
    }
  }

  subscript(key: String) -> JSONValue? {
    if case .object(let o) = self { return o[key] }
    return nil
  }
  var string: String? { if case .string(let s) = self { return s }; return nil }
  var number: Double? { if case .number(let n) = self { return n }; return nil }
}

// MARK: Commands (Swift → supervisor)

/// One AppCommand (app.ts's closed union), as the JSON object the supervisor reads.
struct AppCommand: Codable, Equatable, Sendable {
  var json: JSONValue
  init(_ fields: [String: JSONValue]) { json = .object(fields) }
  init(from decoder: Decoder) throws { json = try JSONValue(from: decoder) }
  func encode(to encoder: Encoder) throws { try json.encode(to: encoder) }

  /// The command's name (`cmd`).
  var name: String { json["cmd"]?.string ?? "" }

  /// The supervisor's quit, as Sparkle's install asks for it first (Updates.swift).
  static let quit = AppCommand(["cmd": .string("quit")])
  /// The start sheet's «Engegar» (app.ts AppStartSheet.confirm).
  /// `code`: the resume code typed in the sheet, with the `code` option (D634).
  static func start(game: String, code: String? = nil) -> AppCommand {
    var fields: [String: JSONValue] = ["cmd": .string("start"), "game": .string(game), "takeOver": .bool(false)]
    if let code { fields["code"] = .string(code) }
    return AppCommand(fields)
  }
  /// A switch in Configuració flipped (AppToggle).
  static func setSetting(_ key: String, _ value: Bool) -> AppCommand {
    AppCommand(["cmd": .string("setSetting"), "key": .string(key), "value": .bool(value)])
  }
  /// A «Preparació» check ticked or unticked in Comprovacions (AppChecklistItem).
  static func checklist(_ item: String, done: Bool) -> AppCommand {
    AppCommand(["cmd": .string("checklist"), "item": .string(item), "done": .bool(done)])
  }
  /// The add-projector sheet's «Desa».
  static func addPreset(name: String, lagMs: Int, includes: String) -> AppCommand {
    AppCommand(["cmd": .string("addPreset"), "name": .string(name), "lagMs": .number(Double(lagMs)), "includes": .string(includes)])
  }

  /// The calibrate sheet's «Comença» with the distance the person typed («Filmeu des de», kept by Swift until then).
  func withFilmDistance(_ metres: Int?) -> AppCommand {
    guard let metres, name == "calibrate", json["op"]?.string == "start", case .object(var o) = json else { return self }
    o["filmDistanceM"] = .number(Double(metres))
    return AppCommand(o)
  }
}

/// What an edited field changes (app.ts AppEdit).
struct AppEdit: Codable, Equatable, Hashable, Sendable {
  var edit: String
  var screen: Int
}

/// app.ts `editCommand`: the command an edited field sends, or nil when it only stays in the sheet (or isn't valid).
func editCommand(_ edit: AppEdit, _ value: String) -> AppCommand? {
  let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
  let integer: Int? = text.range(of: #"^-?\d+$"#, options: .regularExpression) != nil ? Int(text) : nil
  let screen = JSONValue.number(Double(edit.screen))
  switch edit.edit {
  case "screenName":
    return text.isEmpty ? nil : AppCommand(["cmd": .string("screen"), "op": .string("rename"), "screen": screen, "name": .string(text)])
  case "screenLag":
    return integer.map { AppCommand(["cmd": .string("screen"), "op": .string("delay"), "screen": screen, "lagMs": .number(Double($0))]) }
  case "screenDistance":
    return integer.map { AppCommand(["cmd": .string("screen"), "op": .string("delay"), "screen": screen, "distanceM": .number(Double($0))]) }
  default:
    return nil
  }
}

// MARK: Messages

struct AppDisplay: Codable, Equatable {
  struct Frame: Codable, Equatable { var x: Double; var y: Double; var width: Double; var height: Double }
  var id: UInt32
  var name: String
  var builtIn: Bool
  var mirrored: Bool
  var frame: Frame
}

struct AppAudioDevice: Codable, Equatable {
  var uid: String
  var name: String
  var transport: String
  var isDefault: Bool
  var latencyFrames: Int
  var streamLatencyFrames: Int
  var sampleRate: Double
  var volume: Double?
  var muted: Bool?
}

/// Swift → supervisor, one line each.
enum AppInbound: Encodable {
  case hello(app: String, windowOpen: Bool, consoleOpen: Bool? = nil)
  case ui(windowOpen: Bool)
  case displays([AppDisplay])
  case audioDevices([AppAudioDevice])
  case windowEvent(windowId: String, event: String)
  case mediaKey(String)
  /// The Keychain's cloud key (D382), or nil when there is none: after every hello, a sign-in, «Desvincula…».
  case spotify(action: String, secret: String?, device: String?, revision: String?, invitation: String? = nil, automatic: Bool? = nil)
  case cloudKey(AppCloudKey?)
  case cmd(id: String, cmd: AppCommand)

  private enum K: String, CodingKey { case type, v, app, windowOpen, consoleOpen, displays, devices, windowId, event, key, id, cmd, action, secret, device, revision, invitation, automatic }
  func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: K.self)
    switch self {
    case .hello(let app, let open, let consoleOpen):
      try c.encode("hello", forKey: .type); try c.encode(appProtocolVersion, forKey: .v)
      try c.encode(app, forKey: .app); try c.encode(open, forKey: .windowOpen)
      try c.encodeIfPresent(consoleOpen, forKey: .consoleOpen)
    case .ui(let open): try c.encode("ui", forKey: .type); try c.encode(open, forKey: .windowOpen)
    case .displays(let d): try c.encode("displays", forKey: .type); try c.encode(d, forKey: .displays)
    case .audioDevices(let d): try c.encode("audioDevices", forKey: .type); try c.encode(d, forKey: .devices)
    case .windowEvent(let w, let e): try c.encode("windowEvent", forKey: .type); try c.encode(w, forKey: .windowId); try c.encode(e, forKey: .event)
    case .mediaKey(let k): try c.encode("mediaKey", forKey: .type); try c.encode(k, forKey: .key)
    case .spotify(let action, let secret, let device, let revision, let invitation, let automatic):
      try c.encode("spotify", forKey: .type)
      try c.encode(action, forKey: .action)
      try c.encodeIfPresent(secret, forKey: .secret)
      try c.encodeIfPresent(device, forKey: .device)
      try c.encodeIfPresent(revision, forKey: .revision)
      try c.encodeIfPresent(invitation, forKey: .invitation)
      try c.encodeIfPresent(automatic, forKey: .automatic)
    case .cloudKey(let k):
      try c.encode("cloudKey", forKey: .type)
      // `key: null` must be on the wire (the supervisor reads a missing key as a bad line).
      if let k { try c.encode(k, forKey: .key) } else { try c.encodeNil(forKey: .key) }
    case .cmd(let id, let cmd): try c.encode("cmd", forKey: .type); try c.encode(id, forKey: .id); try c.encode(cmd, forKey: .cmd)
    }
  }
}

/// Supervisor → Swift, one line each.
enum AppOutbound: Decodable {
  case spotify(SpotifySetup, secret: String?)
  case view(seq: Int, view: AppView)
  case ack(id: String, ok: Bool, message: String?)
  case notify(id: String, title: String, body: String, pane: AppPane)
  case bye(reason: String)
  /// A type this version doesn't know (a newer supervisor): ignored.
  case unknown(String)

  private enum K: String, CodingKey { case type, seq, view, id, ok, message, title, body, pane, reason, setup, secret }
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: K.self)
    let type = try c.decode(String.self, forKey: .type)
    switch type {
    case "spotify": self = .spotify(try c.decode(SpotifySetup.self, forKey: .setup), secret: try c.decodeIfPresent(String.self, forKey: .secret))
    case "view": self = .view(seq: try c.decode(Int.self, forKey: .seq), view: try c.decode(AppView.self, forKey: .view))
    case "ack": self = .ack(id: try c.decode(String.self, forKey: .id), ok: try c.decode(Bool.self, forKey: .ok), message: try c.decodeIfPresent(String.self, forKey: .message))
    case "notify":
      self = .notify(id: try c.decode(String.self, forKey: .id), title: try c.decode(String.self, forKey: .title),
                     body: try c.decode(String.self, forKey: .body), pane: try c.decode(AppPane.self, forKey: .pane))
    case "bye": self = .bye(reason: try c.decode(String.self, forKey: .reason))
    default: self = .unknown(type)
    }
  }
}

// MARK: The view

enum AppLevel: String, Codable, Sendable { case ok, warn, fail, off, busy, pending }

enum AppPane: String, Codable, CaseIterable, Identifiable, Sendable {
  case estat, pantalles, adreces, comandament, so, comprovacions, cancons, configuracio
  var id: String { rawValue }
}

struct AppAlert: Codable, Equatable {
  var title: String
  var message: String
  var confirm: String
  var cancel: String
  var destructive: Bool
  var critical: Bool
}

struct AppQr: Codable, Equatable {
  var title: String
  var url: String
  var note: String?
}

enum AppSheetRef: Codable, Equatable {
  case start
  case qr(AppQr)
  case calibrate(screen: Int)
  case addProjector

  private enum K: String, CodingKey { case sheet, qr, screen }
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: K.self)
    switch try c.decode(String.self, forKey: .sheet) {
    case "start": self = .start
    case "qr": self = .qr(try c.decode(AppQr.self, forKey: .qr))
    case "calibrate": self = .calibrate(screen: try c.decode(Int.self, forKey: .screen))
    case "addProjector": self = .addProjector
    case let other: throw DecodingError.dataCorruptedError(forKey: .sheet, in: c, debugDescription: "unknown sheet \(other)")
    }
  }
  func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: K.self)
    switch self {
    case .start: try c.encode("start", forKey: .sheet)
    case .qr(let q): try c.encode("qr", forKey: .sheet); try c.encode(q, forKey: .qr)
    case .calibrate(let n): try c.encode("calibrate", forKey: .sheet); try c.encode(n, forKey: .screen)
    case .addProjector: try c.encode("addProjector", forKey: .sheet)
    }
  }
}

enum AppAction: Codable, Equatable {
  case cmd(AppCommand, confirm: AppAlert?)
  case sheet(AppSheetRef)
  case pane(AppPane)
  case url(String)
  case copy(String)
  /// «Vincula amb el núvol» (D382): the organizers' sign-in at `url`; `failed` when it ends without a key.
  case signIn(url: String, failed: String)
  /// «Desvincula aquest portàtil…»: after `confirm`, the key leaves the Keychain.
  case forgetCloudKey(confirm: AppAlert)
  case window
  /// Sparkle's «Cerca actualitzacions…» (D379, Updates.swift).
  case checkForUpdates

  private enum K: String, CodingKey { case `do`, cmd, confirm, sheet, pane, url, text, failed }
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: K.self)
    switch try c.decode(String.self, forKey: .do) {
    case "cmd": self = .cmd(try c.decode(AppCommand.self, forKey: .cmd), confirm: try c.decodeIfPresent(AppAlert.self, forKey: .confirm))
    case "sheet": self = .sheet(try c.decode(AppSheetRef.self, forKey: .sheet))
    case "pane": self = .pane(try c.decode(AppPane.self, forKey: .pane))
    case "url": self = .url(try c.decode(String.self, forKey: .url))
    case "copy": self = .copy(try c.decode(String.self, forKey: .text))
    case "signIn": self = .signIn(url: try c.decode(String.self, forKey: .url), failed: try c.decode(String.self, forKey: .failed))
    case "forgetCloudKey": self = .forgetCloudKey(confirm: try c.decode(AppAlert.self, forKey: .confirm))
    case "window": self = .window
    case "checkForUpdates": self = .checkForUpdates
    case let other: throw DecodingError.dataCorruptedError(forKey: .do, in: c, debugDescription: "unknown action \(other)")
    }
  }
  func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: K.self)
    switch self {
    case .cmd(let cmd, let confirm): try c.encode("cmd", forKey: .do); try c.encode(cmd, forKey: .cmd); try c.encodeIfPresent(confirm, forKey: .confirm)
    case .sheet(let s): try c.encode("sheet", forKey: .do); try c.encode(s, forKey: .sheet)
    case .pane(let p): try c.encode("pane", forKey: .do); try c.encode(p, forKey: .pane)
    case .url(let u): try c.encode("url", forKey: .do); try c.encode(u, forKey: .url)
    case .copy(let t): try c.encode("copy", forKey: .do); try c.encode(t, forKey: .text)
    case .signIn(let url, let failed): try c.encode("signIn", forKey: .do); try c.encode(url, forKey: .url); try c.encode(failed, forKey: .failed)
    case .forgetCloudKey(let confirm): try c.encode("forgetCloudKey", forKey: .do); try c.encode(confirm, forKey: .confirm)
    case .window: try c.encode("window", forKey: .do)
    case .checkForUpdates: try c.encode("checkForUpdates", forKey: .do)
    }
  }
}

struct AppButton: Codable, Equatable {
  enum Style: String, Codable { case plain, prominent, destructive }
  var title: String
  var enabled: Bool
  var style: Style
  var symbol: String?
  var action: AppAction
}

struct AppLight: Codable, Equatable, Identifiable {
  var id: String
  var name: String
  var level: AppLevel
  var word: String
  var message: String
  var pane: AppPane
}

struct AppBanner: Codable, Equatable, Identifiable {
  var id: String
  var level: AppLevel
  var title: String
  var detail: String
  var action: AppButton?
}

enum AppStepState: String, Codable { case done, running, pending, failed, needsYou }

struct AppStep: Codable, Equatable, Identifiable {
  var id: String
  var name: String
  var detail: String
  var state: AppStepState
  var progress: Double?
  var progressLabel: String?
  var button: AppButton?
}

struct AppStepGroup: Codable, Equatable {
  var title: String
  var footer: String?
  var steps: [AppStep]
}

struct AppRow: Codable, Equatable {
  var label: String
  var value: String
}

struct AppEstat: Codable, Equatable {
  struct Header: Codable, Equatable {
    enum Tone: String, Codable { case secondary, ok, warn, fail }
    var symbol: String
    var tone: Tone
    var title: String
    var testModeLine: String?
    var note: String?
    var since: String?
    var buttons: [AppButton]
  }
  struct Game: Codable, Equatable {
    var title: String
    var rows: [AppRow]
    var footer: String?
  }
  var header: Header
  var banners: [AppBanner]
  var steps: [AppStepGroup]
  /// The cloud refused the laptop's key: the alert to show once, its confirm signing in again; nil otherwise.
  var signInAgain: AppPermissionAsk?
  var lightsTitle: String?
  var lights: [AppLight]
  var game: Game?
}

struct AppPickerOption: Codable, Equatable, Identifiable {
  var id: String
  var title: String
  var enabled: Bool
  var action: AppAction
}

struct AppPicker: Codable, Equatable {
  struct Section: Codable, Equatable {
    var title: String?
    var options: [AppPickerOption]
  }
  var label: String
  var selected: String?
  var enabled: Bool
  var sections: [Section]
  var extra: [AppButton]

  var options: [AppPickerOption] { sections.flatMap(\.options) }
}

struct AppField: Codable, Equatable {
  enum Kind: String, Codable { case text, integer }
  var label: String
  var value: String
  var placeholder: String
  var enabled: Bool
  var kind: Kind
  var min: Int?
  var max: Int?
  var step: Int?
  var suffix: String?
  var edit: AppEdit
}

struct AppAddressRow: Codable, Equatable, Identifiable {
  var id: String
  var title: String
  var url: String
  var note: String?
  /// What the address opens and where it's opened, as SF Symbols before the title; none from an older supervisor.
  var pageSymbol: String?
  var placeSymbol: String?
  var open: AppButton
  var copy: AppButton
  var qr: AppButton
}

struct AppCalibrateSheet: Codable, Equatable {
  var title: String
  var clicks: String
  var distance: AppField
  var running: Bool
  var explanation: String
  var toggle: AppButton
  var instruction: String
  var rule: String
  var value: AppRow
  var minus: AppButton
  var plus: AppButton
  var footer: String
  var saveAsPreset: AppButton
  var cancel: AppButton
  var save: AppButton
}

struct AppScreenRow: Codable, Equatable, Identifiable {
  struct Connection: Codable, Equatable {
    struct Status: Codable, Equatable { var text: String; var level: AppLevel }
    var label: String
    var `where`: AppPicker
    var status: Status
  }
  struct Total: Codable, Equatable { var label: String; var value: String; var pending: String? }
  var n: Int
  var header: String
  var name: AppField
  var connection: Connection
  var delay: AppPicker
  var lag: AppField?
  var distance: AppField
  var total: Total
  var addresses: [AppAddressRow]
  var calibrate: AppButton
  var identify: AppButton
  var remove: AppButton
  var footer: String?
  var calibrateSheet: AppCalibrateSheet
  var id: Int { n }
}

struct AppSheetField: Codable, Equatable {
  var label: String
  var value: String
  var placeholder: String
}

struct AppAddProjectorSheet: Codable, Equatable {
  var title: String
  var name: AppSheetField
  var lag: AppSheetField
  var includes: AppSheetField
  var footer: String
  var cancel: String
  var save: String
}

struct AppPantalles: Codable, Equatable {
  var screens: [AppScreenRow]
  var add: AppButton
}

struct AppAdreces: Codable, Equatable {
  struct Section: Codable, Equatable {
    var title: String
    var rows: [AppAddressRow]
    var footer: String?
  }
  var sections: [Section]
}

struct AppValueRow: Codable, Equatable {
  var label: String
  var value: String
  var level: AppLevel?
  var symbol: String?
}

struct AppComandament: Codable, Equatable {
  struct Warning: Codable, Equatable { var level: AppLevel; var text: String }
  struct Lost: Codable, Equatable { var title: String; var lines: [String] }
  struct Key: Codable, Equatable { var symbol: String; var label: String; var value: String }
  struct Keys: Codable, Equatable { var title: String; var rows: [Key]; var footer: String }
  var title: String
  var rows: [AppValueRow]
  var text: String?
  var buttons: [AppButton]
  var warning: Warning?
  var lost: Lost
  var keys: Keys
  /// macOS hasn't let the app read the Wii remote (Input Monitoring): the alert to show once, its confirm opening System
  /// Settings there; nil otherwise.
  var permission: AppPermissionAsk?
}

/// An alert the view asks for once (by id) whose confirm is a Swift action (opening System Settings, signing in again),
/// not a command; its cancel («Ara no») sends nothing (app.ts AppAsk).
struct AppPermissionAsk: Codable, Equatable {
  var id: String
  var alert: AppAlert
  var confirm: AppAction
}

struct AppSo: Codable, Equatable {
  /// `off`: the word in place of the meter while the show doesn't run (no level to show).
  struct Level: Codable, Equatable { var label: String; var value: Double?; var off: String?; var accessibilityLabel: String; var accessibilityValue: String }
  struct Clock: Codable, Equatable { var label: String; var text: String; var level: AppLevel }
  var title: String
  var output: AppPicker
  var level: Level
  var volume: AppRow
  var clock: Clock
  var footer: String
}

struct AppCheckRow: Codable, Equatable {
  var level: AppLevel
  var name: String
  var detail: String
  var word: String
}

/// One «Preparació» check (F1): a checkbox whose flip sends `AppCommand.checklist`.
struct AppChecklistItem: Codable, Equatable, Identifiable {
  var id: String
  var title: String
  var done: Bool
  var enabled: Bool
}

struct AppComprovacions: Codable, Equatable {
  struct Summary: Codable, Equatable { var title: String; var detail: String }
  struct Group: Codable, Equatable { var title: String; var rows: [AppCheckRow]; var empty: String? }
  /// «Preparació»: the night's checks by hand, first in the pane.
  struct Checklist: Codable, Equatable { var title: String; var items: [AppChecklistItem]; var footer: String }
  var checklist: Checklist
  var summary: Summary
  var run: AppButton
  var running: Bool
  var groups: [Group]
}

enum AppMenuEntry: Codable, Equatable {
  case header(String)
  case item(title: String, enabled: Bool, key: String?, action: AppAction)
  case separator

  private enum K: String, CodingKey { case kind, title, enabled, key, action }
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: K.self)
    switch try c.decode(String.self, forKey: .kind) {
    case "header": self = .header(try c.decode(String.self, forKey: .title))
    case "item":
      self = .item(title: try c.decode(String.self, forKey: .title), enabled: try c.decode(Bool.self, forKey: .enabled),
                   key: try c.decodeIfPresent(String.self, forKey: .key), action: try c.decode(AppAction.self, forKey: .action))
    case "separator": self = .separator
    case let other: throw DecodingError.dataCorruptedError(forKey: .kind, in: c, debugDescription: "unknown menu entry \(other)")
    }
  }
  func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: K.self)
    switch self {
    case .header(let t): try c.encode("header", forKey: .kind); try c.encode(t, forKey: .title)
    case .item(let t, let e, let k, let a):
      try c.encode("item", forKey: .kind); try c.encode(t, forKey: .title); try c.encode(e, forKey: .enabled)
      try c.encode(k, forKey: .key); try c.encode(a, forKey: .action)
    case .separator: try c.encode("separator", forKey: .kind)
    }
  }
}

struct AppToggle: Codable, Equatable, Identifiable {
  var id: String
  var title: String
  var value: Bool
  var enabled: Bool
}

struct AppSettings: Codable, Equatable {
  struct TestMode: Codable, Equatable { var toggle: AppToggle; var footer: String }
  /// `button`: «Vincula amb el núvol», «Desvincula aquest portàtil…», or nil (a developer's `.env.link`).
  struct Cloud: Codable, Equatable { var title: String; var rows: [AppValueRow]; var button: AppButton? }
  var toggles: [AppToggle]
  var footer: String
  var testMode: TestMode
  var cloud: Cloud
}

struct AppStartSheet: Codable, Equatable {
  struct Option: Codable, Equatable { var game: String; var title: String; var detail: String }
  /// The resume code's field (D634): typing in it picks the `code` option.
  struct CodeField: Codable, Equatable { var label: String; var placeholder: String }
  var title: String
  var label: String
  var options: [Option]
  var selected: String
  var warning: String?
  var code: CodeField?
  var cancel: String
  var confirm: String
}

struct AppPrompt: Codable, Equatable {
  var id: String
  var alert: AppAlert
  var confirm: AppCommand
  var cancel: AppCommand
}

struct AppWindow: Codable, Equatable {
  var id: String
  var kind: String
  var title: String
  var url: String
  var displayId: UInt32?
  var fullScreen: Bool
}

struct AppMenuBar: Codable, Equatable {
  struct Edit: Codable, Equatable { var title, undo, redo, cut, copy, paste, selectAll: String }
  struct Window: Codable, Equatable { var title, minimize, zoom, close: String }
  var show: String
  var edit: Edit
  var window: Window
}

/// «Cançons» (D623, D630): the review pages the app serves, for preparing the quina, and where their saves stand.
struct AppCancons: Codable, Equatable {
  struct PageRow: Codable, Equatable, Identifiable {
    var id: String
    var title: String
    var url: String
    var note: String
    var symbol: String
    var open: AppButton
  }
  struct Pages: Codable, Equatable {
    var rows: [PageRow]
    var footer: String
  }
  struct Saves: Codable, Equatable {
    struct Status: Codable, Equatable { var text: String; var level: AppLevel }
    var title: String
    var status: Status
    var detail: String?
    var footer: String
  }
  var pages: Pages
  var saves: Saves
}

/// When Sparkle may check and install (D379): only while the show is stopped (Updates.swift's gate).
struct AppUpdates: Codable, Equatable {
  var allowed: Bool
  /// The section's note while it isn't allowed.
  var refused: String
  var words: AppUpdateWords
}

/// The words of «Actualitzacions», with `{version}`, `{when}`, `{done}` and `{total}` to fill in (UpdateModel.swift).
struct AppUpdateWords: Codable, Equatable {
  struct Reasons: Codable, Equatable { var network, feed, damaged, place, permission, macos, other: String }
  var title, version, neverChecked, upToDate, checkedAt, checking, available, availableDetail, notes: String
  var downloading, downloaded, extracting, ready, readyDetail, installing: String
  var check, download, install, retry: String
  var failedCheck, failedDownload, failedInstall: String
  var reasons: Reasons
}

struct AppView: Codable, Equatable {
  struct Icon: Codable, Equatable {
    enum Badge: String, Codable { case none, busy, ok, warn, fail }
    var badge: Badge
    var title: String?
    var accessibilityLabel: String
  }
  /// `options`: the visible game chooser beside a one-click start, or nil.
  struct Toolbar: Codable, Equatable { var primary: AppButton; var options: AppButton? }
  struct SidebarItem: Codable, Equatable, Identifiable {
    var pane: AppPane
    var title: String
    var symbol: String
    var mark: AppLevel?
    var id: AppPane { pane }
  }
  struct Sheets: Codable, Equatable {
    var start: AppStartSheet?
    var addProjector: AppAddProjectorSheet
  }
  struct Notices: Codable, Equatable {
    struct Note: Codable, Equatable { var title: String; var body: String }
    var firstClose: Note
  }
  struct Common: Codable, Equatable {
    var open: String
    var copy: String
    var qr: String
    var close: String
    var cancel: String
    var save: String
    var copied: String
  }

  var state: String
  var code: String
  var running: Bool
  var subtitle: String
  /// A status symbol before the subtitle (a green check on «Preparat»), or none.
  var subtitleLevel: AppLevel?
  var testMode: Bool
  var icon: Icon
  var toolbar: Toolbar
  var sidebar: [SidebarItem]
  var estat: AppEstat
  var pantalles: AppPantalles
  var adreces: AppAdreces
  var comandament: AppComandament
  var so: AppSo
  var comprovacions: AppComprovacions
  /// «Cançons», or nil when the sidebar doesn't list it (D623).
  var cancons: AppCancons?
  var menu: [AppMenuEntry]
  var menuBar: AppMenuBar
  var settings: AppSettings
  var sheets: Sheets
  var prompt: AppPrompt?
  var notices: Notices
  var windows: [AppWindow]
  var updates: AppUpdates
  var common: Common
}

/// One fixture file (apps/mac/fixtures/<name>.json).
struct AppFixture: Decodable {
  var spotify: SpotifySetup?
  var v: Int
  var name: String
  var view: AppView
}
