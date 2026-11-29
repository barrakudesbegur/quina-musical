// «Obre l'app en iniciar la sessió» (D374): the app registers itself as a login item (SMAppService.mainApp) when the
// setting is on, and takes itself off when it's off; only in the person's build, never in a verify build (its own
// bundle id and `QuinaVariant` verify, tools/bundle.ts), so an agent's run never adds a login item to this Mac.
import Foundation
import ServiceManagement

/// What the login item needs of SMAppService (a fake in the tests).
protocol LoginService {
  var isEnabled: Bool { get }
  func register() throws
  func unregister() throws
}

struct MainAppService: LoginService {
  var isEnabled: Bool { SMAppService.mainApp.status == .enabled }
  func register() throws { try SMAppService.mainApp.register() }
  func unregister() throws { try SMAppService.mainApp.unregister() }
}

@MainActor
final class LoginItem {
  /// The person's app (tools/bundle.ts VARIANTS.app).
  nonisolated static let personBundleId = "org.barrakudesbegur.quina-musical"

  /// Only the person's build may register: its bundle id and its Info.plist's QuinaVariant "app". A verify build, a
  /// `swift run` or the tests (no such bundle) never do.
  nonisolated static func allowed(bundleId: String?, variant: String?) -> Bool {
    bundleId == personBundleId && variant == "app"
  }

  let allowed: Bool
  private let service: LoginService
  /// The setting last applied, so each view doesn't ask SMAppService again.
  private var applied: Bool?

  init(bundleId: String? = Bundle.main.bundleIdentifier,
       variant: String? = Bundle.main.object(forInfoDictionaryKey: "QuinaVariant") as? String,
       service: LoginService = MainAppService()) {
    allowed = Self.allowed(bundleId: bundleId, variant: variant)
    self.service = service
  }

  /// The setting from the view (Settings › «Obre l'app en iniciar la sessió»).
  func apply(_ on: Bool) {
    guard allowed, applied != on else { return }
    applied = on
    do {
      if on && !service.isEnabled { try service.register() }
      if !on && service.isEnabled { try service.unregister() }
    } catch {
      NSLog("quina: the login item didn't \(on ? "register" : "unregister"): \(error)")
    }
  }
}
