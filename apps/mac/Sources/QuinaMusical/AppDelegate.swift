// The app's lifecycle: the app against its supervisor, or one of the Snapshot hook's runs.
import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  let options: LaunchOptions
  let controller: Controller
  private var live: LiveSnapshots?
  private var testSocket: TestSocket?

  init(options: LaunchOptions) {
    self.options = options
    controller = Controller(updates: UpdateModel(defaults: options.snapshot == nil && options.snapshotIndex == nil ? .standard : nil))
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    if options.snapshotIndex != nil || options.snapshot != nil {
      runSnapshots()
      return
    }
    guard let code = BundlePaths.code, FileManager.default.fileExists(atPath: code.appendingPathComponent("apps/mac/supervisor/main.ts").path),
          let node = BundlePaths.node, FileManager.default.isExecutableFile(atPath: node.path) else {
      controller.startWithout(.appIncomplete(Bundle.main.bundlePath))
      return
    }
    let home = options.home.map { URL(fileURLWithPath: $0, isDirectory: true) } ?? BundlePaths.defaultHome
    try? FileManager.default.createDirectory(at: home, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    // The socket is opened relative to the home when its full path is too long (SupervisorClient.socketPath).
    FileManager.default.changeCurrentDirectoryPath(home.path)
    if let dir = options.snapshotDir {
      let live = LiveSnapshots(dir: URL(fileURLWithPath: dir, isDirectory: true))
      self.live = live
      controller.onView = { [weak self] v in
        guard let self else { return }
        live.viewChanged(v, controller: self.controller)
      }
    }
    if options.testSocket {
      let socket = TestSocket(controller: controller)
      socket.start()
      testSocket = socket
    }
    let info = Bundle.main.infoDictionary
    let version = "\(info?["CFBundleShortVersionString"] as? String ?? "dev") (\(info?["QuinaCommit"] as? String ?? "?"))"
    if options.cloud != nil && !BundlePaths.isVerifyBuild { NSLog("quina: --cloud is for verify builds only: ignored") }
    let cloud = BundlePaths.isVerifyBuild ? options.cloud : nil
    let client = SupervisorClient(config: SupervisorConfig(node: node, code: code, home: home, port: options.port, cloud: cloud, appVersion: version))
    controller.start(client: client, askNotificationPermission: options.askNotificationPermission, openWindow: !options.hidden)
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    controller.shouldTerminate()
  }

  func applicationWillTerminate(_ notification: Notification) {
    controller.willTerminate()
  }

  /// Closing the window never quits (D350): the app stays in the menu bar.
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  /// Clicking the Dock icon (or opening the app again) shows the window.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if !flag { controller.showWindow() }
    return true
  }

  // MARK: Snapshot runs

  private func runSnapshots() {
    NSApp.setActivationPolicy(.accessory)
    drawWindowsAsActive()
    let jobs: [SnapshotJob]
    do {
      if let dir = options.snapshotIndex {
        guard let fixtures = BundlePaths.fixtures(code: BundlePaths.code) else { throw Snapshotter.OpenError.notFound("the app's code (Contents/Resources/app)") }
        jobs = try Snapshotter.indexJobs(fixtures: fixtures, dir: URL(fileURLWithPath: dir, isDirectory: true))
      } else {
        guard let name = options.fixture, let out = options.snapshot else { throw Snapshotter.OpenError.notFound("--fixture") }
        let file: URL
        if name.hasSuffix(".json") {
          file = URL(fileURLWithPath: name)
        } else if let fixtures = BundlePaths.fixtures(code: BundlePaths.code) {
          file = fixtures.appendingPathComponent("\(name).json")
        } else {
          throw Snapshotter.OpenError.notFound("the app's code (Contents/Resources/app); pass the fixture's .json path")
        }
        jobs = [SnapshotJob(fixture: file, pane: options.pane, open: options.open, look: options.appearance, out: URL(fileURLWithPath: out))]
      }
    } catch {
      FileHandle.standardError.write(Data("snapshot: \(error)\n".utf8))
      exit(2)
    }
    Task { @MainActor in
      let failed = await Snapshotter().run(jobs)
      print("snapshot: \(jobs.count - failed) of \(jobs.count) written")
      exit(failed == 0 ? 0 : 1)
    }
  }
}
