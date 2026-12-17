// Sparkle (D379): the app updates itself from the cloud's /mac/appcast.xml (Info.plist SUFeedURL), which redirects to
// the newest mac-vX.Y.Z release's appcast, checked against SUPublicEDKey, and never while the show runs. Sparkle opens no
// window: PaneUserDriver writes what it does into UpdateModel, and Configuració › «Actualitzacions» shows it, with its
// buttons. GatedUserDriver sits between Sparkle and it, and Updates is Sparkle's delegate:
//   - no check unless the view allows it (`AppView.updates.allowed`: stopped, not preparing): updater(_:mayPerform:)
//     throws the view's words, for Sparkle's own checks (every 6 h, the person's app only) and «Cerca
//     actualitzacions…» alike; before the first view there is no updater at all;
//   - an update's download or install picked once it isn't allowed (found while stopped, then the show started) is
//     refused;
//   - a check or a download going on, or an update ready to install, when it stops being allowed is stood down
//     (Updates.viewChanged): nothing downloads during the show, nor installs by itself if the app quits;
//   - an install that quits the app first asks the supervisor to quit (with the show stopped it stops nothing) and
//     replies `.install` only once the supervisor said goodbye, so nothing runs from the old bundle while Sparkle
//     replaces it; then Sparkle quits the app and opens the new one.
// A version found isn't held open in Sparkle (its 6 h checks would stop until the person answered, and the download
// could be of a version already replaced): its check ends, the model keeps it, and «Baixa l'actualització» checks
// again and goes straight on to the download of whatever is newest then.
import AppKit
import Sparkle

/// What the updater needs from the app (Controller): the view's gate and words, and the supervisor's quit.
@MainActor
protocol UpdateHost: AnyObject {
  /// The latest view's `updates`, or nil before the first view.
  var updates: AppUpdates? { get }
  /// Shows why an update can't go on now (`text`, the view's `refused` words).
  func refuseUpdate(_ text: String)
  /// Asks the supervisor to quit for an install; `done(true)` once it said goodbye, `done(false)` if it refused.
  func quitSupervisorForUpdate(_ done: @escaping (Bool) -> Void)
  /// The install failed after the supervisor quit for it: the app goes on, so its supervisor comes back.
  func updateFailed()
}

/// The app's user driver (`inner`) with the show's gate on the person's choices (see the top of the file).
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
  /// waits.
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

  /// Sparkle gave up without an error (an install cancelled): if the supervisor had quit for it, it comes back.
  func dismissUpdateInstallation() {
    inner.dismissUpdateInstallation()
    if supervisorQuit {
      supervisorQuit = false
      host?.updateFailed()
    }
  }

  // MARK: The rest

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
}

/// Sparkle's user driver with no window: what it would show goes into the model, and the pane's buttons come back as
/// its replies.
@MainActor
final class PaneUserDriver: NSObject, SPUUserDriver {
  let model: UpdateModel
  /// The view's `updates.allowed`, read when an update gets ready.
  private let allowed: () -> Bool
  /// The person picked the download: the check now going on goes straight on to it.
  var wantsDownload = false
  /// A check asked for while Sparkle was between two things: it runs as soon as Sparkle can (Updates.check).
  var queued = false
  private var cancellation: (() -> Void)?
  private var readyReply: ((SPUUserUpdateChoice) -> Void)?

  init(model: UpdateModel, allowed: @escaping () -> Bool) {
    self.model = model
    self.allowed = allowed
  }

  // MARK: The person's side

  /// «Instal·la i reinicia» (through the gate, which may refuse it).
  func install() {
    guard let reply = readyReply else { return }
    readyReply = nil
    model.phase = .installing
    reply(.install)
  }

  /// «Cancel·la»: the check or the download going on. Sparkle answers with `dismissUpdateInstallation`.
  func cancel() {
    if queued {
      queued = false
      wantsDownload = false
      model.phase = .idle
    }
    cancellation?()
    cancellation = nil
  }

  /// It isn't allowed any more: what's going on is cancelled, and an update ready to install isn't left waiting (with
  /// Sparkle it would install by itself when the app quits, or if it crashed during the show).
  func standDown() {
    cancel()
    if let reply = readyReply {
      readyReply = nil
      reply(.skip)
    }
  }

  // MARK: Sparkle's side

  /// Never asked: Info.plist sets SUEnableAutomaticChecks. If it were, Info.plist's answer.
  func show(_ request: SPUUpdatePermissionRequest, reply: @escaping (SUUpdatePermissionResponse) -> Void) {
    let automatic = Bundle.main.object(forInfoDictionaryKey: "SUEnableAutomaticChecks") as? Bool ?? false
    reply(SUUpdatePermissionResponse(automaticUpdateChecks: automatic, sendSystemProfile: false))
  }

  func showUserInitiatedUpdateCheck(cancellation: @escaping () -> Void) {
    self.cancellation = cancellation
    model.phase = .checking
  }

  func showUpdateFound(with appcastItem: SUAppcastItem, state: SPUUserUpdateState, reply: @escaping (SPUUserUpdateChoice) -> Void) {
    found(FoundUpdate(version: appcastItem.displayVersionString, notes: Self.notes(appcastItem)), installable: !appcastItem.isInformationOnlyUpdate, reply: reply)
  }

  /// Apart from Sparkle's own types (no test can make an SUAppcastItem's state).
  func found(_ update: FoundUpdate, installable: Bool, reply: (SPUUserUpdateChoice) -> Void) {
    cancellation = nil
    queued = false
    model.answered(update)
    if wantsDownload && installable {
      wantsDownload = false
      reply(.install)
    } else {
      wantsDownload = false
      model.phase = .idle
      reply(.dismiss)
    }
  }

  /// The release workflow embeds plain text (generate_appcast --embed-release-notes of a .txt); an HTML description is
  /// read for its text.
  static func notes(_ item: SUAppcastItem) -> String? {
    guard let text = item.itemDescription else { return nil }
    return plain(text, html: item.itemDescriptionFormat == "html")
  }
  static func plain(_ text: String, html: Bool) -> String? {
    var plain = text
    if html, let read = try? NSAttributedString(data: Data(text.utf8), options: [.documentType: NSAttributedString.DocumentType.html, .characterEncoding: String.Encoding.utf8.rawValue],
                                                documentAttributes: nil) { plain = read.string }
    plain = plain.trimmingCharacters(in: .whitespacesAndNewlines)
    return plain.isEmpty ? nil : plain
  }

  // Only for notes the appcast links to; ours are in the appcast.
  func showUpdateReleaseNotes(with downloadData: SPUDownloadData) {}
  func showUpdateReleaseNotesFailedToDownloadWithError(_ error: Error) {}

  func showUpdateNotFoundWithError(_ error: Error, acknowledgement: @escaping () -> Void) {
    cancellation = nil
    wantsDownload = false
    notFound(error)
    acknowledgement()
  }

  /// Nothing to install: this is the newest version, or the newest one needs a newer macOS.
  func notFound(_ error: Error) {
    let reason = ((error as NSError).userInfo[SPUNoUpdateFoundReasonKey] as? NSNumber).flatMap { SPUNoUpdateFoundReason(rawValue: OSStatus($0.int32Value)) }
    if reason == .systemIsTooOld {
      model.phase = .failed(UpdateFailure(step: .check, reason: .macos))
    } else {
      model.answered(nil)
      if !queued { model.phase = .idle }
    }
  }

  func showUpdaterError(_ error: Error, acknowledgement: @escaping () -> Void) {
    let error = error as NSError
    cancellation = nil
    readyReply = nil
    wantsDownload = false
    if error.domain == Updates.refusedDomain {
      // Not allowed now: the section's note says so already.
      model.phase = .idle
    } else {
      NSLog("quina: the update failed: \(error) \(error.userInfo)")
      let step: UpdateFailure.Step = switch model.phase {
      case .downloading: .download
      case .extracting, .ready, .installing: .install
      case .idle, .checking, .failed: .check
      }
      model.phase = .failed(UpdateFailure(step: step, reason: UpdateFailure.reason(error)))
    }
    acknowledgement()
  }

  func showDownloadInitiated(cancellation: @escaping () -> Void) {
    self.cancellation = cancellation
    model.phase = .downloading(done: 0, total: nil)
  }

  func showDownloadDidReceiveExpectedContentLength(_ expectedContentLength: UInt64) {
    guard case .downloading(let done, _) = model.phase else { return }
    model.phase = .downloading(done: done, total: expectedContentLength > 0 ? expectedContentLength : nil)
  }

  func showDownloadDidReceiveData(ofLength length: UInt64) {
    guard case .downloading(let done, let total) = model.phase else { return }
    model.phase = .downloading(done: done + length, total: total)
  }

  func showDownloadDidStartExtractingUpdate() {
    cancellation = nil
    model.phase = .extracting(0)
  }

  func showExtractionReceivedProgress(_ progress: Double) {
    model.phase = .extracting(progress)
  }

  func showReady(toInstallAndRelaunch reply: @escaping (SPUUserUpdateChoice) -> Void) {
    readyReply = reply
    model.phase = .ready
    if !allowed() { standDown() }
  }

  func showInstallingUpdate(withApplicationTerminated applicationTerminated: Bool, retryTerminatingApplication: @escaping () -> Void) {
    model.phase = .installing
  }

  func showUpdateInstalledAndRelaunched(_ relaunched: Bool, acknowledgement: @escaping () -> Void) { acknowledgement() }

  /// The pane already shows whatever is going on.
  func showUpdateInFocus() {}

  /// The end of every round with Sparkle: a failure stays on screen, and so does a check asked for meanwhile.
  func dismissUpdateInstallation() {
    cancellation = nil
    readyReply = nil
    if queued { return }
    wantsDownload = false
    if case .failed = model.phase { return }
    model.phase = .idle
  }
}

/// The app's Sparkle: the updater, its drivers, and the delegate that refuses a check the view doesn't allow.
@MainActor
final class Updates: NSObject, SPUUpdaterDelegate {
  /// The error a refused check ends with, its description the view's words.
  nonisolated static let refusedDomain = "org.barrakudesbegur.quina-musical.updates"
  let model: UpdateModel
  let driver: GatedUserDriver
  private let pane: PaneUserDriver
  private(set) var updater: SPUUpdater?
  private weak var host: UpdateHost?
  private var canCheck: NSKeyValueObservation?
  /// Why Sparkle didn't start (a bundle it refuses): every check fails with it.
  private var startError: NSError?
  /// The words of the last check refused, for the test socket.
  private(set) var lastRefusal: String?

  init(host: UpdateHost, model: UpdateModel) {
    self.host = host
    self.model = model
    pane = PaneUserDriver(model: model) { [weak host] in host?.updates?.allowed ?? false }
    driver = GatedUserDriver(inner: pane, host: host)
  }

  /// With every view. The first (the gate needs it) starts Sparkle's schedule, and its check at launch when 6 h have
  /// gone by; one that stops allowing updates stands down what was going on.
  func viewChanged() {
    if updater == nil { start() }
    if host?.updates?.allowed != true { pane.standDown() }
  }

  private func start() {
    let u = SPUUpdater(hostBundle: .main, applicationBundle: .main, userDriver: driver, delegate: self)
    updater = u
    do { try u.start() } catch {
      NSLog("quina: Sparkle didn't start: \(error)")
      startError = error as NSError
    }
    canCheck = u.observe(\.canCheckForUpdates) { [weak self] _, _ in
      // Not within Sparkle's own change: it may be about to start its next thing.
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.checkIfQueued() } }
    }
  }

  /// A button of the «Actualitzacions» section, or «Cerca actualitzacions…» in the menus (a check; nothing new while
  /// something is already going on).
  func perform(_ step: UpdateStep) {
    switch step {
    case .check, .download:
      guard updater != nil, !model.busy else { return }
      if let startError {
        model.phase = .failed(UpdateFailure(step: .check, reason: UpdateFailure.reason(startError)))
        return
      }
      model.phase = .checking
      pane.wantsDownload = step == .download
      pane.queued = true
      checkIfQueued()
    case .install: pane.install()
    case .cancel: pane.cancel()
    }
  }

  /// Sparkle drops a check asked for while its session is busy (at the start, or just after the last one).
  private func checkIfQueued() {
    guard pane.queued, let updater, updater.canCheckForUpdates else { return }
    pane.queued = false
    updater.checkForUpdates()
  }

  // MARK: Sparkle's delegate

  /// No check, Sparkle's own or asked for, unless the view allows it.
  func updater(_ updater: SPUUpdater, mayPerform updateCheck: SPUUpdateCheck) throws {
    try Self.mayCheck(host?.updates) { lastRefusal = $0 }
  }

  /// A check of Sparkle's own that finds nothing tells only its delegate.
  func updaterDidNotFindUpdate(_ updater: SPUUpdater, error: Error) {
    pane.notFound(error)
  }

  /// The gate's rule, for the tests: allowed, or an error with the view's words (none yet: no view, no check).
  static func mayCheck(_ updates: AppUpdates?, refused: (String) -> Void = { _ in }) throws {
    guard let updates, updates.allowed else {
      let text = updates?.refused ?? ""
      refused(text)
      throw NSError(domain: refusedDomain, code: 1, userInfo: [NSLocalizedDescriptionKey: text])
    }
  }
}
