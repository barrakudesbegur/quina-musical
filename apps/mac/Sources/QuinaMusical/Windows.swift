// The main window (an NSWindow hosting the SwiftUI sidebar and panes, its toolbar and title bridged from SwiftUI)
// and the Settings window (HIG Settings: one pane, minimize and zoom dimmed, ⌘,).
import AppKit
import SwiftUI

@MainActor
final class MainWindowController: NSObject, NSWindowDelegate {
  static let defaultSize = NSSize(width: 980, height: 760)
  let window: NSWindow
  private let onClose: () -> Void

  init(store: AppStore, onClose: @escaping () -> Void) {
    self.onClose = onClose
    window = NSWindow(contentRect: NSRect(origin: .zero, size: Self.defaultSize),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                      backing: .buffered, defer: false)
    super.init()
    let host = NSHostingController(rootView: MainContent(store: store).modifier(KeyLook(on: store.drawsAsKey)))
    host.sceneBridgingOptions = .all
    window.contentViewController = host
    window.setContentSize(Self.defaultSize)
    window.contentMinSize = NSSize(width: 760, height: 520)
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("QuinaMain")
  }

  var isOpen: Bool { window.isVisible }
  /// The Snapshot hook's windows are drawn off every screen and never activate the app.
  var offscreen = false

  func show() {
    if offscreen { orderOffscreen(window); return }
    NSApp.setActivationPolicy(.regular)
    window.makeKeyAndOrderFront(nil)
    NSApp.activate()
  }

  func windowWillClose(_ notification: Notification) { onClose() }
}

/// The Snapshot hook's key-window look (Store.drawsAsKey); the real app's windows draw what they are.
struct KeyLook: ViewModifier {
  let on: Bool
  func body(content: Content) -> some View {
    if on { content.environment(\.controlActiveState, .key) } else { content }
  }
}

/// HIG Settings: a settings window dims its zoom button and has no minimize.
final class SettingsNSWindow: NSWindow {
  override var isZoomable: Bool { false }
  override var isMiniaturizable: Bool { false }
}

@MainActor
final class SettingsWindowController {
  static let size = NSSize(width: 560, height: 560)
  let window: NSWindow

  init(store: AppStore) {
    window = SettingsNSWindow(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.titled, .closable, .fullSizeContentView],
                              backing: .buffered, defer: false)
    let host = NSHostingController(rootView: SettingsContent(store: store).modifier(KeyLook(on: store.drawsAsKey)))
    host.sceneBridgingOptions = .all
    window.contentViewController = host
    window.setContentSize(Self.size)
    window.toolbarStyle = .preference
    window.isReleasedWhenClosed = false
    window.standardWindowButton(.zoomButton)?.isEnabled = false
    window.center()
  }

  func update(title: String?) {
    if let title { window.title = title }
  }

  func show() {
    NSApp.setActivationPolicy(.regular)
    window.makeKeyAndOrderFront(nil)
    NSApp.activate()
  }

  func showOffscreen() { orderOffscreen(window) }
}

/// A window in the window list (so SwiftUI lays it out and draws) but on no screen and transparent.
@MainActor
func orderOffscreen(_ window: NSWindow) {
  window.alphaValue = 0
  window.setFrameOrigin(NSPoint(x: -30000, y: -30000))
  window.orderBack(nil)
}
