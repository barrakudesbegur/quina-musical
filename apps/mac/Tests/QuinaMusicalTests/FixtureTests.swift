// The contract from Swift's side: every fixture the supervisor's tests write (apps/mac/fixtures, one AppView per
// mockup state) decodes, loses nothing, and its menu-bar menu builds with the view's titles, keys and enabled flags.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

let fixturesDir = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  .appendingPathComponent("fixtures", isDirectory: true)

func fixtureNames() -> [String] {
  let files = (try? FileManager.default.contentsOfDirectory(atPath: fixturesDir.path)) ?? []
  return files.filter { $0.hasSuffix(".json") && $0 != "index.json" }.map { String($0.dropLast(5)) }.sorted()
}

func load(_ name: String) throws -> AppView {
  try JSONDecoder().decode(AppFixture.self, from: Data(contentsOf: fixturesDir.appendingPathComponent("\(name).json"))).view
}

/// A JSON value without its null fields (Swift's encoder leaves optional nils out; the supervisor writes them).
func withoutNulls(_ v: JSONValue) -> JSONValue {
  switch v {
  case .object(let o): return .object(o.compactMapValues { $0 == .null ? nil : withoutNulls($0) })
  case .array(let a): return .array(a.map(withoutNulls))
  default: return v
  }
}

struct IndexEntry: Decodable { var image: String; var fixture: String; var pane: AppPane?; var open: String? }
func indexEntries() throws -> [IndexEntry] {
  struct Index: Decodable { var mockups: [IndexEntry] }
  return try JSONDecoder().decode(Index.self, from: Data(contentsOf: fixturesDir.appendingPathComponent("index.json"))).mockups
}

@Suite struct Fixtures {
  @Test func thereAreFixtures() {
    #expect(fixtureNames().count >= 40)
  }

  @Test(arguments: fixtureNames())
  func decodesWithNothingLost(name: String) throws {
    let data = try Data(contentsOf: fixturesDir.appendingPathComponent("\(name).json"))
    let fixture = try JSONDecoder().decode(AppFixture.self, from: data)
    #expect(fixture.name == name)
    #expect(fixture.v == appProtocolVersion)
    // Every field the supervisor wrote comes back when Swift writes the view again.
    let original = try JSONDecoder().decode(JSONValue.self, from: data)["view"]!
    let again = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(fixture.view))
    #expect(withoutNulls(again) == withoutNulls(original))
  }

  @Test func indexNamesRealFixtures() throws {
    let names = Set(fixtureNames())
    for e in try indexEntries() { #expect(names.contains(e.fixture), "\(e.image) → \(e.fixture)") }
  }

  /// Every button index.json opens an alert or sheet from exists, and the alerts carry their confirmation.
  @Test func indexPathsResolve() throws {
    for e in try indexEntries() {
      guard let open = e.open else { continue }
      let v = try load(e.fixture)
      if open == "alert:menu.quit" {
        guard case .cmd(_, let confirm) = try Snapshotter.quitAction(v) else { Issue.record("quit isn't a command"); continue }
        #expect(confirm != nil, "\(e.image)")
      } else if open.hasPrefix("alert:so.output[") {
        let title = String(open.dropFirst(16).dropLast())
        let option = v.so.output.options.first { $0.title.hasPrefix(title) }
        guard case .cmd(_, let confirm)? = option?.action else { Issue.record("\(e.image): no option \(title)"); continue }
        #expect(confirm != nil, "\(e.image)")
      } else if open.hasPrefix("alert:") {
        let b = try Snapshotter.button(at: String(open.dropFirst(6)), in: v)
        // «Desvincula aquest portàtil…» asks first too, though its confirm is Swift's (the Keychain), not a command.
        if case .forgetCloudKey = b.action { continue }
        guard case .cmd(_, let confirm) = b.action else { Issue.record("\(e.image): not a command"); continue }
        #expect(confirm != nil, "\(e.image)")
      } else if open.hasPrefix("sheet:"), !["sheet:start", "sheet:addProjector"].contains(open), !open.hasPrefix("sheet:calibrate:") {
        let b = try Snapshotter.button(at: String(open.dropFirst(6)), in: v)
        guard case .sheet = b.action else { Issue.record("\(e.image): not a sheet"); continue }
      } else if open == "sheet:start" {
        #expect(v.sheets.start != nil, "\(e.image)")
      } else if open == "prompt" {
        #expect(v.prompt != nil, "\(e.image)")
      } else if open == Snapshotter.signInAgainAlert {
        #expect(v.estat.signInAgain != nil, "\(e.image)")
      }
    }
  }
}

@Suite @MainActor struct StatusMenu {
  /// The menu fixtures (index.json's `open: menu`) build into an NSMenu item for item.
  @Test func menusMatchTheirViews() throws {
    let menus = try indexEntries().filter { $0.open == "menu" }
    #expect(menus.count == 8)
    for e in menus {
      let v = try load(e.fixture)
      let menu = buildMenu(v.menu, target: nil, selector: nil)
      #expect(menu.items.count == v.menu.count, "\(e.image)")
      #expect(!menu.autoenablesItems)
      for (item, entry) in zip(menu.items, v.menu) {
        switch entry {
        case .header(let title):
          #expect(item.isSectionHeader && item.title == title, "\(e.image)")
        case .separator:
          #expect(item.isSeparatorItem, "\(e.image)")
        case .item(let title, let enabled, let key, let action):
          #expect(item.title == title, "\(e.image)")
          #expect(item.isEnabled == enabled, "\(e.image): \(title)")
          #expect(item.keyEquivalent == (key ?? ""), "\(e.image): \(title)")
          #expect((item as? ActionMenuItem)?.appAction == action, "\(e.image): \(title)")
        }
      }
    }
  }

  /// The mockups' menus (m01–m08): what is dimmed in each.
  @Test func dimmedAsTheMockups() throws {
    func enabled(_ fixture: String) throws -> [String: Bool] {
      let menu = buildMenu(try load(fixture).menu, target: nil, selector: nil)
      return Dictionary(menu.items.filter { !$0.isSeparatorItem && !$0.isSectionHeader }.map { ($0.title, $0.isEnabled) }, uniquingKeysWith: { a, _ in a })
    }
    let notSetUp = try enabled("s01a-not-set-up")
    #expect(notSetUp["Comprova-ho tot"] == false)
    #expect(notSetUp["Engegar el show"] == false)
    #expect(notSetUp["Obre Quina Musical"] == true)
    let ready = try enabled("s02-ready")
    #expect(ready["Engegar el show"] == true)
    #expect(ready["Obre la consola en aquest portàtil"] == false)
    let starting = try enabled("s03-starting")
    #expect(starting["Engegar el show"] == false)
    let round = try enabled("s06-round")
    #expect(round["Aturar el show…"] == true)
    #expect(round["Sortir de Quina Musical…"] == true)
    #expect(round["Obre les pantalles locals"] == true)
    let stopping = try enabled("s10a-stopping")
    #expect(stopping["Aturar el show…"] == false)
  }

  @Test func iconIsATemplate() throws {
    for badge in [AppView.Icon.Badge.none, .busy, .ok, .warn, .fail] {
      #expect(menuBarIcon(badge).isTemplate)
    }
    #expect(try load("s02t-ready-test-mode").icon.title == "Proves")
  }

  /// D623: the player's badge, the disco ball (DiscoBall.swift from badge.svg), as tall as the bar's icons with its
  /// hanger, at the leading edge; a level's badge at the trailing edge, over a ring cut out of the ball.
  @Test @MainActor func iconIsTheDiscoBall() throws {
    let box = DiscoBall.artBox
    #expect(abs(box.width / box.height - 0.866) < 0.02, "\(box)")
    #expect(box.minY == 0, "the hanger runs up to the top edge")
    /// Opaque pixels at 2×: left of 17 pt (the ball), right of 18 pt (only a badge), and the gaps across one row of the
    /// ball's lower half.
    func ink(_ badge: AppView.Icon.Badge) throws -> (ball: Int, beyond: Int, gaps: Int) {
      let rep = try #require(NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 44, pixelsHigh: 36, bitsPerSample: 8, samplesPerPixel: 4,
                                              hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0))
      rep.size = NSSize(width: 22, height: 18)
      NSGraphicsContext.saveGraphicsState()
      NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
      menuBarIcon(badge).draw(in: NSRect(x: 0, y: 0, width: 22, height: 18))
      NSGraphicsContext.restoreGraphicsState()
      var ball = 0, beyond = 0
      for y in 0..<36 { for x in 0..<44 where (rep.colorAt(x: x, y: y)?.alphaComponent ?? 0) > 0.5 { if x < 34 { ball += 1 } else if x >= 36 { beyond += 1 } } }
      // Across the ball's middle, the grid cuts it: ink and gaps alternate.
      var gaps = 0, was = false
      for x in 0..<34 {
        let on = (rep.colorAt(x: x, y: 22)?.alphaComponent ?? 0) > 0.5
        if was && !on { gaps += 1 }
        was = on
      }
      return (ball, beyond, gaps)
    }
    let plain = try ink(.none)
    #expect(plain.ball > 300 && plain.beyond == 0, "\(plain)")
    #expect(plain.gaps >= 2, "the grid's lines cut the ball: \(plain)")
    let fail = try ink(.fail)
    #expect(fail.beyond > 20, "\(fail)")
  }
}

@Suite struct Commands {
  /// app.ts `editCommand`, ported: the same answers.
  @Test func editCommandAsTypeScript() throws {
    let name = AppEdit(edit: "screenName", screen: 2)
    #expect(editCommand(name, "  Projector 2 ") == AppCommand(["cmd": .string("screen"), "op": .string("rename"), "screen": .number(2), "name": .string("Projector 2")]))
    #expect(editCommand(name, "   ") == nil)
    let lag = AppEdit(edit: "screenLag", screen: 1)
    #expect(editCommand(lag, "48") == AppCommand(["cmd": .string("screen"), "op": .string("delay"), "screen": .number(1), "lagMs": .number(48)]))
    #expect(editCommand(lag, "-5")?.json["lagMs"] == .number(-5))
    #expect(editCommand(lag, "4.5") == nil)
    #expect(editCommand(lag, "abc") == nil)
    let distance = AppEdit(edit: "screenDistance", screen: 1)
    #expect(editCommand(distance, " 12 ")?.json["distanceM"] == .number(12))
    #expect(editCommand(AppEdit(edit: "calibrateDistance", screen: 1), "12") == nil)
  }

  @Test func calibrateStartTakesTheTypedDistance() {
    let start = AppCommand(["cmd": .string("calibrate"), "op": .string("start"), "screen": .number(1), "filmDistanceM": .number(12)])
    #expect(start.withFilmDistance(20).json["filmDistanceM"] == .number(20))
    #expect(start.withFilmDistance(nil) == start)
    let nudge = AppCommand(["cmd": .string("calibrate"), "op": .string("nudge"), "deltaMs": .number(5)])
    #expect(nudge.withFilmDistance(20) == nudge)
  }

  /// What goes on the wire, as app.ts's readAppInbound reads it.
  @Test func linesOnTheWire() throws {
    func json(_ m: AppInbound) throws -> JSONValue { try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(m)) }
    let hello = try json(.hello(app: "1.0 (abc)", windowOpen: true))
    #expect(hello == .object(["type": .string("hello"), "v": .number(1), "app": .string("1.0 (abc)"), "windowOpen": .bool(true)]))
    let reconnect = try json(.hello(app: "1.0", windowOpen: false, consoleOpen: false))
    #expect(reconnect == .object(["type": .string("hello"), "v": .number(1), "app": .string("1.0"), "windowOpen": .bool(false), "consoleOpen": .bool(false)]))
    let cmd = try json(.cmd(id: "7", cmd: .start(game: "new")))
    #expect(cmd == .object(["type": .string("cmd"), "id": .string("7"), "cmd": .object(["cmd": .string("start"), "game": .string("new"), "takeOver": .bool(false)])]))
    #expect(try json(.mediaKey("next")) == .object(["type": .string("mediaKey"), "key": .string("next")]))
    let key = AppCloudKey(id: "k.access", secret: "s", cloud: "https://quina.barrakudesbegur.org", by: "a@b.org")
    #expect(try json(.cloudKey(key)) == .object(["type": .string("cloudKey"), "key": .object([
      "id": .string("k.access"), "secret": .string("s"), "cloud": .string("https://quina.barrakudesbegur.org"), "by": .string("a@b.org"),
    ])]))
    #expect(try json(.cloudKey(nil)) == .object(["type": .string("cloudKey"), "key": .null]), "no key is an explicit null")
    #expect(try json(.setSettingProbe()) == .object(["type": .string("cmd"), "id": .string("1"), "cmd": .object(["cmd": .string("setSetting"), "key": .string("testMode"), "value": .bool(true)])]))
  }

  /// Comprovacions › «Preparació» (F1): the eight checks from the view, and a checkbox's flip as the supervisor reads it.
  @Test func checklistTick() throws {
    let c = try load("s05-doors").comprovacions.checklist
    #expect(c.title == "Preparació")
    #expect(c.items.map(\.id) == ["hotspot", "charger", "backupPhone", "autolock", "reach", "address", "resumeCode", "tabletClicks"])
    #expect(c.items.filter(\.done).map(\.id) == ["hotspot", "charger", "autolock", "reach"])
    #expect(try load("s10a-stopping").comprovacions.checklist.items.allSatisfy { !$0.enabled }, "not while the show stops")
    let line = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(AppInbound.cmd(id: "2", cmd: .checklist("resumeCode", done: true))))
    #expect(line == .object(["type": .string("cmd"), "id": .string("2"), "cmd": .object([
      "cmd": .string("checklist"), "item": .string("resumeCode"), "done": .bool(true),
    ])]))
  }

  /// A command from the view goes back exactly as it came (integers stay integers).
  @Test func commandsPassThrough() throws {
    let v = try load("s05-doors")
    guard case .cmd(let identify, _) = v.pantalles.screens[0].identify.action else { Issue.record("identify"); return }
    let text = String(decoding: try JSONEncoder().encode(identify), as: UTF8.self)
    #expect(text.contains("\"screen\":1"))
    #expect(!text.contains("1.0"))
  }

  @Test func outboundMessages() throws {
    let ack = try JSONDecoder().decode(AppOutbound.self, from: Data(#"{"type":"ack","id":"3","ok":false,"message":"Ara no."}"#.utf8))
    guard case .ack("3", false, "Ara no.") = ack else { Issue.record("ack"); return }
    let bye = try JSONDecoder().decode(AppOutbound.self, from: Data(#"{"type":"bye","reason":"quit"}"#.utf8))
    guard case .bye("quit") = bye else { Issue.record("bye"); return }
    let other = try JSONDecoder().decode(AppOutbound.self, from: Data(#"{"type":"later"}"#.utf8))
    guard case .unknown("later") = other else { Issue.record("unknown"); return }
  }
}

extension AppInbound {
  static func setSettingProbe() -> AppInbound { .cmd(id: "1", cmd: .setSetting("testMode", true)) }
}
