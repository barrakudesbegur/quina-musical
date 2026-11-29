// Quina Musical, the Mac app (D350, D357, D360). Launch flags:
//   (none)                       the app: reattach to (or spawn) the supervisor; the window opens
//   --home <dir> --port <n>      the supervisor's home and relay port (verify runs: never the person's home)
//   --hidden                     start with the window closed (the login item)
//   --no-notification-request    don't ask for the notification permission (verify runs; the person grants it on
//                                the first real launch)
//   --snapshot-dir <dir>         the live Snapshot hook (Snapshot.swift)
//   --test-socket                the Snapshot hook's socket, <home>/app-test.sock (TestSocket.swift)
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

/// Where the bundle says things are (written by tools/build.ts).
enum BundlePaths {
  /// The checkout the app was built from (Contents/Resources/repo holds its path).
  static var repoFile: URL? { Bundle.main.url(forResource: "repo", withExtension: nil) }
  static var repo: URL? {
    guard let f = repoFile, let text = try? String(contentsOf: f, encoding: .utf8) else { return nil }
    let path = text.trimmingCharacters(in: .whitespacesAndNewlines)
    return path.isEmpty ? nil : URL(fileURLWithPath: path, isDirectory: true)
  }
  static var node: URL? { Bundle.main.resourceURL?.appendingPathComponent("node/bin/node") }
  /// The supervisor's home under Application Support: "Quina", or the verify variant's own (Info.plist QuinaHome).
  static var defaultHome: URL {
    let name = Bundle.main.object(forInfoDictionaryKey: "QuinaHome") as? String ?? "Quina"
    return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/\(name)", isDirectory: true)
  }
  static func fixtures(repo: URL?) -> URL? { repo?.appendingPathComponent("apps/mac/fixtures", isDirectory: true) }
}

MainActor.assumeIsolated {
  let delegate = AppDelegate(options: LaunchOptions(Array(CommandLine.arguments.dropFirst())))
  NSApplication.shared.delegate = delegate
  NSApplication.shared.run()
}
