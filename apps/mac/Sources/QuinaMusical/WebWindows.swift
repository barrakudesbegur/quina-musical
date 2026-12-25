// The WKWebView windows `view.windows` asks for (D357, D360, plan §1.6): the laptop's local projector screens and its
// Console, in the app instead of Chrome. A screen is a borderless window covering its display
// (NSScreen), above the menu bar, with the cursor hidden; the Console is a normal resizable window. Every web view:
// never throttled when covered (`inactiveSchedulingPolicy = .none`), inspectable from Safari's Develop menu, reloaded
// when its web process dies, links that leave the page opened in the default browser. Each window's life goes back to
// the supervisor as `windowEvent opened|loaded|closed|crashed`. The pages play no sound (D348): autoplay is left as it is.
import AppKit
import WebKit

/// Where a window goes: the display it names, else (null) a screen on the first display that isn't built in and the
/// Console on the built-in one (app.ts AppWindow.displayId). Nil when that display isn't connected.
struct ScreenChoice: Equatable {
  var id: CGDirectDisplayID
  var builtIn: Bool
}

func displayFor(_ w: AppWindow, among screens: [ScreenChoice]) -> CGDirectDisplayID? {
  if let id = w.displayId { return screens.first { $0.id == id }?.id }
  if w.kind == "screen" { return screens.first { !$0.builtIn }?.id }
  return (screens.first { $0.builtIn } ?? screens.first)?.id
}

/// A main-frame navigation that leaves the page's origin (scheme, host, port) goes to the default browser.
func leavesPage(_ url: URL, from page: URL) -> Bool {
  guard let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme) else { return !["about", "blob", "data"].contains(url.scheme?.lowercased() ?? "") }
  return scheme != page.scheme?.lowercased() || url.host?.lowercased() != page.host?.lowercased() || url.port != page.port
}

@MainActor
final class WebWindows {
  /// `windowEvent` to the supervisor: (window id, opened|loaded|closed|crashed).
  var onEvent: (String, String) -> Void = { _, _ in }
  /// The windows on screen (or waiting for their display), by id.
  private(set) var windows: [String: WebWindowController] = [:]
  /// What the view asked for last, in its order.
  private var wanted: [AppWindow] = []
  /// Windows the person closed (the Console's red button): not reopened while the view, not yet told, still lists them.
  private var closedByPerson: Set<String> = []

  init() {
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.place() }
    }
  }

  static func screens() -> [(ScreenChoice, NSScreen)] {
    NSScreen.screens.compactMap { s in
      guard let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return nil }
      let id = CGDirectDisplayID(n.uint32Value)
      return (ScreenChoice(id: id, builtIn: CGDisplayIsBuiltin(id) != 0), s)
    }
  }

  /// The view's windows: new ones open, missing ones close, a moved one goes to its display. A changed url is kept for
  /// when the window reloads (a crash) or reopens, never navigated to (app.ts).
  func update(_ list: [AppWindow]) {
    closedByPerson.formIntersection(list.map(\.id))
    wanted = list
    for (id, c) in windows where !list.contains(where: { $0.id == id }) {
      windows[id] = nil
      c.close()
    }
    for w in list {
      if let c = windows[w.id] {
        if c.spec.kind != w.kind || c.spec.fullScreen != w.fullScreen {
          windows[w.id] = nil
          c.close()
        } else {
          c.latest = w
        }
      }
    }
    place()
  }

  /// Opens what can open now and puts each window on its display; a window whose display went away hides (its page
  /// keeps running) until the display is back, so a projector's picture never lands on the laptop's own screen.
  func place() {
    let screens = Self.screens()
    for w in wanted where !closedByPerson.contains(w.id) {
      let display = displayFor(w, among: screens.map(\.0))
      let screen = screens.first { $0.0.id == display }?.1
      if let c = windows[w.id] {
        c.put(on: screen)
      } else if let screen {
        let c = WebWindowController(spec: w)
        c.onEvent = { [weak self, weak c] event in
          guard let self, let c else { return }
          if event == "closed", self.windows[w.id] === c {
            self.windows[w.id] = nil
            self.closedByPerson.insert(w.id)
          }
          self.onEvent(w.id, event)
        }
        windows[w.id] = c
        c.put(on: screen)
        onEvent(w.id, "opened")
        c.load()
      }
    }
  }
}

@MainActor
final class WebWindowController: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
  /// The window as it was opened (its url is the one it loaded).
  let spec: AppWindow
  /// The view's latest version of it (its url is the one a reload after a crash takes).
  var latest: AppWindow
  let window: NSWindow
  let webView: WKWebView
  /// opened|loaded|closed|crashed (set by WebWindows).
  var onEvent: (String) -> Void = { _ in }
  private(set) var loaded = false
  private(set) var crashes = 0
  /// The Console's frame came back from the person's last session.
  private var remembered = false
  private var retry: DispatchWorkItem?
  /// A verify run's own place for a projector screen (the test socket's `webFrame`): kept through every view, at an
  /// ordinary window's level, so hours of a run never cover the person's screen. Nil: its whole display.
  var heldFrame: NSRect? {
    didSet {
      guard let heldFrame else { return }
      window.level = .normal
      window.setFrame(heldFrame, display: true)
    }
  }
  /// The Console's size when it first opens (the tablet's, 1194×834); it remembers the person's after that.
  static let consoleSize = NSSize(width: 1194, height: 834)
  /// A page that doesn't answer (the relay is still starting) is asked again this often.
  static let retryEvery: TimeInterval = 1

  init(spec: AppWindow) {
    self.spec = spec
    latest = spec
    let config = WKWebViewConfiguration()
    // Covered, minimised or on another Space, the page keeps its timers and frames (the drum lands on time).
    config.preferences.inactiveSchedulingPolicy = .none
    if spec.fullScreen {
      // A projector screen shows no cursor, whatever the page asks for.
      let css = "*, *::before, *::after { cursor: none !important; }"
      let js = "(() => { const s = document.createElement('style'); s.textContent = \(Self.jsString(css)); (document.head || document.documentElement).appendChild(s); })();"
      config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }
    webView = WKWebView(frame: .zero, configuration: config)
    webView.isInspectable = true
    webView.allowsBackForwardNavigationGestures = false
    webView.allowsMagnification = false
    if spec.fullScreen {
      window = ScreenNSWindow(contentRect: .zero, styleMask: [.borderless], backing: .buffered, defer: false)
      window.level = NSWindow.Level(rawValue: NSWindow.Level.mainMenu.rawValue + 1)
      window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
      window.backgroundColor = .black
      window.hasShadow = false
      window.isMovable = false
    } else {
      window = NSWindow(contentRect: NSRect(origin: .zero, size: Self.consoleSize), styleMask: [.titled, .closable, .miniaturizable, .resizable],
                        backing: .buffered, defer: false)
      window.contentMinSize = NSSize(width: 640, height: 480)
      window.collectionBehavior = [.fullScreenPrimary]
    }
    window.title = spec.title
    window.isReleasedWhenClosed = false
    window.contentView = webView
    super.init()
    window.delegate = self
    webView.navigationDelegate = self
    webView.uiDelegate = self
    if !spec.fullScreen {
      // Where the person left it last time, if anywhere (put(on:) centres it on its display otherwise).
      remembered = window.setFrameUsingName("QuinaWeb-\(spec.id)")
      window.setFrameAutosaveName("QuinaWeb-\(spec.id)")
    }
  }

  private static func jsString(_ s: String) -> String {
    let data = try? JSONSerialization.data(withJSONObject: [s])
    return data.flatMap { String(data: $0, encoding: .utf8) }.map { String($0.dropFirst().dropLast()) } ?? "''"
  }

  // MARK: Placement

  /// On its display (nil: hidden until it's back). A screen covers the display's whole frame; the Console stays where
  /// the person put it unless that's off its display.
  func put(on screen: NSScreen?) {
    guard let screen else {
      if window.isVisible { window.orderOut(nil) }
      return
    }
    if spec.fullScreen {
      if heldFrame != nil {
        if !window.isVisible { window.orderFrontRegardless() }
        return
      }
      if window.frame != screen.frame { window.setFrame(screen.frame, display: true) }
      // In front on its own display, without taking the person's focus from the app they're in.
      window.orderFrontRegardless()
    } else {
      if !window.isVisible {
        if !remembered || !screen.visibleFrame.intersects(window.frame) {
          let size = NSSize(width: min(window.frame.width, screen.visibleFrame.width), height: min(window.frame.height, screen.visibleFrame.height))
          let origin = NSPoint(x: screen.visibleFrame.midX - size.width / 2, y: screen.visibleFrame.midY - size.height / 2)
          window.setFrame(NSRect(origin: origin, size: size), display: false)
          remembered = true
        }
        window.makeKeyAndOrderFront(nil)
      }
    }
  }

  // MARK: Loading

  func load() {
    guard let url = URL(string: latest.url) else { return }
    retry?.cancel()
    webView.load(URLRequest(url: url))
  }

  private func loadSoon() {
    retry?.cancel()
    let work = DispatchWorkItem { [weak self] in MainActor.assumeIsolated { self?.load() } }
    retry = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.retryEvery, execute: work)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loaded = true
    onEvent("loaded")
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    failed(error)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    failed(error)
  }

  private func failed(_ error: Error) {
    // A navigation this window cancelled itself (a link sent to the browser) isn't a failure.
    if (error as NSError).domain == NSURLErrorDomain && (error as NSError).code == NSURLErrorCancelled { return }
    if (error as NSError).domain == "WebKitErrorDomain" && (error as NSError).code == 102 { return }
    NSLog("quina: \(spec.id) didn't load (\(error.localizedDescription)); again in \(Self.retryEvery) s")
    loaded = false
    loadSoon()
  }

  /// The page's web process died (a crash, or killed): say so and load the page again.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    crashes += 1
    loaded = false
    NSLog("quina: \(spec.id)'s web process ended; reloading")
    onEvent("crashed")
    load()
  }

  // MARK: Links

  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
               decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    guard let url = navigationAction.request.url, let page = URL(string: spec.url) else { decisionHandler(.allow); return }
    if navigationAction.targetFrame?.isMainFrame != false, leavesPage(url, from: page) {
      NSWorkspace.shared.open(url)
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  /// `window.open` and `target=_blank`: the default browser, never a second web view.
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction,
               windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  // MARK: Closing

  /// The view no longer lists it: it goes, and the supervisor hears `closed` (as when the person closes the Console).
  func close() { window.close() }

  func windowWillClose(_ notification: Notification) {
    retry?.cancel()
    webView.navigationDelegate = nil
    webView.uiDelegate = nil
    webView.stopLoading()
    onEvent("closed")
  }

  // MARK: The Snapshot hook

  /// The page as WebKit draws it (`takeSnapshot`), no Screen Recording needed.
  func snapshot(to url: URL, done: @escaping (String?) -> Void) {
    webView.takeSnapshot(with: nil) { image, error in
      MainActor.assumeIsolated {
        guard let image, let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { done(error.map { "\($0)" } ?? "no image"); return }
        do { try Snapshotter.writePNG(cg, to: url); done(nil) } catch { done("\(error)") }
      }
    }
  }

  /// The page's web process id (the test socket's, so an agent can kill it), from WebKit's private accessor.
  var webProcessId: Int? { (webView.value(forKey: "_webProcessIdentifier") as? NSNumber)?.intValue }
}

/// A borderless window can't become key by default; a projector screen never should (the person's focus stays where it is).
final class ScreenNSWindow: NSWindow {
  override var canBecomeKey: Bool { false }
  override var canBecomeMain: Bool { false }
}
