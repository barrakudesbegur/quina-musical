// The Comandament pane: no «Connectar» (D325), and macOS's Input Monitoring alert when the view asks for it.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

/// Swift's own test fixtures (apps/mac/Tests/fixtures): views the supervisor doesn't make yet.
let swiftFixturesDir = fixturesDir.deletingLastPathComponent().appendingPathComponent("Tests/fixtures", isDirectory: true)

@Suite struct ComandamentPane {
  /// D325: the app reads the remote itself; no fixture offers «Connectar» anywhere in the pane.
  @Test func noConnectButton() throws {
    for name in fixtureNames() {
      let c = try load(name).comandament
      #expect(!c.buttons.contains { $0.title.localizedCaseInsensitiveContains("connect") }, "\(name)")
      let text = String(decoding: try JSONEncoder().encode(c), as: UTF8.self)
      #expect(!text.contains("Connectar"), "\(name)")
    }
  }

  /// The Input Monitoring alert, from the view (M7 adds the supervisor's side): it decodes, opens System Settings, and
  /// today's fixtures don't ask for it.
  @Test func permissionAlertFromTheView() throws {
    let data = try Data(contentsOf: swiftFixturesDir.appendingPathComponent("comandament-permission.json"))
    let v = try JSONDecoder().decode(AppFixture.self, from: data).view
    let ask = try #require(v.comandament.permission)
    #expect(ask.alert.confirm == "Obre la configuració")
    #expect(ask.alert.cancel == "Ara no")
    guard case .url(let url) = ask.confirm else { Issue.record("confirm isn't a url"); return }
    #expect(url.hasPrefix("x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent"))
    for name in fixtureNames() { #expect(try load(name).comandament.permission == nil, "\(name)") }
  }
}
