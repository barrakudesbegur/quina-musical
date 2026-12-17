// The menu-bar extra (D350, D369 (4)): one template image (a note with a badge per level) that macOS colours like
// every other menu-bar icon (nothing here sets an appearance: the user saw a forced black icon once), «Proves» beside
// it in test mode, and an NSMenu rebuilt from `view.menu` on every view (and when Sparkle finds a new version).
import AppKit

/// The icon: the `music.note` symbol and its badge in one template image (D369 (4)): none (stopped), ▶ (running, all
/// OK), ⋯ (starting or stopping), ⚠ (AVÍS), ⊗ (FALLA, or not set up).
func menuBarIcon(_ badge: AppView.Icon.Badge) -> NSImage {
  let size = NSSize(width: 22, height: 18)
  let img = NSImage(size: size, flipped: false) { r in
    guard let base = NSImage(systemSymbolName: "music.note", accessibilityDescription: nil)?
      .withSymbolConfiguration(.init(pointSize: 15, weight: .medium)) else { return false }
    base.draw(in: NSRect(x: 1, y: 1, width: base.size.width, height: base.size.height))
    let name: String? = switch badge {
    case .none: nil
    case .busy: "ellipsis.circle.fill"
    case .ok: "play.circle.fill"
    case .warn: "exclamationmark.triangle.fill"
    case .fail: "xmark.circle.fill"
    }
    if let name, let b = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: 9, weight: .bold)) {
      let br = NSRect(x: r.width - b.size.width - 0.5, y: 0.5, width: b.size.width, height: b.size.height)
      // A cut-out ring around the badge so it reads apart from the note.
      NSGraphicsContext.current?.compositingOperation = .destinationOut
      NSBezierPath(ovalIn: br.insetBy(dx: -1.5, dy: -1.5)).fill()
      NSGraphicsContext.current?.compositingOperation = .sourceOver
      b.draw(in: br)
    }
    return true
  }
  img.isTemplate = true
  return img
}

/// A menu item that remembers which AppAction it performs.
final class ActionMenuItem: NSMenuItem {
  var appAction: AppAction?
}

/// The NSMenu for a list of AppMenuEntry: section headers, items (dimmed, never hidden, when not enabled; ⌘ + key) and
/// separators. Items send `selector` to `target` with themselves as the sender.
@MainActor
func buildMenu(_ entries: [AppMenuEntry], target: AnyObject?, selector: Selector?) -> NSMenu {
  let menu = NSMenu()
  menu.autoenablesItems = false
  for entry in entries {
    switch entry {
    case .header(let title):
      menu.addItem(NSMenuItem.sectionHeader(title: title))
    case .item(let title, let enabled, let key, let action):
      let item = ActionMenuItem(title: title, action: selector, keyEquivalent: key ?? "")
      item.target = target
      item.appAction = action
      item.isEnabled = enabled
      menu.addItem(item)
    case .separator:
      menu.addItem(.separator())
    }
  }
  return menu
}

@MainActor
final class StatusItemController: NSObject {
  private let item: NSStatusItem
  private let onAction: (AppAction) -> Void
  /// Swift's own last-resort items while there is no view (no supervisor yet): open the window, quit.
  private let onOpenWindow: () -> Void
  private let onQuit: () -> Void

  init(onAction: @escaping (AppAction) -> Void, onOpenWindow: @escaping () -> Void, onQuit: @escaping () -> Void) {
    self.onAction = onAction
    self.onOpenWindow = onOpenWindow
    self.onQuit = onQuit
    item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    super.init()
    item.button?.imagePosition = .imageLeading
    update(view: nil, own: nil)
  }

  private(set) var menu = NSMenu()

  /// `entries`: the view's menu with the updates' state (menuEntries).
  func update(view: AppView?, own: OwnMessage?, entries: [AppMenuEntry] = []) {
    guard let button = item.button else { return }
    if let v = view {
      button.image = menuBarIcon(v.icon.badge)
      button.title = v.icon.title ?? ""
      button.setAccessibilityLabel(v.icon.accessibilityLabel)
      menu = buildMenu(entries, target: self, selector: #selector(performItem(_:)))
    } else {
      button.image = menuBarIcon(own == nil ? .busy : .fail)
      button.title = ""
      button.setAccessibilityLabel(own.map { "\(OwnStrings.appName): \($0.title)" } ?? OwnStrings.appName)
      menu = NSMenu()
      menu.autoenablesItems = false
      if let own { menu.addItem(NSMenuItem.sectionHeader(title: own.title)) }
      let open = NSMenuItem(title: OwnStrings.openApp, action: #selector(openWindow), keyEquivalent: "0")
      open.target = self
      menu.addItem(open)
      menu.addItem(.separator())
      let quit = NSMenuItem(title: OwnStrings.quitApp, action: #selector(quit), keyEquivalent: "q")
      quit.target = self
      menu.addItem(quit)
    }
    item.menu = menu
  }

  /// The status item's button (the Snapshot hook draws it).
  var button: NSStatusBarButton? { item.button }

  @objc private func performItem(_ sender: ActionMenuItem) {
    if let a = sender.appAction { onAction(a) }
  }
  @objc private func openWindow() { onOpenWindow() }
  @objc private func quit() { onQuit() }

  func remove() { NSStatusBar.system.removeStatusItem(item) }
}

/// The few words Swift says with no view at all (no supervisor yet): the app's name and the last-resort menu items.
enum OwnStrings {
  static let appName = "Quina Musical"
  static let openApp = "Obre Quina Musical"
  static let quitApp = "Sortir de Quina Musical"
}
