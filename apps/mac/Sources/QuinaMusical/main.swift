// Quina Musical, the Mac app (D350, D357, D360). Launch flags:
//   (none)                       the app: reattach to (or spawn) the supervisor; the window opens
//   --home <dir> --port <n>      the supervisor's home and relay port (verify runs: never the person's home); the
//                                home is also the data root (QUINA_ROOT: <home>/data)
//   --hidden                     start with the window closed (the login item)
//   --no-notification-request    don't ask for the notification permission (verify runs; the person grants it on
//                                the first real launch)
//   --snapshot-dir <dir>         the live Snapshot hook (Snapshot.swift)
//   --test-socket                the Snapshot hook's socket, <home>/app-test.sock (TestSocket.swift)
//   --cloud <origin>             verify builds only: where «Vincula amb el núvol» signs in (a local wrangler dev),
//                                passed to the supervisor; the person's app always signs in at the one cloud
//   --fixture <name|file.json> [--pane p] [--open what] [--appearance light|dark] --snapshot <file.png>
//   --snapshot-index <dir>       every mockup image's fixture, light and dark (Snapshot.swift)
import AppKit

struct LaunchOptions {
  var home: String?
  var port: Int?
  var hidden = false
  var askNotificationPermission = true
  var snapshotDir: String?
  var testSocket = false
  var cloud: String?
  var fixture: String?
  var pane: AppPane?
  var open: String?
  var appearance: Look = .light
  var snapshot: String?
  var snapshotIndex: String?

  init(_ args: [String]) {
    var i = 0
    func value() -> String? {
      i += 1
      return i < args.count ? args[i] : nil
    }
    while i < args.count {
      switch args[i] {
      case "--home": home = value()
      case "--port": port = value().flatMap(Int.init)
      case "--hidden": hidden = true
      case "--no-notification-request": askNotificationPermission = false
      case "--snapshot-dir": snapshotDir = value()
      case "--test-socket": testSocket = true
      case "--cloud": cloud = value()
      case "--fixture": fixture = value()
      case "--pane": pane = value().flatMap(AppPane.init(rawValue:))
      case "--open": open = value()
      case "--appearance": appearance = value().flatMap(Look.init(rawValue:)) ?? .light
      case "--snapshot": snapshot = value()
      case "--snapshot-index": snapshotIndex = value()
      default: break  // macOS adds its own (-NSDocumentRevisionsDebugMode, -psn_…)
      }
      i += 1
    }
  }
}

/// Where things are in the bundle (tools/build.ts lays it out, D381): the app carries everything it runs.
enum BundlePaths {
  /// The app's own copy of the checkout (Contents/Resources/app, tools/slice.ts): the supervisor, the show, the link,
  /// the pages, the manifests and the packages, in the repo's layout.
  static var code: URL? { Bundle.main.resourceURL?.appendingPathComponent("app", isDirectory: true) }
  /// The app's own Node (Contents/MacOS/node), beside the app's executable.
  static var node: URL? { Bundle.main.executableURL?.deletingLastPathComponent().appendingPathComponent("node") }
  /// The supervisor's home under Application Support: "Quina", or the verify variant's own (Info.plist QuinaHome).
  /// It is also the data root (QUINA_ROOT): its data/ holds the media, the outputs, the cloud link's folder.
  static var defaultHome: URL {
    let name = Bundle.main.object(forInfoDictionaryKey: "QuinaHome") as? String ?? "Quina"
    return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/\(name)", isDirectory: true)
  }
  static func fixtures(code: URL?) -> URL? { code?.appendingPathComponent("apps/mac/fixtures", isDirectory: true) }
  static var isLocalBuild: Bool { Bundle.main.object(forInfoDictionaryKey: "QuinaVariant") as? String == "dev" }
  static var isDevelopment: Bool { isLocalBuild || isVerifyBuild }

  /// The verify variant (Info.plist QuinaVariant, tools/bundle.ts): verify runs' own flags and test hooks.
  static var isVerifyBuild: Bool { Bundle.main.object(forInfoDictionaryKey: "QuinaVariant") as? String == "verify" }
}

MainActor.assumeIsolated {
  let delegate = AppDelegate(options: LaunchOptions(Array(CommandLine.arguments.dropFirst())))
  NSApplication.shared.delegate = delegate
  NSApplication.shared.run()
}
