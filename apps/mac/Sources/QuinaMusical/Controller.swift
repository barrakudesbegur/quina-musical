// The app's glue: the supervisor's messages into the store, the windows, the status item and the app's menu bar;
// the person's actions back out as commands. Swift decides nothing about the show: it opens what the view says,
// asks what the view's alerts say, and sends what the view's actions carry.
import AppKit
import CoreAudio

@MainActor
final class Controller {
  let store: AppStore
  let alerts = Alerts()
  private(set) lazy var main = MainWindowController(store: store) { [weak self] in self?.windowClosed() }
  private(set) var statusItem: StatusItemController?
  private var client: SupervisorClient?
  private var mediaKeys: MediaKeys?
  /// The WKWebView windows `view.windows` asks for (live runs only; never in a Snapshot run).
  private(set) var webWindows: WebWindows?
  private var loginItem: LoginItem?
  /// Sparkle (Updates.swift, D379): live runs only.
  private(set) var updater: Updates?
  /// An install waits for the supervisor's quit: called with true once it said goodbye and closed its socket.
  private var updateQuit: ((Bool) -> Void)?
  /// The permission alert last asked (Comandament's Input Monitoring), asked once per id.
  private var askedPermission: String?
  /// The «sign in again» alert last asked (the cloud refused the key), asked once per id.
  private var askedSignInAgain: String?
  /// «Vincula amb el núvol»'s web session (D382).
  private let signIn = CloudSignInSession()
  private var notifier: Notifier?
  private var nextCommand = 1
  /// Commands sent and not yet acknowledged, by id.
  private var pending: [String: AppCommand] = [:]
  private var quitting = false
  private var spotifyStartup = SpotifyStartup()

  /// The supervisor's question last asked (asked once, even while its answer travels).
  private var askedPrompt: String?
  /// The menus as last built: `view.menu` with the updates' state.
  private var lastMenuBar: [AppMenuEntry]?
  private var lastDisplays: [AppDisplay] = []
  private var lastDevices: [AppAudioDevice] = []
  private var audioTimer: Timer?
  /// Called after every view is applied (the live Snapshot hook).
  var onView: ((AppView) -> Void)?
  /// The Snapshot hook: windows drawn off screen, the app never activated.
  var offscreen = false { didSet { main.offscreen = offscreen } }

  /// `updates`: what the last launch knew of the updates (live runs), or a blank one (fixtures).
  init(updates: UpdateModel? = nil) { store = AppStore(updates: updates) }

  // MARK: Starting

  /// The app against its supervisor.
  func start(client: SupervisorClient, askNotificationPermission: Bool, openWindow: Bool) {
    self.client = client
    statusItem = StatusItemController(onAction: { [weak self] in self?.perform($0) },
                                      onOpenWindow: { [weak self] in self?.showWindow() },
                                      onQuit: { [weak self] in self?.quit() })
    mediaKeys = MediaKeys { [weak self] key in self?.client?.send(.mediaKey(key)) }
    notifier = Notifier(askPermission: askNotificationPermission) { [weak self] pane in
      if let pane { self?.store.pane = pane }
      self?.showWindow()
    }
    wireStore()
    let web = WebWindows()
    web.onEvent = { [weak self] id, event in self?.client?.send(.windowEvent(windowId: id, event: event)) }
    webWindows = web
    loginItem = LoginItem()
    // A local development bundle should never update itself to a production release.
    // The verification harness still exercises Sparkle on demand.
    if !BundlePaths.isLocalBuild {
      let updater = Updates(host: self, model: store.updates)
      self.updater = updater
      store.performUpdate = { [weak updater] in updater?.perform($0) }
      store.updates.onFound = { [weak self] in self?.buildMenus() }
    }
    client.onConnect = { [weak self] in self?.connected() }
    client.onDisconnect = { [weak self] in self?.disconnected() }
    client.onMessage = { [weak self] in self?.received($0) }
    client.onGone = { [weak self] in self?.gone() }
    client.onSpawnProblem = { [weak self] problem in
      guard let self else { return }
      self.store.ownMessage = problem
      if self.store.view == nil { self.statusItem?.update(view: nil, own: self.store.ownMessage) }
    }
    NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.sendDisplays(force: false) }
    }
    watchAudioDevices()
    buildMenuBar(nil)
    if openWindow { showWindow() } else { NSApp.setActivationPolicy(.accessory) }
    client.start()
  }

  /// One of Swift's own messages before there is any supervisor (the checkout is gone).
  func startWithout(_ message: OwnMessage) {
    store.ownMessage = message
    statusItem = StatusItemController(onAction: { _ in }, onOpenWindow: { [weak self] in self?.showWindow() }, onQuit: { NSApp.terminate(nil) })
    statusItem?.update(view: nil, own: message)
    buildMenuBar(nil)
    showWindow()
  }

  /// A fixture with no supervisor (`--fixture`): the view as it is; commands go nowhere.
  func show(fixture view: AppView) {
    wireStore()
    store.view = view
  }

  private func wireStore() {
    store.spotifyAction = { [weak self] action, device in
      guard let self, SpotifyKeychain.enabled else { return }
      if action == "unlock" { self.restoreSpotify(interactive: true); return }
      self.client?.send(.spotify(action: action, secret: nil, device: action == "prepare" ? device : nil,
                                 revision: self.store.spotify?.route?.revision, invitation: action == "invite" ? device : nil,
                                 automatic: action == "automatic" ? self.store.spotifyAutomatic : nil))
    }
    store.perform = { [weak self] in self?.perform($0) }
    store.send = { [weak self] in self?.send($0) }
  }

  // MARK: The supervisor's messages

  private func connected() {
    // On reconnect the live window takes precedence over startup preferences.
    let consoleOpen = store.view?.running == true ? webWindows?.windows["console"] != nil : nil
    client?.send(.hello(app: appVersion(), windowOpen: main.isOpen, consoleOpen: consoleOpen))
    // The cloud key lives in the Keychain; the supervisor keeps it in memory only, so it hears it on every connection.
    client?.send(.cloudKey(CloudKeychain.load()))
    if SpotifyKeychain.enabled { restoreSpotify(interactive: false) }
    sendDisplays(force: true)
    sendAudioDevices(force: true)
  }

  private func restoreSpotify(interactive: Bool) {
    let access = SpotifyKeychain.load(interactive: interactive)
    store.spotifyNeedsPermission = access == .needsPermission
    let secret: String?
    if case .available(let token) = access { secret = token } else { secret = nil }
    // Even without a saved token, the supervisor must register the Mac client.
    client?.send(.spotify(action: "restore", secret: secret, device: nil, revision: nil))
    store.spotifyAction("automatic", nil)
  }

  private func disconnected() {
    store.spotify = nil
    pending.removeAll()
    // Gone without its goodbye (the client respawns it): no install this time.
    if let done = updateQuit {
      updateQuit = nil
      quitting = false
      done(false)
    } else if quitting {
      NSApp.terminate(nil)
    }
  }

  /// The supervisor said goodbye for a quit and closed its socket: the install goes on (Sparkle quits the app and
  /// opens the new one), or the app quits.
  private func gone() {
    pending.removeAll()
    if let done = updateQuit {
      updateQuit = nil
      done(true)
    } else if quitting {
      NSApp.terminate(nil)
    }
  }

  private func received(_ message: AppOutbound) {
    switch message {
    case .spotify(let setup, let secret):
      guard SpotifyKeychain.enabled else { return }
      if let secret {
        store.spotifyWarning = SpotifyKeychain.store(secret) ? nil :
          (secret.isEmpty ? "No s’ha pogut esborrar la sessió del Clauer." : "El Clauer no ha desat la sessió. Torna a connectar Spotify el pròxim cop.")
      }
      if setup.connected || secret == "" { store.spotifyNeedsPermission = false }
      if let link = store.spotify?.route?.invitation, link != setup.route?.invitation {
        if case .qr(let qr) = store.sheet, qr.url == link { store.sheet = nil }
        store.confirmRemoveInvitation = false
        store.inviteWarning = false
      }
      store.spotify = setup
      if let device = spotifyStartup.candidate(setup, automatic: store.spotifyAutomatic && !quitting) {
        store.spotifyAction("prepare", device)
      }
    case .view(_, let view): apply(view)
    case .ack(let id, let ok, let text):
      let cmd = pending.removeValue(forKey: id)
      if !ok {
        if cmd?.name == "quit" {
          quitting = false
          if let done = updateQuit {
            updateQuit = nil
            done(false)
          }
        }
        if let text, let v = store.view { showWindow(); alerts.showMessage(text, button: v.common.close, on: main.window) }
      }
    case .notify(let id, let title, let body, let pane):
      if !main.isOpen { notifier?.post(id: id, title: title, body: body, pane: pane) }
    case .bye(let reason):
      if reason == "quit" || quitting {
        quitting = true
        // An install waits for the socket's close (gone()): the end of the supervisor's shutdown.
        if updateQuit != nil { return }
        client?.stop()
        NSApp.terminate(nil)
      }
    case .unknown: break
    }
  }

  func apply(_ view: AppView) {
    store.view = view
    store.ownMessage = nil
    mediaKeys?.update(running: view.running, title: OwnStrings.appName, subtitle: view.subtitle)
    buildMenus()
    // A sheet whose content the view no longer has closes (the start sheet once nothing asks which Game).
    if case .start = store.sheet, view.sheets.start == nil { store.sheet = nil }
    if case .calibrate(let n) = store.sheet, !view.pantalles.screens.contains(where: { $0.n == n }) { store.sheet = nil }
    // A pane the sidebar no longer lists («Cançons» once the show starts, D623) gives way to Estat.
    if !view.sidebar.contains(where: { $0.pane == store.pane }) { store.pane = .estat }
    webWindows?.update(view.windows)
    updater?.viewChanged()
    if let toggle = view.settings.toggles.first(where: { $0.id == "openAtLogin" }) { loginItem?.apply(toggle.value) }
    // macOS won't let the app read the Wii remote: say so once, over the Comandament pane; «Ara no» sends nothing.
    if let ask = view.comandament.permission {
      if askedPermission != ask.id {
        askedPermission = ask.id
        store.pane = .comandament
        showWindow()
        alerts.show(ask.alert, id: "permission:\(ask.id)", on: main.window) { [weak self] ok in
          if ok { self?.perform(ask.confirm) }
        }
      }
    } else if let id = askedPermission {
      askedPermission = nil
      alerts.withdraw(id: "permission:\(id)")
    }
    // The cloud refused the laptop's key: ask once to sign in again; «Ara no» does nothing.
    if let ask = view.estat.signInAgain {
      if askedSignInAgain != ask.id {
        askedSignInAgain = ask.id
        store.pane = .estat
        showWindow()
        alerts.show(ask.alert, id: "signInAgain:\(ask.id)", on: main.window) { [weak self] ok in
          if ok { self?.perform(ask.confirm) }
        }
      }
    } else if let id = askedSignInAgain {
      askedSignInAgain = nil
      alerts.withdraw(id: "signInAgain:\(id)")
    }
    // The supervisor's question (E12's take-over at the start): ask it once; take it away when the view drops it.
    if let prompt = view.prompt {
      if askedPrompt != prompt.id {
        askedPrompt = prompt.id
        showWindow()
        alerts.show(prompt.alert, id: "prompt:\(prompt.id)", on: main.window) { [weak self] ok in
          self?.send(ok ? prompt.confirm : prompt.cancel)
        }
      }
    } else if let id = askedPrompt {
      askedPrompt = nil
      alerts.withdraw(id: "prompt:\(id)")
    }
    onView?(view)
  }

  // MARK: Actions

  func perform(_ action: AppAction) {
    switch action {
    case .cmd(let cmd, let confirm):
      if let confirm {
        // From the menu bar too: the window opens on the alert, never acts from the menu alone (D350).
        showWindow()
        alerts.show(confirm, on: main.window) { [weak self] ok in if ok { self?.send(cmd) } }
      } else {
        send(cmd)
      }
    case .sheet(let ref):
      if case .start = ref { store.startChoice = store.view?.sheets.start?.selected ?? store.startChoice }
      showWindow()
      store.sheet = ref
    case .pane(let pane):
      store.pane = pane
      showWindow()
    case .url(let text):
      if let url = URL(string: text) { NSWorkspace.shared.open(url) }
    case .copy(let text):
      NSPasteboard.general.clearContents()
      NSPasteboard.general.setString(text, forType: .string)
      store.showCopied(text)
    case .signIn(let url, let failed):
      showWindow()
      signIn.start(urlText: url, on: main.window) { [weak self] outcome in
        guard let self else { return }
        switch outcome {
        case .linked(let key):
          if !self.link(key) { self.say(failed) }
        case .cancelled:
          break
        case .failed:
          self.say(failed)
        }
      }
    case .forgetCloudKey(let confirm):
      showWindow()
      alerts.show(confirm, on: main.window) { [weak self] ok in
        guard ok else { return }
        CloudKeychain.delete()
        self?.client?.send(.cloudKey(nil))
      }
    case .window:
      showWindow()
    case .checkForUpdates:
      // The pane shows the check, or what a check already found (its «Baixa l'actualització» looks again anyway).
      store.pane = .configuracio
      showWindow()
      if store.updates.found == nil { updater?.perform(.check) }
    }
  }

  /// A checked key (the sign-in's, or a verify run's scratch one from the test socket): into the Keychain, then to the
  /// supervisor. False when the Keychain refused it.
  @discardableResult
  func link(_ key: AppCloudKey) -> Bool {
    guard CloudKeychain.save(key) else { return false }
    client?.send(.cloudKey(key))
    return true
  }

  /// A one-button alert over the window, with the view's «Tanca».
  private func say(_ text: String) {
    guard let v = store.view else { return }
    showWindow()
    alerts.showMessage(text, button: v.common.close, on: main.window)
  }

  func send(_ cmd: AppCommand) {
    guard let client else {
      NSLog("quina: no supervisor (fixture): \(cmd.name)")
      return
    }
    let id = String(nextCommand)
    nextCommand += 1
    pending[id] = cmd
    if cmd.name == "quit" { quitting = true }
    client.send(.cmd(id: id, cmd: cmd))
  }

  /// Quit as the view's «Sortir de Quina Musical» item says (it asks first while the show runs).
  func quit() {
    let item = store.view?.menu.lazy.compactMap { entry -> AppAction? in
      if case .item(_, _, _, let action) = entry, case .cmd(let cmd, _) = action, cmd.name == "quit" { return action }
      return nil
    }.first
    if let item, client != nil { perform(item) } else { NSApp.terminate(nil) }
  }

  /// AppKit asks before quitting (the Dock, a logout): only once the supervisor said goodbye, or with none.
  func shouldTerminate() -> NSApplication.TerminateReply {
    if quitting || client == nil || store.view == nil { return .terminateNow }
    quit()
    return .terminateCancel
  }

  func willTerminate() {
    mediaKeys?.stop()
    client?.stop()
    statusItem?.remove()
  }

  // MARK: The window

  func showWindow() {
    let wasOpen = main.isOpen
    main.show()
    if !wasOpen { client?.send(.ui(windowOpen: true)) }
  }

  private func windowClosed() {
    NSApp.setActivationPolicy(.accessory)
    client?.send(.ui(windowOpen: false))
    // D369 (5): the first time the window closes, a one-time note that the show goes on.
    let key = "firstCloseNoticeShown"
    if let note = store.view?.notices.firstClose, !UserDefaults.standard.bool(forKey: key) {
      UserDefaults.standard.set(true, forKey: key)
      notifier?.post(id: "first-close", title: note.title, body: note.body, pane: nil)
    }
  }

  // MARK: The app's menu bar (while the window is open)

  /// The view's menu with the updates' state: the one both menus are built from.
  var menu: [AppMenuEntry] {
    guard let v = store.view else { return [] }
    let entries = menuEntries(v.menu, words: v.updates.words, found: store.updates.found)
    guard BundlePaths.isDevelopment else { return entries }
    return entries.map { entry in
      guard case .item(let title, let enabled, let key, let action) = entry else { return entry }
      let available = enabled && !(BundlePaths.isLocalBuild && action == .checkForUpdates)
      return .item(title: OwnStrings.forBuild(title), enabled: available, key: key, action: action)
    }
  }

  private func buildMenus() {
    guard let v = store.view else { return }
    let entries = menu
    statusItem?.update(view: v, own: nil, entries: entries)
    if entries != lastMenuBar { buildMenuBar(v) }
  }

  /// The app menu and «Show» from `menu`, and the standard Edit and Window menus with the view's words.
  private func buildMenuBar(_ view: AppView?) {
    lastMenuBar = view == nil ? nil : menu
    let bar = NSMenu()
    let appItem = NSMenuItem()
    bar.addItem(appItem)
    let appMenu = NSMenu()
    appItem.submenu = appMenu
    guard let view else {
      appMenu.addItem(NSMenuItem(title: OwnStrings.quitApp, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
      NSApp.mainMenu = bar
      return
    }
    let sections = Controller.menuBarSections(menu)
    let target = MenuTarget.shared
    target.handler = { [weak self] in self?.perform($0) }
    let sel = #selector(MenuTarget.performItem(_:))

    for item in buildMenu(sections.app, target: target, selector: sel).items { item.menu?.removeItem(item); appMenu.addItem(item) }

    let showItem = NSMenuItem()
    showItem.submenu = buildMenu(sections.show, target: target, selector: sel)
    showItem.submenu?.title = view.menuBar.show
    bar.addItem(showItem)

    let e = view.menuBar.edit
    let edit = NSMenu(title: e.title)
    edit.addItem(withTitle: e.undo, action: Selector(("undo:")), keyEquivalent: "z")
    let redo = edit.addItem(withTitle: e.redo, action: Selector(("redo:")), keyEquivalent: "z")
    redo.keyEquivalentModifierMask = [.command, .shift]
    edit.addItem(.separator())
    edit.addItem(withTitle: e.cut, action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: e.copy, action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: e.paste, action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: e.selectAll, action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    let editItem = NSMenuItem()
    editItem.submenu = edit
    bar.addItem(editItem)

    let w = view.menuBar.window
    let window = NSMenu(title: w.title)
    window.addItem(withTitle: w.minimize, action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
    window.addItem(withTitle: w.zoom, action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
    window.addItem(withTitle: w.close, action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    window.addItem(.separator())
    for item in buildMenu(sections.window, target: target, selector: sel).items { item.menu?.removeItem(item); window.addItem(item) }
    let windowItem = NSMenuItem()
    windowItem.submenu = window
    bar.addItem(windowItem)
    NSApp.mainMenu = bar
    NSApp.windowsMenu = window
  }

  /// The app menu bar's menus from `view.menu`, by what each item does.
  struct MenuBarSections: Equatable {
    /// The app menu, as macOS apps have it: «Cerca actualitzacions…», Configuració…, Sortir.
    var app: [AppMenuEntry]
    /// «Show»: the menu-bar menu's items after its state lines, without what the other menus hold.
    var show: [AppMenuEntry]
    /// The Window menu's «Obre Quina Musical».
    var window: [AppMenuEntry]
  }

  nonisolated static func menuBarSections(_ entries: [AppMenuEntry]) -> MenuBarSections {
    func does(_ e: AppMenuEntry, _ what: (AppAction) -> Bool) -> Bool { if case .item(_, _, _, let a) = e { return what(a) }; return false }
    let isSettings = { (e: AppMenuEntry) in does(e) { $0 == .pane(.configuracio) } }
    let isQuit = { (e: AppMenuEntry) in does(e) { if case .cmd(let c, _) = $0 { return c.name == "quit" }; return false } }
    let isWindow = { (e: AppMenuEntry) in does(e) { $0 == .window } }
    let isUpdates = { (e: AppMenuEntry) in does(e) { $0 == .checkForUpdates } }
    let app = entries.filter(isUpdates) + [.separator] + entries.filter(isSettings) + [.separator] + entries.filter(isQuit)
    let firstSeparator = entries.firstIndex(of: .separator) ?? entries.startIndex
    var show = entries[firstSeparator...].filter { !isSettings($0) && !isQuit($0) && !isWindow($0) && !isUpdates($0) }
    while show.first == .separator { show.removeFirst() }
    while show.last == .separator { show.removeLast() }
    return MenuBarSections(app: app, show: show, window: entries.filter(isWindow))
  }

  // MARK: Displays and output devices

  private func sendDisplays(force: Bool) {
    let now = Displays.current()
    if force || now != lastDisplays {
      lastDisplays = now
      client?.send(.displays(now))
    }
  }

  private func sendAudioDevices(force: Bool) {
    let now = AudioDevices.current()
    if force || now != lastDevices {
      lastDevices = now
      client?.send(.audioDevices(now))
    }
  }

  /// Devices come and go and the default changes (listeners); volume and mute are read again every 2 s.
  private func watchAudioDevices() {
    let system = AudioObjectID(kAudioObjectSystemObject)
    for sel in [kAudioHardwarePropertyDevices, kAudioHardwarePropertyDefaultOutputDevice] {
      var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
      AudioObjectAddPropertyListenerBlock(system, &addr, DispatchQueue.main) { [weak self] _, _ in
        MainActor.assumeIsolated { self?.sendAudioDevices(force: false) }
      }
    }
    audioTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.sendAudioDevices(force: false) }
    }
  }

  private func appVersion() -> String {
    let info = Bundle.main.infoDictionary
    let short = info?["CFBundleShortVersionString"] as? String ?? "dev"
    let commit = info?["QuinaCommit"] as? String ?? "?"
    return "\(short) (\(commit))"
  }
}

// MARK: Sparkle's host (Updates.swift)

extension Controller: UpdateHost {
  var updates: AppUpdates? { store.view?.updates }

  func refuseUpdate(_ text: String) {
    // Configuració says it already, under its dimmed buttons (`updates.refused`).
    NSLog("quina: the update was refused: \(text)")
    store.pane = .configuracio
    showWindow()
  }

  /// The supervisor's plain quit (the show is stopped: the gate allowed the install); the reply waits for its goodbye.
  func quitSupervisorForUpdate(_ done: @escaping (Bool) -> Void) {
    guard client != nil else { return done(false) }
    updateQuit = done
    send(.quit)
  }

  func updateFailed() {
    quitting = false
    client?.start()
  }
}

/// The target of the app menu bar's view items (NSMenuItem holds its target weakly).
@MainActor
final class MenuTarget: NSObject {
  static let shared = MenuTarget()
  var handler: (AppAction) -> Void = { _ in }
  @objc func performItem(_ sender: ActionMenuItem) {
    if let a = sender.appAction { handler(a) }
  }
}
