// Sparkle (D379): the app updates itself from the cloud's /mac/appcast.xml (Info.plist SUFeedURL), which redirects to
// the newest mac-vX.Y.Z release's appcast, checked against SUPublicEDKey, and never while the show runs. Sparkle's own
// standard windows (in its Catalan) show
// the update with its notes, the download and «Instal·la i reinicia»: D357's plain macOS look, nothing of ours to
// draw. GatedUserDriver sits between Sparkle and those windows, and Updates is Sparkle's delegate:
//   - no check unless the view allows it (`AppView.updates.allowed`: stopped, not preparing): updater(_:mayPerform:)
//     throws the view's words, for Sparkle's own checks (every 6 h, the person's app only) and «Cerca
//     actualitzacions…» alike; before the first view there is no updater at all;
//   - an update's download or install picked once it isn't allowed (found while stopped, then the show started) is
//     refused with the view's words;
//   - an install that quits the app first asks the supervisor to quit (with the show stopped it stops nothing) and
//     replies `.install` only once the supervisor said goodbye, so nothing runs from the old bundle while Sparkle
//     replaces it; then Sparkle quits the app and opens the new one.
import AppKit
import Sparkle

/// What the updater needs from the app (Controller): the view's gate and words, and the supervisor's quit.
@MainActor
protocol UpdateHost: AnyObject {
  /// The latest view's `updates`, or nil before the first view.
  var updates: AppUpdates? { get }
  /// Says the view's `refused` words over the main window.
  func refuseUpdate(_ text: String)
  /// Asks the supervisor to quit for an install; `done(true)` once it said goodbye, `done(false)` if it refused.
  func quitSupervisorForUpdate(_ done: @escaping (Bool) -> Void)
  /// The install failed after the supervisor quit for it: the app goes on, so its supervisor comes back.
  func updateFailed()
}

/// Sparkle's standard user driver with the show's gate on the person's choices (see the top of the file).
@MainActor
final class GatedUserDriver: NSObject, SPUUserDriver {
  private let inner: SPUUserDriver
  weak var host: UpdateHost?
  /// The supervisor quit for the install now going on.
  private(set) var supervisorQuit = false

  init(inner: SPUUserDriver, host: UpdateHost?) {
    self.inner = inner
    self.host = host
  }

  /// The person's choice: `.install` only while the view allows it (else `refusal`, and the view's words); an install
  /// that quits the app (`quitsApp`) only after the supervisor quit. Dismiss and skip pass as they are.
  func gate(_ choice: SPUUserUpdateChoice, quitsApp: Bool, refusal: SPUUserUpdateChoice, reply: @escaping (SPUUserUpdateChoice) -> Void) {
    guard choice == .install else { return reply(choice) }
    guard let host, let updates = host.updates, updates.allowed else {
      if let host { host.refuseUpdate(host.updates?.refused ?? "") }
      return reply(refusal)
    }
    guard quitsApp else { return reply(.install) }
    host.quitSupervisorForUpdate { [weak self] ok in
      guard ok else { return reply(refusal) }
      self?.supervisorQuit = true
      reply(.install)
    }
  }

  // MARK: The choices

  /// `.install` here starts the download, or (an update already installing) quits the app at once; refused, it
  /// waits («Recorda-m'ho més tard»).
  func showUpdateFound(with appcastItem: SUAppcastItem, state: SPUUserUpdateState, reply: @escaping (SPUUserUpdateChoice) -> Void) {
    inner.showUpdateFound(with: appcastItem, state: state) { [weak self] choice in
      guard let self else { return reply(choice) }
      self.gate(choice, quitsApp: state.stage == .installing, refusal: .dismiss, reply: reply)
    }
  }

  /// «Instal·la i reinicia»: quits the app; refused, the installation is cancelled (the update is offered again at the
  /// next check), never left to install by itself when the app quits.
  func showReady(toInstallAndRelaunch reply: @escaping (SPUUserUpdateChoice) -> Void) {
    inner.showReady { [weak self] choice in
      guard let self else { return reply(choice) }
      self.gate(choice, quitsApp: true, refusal: .skip, reply: reply)
    }
  }

  func showUpdaterError(_ error: Error, acknowledgement: @escaping () -> Void) {
    inner.showUpdaterError(error, acknowledgement: acknowledgement)
    if supervisorQuit {
      supervisorQuit = false
      host?.updateFailed()
    }
  }

  // MARK: The rest, as Sparkle's standard windows show them

  func show(_ request: SPUUpdatePermissionRequest, reply: @escaping (SUUpdatePermissionResponse) -> Void) { inner.show(request, reply: reply) }
  func showUserInitiatedUpdateCheck(cancellation: @escaping () -> Void) { inner.showUserInitiatedUpdateCheck(cancellation: cancellation) }
  func showUpdateReleaseNotes(with downloadData: SPUDownloadData) { inner.showUpdateReleaseNotes(with: downloadData) }
  func showUpdateReleaseNotesFailedToDownloadWithError(_ error: Error) { inner.showUpdateReleaseNotesFailedToDownloadWithError(error) }
  func showUpdateNotFoundWithError(_ error: Error, acknowledgement: @escaping () -> Void) { inner.showUpdateNotFoundWithError(error, acknowledgement: acknowledgement) }
  func showDownloadInitiated(cancellation: @escaping () -> Void) { inner.showDownloadInitiated(cancellation: cancellation) }
  func showDownloadDidReceiveExpectedContentLength(_ expectedContentLength: UInt64) { inner.showDownloadDidReceiveExpectedContentLength(expectedContentLength) }
  func showDownloadDidReceiveData(ofLength length: UInt64) { inner.showDownloadDidReceiveData(ofLength: length) }
  func showDownloadDidStartExtractingUpdate() { inner.showDownloadDidStartExtractingUpdate() }
  func showExtractionReceivedProgress(_ progress: Double) { inner.showExtractionReceivedProgress(progress) }
  func showInstallingUpdate(withApplicationTerminated applicationTerminated: Bool, retryTerminatingApplication: @escaping () -> Void) {
    inner.showInstallingUpdate(withApplicationTerminated: applicationTerminated, retryTerminatingApplication: retryTerminatingApplication)
  }
  func showUpdateInstalledAndRelaunched(_ relaunched: Bool, acknowledgement: @escaping () -> Void) { inner.showUpdateInstalledAndRelaunched(relaunched, acknowledgement: acknowledgement) }
  func showUpdateInFocus() { inner.showUpdateInFocus?() }
  func dismissUpdateInstallation() { inner.dismissUpdateInstallation() }
}

/// The app's Sparkle: the updater, its gated driver, and the delegate that refuses a check the view doesn't allow.
@MainActor
final class Updates: NSObject, SPUUpdaterDelegate {
  let driver: GatedUserDriver
  private(set) var updater: SPUUpdater?
  private weak var host: UpdateHost?
  /// The words of the last check refused, for the test socket.
  private(set) var lastRefusal: String?

  init(host: UpdateHost) {
    self.host = host
    driver = GatedUserDriver(inner: SPUStandardUserDriver(hostBundle: .main, delegate: nil), host: host)
  }

  /// With the first view (the gate needs it): Sparkle's schedule starts, and its check at launch when 6 h have gone by.
  func start() {
    guard updater == nil else { return }
    let u = SPUUpdater(hostBundle: .main, applicationBundle: .main, userDriver: driver, delegate: self)
    updater = u
    do { try u.start() } catch { NSLog("quina: Sparkle didn't start: \(error)") }
  }

  /// «Cerca actualitzacions…» (it comes with a view, so the updater has started): Sparkle's check, with its windows
  /// (its open window comes forward instead while a check or an update is already going on).
  func check() {
    updater?.checkForUpdates()
  }

  /// No check, Sparkle's own or asked for, unless the view allows it.
  func updater(_ updater: SPUUpdater, mayPerform updateCheck: SPUUpdateCheck) throws {
    try Self.mayCheck(host?.updates) { lastRefusal = $0 }
  }

  /// The gate's rule, for the tests: allowed, or an error with the view's words (none yet: no view, no check).
  static func mayCheck(_ updates: AppUpdates?, refused: (String) -> Void = { _ in }) throws {
    guard let updates, updates.allowed else {
      let text = updates?.refused ?? ""
      refused(text)
      throw NSError(domain: "org.barrakudesbegur.quina-musical.updates", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
    }
  }
}
