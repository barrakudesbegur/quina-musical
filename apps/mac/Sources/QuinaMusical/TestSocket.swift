// The Snapshot hook's socket (`--test-socket`, verify runs only): `<home>/app-test.sock`, one JSON object per line,
// one JSON answer per line. It lets an agent see and drive the real app while its window stays wherever it is (often
// another Space, out of Accessibility's reach) and without taking the person's focus or Screen Recording:
//   {"do":"state"}                                   the pane, sheet, alert, window, the view's code
//   {"do":"snapshot","path":"/x.png","window":"main"|"settings"|<a window's title>}   the window drawn to a PNG
//                                                     (Snapshot.swift; by title: Sparkle's windows)
//   {"do":"press","path":"toolbar.primary"}         a button of the view, as a click (paths as index.json's)
//   {"do":"menu","title":"Aturar el show…"}         a menu-bar menu item, by its title
//   {"do":"pane","pane":"so"}  {"do":"window","open":true|false}
//   {"do":"alert","button":"confirm"|"cancel"}      clicks the open alert's button
//   {"do":"key","key":"return"|"escape"}             the sheet's default or cancel button, as the keyboard does
//   {"do":"quit"}                                    as ⌘Q
//   {"do":"cloudKey","id":…,"secret":…,"cloud":…,"by":…}   verify builds only: a scratch key as the sign-in would give
//                                                     it (into the verify build's own Keychain item, then to the
//                                                     supervisor), to link the app to a local wrangler dev
// Sparkle (Updates.swift, D379):
//   {"do":"updates"}                                  the gate (the view's), Sparkle's state, the last check refused
//   {"do":"checkForUpdates"}                          Sparkle's check as «Cerca actualitzacions…» asks, even with the
//                                                     item dimmed (so the gate's own refusal shows)
//   {"do":"windows"}                                  every visible window: its title, class and buttons
//   {"do":"click","title":"Instal·la i reinicia"}     a button of any visible window (Sparkle's), by its title
// The WKWebView windows (WebWindows.swift):
//   {"do":"web"}                                      each one: id, kind, url, loaded, visible, frame, its web process, crashes
//   {"do":"webSnapshot","id":"screen-1","path":"/x.png"}   the page as WebKit draws it (takeSnapshot)
//   {"do":"webEval","id":"screen-1","js":"<expression>"}   the expression's value, as JSON text
//   {"do":"webFrame","id":"screen-1","frame":[x,y,w,h]}    moves and sizes it (a verify run keeps a projector screen
//                                                     small, in a corner, so it never covers the person's screen)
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
      w.window.setFrame(NSRect(x: f[0], y: f[1], width: f[2], height: f[3]), display: true)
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
      let name = m["window"] as? String
      let window: NSWindow
      switch name {
      case nil, "main": window = c.main.window
      case "settings": window = c.settings.window
      case let title?:
        guard let w = NSApp.windows.first(where: { $0.isVisible && $0.title == title }) else { return ["ok": false, "error": "no window \(title)"] }
        window = w
      }
      guard let image = Snapshotter.image(of: window, toolbar: window === c.main.window ? c.store.view?.toolbar.primary : nil) else { return ["ok": false, "error": "no image"] }
      do { try Snapshotter.writePNG(image, to: URL(fileURLWithPath: path)) } catch { return ["ok": false, "error": "\(error)"] }
      return ["ok": true]
    case "press":
      guard let path = m["path"] as? String, let v = c.store.view else { return ["ok": false, "error": "path or view"] }
      guard let button = try? Snapshotter.button(at: path, in: v) else { return ["ok": false, "error": "no button at \(path)"] }
      guard button.enabled else { return ["ok": false, "error": "\(button.title) is dimmed"] }
      c.perform(button.action)
      return ["ok": true, "title": button.title]
    case "menu":
      guard let title = m["title"] as? String, let v = c.store.view else { return ["ok": false, "error": "title or view"] }
      for entry in v.menu {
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
      return ["ok": true, "allowed": c.updates?.allowed ?? NSNull(), "started": u != nil, "canCheck": u?.canCheckForUpdates ?? false,
              "sessionInProgress": u?.sessionInProgress ?? false, "automaticChecks": u?.automaticallyChecksForUpdates ?? false,
              "feed": u?.feedURL?.absoluteString ?? NSNull(), "lastRefusal": c.updater?.lastRefusal ?? NSNull(),
              "supervisorQuit": c.updater?.driver.supervisorQuit ?? false,
              "version": Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? NSNull()]
    case "checkForUpdates":
      guard let u = c.updater else { return ["ok": false, "error": "no updater"] }
      u.check()
      return ["ok": true]
    case "windows":
      return ["ok": true, "windows": NSApp.windows.filter(\.isVisible).map { w -> [String: Any] in
        ["title": w.title, "class": String(describing: type(of: w)), "key": w.isKeyWindow,
         "buttons": Self.buttons(in: w.contentView).map { ["title": $0.title, "enabled": $0.isEnabled] }]
      }]
    case "click":
      guard let title = m["title"] as? String else { return ["ok": false, "error": "title"] }
      for w in NSApp.windows where w.isVisible {
        if let b = Self.buttons(in: w.contentView).first(where: { $0.title == title }) {
          guard b.isEnabled else { return ["ok": false, "error": "\(title) is dimmed"] }
          b.performClick(nil)
          return ["ok": true, "window": w.title]
        }
      }
      return ["ok": false, "error": "no button \(title)"]
    default:
      return ["ok": false, "error": "unknown \(verb)"]
    }
  }

  /// Every NSButton under `view`, depth first.
  private static func buttons(in view: NSView?) -> [NSButton] {
    guard let view else { return [] }
    return ((view as? NSButton).map { [$0] } ?? []) + view.subviews.flatMap { buttons(in: $0) }
  }
}
