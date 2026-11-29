// Sparkle's gate (Updates.swift, D379): no check and no install while the show runs; an install quits the supervisor
// first and replies `.install` only after its goodbye; «Cerca actualitzacions…» in the app menu and the menu-bar menu.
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

/// Sparkle's standard driver stand-in: it keeps the replies so the test can play the person's clicks.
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

let stoppedUpdates = AppUpdates(allowed: true, refused: "")
let runningWords = "Ara no es pot actualitzar Quina Musical: el show està engegat. Atura'l i torna a cercar actualitzacions."
let runningUpdates = AppUpdates(allowed: false, refused: runningWords)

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
      #expect(error.localizedDescription == runningWords, "Sparkle shows the view's words for a check asked for")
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
}
