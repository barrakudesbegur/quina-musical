// The Snapshot hook's socket (`--test-socket`, verify runs only): `<home>/app-test.sock`, one JSON object per line,
// one JSON answer per line. It lets an agent see and drive the real app while its window stays wherever it is (often
// another Space, out of Accessibility's reach) and without taking the person's focus or Screen Recording:
//   {"do":"state"}                                   the pane, sheet, alert, window, the view's code
//   {"do":"snapshot","path":"/x.png"}                the window drawn to a PNG (Snapshot.swift)
//   {"do":"press","path":"toolbar.primary"}         a button of the view, as a click (paths as index.json's)
//   {"do":"menu","title":"Aturar el show…"}         a menu-bar menu item, by its title
//   {"do":"pane","pane":"so"}  {"do":"window","open":true|false}   with "offscreen":true, from then on the window opens
//                                                     on no screen and never takes the person's focus (start --hidden)
//   {"do":"alert","button":"confirm"|"cancel"}      clicks the open alert's button
//   {"do":"key","key":"return"|"escape"}             the sheet's default or cancel button, as the keyboard does
//   {"do":"quit"}                                    as ⌘Q
//   {"do":"cloudKey","id":…,"secret":…,"cloud":…,"by":…}   verify builds only: a scratch key as the sign-in would give
//                                                     it (into the verify build's own Keychain item, then to the
//                                                     supervisor), to link the app to a local wrangler dev
// Sparkle (Updates.swift, D379):
//   {"do":"updates"}                                  the gate (the view's), Sparkle's state, the last check refused, and
//                                                     Configuració's row: its title, detail, progress and button
//   {"do":"update","step":"check"|"download"|"install"|"cancel"}   the row's button, even dimmed (so the gate's own
//                                                     refusal shows)
//   {"do":"checkInBackground"}                        Sparkle's own check, as its 6 h timer does it (a verify build's
//                                                     timer is off)
//   {"do":"windows"}                                  every visible window: its title and class (never one of Sparkle's)
// The WKWebView windows (WebWindows.swift):
//   {"do":"web"}                                      each one: id, kind, url, loaded, visible, frame, its web process, crashes
//   {"do":"webSnapshot","id":"screen-1","path":"/x.png"}   the page as WebKit draws it (takeSnapshot)
//   {"do":"webEval","id":"screen-1","js":"<expression>"}   the expression's value, as JSON text
//   {"do":"webFrame","id":"screen-1","frame":[x,y,w,h]}    moves and sizes it (a verify run keeps a projector screen
//                                                     small, in a corner, so it never covers the person's screen:
//                                                     a verify build keeps it there)
//   {"do":"webClose","id":"console"}                 as the window's close button
import AppKit
import Darwin

@MainActor
final class TestSocket {
  private let controller: Controller
  private var listener: Int32 = -1
  private var sources: [DispatchSourceRead] = []

  init(controller: Controller) { self.controller = controller }

  /// Listens on `app-test.sock` in the working directory (the home, main.swift).
  func start() {
    let path = "app-test.sock"
    unlink(path)
    let s = socket(AF_UNIX, SOCK_STREAM, 0)
    guard s >= 0 else { return }
    var addr = sockaddr_un()
    addr.sun_family = sa_family_t(AF_UNIX)
    withUnsafeMutableBytes(of: &addr.sun_path) { dst in
      let bytes = Array(path.utf8)
      dst.copyBytes(from: bytes)
      dst[bytes.count] = 0
    }
    let bound = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(s, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    guard bound == 0, listen(s, 4) == 0 else { close(s); return }
    chmod(path, 0o600)
    listener = s
    let accept = DispatchSource.makeReadSource(fileDescriptor: s, queue: .main)
    accept.setEventHandler { [weak self] in
      MainActor.assumeIsolated { self?.acceptOne() }
    }
    accept.resume()
    sources.append(accept)
  }

  private func acceptOne() {
    let c = Darwin.accept(listener, nil, nil)
    guard c >= 0 else { return }
    var on: Int32 = 1
    setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    var buffer = Data()
    let source = DispatchSource.makeReadSource(fileDescriptor: c, queue: .main)
    source.setEventHandler { [weak self, weak source] in
      MainActor.assumeIsolated {
        var chunk = [UInt8](repeating: 0, count: 8192)
        let n = read(c, &chunk, chunk.count)
        if n <= 0 {
          source?.cancel()
          close(c)
          return
        }
        buffer.append(chunk, count: n)
        while let nl = buffer.firstIndex(of: 0x0A) {
          let line = Data(buffer[buffer.startIndex..<nl])
          buffer.removeSubrange(buffer.startIndex...nl)
          let send: ([String: Any]) -> Void = { answer in
            if var out = try? JSONSerialization.data(withJSONObject: answer, options: [.sortedKeys]) {
              out.append(0x0A)
              _ = out.withUnsafeBytes { write(c, $0.baseAddress, $0.count) }
            }
          }
          if let self { self.handle(line, reply: send) } else { send(["ok": false]) }
        }
      }
    }
    source.resume()
    sources.append(source)
  }

  private func handle(_ line: Data, reply: @escaping ([String: Any]) -> Void) {
    guard let m = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any], let verb = m["do"] as? String else {
      reply(["ok": false, "error": "not a request"])
      return
    }
    if verb.hasPrefix("web") { web(verb, m, reply: reply) } else { reply(handle(verb, m)) }
  }

  private func web(_ verb: String, _ m: [String: Any], reply: @escaping ([String: Any]) -> Void) {
    let all = controller.webWindows?.windows ?? [:]
    if verb == "web" {
      reply(["ok": true, "windows": all.values.sorted { $0.spec.id < $1.spec.id }.map { w -> [String: Any] in
        let f = w.window.frame
        return ["id": w.spec.id, "kind": w.spec.kind, "url": w.webView.url?.absoluteString ?? NSNull(), "loaded": w.loaded,
                "visible": w.window.isVisible, "frame": [f.minX, f.minY, f.width, f.height], "webProcess": w.webProcessId ?? NSNull(),
                "crashes": w.crashes, "screen": (w.window.screen?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber) ?? NSNull()]
      }])
      return
    }
    guard let id = m["id"] as? String, let w = all[id] else { reply(["ok": false, "error": "no web window \(m["id"] ?? "")"]); return }
    switch verb {
    case "webSnapshot":
      guard let path = m["path"] as? String else { reply(["ok": false, "error": "path"]); return }
      w.snapshot(to: URL(fileURLWithPath: path)) { error in reply(error.map { ["ok": false, "error": $0] } ?? ["ok": true]) }
    case "webEval":
      guard let js = m["js"] as? String else { reply(["ok": false, "error": "js"]); return }
      w.webView.evaluateJavaScript("JSON.stringify(\(js))") { value, error in
        MainActor.assumeIsolated {
          if let error { reply(["ok": false, "error": "\(error)"]) } else { reply(["ok": true, "json": value ?? NSNull()]) }
        }
      }
    case "webClose":
      w.window.performClose(nil)
      reply(["ok": true])
    case "webFrame":
      guard let f = m["frame"] as? [Double], f.count == 4 else { reply(["ok": false, "error": "frame [x,y,w,h]"]); return }
      let frame = NSRect(x: f[0], y: f[1], width: f[2], height: f[3])
      if w.spec.fullScreen && BundlePaths.isVerifyBuild { w.heldFrame = frame } else { w.window.setFrame(frame, display: true) }
      reply(["ok": true])
    default:
      reply(["ok": false, "error": "unknown \(verb)"])
    }
  }

  private func handle(_ verb: String, _ m: [String: Any]) -> [String: Any] {
    let c = controller
    switch verb {
    case "state":
      var answer: [String: Any] = ["ok": true, "pane": c.store.pane.rawValue, "windowOpen": c.main.isOpen]
      answer["code"] = c.store.view?.code ?? NSNull()
      answer["state"] = c.store.view?.state ?? NSNull()
      answer["sheet"] = c.store.sheet.map { String(describing: $0) } ?? NSNull()
      answer["alert"] = c.alerts.current?.messageText ?? NSNull()
      answer["own"] = c.store.ownMessage?.title ?? NSNull()
      return answer
    case "snapshot":
      guard let path = m["path"] as? String else { return ["ok": false, "error": "path"] }
      guard let image = Snapshotter.image(of: c.main.window, toolbar: c.store.view?.toolbar.primary) else { return ["ok": false, "error": "no image"] }
      do { try Snapshotter.writePNG(image, to: URL(fileURLWithPath: path)) } catch { return ["ok": false, "error": "\(error)"] }
      return ["ok": true]
    case "press":
      guard let path = m["path"] as? String, let v = c.store.view else { return ["ok": false, "error": "path or view"] }
      guard let button = try? Snapshotter.button(at: path, in: v) else { return ["ok": false, "error": "no button at \(path)"] }
      guard button.enabled else { return ["ok": false, "error": "\(button.title) is dimmed"] }
      c.perform(button.action)
      return ["ok": true, "title": button.title]
    case "menu":
      guard let title = m["title"] as? String, c.store.view != nil else { return ["ok": false, "error": "title or view"] }
      for entry in c.menu {
        if case .item(let t, let enabled, _, let action) = entry, t == title {
          guard enabled else { return ["ok": false, "error": "\(t) is dimmed"] }
          c.perform(action)
          return ["ok": true]
        }
      }
      return ["ok": false, "error": "no menu item \(title)"]
    case "pane":
      guard let p = (m["pane"] as? String).flatMap(AppPane.init(rawValue:)) else { return ["ok": false, "error": "pane"] }
      c.store.pane = p
      return ["ok": true]
    case "window":
      if (m["offscreen"] as? Bool) == true { c.offscreen = true }
      if (m["open"] as? Bool) == false { c.main.window.performClose(nil) } else { c.showWindow() }
      return ["ok": true]
    case "alert":
      guard let alert = c.alerts.current else { return ["ok": false, "error": "no alert"] }
      let index = (m["button"] as? String) == "cancel" ? alert.buttons.count - 1 : 0
      alert.buttons[index].performClick(nil)
      return ["ok": true, "title": alert.buttons[index].title]
    case "key":
      let target = c.main.window.attachedSheet ?? c.main.window
      let escape = (m["key"] as? String) == "escape"
      let chars = escape ? "\u{1b}" : "\r"
      guard let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                         windowNumber: target.windowNumber, context: nil, characters: chars, charactersIgnoringModifiers: chars,
                                         isARepeat: false, keyCode: escape ? 53 : 36) else { return ["ok": false] }
      return ["ok": target.performKeyEquivalent(with: event)]
    case "quit":
      c.quit()
      return ["ok": true]
    case "cloudKey":
      guard BundlePaths.isVerifyBuild else { return ["ok": false, "error": "verify builds only"] }
      guard let id = m["id"] as? String, let secret = m["secret"] as? String, let cloud = m["cloud"] as? String, let by = m["by"] as? String,
            ![id, secret, cloud, by].contains(where: \.isEmpty) else { return ["ok": false, "error": "id, secret, cloud, by"] }
      return c.link(AppCloudKey(id: id, secret: secret, cloud: cloud, by: by)) ? ["ok": true] : ["ok": false, "error": "the Keychain refused it"]
    case "updates":
      let u = c.updater?.updater
      let model = c.store.updates
      let row = c.store.view.map { updateRow(phase: model.phase, found: model.found, checkedAt: model.checkedAt, words: $0.updates.words, cancel: $0.common.cancel) }
      return ["ok": true, "phase": String(describing: model.phase), "found": model.found?.version ?? NSNull(), "notes": model.found?.notes ?? NSNull(),
              "title": row?.title ?? NSNull(), "detail": row?.detail ?? NSNull(), "progress": row?.progress ?? NSNull(), "button": row?.button?.title ?? NSNull(),
 "allowed": c.updates?.allowed ?? NSNull(), "started": u != nil, "canCheck": u?.canCheckForUpdates ?? false,
              "sessionInProgress": u?.sessionInProgress ?? false, "automaticChecks": u?.automaticallyChecksForUpdates ?? false,
              "feed": u?.feedURL?.absoluteString ?? NSNull(), "lastRefusal": c.updater?.lastRefusal ?? NSNull(),
              "supervisorQuit": c.updater?.driver.supervisorQuit ?? false,
              "version": Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? NSNull()]
    case "update":
      guard let step = (m["step"] as? String).flatMap(UpdateStep.init(rawValue:)) else { return ["ok": false, "error": "step"] }
      c.store.performUpdate(step)
      return ["ok": true]
    case "checkInBackground":
      guard let u = c.updater?.updater else { return ["ok": false, "error": "no updater"] }
      u.checkForUpdatesInBackground()
      return ["ok": true]
    case "windows":
      return ["ok": true, "windows": NSApp.windows.filter(\.isVisible).map { w -> [String: Any] in
        ["title": w.title, "class": String(describing: type(of: w)), "key": w.isKeyWindow]
      }]
    default:
      return ["ok": false, "error": "unknown \(verb)"]
    }
  }
}
