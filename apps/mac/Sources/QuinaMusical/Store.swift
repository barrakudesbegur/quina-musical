// The app's one observable store: the supervisor's latest AppView, and the little Swift owns itself (which pane and
// sheet are open, what is being typed, the two messages of its own). No `@State` anywhere (CLT-only builds): every
// view reads this class, and its bindings write back here.
import Foundation
import Observation

/// Swift's own messages (app.ts header): everything else on screen comes from the view.
enum OwnMessage: Equatable {
  /// The app's own code or Node is missing from its bundle (a damaged copy).
  case appIncomplete(String)
  /// The bundled Node didn't start the supervisor (it keeps trying).
  case nodeFailed(String)
  /// The supervisor can't start because a package is missing from the app's code (its log names it): the app carries
  /// its packages (D381), so it is a damaged copy.
  case packagesMissing(String)

  var title: String {
    switch self {
    case .appIncomplete: "No es troba el codi de Quina Musical"
    case .nodeFailed: "El motor de l'app no s'ha pogut engegar"
    case .packagesMissing: "Falten els paquets del codi"
    }
  }
  var detail: String {
    switch self {
    case .appIncomplete(let path): "A l'app \(path) li falta una part. Torneu-la a instal·lar."
    case .nodeFailed(let detail): "L'app ho torna a provar sola. \(detail)"
    case .packagesMissing(let name): "El motor de l'app no troba «\(name)». Torneu a instal·lar l'app."
    }
  }

  /// Why the supervisor exited before it answered, from the end of its log: a package Node can't find names the cause.
  static func supervisorExited(code: Int32, logPath: String, logTail: String) -> OwnMessage {
    let marker = "Cannot find package '"
    if logTail.contains("ERR_MODULE_NOT_FOUND"), let start = logTail.range(of: marker, options: .backwards),
       let end = logTail[start.upperBound...].firstIndex(of: "'") {
      return .packagesMissing(String(logTail[start.upperBound..<end]))
    }
    return .nodeFailed("exit \(code); \(logPath)")
  }
}

/// What the person is typing in the sheets (kept here until «Desa»).
struct AddProjectorDraft: Equatable {
  var name = ""
  var lag = ""
  var includes = ""
}

@MainActor
@Observable
final class AppStore {
  /// The supervisor's latest view, or nil before the first one.
  var view: AppView?
  var ownMessage: OwnMessage?
  var spotify: SpotifySetup?
  var spotifyWarning: String?
  var spotifyNeedsPermission = false
  var inviteWarning = false
  var confirmRemoveInvitation = false
  var spotifyAutomatic = !UserDefaults.standard.bool(forKey: SpotifyStartup.manualOnly) {
    didSet {
      UserDefaults.standard.set(!spotifyAutomatic, forKey: SpotifyStartup.manualOnly)
      spotifyAction("automatic", nil)
    }
  }
  var confirmSpotifyDisconnect = false
  var spotifyAction: (String, String?) -> Void = { _, _ in }

  // What Swift owns.
  var pane: AppPane = .estat
  var sheet: AppSheetRef?
  /// The start sheet's radio group.
  var startChoice = "continue"
  /// The start sheet's resume code, as typed (D634).
  var startCode = ""
  /// The text just copied: the row that copied it shows `common.copied` for a moment.
  var copiedText: String?
  /// Fields being typed, by what they edit, until they're sent (Return or leaving the field).
  var edits: [AppEdit: String] = [:]
  var addProjector = AddProjectorDraft()
  /// The Comprovacions pane opens scrolled to its end (the Snapshot hook's `scrolledToBottom`).
  var scrolledToBottom = false
  /// Snapshot runs only: controls draw their key-window look (the mockups' too) though the window is never key.
  @ObservationIgnored var drawsAsKey = false

  /// Performs a button's action (set by the controller).
  @ObservationIgnored var perform: (AppAction) -> Void = { _ in }
  /// What Sparkle found and is doing (Updates.swift), for Configuració and its badge.
  let updates: UpdateModel
  /// A button of «Actualitzacions».
  @ObservationIgnored var performUpdate: (UpdateStep) -> Void = { _ in }
  /// Sends a command as it is, with no confirmation.
  @ObservationIgnored var send: (AppCommand) -> Void = { _ in }

  init(updates: UpdateModel? = nil) { self.updates = updates ?? UpdateModel() }

  /// A field's text: what is being typed, else the view's value.
  func text(_ field: AppField) -> String { edits[field.edit] ?? field.value }

  /// The field's edit is done: send it when it means a command, then show the view's value again.
  func commit(_ field: AppField) {
    guard let typed = edits[field.edit] else { return }
    if field.edit.edit == "calibrateDistance" { return }  // kept until «Comença»
    edits[field.edit] = nil
    if typed != field.value, let cmd = editCommand(field.edit, typed) { send(cmd) }
  }

  /// The calibrate sheet's distance as typed, if it's a whole number.
  func calibrateDistance(screen: Int) -> Int? {
    edits[AppEdit(edit: "calibrateDistance", screen: screen)].flatMap { Int($0.trimmingCharacters(in: .whitespaces)) }
  }

  func showCopied(_ text: String) {
    copiedText = text
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
      if self?.copiedText == text { self?.copiedText = nil }
    }
  }
}
