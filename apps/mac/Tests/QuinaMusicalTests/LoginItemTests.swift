// «Obre l'app en iniciar la sessió» (D374): only the person's build registers the login item, never a verify build.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

final class FakeLoginService: LoginService {
  var isEnabled = false
  var registered = 0
  var unregistered = 0
  func register() throws { registered += 1; isEnabled = true }
  func unregister() throws { unregistered += 1; isEnabled = false }
}

@Suite @MainActor struct LoginItems {
  @Test func onlyThePersonsBuildMayRegister() {
    #expect(LoginItem.allowed(bundleId: "org.barrakudesbegur.quina-musical", variant: "app"))
    #expect(!LoginItem.allowed(bundleId: "org.barrakudesbegur.quina-musical.verify", variant: "verify"))
    #expect(!LoginItem.allowed(bundleId: "org.barrakudesbegur.quina-musical", variant: "verify"))
    #expect(!LoginItem.allowed(bundleId: "org.barrakudesbegur.quina-musical.verify", variant: "app"))
    #expect(!LoginItem.allowed(bundleId: nil, variant: nil))
    // This test run is no person's build.
    #expect(!LoginItem().allowed)
  }

  @Test func aVerifyBuildNeverTouchesTheLoginItems() {
    let fake = FakeLoginService()
    let item = LoginItem(bundleId: "org.barrakudesbegur.quina-musical.verify", variant: "verify", service: fake)
    item.apply(true)
    item.apply(false)
    item.apply(true)
    #expect(fake.registered == 0 && fake.unregistered == 0)
  }

  @Test func thePersonsBuildFollowsTheSetting() {
    let fake = FakeLoginService()
    let item = LoginItem(bundleId: "org.barrakudesbegur.quina-musical", variant: "app", service: fake)
    item.apply(true)
    item.apply(true)
    #expect(fake.registered == 1)
    item.apply(false)
    #expect(fake.unregistered == 1 && !fake.isEnabled)
  }

  @Test func theSettingIsInEveryView() throws {
    for name in fixtureNames() {
      #expect(try load(name).settings.toggles.contains { $0.id == "openAtLogin" }, "\(name)")
    }
  }
}
