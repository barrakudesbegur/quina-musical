// Sparkle's gate (Updates.swift, D379): no check and no install while the show runs; an install quits the supervisor
// first and replies `.install` only after its goodbye; «Cerca actualitzacions…» in the app menu and the menu-bar menu.
// Then Configuració › «Actualitzacions»: the driver that writes into the model instead of opening Sparkle's windows, what
// the model keeps between launches, and the row and words of every state.
import AppKit
import Foundation
import Sparkle
import Testing
@testable import QuinaMusical

/// The app's side of the gate: the view's `updates`, and what the driver asked of it, in order.
@MainActor
final class FakeHost: UpdateHost {
  var updates: AppUpdates?
  var log: [String] = []
  /// The supervisor's quit, answered by the test.
  var quitDone: ((Bool) -> Void)?

  init(_ updates: AppUpdates?) { self.updates = updates }
  func refuseUpdate(_ text: String) { log.append("refused: \(text)") }
  func quitSupervisorForUpdate(_ done: @escaping (Bool) -> Void) {
    log.append("quit")
    quitDone = done
  }
  func updateFailed() { log.append("failed") }
}

/// The app's own driver stand-in: it keeps the replies so the test can play the person's clicks.
@MainActor
final class FakeInnerDriver: NSObject, SPUUserDriver {
  var readyReply: ((SPUUserUpdateChoice) -> Void)?
  var errors = 0
  func show(_ request: SPUUpdatePermissionRequest, reply: @escaping (SUUpdatePermissionResponse) -> Void) {}
  func showUserInitiatedUpdateCheck(cancellation: @escaping () -> Void) {}
  func showUpdateFound(with appcastItem: SUAppcastItem, state: SPUUserUpdateState, reply: @escaping (SPUUserUpdateChoice) -> Void) {}
  func showUpdateReleaseNotes(with downloadData: SPUDownloadData) {}
  func showUpdateReleaseNotesFailedToDownloadWithError(_ error: Error) {}
  func showUpdateNotFoundWithError(_ error: Error, acknowledgement: @escaping () -> Void) {}
  func showUpdaterError(_ error: Error, acknowledgement: @escaping () -> Void) { errors += 1 }
  func showDownloadInitiated(cancellation: @escaping () -> Void) {}
  func showDownloadDidReceiveExpectedContentLength(_ expectedContentLength: UInt64) {}
  func showDownloadDidReceiveData(ofLength length: UInt64) {}
  func showDownloadDidStartExtractingUpdate() {}
  func showExtractionReceivedProgress(_ progress: Double) {}
  func showReady(toInstallAndRelaunch reply: @escaping (SPUUserUpdateChoice) -> Void) { readyReply = reply }
  func showInstallingUpdate(withApplicationTerminated applicationTerminated: Bool, retryTerminatingApplication: @escaping () -> Void) {}
  func showUpdateInstalledAndRelaunched(_ relaunched: Bool, acknowledgement: @escaping () -> Void) {}
  func dismissUpdateInstallation() {}
}

let updateWords = try! load("s02-ready").updates.words
let stoppedUpdates = AppUpdates(allowed: true, refused: "", words: updateWords)
let runningWords = "Ara no es pot actualitzar Quina Musical: el show està engegat. Atura'l i torna a cercar actualitzacions."
let runningUpdates = AppUpdates(allowed: false, refused: runningWords, words: updateWords)

@MainActor
@Suite struct UpdateGate {
  /// Every fixture: Sparkle may check exactly when the view allows it, never while the show runs, and the refusal
  /// carries the view's words.
  @Test func mayCheckOnlyWhenTheViewAllows() throws {
    for name in fixtureNames() {
      let v = try load(name)
      var refused: String?
      let passed = (try? Updates.mayCheck(v.updates) { refused = $0 }) != nil
      #expect(passed == v.updates.allowed, "\(name)")
      if v.running { #expect(!passed, "\(name): never while the show runs") }
      if !passed { #expect(refused == v.updates.refused && !v.updates.refused.isEmpty, "\(name)") }
    }
    #expect(try load("s02-ready").updates.allowed)
    #expect(try !load("s06-round").updates.allowed)
  }

  @Test func noViewNoCheck() {
    #expect(throws: (any Error).self) { try Updates.mayCheck(nil) }
    do {
      try Updates.mayCheck(runningUpdates)
      Issue.record("a check while the show runs")
    } catch {
      #expect(error.localizedDescription == runningWords, "the view's words, for the test socket and the log")
    }
  }

  /// «Instal·la i reinicia» while the show runs (the update was found while it was stopped): refused with the view's
  /// words, the installation cancelled, and the supervisor never asked to quit.
  @Test func installRefusedWhileRunning() {
    let host = FakeHost(runningUpdates)
    let inner = FakeInnerDriver()
    let driver = GatedUserDriver(inner: inner, host: host)
    var replies: [SPUUserUpdateChoice] = []
    driver.showReady { replies.append($0) }
    inner.readyReply?(.install)
    #expect(replies == [.skip])
    #expect(host.log == ["refused: \(runningWords)"])
    #expect(!driver.supervisorQuit)
  }

  /// Stopped: the supervisor quits first; `.install` goes to Sparkle only after its goodbye.
  @Test func installQuitsTheSupervisorFirst() {
    let host = FakeHost(stoppedUpdates)
    let inner = FakeInnerDriver()
    let driver = GatedUserDriver(inner: inner, host: host)
    var replies: [SPUUserUpdateChoice] = []
    driver.showReady { replies.append($0); host.log.append("reply") }
    inner.readyReply?(.install)
    #expect(host.log == ["quit"])
    #expect(replies.isEmpty, "nothing installs while the supervisor is still there")
    host.quitDone?(true)
    #expect(replies == [.install])
    #expect(host.log == ["quit", "reply"])
    #expect(driver.supervisorQuit)
    // Sparkle fails after that: the app goes on, so its supervisor comes back.
    driver.showUpdaterError(NSError(domain: "test", code: 1)) {}
    #expect(inner.errors == 1)
    #expect(host.log == ["quit", "reply", "failed"])
    #expect(!driver.supervisorQuit)
  }

  /// Sparkle gives up after the supervisor quit, with no error (an install cancelled): its supervisor comes back too.
  @Test func supervisorComesBackWhenTheInstallIsDropped() {
    let host = FakeHost(stoppedUpdates)
    let inner = FakeInnerDriver()
    let driver = GatedUserDriver(inner: inner, host: host)
    driver.showReady { _ in }
    driver.dismissUpdateInstallation()
    #expect(host.log.isEmpty, "nothing had quit")
    driver.showReady { _ in }
    inner.readyReply?(.install)
    host.quitDone?(true)
    driver.dismissUpdateInstallation()
    #expect(host.log == ["quit", "failed"])
    #expect(!driver.supervisorQuit)
  }

  @Test func supervisorRefusingTheQuitCancelsTheInstall() {
    let host = FakeHost(stoppedUpdates)
    let inner = FakeInnerDriver()
    let driver = GatedUserDriver(inner: inner, host: host)
    var replies: [SPUUserUpdateChoice] = []
    driver.showReady { replies.append($0) }
    inner.readyReply?(.install)
    host.quitDone?(false)
    #expect(replies == [.skip])
    #expect(!driver.supervisorQuit)
  }

  /// An update found: its download starts only while allowed (no quit: the app goes on); while the show runs it
  /// waits («Recorda-m'ho més tard»); an update already installing quits the supervisor first, as «Instal·la i reinicia».
  @Test func theUpdateWindowsChoices() {
    let host = FakeHost(stoppedUpdates)
    let driver = GatedUserDriver(inner: FakeInnerDriver(), host: host)
    var replies: [SPUUserUpdateChoice] = []
    driver.gate(.install, quitsApp: false, refusal: .dismiss) { replies.append($0) }
    #expect(replies == [.install] && host.log.isEmpty)
    driver.gate(.skip, quitsApp: true, refusal: .dismiss) { replies.append($0) }
    driver.gate(.dismiss, quitsApp: true, refusal: .skip) { replies.append($0) }
    #expect(replies == [.install, .skip, .dismiss] && host.log.isEmpty, "skip and «later» pass as they are")
    driver.gate(.install, quitsApp: true, refusal: .dismiss) { replies.append($0) }
    #expect(host.log == ["quit"])
    host.quitDone?(true)
    #expect(replies.last == .install)

    host.updates = runningUpdates
    host.log = []
    driver.gate(.install, quitsApp: false, refusal: .dismiss) { replies.append($0) }
    #expect(replies.last == .dismiss)
    #expect(host.log == ["refused: \(runningWords)"])
    // No view at all: nothing installs.
    host.updates = nil
    driver.gate(.install, quitsApp: false, refusal: .dismiss) { replies.append($0) }
    #expect(replies.last == .dismiss)
  }
}

@MainActor
@Suite struct UpdateMenus {
  /// «Cerca actualitzacions…» in the menu-bar menu (after Configuració…) and in the app menu, first; dimmed while the
  /// show runs; never in «Show».
  @Test func checkForUpdatesItem() throws {
    for (name, enabled) in [("s02-ready", true), ("s06-round", false), ("s01b-preparing", false)] {
      let v = try load(name)
      let status = buildMenu(v.menu, target: nil, selector: nil)
      let item = try #require(status.items.first { $0.title == "Cerca actualitzacions…" }, "\(name)")
      #expect(item.isEnabled == enabled, "\(name)")
      #expect(item.keyEquivalent == "")
      #expect((item as? ActionMenuItem)?.appAction == .checkForUpdates)
      let titles = status.items.map { $0.isSeparatorItem ? "—" : $0.title }
      let at = try #require(titles.firstIndex(of: "Cerca actualitzacions…"))
      #expect(titles[at - 1] == "Configuració…")

      let sections = Controller.menuBarSections(v.menu)
      let app = sections.app.map { e -> String in
        if case .item(let t, _, _, _) = e { return t }
        return "—"
      }
      #expect(app == ["Cerca actualitzacions…", "—", "Configuració…", "—", v.running ? "Sortir de Quina Musical…" : "Sortir de Quina Musical"], "\(name)")
      #expect(!sections.show.contains { if case .item(_, _, _, .checkForUpdates) = $0 { return true }; return false })
    }
  }

  /// «Configuració…» (⌘,) opens the main window on its pane, in both menus; there is no other way to the settings.
  @Test func settingsOpenThePane() throws {
    for name in ["s02-ready", "s06-round"] {
      let v = try load(name)
      let item = try #require(buildMenu(v.menu, target: nil, selector: nil).items.first { $0.title == "Configuració…" } as? ActionMenuItem)
      #expect(item.keyEquivalent == "," && item.isEnabled && item.appAction == .pane(.configuracio), "\(name)")
      let controller = Controller()
      controller.offscreen = true
      controller.show(fixture: v)
      controller.perform(try #require(item.appAction))
      #expect(controller.store.pane == .configuracio)
      #expect(v.sidebar.last?.pane == .configuracio && v.appPanes.map(\.title) == ["Configuració"] && v.showPanes.count == 6)
      controller.main.window.orderOut(nil)
    }
  }

  /// With a new version found, «Cerca actualitzacions…» says so in both menus, dimmed as before while the show runs.
  @Test func theItemNamesTheNewVersion() throws {
    let new = FoundUpdate(version: "0.1.23", notes: nil)
    for (name, enabled) in [("s02-ready", true), ("s06-round", false)] {
      let v = try load(name)
      #expect(menuEntries(v.menu, words: v.updates.words, found: nil) == v.menu)
      let menu = menuEntries(v.menu, words: v.updates.words, found: new)
      #expect(menu.count == v.menu.count)
      #expect(menu.contains(.item(title: "Hi ha una versió nova: 0.1.23", enabled: enabled, key: nil, action: .checkForUpdates)), "\(name)")
      #expect(!menu.contains { if case .item("Cerca actualitzacions…", _, _, _) = $0 { return true }; return false })
      #expect(Controller.menuBarSections(menu).app.first == .item(title: "Hi ha una versió nova: 0.1.23", enabled: enabled, key: nil, action: .checkForUpdates))
    }
  }
}

func sparkleError(_ code: SUError, under: NSError? = nil) -> NSError {
  NSError(domain: SUSparkleErrorDomain, code: Int(code.rawValue), userInfo: under.map { [NSUnderlyingErrorKey: $0] } ?? [:])
}

/// The driver that opens no window, behind the gate as the app has it.
@MainActor
@Suite struct UpdatesInThePane {
  let model = UpdateModel(installed: "0.1.22")
  let new = FoundUpdate(version: "0.1.23", notes: "Novetats.")

  /// Sparkle's own check finds a version: it is marked and its check ends at once; nothing starts.
  @Test func foundByTheSchedule() {
    let pane = PaneUserDriver(model: model) { true }
    var marked = 0
    model.onFound = { marked += 1 }
    var replies: [SPUUserUpdateChoice] = []
    pane.found(new, installable: true) { replies.append($0) }
    pane.dismissUpdateInstallation()
    #expect(replies == [.dismiss])
    #expect(model.found == new && model.phase == .idle && model.checkedAt != nil)
    pane.found(new, installable: true) { replies.append($0) }
    #expect(marked == 1, "the menus change once")
  }

  /// «Baixa l'actualització» to «Instal·la i reinicia», and the supervisor's quit before the install.
  @Test func downloadToInstall() {
    let host = FakeHost(stoppedUpdates)
    let pane = PaneUserDriver(model: model) { true }
    let driver = GatedUserDriver(inner: pane, host: host)
    var replies: [SPUUserUpdateChoice] = []
    pane.wantsDownload = true
    driver.showUserInitiatedUpdateCheck {}
    #expect(model.phase == .checking && model.busy)
    pane.found(new, installable: true) { replies.append($0) }
    #expect(replies == [.install], "straight on to the download")
    driver.showDownloadInitiated {}
    driver.showDownloadDidReceiveExpectedContentLength(1000)
    driver.showDownloadDidReceiveData(ofLength: 250)
    driver.showDownloadDidReceiveData(ofLength: 250)
    #expect(model.phase == .downloading(done: 500, total: 1000))
    driver.showDownloadDidStartExtractingUpdate()
    driver.showExtractionReceivedProgress(0.5)
    #expect(model.phase == .extracting(0.5))
    driver.showReady { replies.append($0) }
    #expect(model.phase == .ready && host.log.isEmpty)
    pane.install()
    #expect(host.log == ["quit"] && replies == [.install] && model.phase == .installing)
    pane.install()
    #expect(host.log == ["quit"], "a second click does nothing")
    host.quitDone?(true)
    #expect(replies == [.install, .install])
    driver.showInstallingUpdate(withApplicationTerminated: false) {}
    #expect(model.phase == .installing)
  }

  @Test func cancelTheDownload() {
    let pane = PaneUserDriver(model: model) { true }
    model.answered(new)
    var cancelled = 0
    pane.showDownloadInitiated { cancelled += 1 }
    pane.cancel()
    pane.cancel()
    #expect(cancelled == 1)
    pane.dismissUpdateInstallation()
    #expect(model.phase == .idle && model.found == new, "the version is still offered")
  }

  /// The show starts with a download going on, or with an update ready: cancelled, never left to install by itself.
  @Test func standsDownWhenTheShowStarts() {
    let host = FakeHost(stoppedUpdates)
    let pane = PaneUserDriver(model: model) { host.updates?.allowed ?? false }
    let driver = GatedUserDriver(inner: pane, host: host)
    var cancelled = 0
    var replies: [SPUUserUpdateChoice] = []
    driver.showDownloadInitiated { cancelled += 1 }
    host.updates = runningUpdates
    pane.standDown()
    #expect(cancelled == 1)

    host.updates = stoppedUpdates
    driver.showReady { replies.append($0) }
    #expect(replies.isEmpty && model.phase == .ready)
    host.updates = runningUpdates
    pane.standDown()
    #expect(replies == [.skip])
    driver.dismissUpdateInstallation()
    #expect(model.phase == .idle)
    // It got ready once the show already ran (the archive was being read when it started).
    driver.showReady { replies.append($0) }
    #expect(replies == [.skip, .skip])
    #expect(host.log.isEmpty, "nothing quits, and no message during the show")
  }

  @Test func failures() {
    let pane = PaneUserDriver(model: model) { true }
    var acknowledged = 0
    let offline = NSError(domain: NSURLErrorDomain, code: NSURLErrorNotConnectedToInternet)
    pane.showUserInitiatedUpdateCheck {}
    pane.showUpdaterError(sparkleError(.appcastError, under: offline)) { acknowledged += 1 }
    pane.dismissUpdateInstallation()
    #expect(model.phase == .failed(UpdateFailure(step: .check, reason: .network)), "it stays on screen after Sparkle's dismiss")
    #expect(!model.busy, "and can be tried again")
    pane.showDownloadInitiated {}
    pane.showUpdaterError(sparkleError(.downloadError, under: offline)) { acknowledged += 1 }
    #expect(model.phase == .failed(UpdateFailure(step: .download, reason: .network)))
    pane.showDownloadDidStartExtractingUpdate()
    pane.showUpdaterError(sparkleError(.installationError, under: sparkleError(.unarchivingError, under: sparkleError(.validationError)))) { acknowledged += 1 }
    #expect(model.phase == .failed(UpdateFailure(step: .install, reason: .damaged)))
    // A check the gate refused: no failure, the section's note says why.
    pane.showUserInitiatedUpdateCheck {}
    do { try Updates.mayCheck(runningUpdates) } catch { pane.showUpdaterError(error) { acknowledged += 1 } }
    #expect(model.phase == .idle)
    #expect(acknowledged == 4, "Sparkle's session never waits")
    #expect(UpdateFailure.reason(sparkleError(.appcastParseError)) == .feed)
    #expect(UpdateFailure.reason(sparkleError(.runningTranslocated)) == .place)
    #expect(UpdateFailure.reason(sparkleError(.installationWriteNoPermissionError)) == .permission)
    #expect(UpdateFailure.reason(sparkleError(.relaunchError)) == .other)
  }

  @Test func nothingFound() {
    let pane = PaneUserDriver(model: model) { true }
    model.answered(new)
    var acknowledged = 0
    func none(_ reason: SPUNoUpdateFoundReason) -> NSError {
      NSError(domain: SUSparkleErrorDomain, code: Int(SUError.noUpdateError.rawValue), userInfo: [SPUNoUpdateFoundReasonKey: NSNumber(value: reason.rawValue)])
    }
    pane.showUpdateNotFoundWithError(none(.onLatestVersion)) { acknowledged += 1 }
    #expect(model.found == nil && model.phase == .idle)
    pane.showUpdateNotFoundWithError(none(.systemIsTooOld)) { acknowledged += 1 }
    #expect(model.phase == .failed(UpdateFailure(step: .check, reason: .macos)))
    #expect(acknowledged == 2)
  }

  @Test func releaseNotes() {
    #expect(PaneUserDriver.plain("Quina Musical 0.1.23 per a Mac (1a2b3c4d).\n", html: false) == "Quina Musical 0.1.23 per a Mac (1a2b3c4d).")
    #expect(PaneUserDriver.plain("<p>Més <b>ràpida</b></p>", html: true) == "Més ràpida")
    #expect(PaneUserDriver.plain(" \n", html: false) == nil)
  }

  /// A version found is still marked after the app opens again, until this app is that version (or a newer one).
  @Test func keptBetweenLaunches() throws {
    let name = "quina-update-tests-\(UUID().uuidString)"
    let defaults = try #require(UserDefaults(suiteName: name))
    defer { defaults.removePersistentDomain(forName: name) }
    let at = Date(timeIntervalSince1970: 1_797_000_000)
    UpdateModel(installed: "0.1.9", defaults: defaults).answered(FoundUpdate(version: "0.1.10", notes: "Novetats."), at: at)
    let again = UpdateModel(installed: "0.1.9", defaults: defaults)
    #expect(again.found == FoundUpdate(version: "0.1.10", notes: "Novetats.") && again.checkedAt == at)
    #expect(UpdateModel(installed: "0.1.10", defaults: defaults).found == nil)
    #expect(UpdateModel(installed: "0.2.0", defaults: defaults).found == nil)
    again.answered(nil, at: at)
    #expect(UpdateModel(installed: "0.1.9", defaults: defaults).found == nil)
  }
}

@MainActor
@Suite struct UpdateRows {
  func row(_ state: String) -> UpdateRow {
    let model = UpdateModel(installed: Snapshotter.installedVersion)
    #expect(Snapshotter.updateState(state, in: model), "\(state)")
    return updateRow(phase: model.phase, found: model.found, checkedAt: model.checkedAt, words: updateWords, cancel: "Cancel·la")
  }

  /// Each state's words and button, as index.json's images draw them.
  @Test func everyState() {
    func check(_ state: String, _ mark: UpdateRow.Mark, _ title: String, _ detail: String?, _ button: String?, _ step: UpdateStep?, progress: Double? = nil) {
      let r = row(state)
      #expect(r.mark == mark, "\(state)")
      #expect(r.title == title, "\(state)")
      #expect(r.detail == detail, "\(state)")
      #expect(r.button?.title == button && r.button?.step == step, "\(state)")
      if let progress { #expect(abs((r.progress ?? -1) - progress) < 0.001, "\(state)") } else { #expect(r.progress == nil, "\(state)") }
    }
    check("never", .none, "Encara no s'han cercat actualitzacions", nil, "Cerca actualitzacions", .check)
    check("upToDate", .ok, "Quina Musical està actualitzada", "Última comprovació: avui, 18:05", "Cerca actualitzacions", .check)
    check("checking", .busy, "S'estan cercant actualitzacions…", nil, "Cancel·la", .cancel)
    check("available", .update, "Hi ha una versió nova: 0.1.23", "Primer es baixa; després tries quan s'instal·la.", "Baixa l'actualització", .download)
    check("downloading", .update, "S'està baixant la versió 0.1.23…", "36,4 MB de 88,3 MB", "Cancel·la", .cancel, progress: 36.4 / 88.3)
    check("extracting", .update, "S'està preparant la versió 0.1.23…", nil, nil, nil, progress: 0.7)
    check("ready", .update, "La versió 0.1.23 està a punt per instal·lar", "Quina Musical es tanca i es torna a obrir amb la versió nova.", "Instal·la i reinicia", .install)
    check("installing", .busy, "S'està instal·lant la versió 0.1.23…", "Quina Musical es tanca i es torna a obrir amb la versió nova.", nil, nil)
    check("failedCheck", .warn, "No s'han pogut cercar actualitzacions", "Comprova la connexió a internet.", "Torna-ho a provar", .check)
    check("failedDownload", .warn, "No s'ha pogut baixar la versió 0.1.23", "Comprova la connexió a internet.", "Torna-ho a provar", .download)
    check("failedInstall", .warn, "No s'ha pogut instal·lar la versió 0.1.23", "El fitxer baixat no és correcte i no s'ha fet servir.", "Torna-ho a provar", .download)
  }

  /// A server that gives no length, or a wrong one.
  @Test func oddLengths() {
    func row(_ done: UInt64, _ total: UInt64?) -> UpdateRow {
      updateRow(phase: .downloading(done: done, total: total), found: FoundUpdate(version: "0.1.23"), checkedAt: nil, words: updateWords, cancel: "")
    }
    #expect(row(0, nil).detail == nil && row(0, nil).mark == .busy)
    #expect(row(5_000_000, nil).detail == "5 MB" && row(5_000_000, nil).progress == nil)
    #expect(row(2_000_000, 1_000_000).progress == 1 && row(2_000_000, 1_000_000).detail == "1 MB de 1 MB")
  }

  /// Every placeholder is filled: no brace ever shows, in any state index.json draws.
  @Test func everyStateInTheIndexIsDrawn() throws {
    let states = try indexEntries().compactMap { $0.open }.filter { $0.hasPrefix("updates:") }.map { String($0.dropFirst(8)) }
    #expect(Set(states).count == 11)
    for s in states {
      let r = row(s)
      for text in [r.title, r.detail ?? "", r.button?.title ?? ""] { #expect(!text.contains("{"), "\(s): \(text)") }
    }
  }
}
