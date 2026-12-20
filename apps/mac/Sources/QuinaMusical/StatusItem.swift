// The menu-bar extra (D350, D369 (4)): one template image (the disco ball with a badge per level) that macOS colours
// like every other menu-bar icon (nothing here sets an appearance: the user saw a forced black icon once), «Proves»
// beside it in test mode, and an NSMenu rebuilt from `view.menu` on every view (and when Sparkle finds a new version).
import AppKit

/// The icon (D623: the player app's monochrome badge, the disco ball, in place of the `music.note` symbol) and its
/// badge in one template image (D369 (4)): none (stopped), ▶ (running, all OK), ⋯ (starting or stopping), ⚠ (AVÍS),
/// ⊗ (FALLA, or not set up). Drawn from paths at whatever scale the bar has, so it stays crisp.
func menuBarIcon(_ badge: AppView.Icon.Badge) -> NSImage {
  let size = NSSize(width: 22, height: 18)
  let img = NSImage(size: size, flipped: false) { r in
    guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
    // As tall as the bar's icons (about 18 pt), the hanger included; at the leading edge, as the note was.
    let box = DiscoBall.artBox
    let height = r.height
    drawDiscoBall(in: CGRect(x: 0.5, y: 0, width: height * box.width / box.height, height: height), ctx)
    let name: String? = switch badge {
    case .none: nil
    case .busy: "ellipsis.circle.fill"
    case .ok: "play.circle.fill"
    case .warn: "exclamationmark.triangle.fill"
    case .fail: "xmark.circle.fill"
    }
    if let name, let b = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: 9, weight: .bold)) {
      let br = NSRect(x: r.width - b.size.width - 0.5, y: 0.5, width: b.size.width, height: b.size.height)
      // A cut-out ring around the badge so it reads apart from the ball.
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

extension DiscoBall {
  /// The art's bounds in badge.svg's viewBox (the shapes that show, with their strokes), cut to the viewBox: the
  /// hanger runs up to its top edge.
  static let artBox: CGRect = {
    var box = CGRect.null
    for l in layers where l.shows {
      var b = l.fill ? l.path.boundingBoxOfPath : .null
      if l.lineWidth > 0 {
        b = b.union(l.path.copy(strokingWithWidth: l.lineWidth, lineCap: l.round ? .round : .butt, lineJoin: .miter, miterLimit: 4).boundingBoxOfPath)
      }
      box = box.union(b.applying(transform))
    }
    return box.intersection(CGRect(x: 0, y: 0, width: side, height: side))
  }()
}

/// The disco ball filling `rect` (its art box's shape), in black on transparent as a template image wants it: badge.svg's
/// mask replayed, each white shape painted and each black one cut out (destination-out) inside one transparency layer.
func drawDiscoBall(in rect: CGRect, _ ctx: CGContext) {
  let box = DiscoBall.artBox
  ctx.saveGState()
  ctx.beginTransparencyLayer(auxiliaryInfo: nil)
  // badge.svg's units run down; the image's run up.
  let scale = rect.height / box.height
  ctx.translateBy(x: rect.minX, y: rect.maxY)
  ctx.scaleBy(x: scale, y: -scale)
  ctx.translateBy(x: -box.minX, y: -box.minY)
  ctx.clip(to: CGRect(x: 0, y: 0, width: DiscoBall.side, height: DiscoBall.side))
  ctx.concatenate(DiscoBall.transform)
  ctx.setFillColor(.black)
  ctx.setStrokeColor(.black)
  for l in DiscoBall.layers {
    ctx.setBlendMode(l.shows ? .normal : .destinationOut)
    if l.fill {
      ctx.addPath(l.path)
      ctx.fillPath()
    }
    if l.lineWidth > 0 {
      ctx.setLineWidth(l.lineWidth)
      ctx.setLineCap(l.round ? .round : .butt)
      ctx.addPath(l.path)
      ctx.strokePath()
    }
  }
  ctx.endTransparencyLayer()
  ctx.restoreGState()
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
    if BundlePaths.isDevelopment {
      button.title = "DEV" + (button.title.isEmpty ? "" : " " + button.title)
      if let view { button.setAccessibilityLabel(OwnStrings.forBuild(view.icon.accessibilityLabel)) }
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
  static let appName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Quina Musical"
  static func forBuild(_ title: String) -> String {
    BundlePaths.isDevelopment ? title.replacingOccurrences(of: "Quina Musical", with: appName) : title
  }
  static let openApp = "Obre \(appName)"
  static let quitApp = "Sortir de \(appName)"
}
