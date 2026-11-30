// The supervisor's socket (plan §1.4, §1.5): connect to <home>/supervisor.sock; if nothing answers, spawn the
// supervisor with the bundled Node in its own session (setsid), so it outlives the app; reattach after an app
// relaunch; respawn a dead one at once, unless three spawns in a row failed (SpawnCount). Newline-delimited JSON both
// ways.
import Darwin
import Foundation

struct SupervisorConfig {
  /// The app's own Node (Contents/MacOS/node).
  var node: URL
  /// The app's own code (Contents/Resources/app): the supervisor runs from it.
  var code: URL
  /// The supervisor's home (its socket, settings, logs), and the data root (QUINA_ROOT, D379): <home>/data.
  var home: URL
  /// The relay's port, for verify runs (`--port`), or nil for the setting's.
  var port: Int?
  /// Where «Vincula amb el núvol» signs in, for verify builds (`--cloud`), or nil for the one cloud.
  var cloud: String?
  /// The app's version, for the supervisor's log.
  var appVersion: String
}

/// How many spawns of the supervisor failed in a row: one that exited before it answered, or within `stableAfter` of
/// answering. From `slowAfter` in a row the client spawns only every 5 s and says why. A supervisor that died soon
/// after it connected used to start the count again at every connect, so it was respawned at once, forever (each one
/// reattaching, starting the link and asking the cloud). Pure: the client says what happened and when.
struct SpawnCount {
  /// A supervisor still running this long after it answered was a working one: its exit starts the count again.
  static let stableAfter: TimeInterval = 30
  static let slowAfter = 3
  private(set) var failed = 0
  /// When each supervisor this app spawned first answered.
  private var answeredAt: [pid_t: Date] = [:]

  /// The supervisor `pid`, spawned by this app, answered (its socket connected) at `now`.
  mutating func answered(pid: pid_t, at now: Date) {
    if answeredAt[pid] == nil { answeredAt[pid] = now }
  }

  /// posix_spawn itself failed.
  mutating func spawnFailed() {
    failed += 1
  }

  /// The supervisor `pid`, spawned by this app, exited with `code` at `now`: true when it was one more failed spawn.
  mutating func exited(pid: pid_t, code: Int32, at now: Date) -> Bool {
    let answered = answeredAt.removeValue(forKey: pid)
    // 3: another supervisor already runs for this home (the lock): not a failure, the socket answers.
    if code == 3 { return false }
    if let answered, now.timeIntervalSince(answered) >= Self.stableAfter {
      failed = 0
      return false
    }
    failed += 1
    return true
  }

  /// Spawn only every 5 s, and say so.
  var slow: Bool { failed >= Self.slowAfter }
}

/// All its callbacks run on the main queue.
final class SupervisorClient: @unchecked Sendable {
  let config: SupervisorConfig
  var onConnect: () -> Void = {}
  var onDisconnect: () -> Void = {}
  var onMessage: (AppOutbound) -> Void = { _ in }
  /// The supervisor didn't start (three spawns in a row exited before it answered); nil once it answers.
  var onSpawnProblem: (OwnMessage?) -> Void = { _ in }
  /// The supervisor said goodbye for a quit and then closed its socket (the end of its shutdown): the client neither
  /// reconnects nor respawns it, until start() again.
  var onGone: () -> Void = {}

  private let queue = DispatchQueue(label: "quina.supervisor-client")
  private var fd: Int32 = -1
  private var reader: DispatchSourceRead?
  private var buffer = Data()
  private var stopped = false
  /// The supervisor's `bye` for a quit has come: its socket's close is the end, not a reason to respawn it.
  private var saidBye = false
  /// The supervisor this app spawned and hasn't seen exit, and when.
  private var spawnedPid: pid_t = 0
  private var spawnedAt = Date.distantPast
  private var spawns = SpawnCount()
  private var exitWatchers: [DispatchSourceProcess] = []
  private let decoder = JSONDecoder()
  private let encoder = JSONEncoder()

  /// The supervisor answers within this after a spawn (it checks the laptop's setup before serving).
  static let startupGrace: TimeInterval = 30
  static let retryEvery: TimeInterval = 0.2

  init(config: SupervisorConfig) {
    self.config = config
    encoder.outputFormatting = [.withoutEscapingSlashes]
  }

  func start() {
    queue.async {
      self.stopped = false
      self.saidBye = false
      self.attempt()
    }
  }

  /// Closes the socket for good (the app quits): the supervisor keeps running unless it was told to quit.
  func stop() {
    queue.sync {
      stopped = true
      closeSocket()
    }
  }

  func send(_ message: AppInbound) {
    guard var data = try? encoder.encode(message) else { return }
    data.append(0x0A)
    queue.async {
      guard self.fd >= 0 else { return }
      data.withUnsafeBytes { raw in
        var offset = 0
        while offset < raw.count {
          let n = Darwin.write(self.fd, raw.baseAddress! + offset, raw.count - offset)
          if n <= 0 {
            if n < 0 && errno == EINTR { continue }
            return
          }
          offset += n
        }
      }
    }
  }

  // MARK: Connecting

  /// The socket's path. A Unix socket path is limited to 103 bytes and a scratch home can be longer, so the app's
  /// working directory is the home (main.swift) and the path is relative, as appctl and the supervisor do.
  private var socketPath: String {
    let full = config.home.appendingPathComponent("supervisor.sock").path
    return full.utf8.count <= 103 ? full : "supervisor.sock"
  }

  private func attempt() {
    guard !stopped, fd < 0 else { return }
    if connectSocket() {
      // It counts as working only once it has run SpawnCount.stableAfter (its exit says).
      if spawnedPid > 0 { spawns.answered(pid: spawnedPid, at: Date()) }
      DispatchQueue.main.async { self.onSpawnProblem(nil); self.onConnect() }
      return
    }
    // Nothing answers: spawn one, unless the one just spawned is still starting.
    let starting = spawnedPid > 0 && Date().timeIntervalSince(spawnedAt) < Self.startupGrace
    if !starting {
      if spawns.slow {
        // Keep trying, but slower, and say so.
        if Date().timeIntervalSince(spawnedAt) >= 5 { spawn() }
      } else {
        spawn()
      }
    }
    queue.asyncAfter(deadline: .now() + Self.retryEvery) { self.attempt() }
  }

  private func connectSocket() -> Bool {
    let s = socket(AF_UNIX, SOCK_STREAM, 0)
    guard s >= 0 else { return false }
    var addr = sockaddr_un()
    addr.sun_family = sa_family_t(AF_UNIX)
    let path = socketPath
    withUnsafeMutableBytes(of: &addr.sun_path) { dst in
      let bytes = Array(path.utf8.prefix(dst.count - 1))
      dst.copyBytes(from: bytes)
      dst[bytes.count] = 0
    }
    let ok = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.connect(s, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    guard ok == 0 else { Darwin.close(s); return false }
    var on: Int32 = 1
    setsockopt(s, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    fd = s
    buffer.removeAll()
    let r = DispatchSource.makeReadSource(fileDescriptor: s, queue: queue)
    r.setEventHandler { [weak self] in self?.readAvailable() }
    reader = r
    r.resume()
    return true
  }

  private func readAvailable() {
    var chunk = [UInt8](repeating: 0, count: 65536)
    let n = Darwin.read(fd, &chunk, chunk.count)
    if n <= 0 {
      if n < 0 && (errno == EINTR || errno == EAGAIN) { return }
      lost()
      return
    }
    buffer.append(chunk, count: n)
    while let nl = buffer.firstIndex(of: 0x0A) {
      let line = buffer[buffer.startIndex..<nl]
      buffer.removeSubrange(buffer.startIndex...nl)
      guard !line.isEmpty else { continue }
      do {
        let message = try decoder.decode(AppOutbound.self, from: Data(line))
        if case .bye(let reason) = message, reason == "quit" { saidBye = true }
        DispatchQueue.main.async { self.onMessage(message) }
      } catch {
        NSLog("quina: a line from the supervisor didn't decode: \(error)")
      }
    }
  }

  private func closeSocket() {
    reader?.cancel()
    reader = nil
    if fd >= 0 { Darwin.close(fd) }
    fd = -1
  }

  /// The supervisor went away: reconnect, and respawn it if it's gone (unless it said goodbye for a quit).
  private func lost() {
    closeSocket()
    guard !stopped else { return }
    if saidBye {
      stopped = true
      DispatchQueue.main.async { self.onGone() }
      return
    }
    DispatchQueue.main.async { self.onDisconnect() }
    attempt()
  }

  // MARK: Spawning

  private func spawn() {
    let logs = config.home.appendingPathComponent("logs")
    try? FileManager.default.createDirectory(at: logs, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let log = logs.appendingPathComponent("supervisor.log").path
    let main = config.code.appendingPathComponent("apps/mac/supervisor/main.ts").path
    var args = [config.node.path, main, "--home", config.home.path]
    if let p = config.port { args += ["--port", String(p)] }
    if let c = config.cloud { args += ["--cloud", c] }

    var env = ProcessInfo.processInfo.environment
    // A Finder-launched app has no shell PATH: the bundled Node first, then the system's tools (caffeinate, …).
    env["PATH"] = "\(config.node.deletingLastPathComponent().path):/usr/bin:/bin:/usr/sbin:/sbin"
    // The data lives in the home, never in the app (D379): the supervisor and everything it starts read data/ there.
    env["QUINA_ROOT"] = config.home.path
    let envp = env.map { "\($0.key)=\($0.value)" }

    var attr: posix_spawnattr_t?
    posix_spawnattr_init(&attr)
    // Its own session: the supervisor outlives the app (a crash, a kill, a quit that leaves the show running).
    posix_spawnattr_setflags(&attr, Int16(POSIX_SPAWN_SETSID))
    var actions: posix_spawn_file_actions_t?
    posix_spawn_file_actions_init(&actions)
    posix_spawn_file_actions_addopen(&actions, 0, "/dev/null", O_RDONLY, 0)
    posix_spawn_file_actions_addopen(&actions, 1, log, O_WRONLY | O_CREAT | O_APPEND, 0o600)
    posix_spawn_file_actions_adddup2(&actions, 1, 2)
    posix_spawn_file_actions_addchdir_np(&actions, config.code.path)
    defer {
      posix_spawnattr_destroy(&attr)
      posix_spawn_file_actions_destroy(&actions)
    }

    var pid: pid_t = 0
    let cArgs = args.map { strdup($0) } + [nil]
    let cEnv = envp.map { strdup($0) } + [nil]
    defer { for p in cArgs + cEnv { free(p) } }
    let rc = posix_spawn(&pid, config.node.path, &actions, &attr, cArgs, cEnv)
    spawnedAt = Date()
    guard rc == 0 else {
      spawns.spawnFailed()
      report(.nodeFailed("posix_spawn: \(String(cString: strerror(rc)))"))
      return
    }
    spawnedPid = pid
    NSLog("quina: spawned the supervisor (pid \(pid))")
    // Reap it when it exits (it is this app's child until then) and count a spawn that never answered, or that died
    // within SpawnCount.stableAfter of answering.
    let watcher = DispatchSource.makeProcessSource(identifier: pid, eventMask: .exit, queue: queue)
    watcher.setEventHandler { [weak self, weak watcher] in
      guard let self else { return }
      var status: Int32 = 0
      waitpid(pid, &status, WNOHANG)
      watcher?.cancel()
      self.exitWatchers.removeAll { $0 === watcher }
      if self.spawnedPid == pid { self.spawnedPid = 0 }
      let code = (status >> 8) & 0xff
      if self.spawns.exited(pid: pid, code: code, at: Date()), self.spawns.slow {
        self.report(.supervisorExited(code: code, logPath: log, logTail: Self.tail(of: log)))
      }
    }
    exitWatchers.append(watcher)
    watcher.resume()
  }

  private func report(_ problem: OwnMessage) {
    NSLog("quina: the supervisor didn't start: \(problem.detail)")
    DispatchQueue.main.async { self.onSpawnProblem(problem) }
  }

  /// The last few KB of the supervisor's log (where Node writes why it exited).
  private static func tail(of path: String) -> String {
    guard let handle = FileHandle(forReadingAtPath: path) else { return "" }
    defer { try? handle.close() }
    let size = (try? handle.seekToEnd()) ?? 0
    try? handle.seek(toOffset: size > 8192 ? size - 8192 : 0)
    return String(decoding: handle.readDataToEndOfFile(), as: UTF8.self)
  }
}
