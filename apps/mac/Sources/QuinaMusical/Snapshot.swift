// The Snapshot hook (plan §1.6), for tests and agents: renders the main window (with its sheet or alert), or
// the menu-bar menu and icon to files, with no Screen Recording permission: the windows draw
// themselves into a bitmap (cacheDisplay) while kept off every screen. Three uses:
//   --fixture <name|file> [--pane <pane>] [--open <what>] [--appearance light|dark] --snapshot <file.png>
//   --snapshot-index <dir>      every image fixtures/index.json lists, light and dark, then quit
//   --snapshot-dir <dir>        the live app: the window after every view from the supervisor, and the menu
// `--open` takes index.json's words: sheet:start, sheet:calibrate:<n>, sheet:addProjector, sheet:<path to a button>,
// alert:<path to a button>, alert:menu.quit, alert:so.output[<option title>], prompt, menu,
// updates:<state> (Sparkle's, which no view carries: `updateState`), copied:<address row id>, scrolledToBottom,
// swift:inputMonitoring, swift:cloudKeyRefused.
import AppKit
import ObjectiveC
import QuartzCore

enum Look: String { case light, dark }

struct SnapshotJob {
  var fixture: URL
  var pane: AppPane?
  var open: String?
  var look: Look
  var out: URL
}

@MainActor
final class Snapshotter {
  /// What the hook can't draw (a real notification needs the person's permission prompt): written as a .txt beside
  /// the would-be image.
  static let notDrawable = ["notify", "notices.firstClose"]
  /// Comandament's Input Monitoring alert, drawn when the fixture's view asks for it (`comandament.permission`).
  static let permissionAlert = "swift:inputMonitoring"
  /// The «sign in again» alert, drawn when the fixture's view asks for it (`estat.signInAgain`, D382).
  static let signInAgainAlert = "swift:cloudKeyRefused"

  // MARK: Running jobs

  func run(_ jobs: [SnapshotJob]) async -> Int {
    var failed = 0
    for job in jobs {
      do { try await render(job) } catch {
        failed += 1
        FileHandle.standardError.write(Data("snapshot \(job.out.lastPathComponent): \(error)\n".utf8))
      }
    }
    return failed
  }

  /// index.json's images, light and dark, into `dir`.
  static func indexJobs(fixtures: URL, dir: URL) throws -> [SnapshotJob] {
    struct Index: Decodable {
      struct Entry: Decodable { var image: String; var fixture: String; var pane: AppPane?; var open: String? }
      var mockups: [Entry]
    }
    let index = try JSONDecoder().decode(Index.self, from: Data(contentsOf: fixtures.appendingPathComponent("index.json")))
    return index.mockups.flatMap { e in
      [Look.light, .dark].map { look in
        SnapshotJob(fixture: fixtures.appendingPathComponent("\(e.fixture).json"), pane: e.pane, open: e.open, look: look,
                    out: dir.appendingPathComponent("\(e.image)-\(look.rawValue).png"))
      }
    }
  }

  private func render(_ job: SnapshotJob) async throws {
    let fixture = try JSONDecoder().decode(AppFixture.self, from: Data(contentsOf: job.fixture))
    let appearance = NSAppearance(named: job.look == .dark ? .darkAqua : .aqua)
    NSApp.appearance = appearance
    let controller = Controller(updates: UpdateModel(installed: Self.installedVersion))
    controller.store.drawsAsKey = true
    controller.offscreen = true
    defer {
      let w = controller.main.window
      for s in w.sheets { w.endSheet(s) }
      w.orderOut(nil)
    }
    controller.store.spotify = fixture.spotify
    controller.show(fixture: fixture.view)
    if let pane = job.pane { controller.store.pane = pane }
    let size = Self.windowSize(fixture: fixture.name, pane: job.pane ?? .estat)
    controller.main.window.setContentSize(size)

    let open = job.open ?? ""
    if open == Self.permissionAlert && fixture.view.comandament.permission == nil {
      try "Not drawn: \(fixture.name)'s view doesn't ask for the Input Monitoring alert (comandament.permission, M7).\n"
        .write(to: job.out.deletingPathExtension().appendingPathExtension("txt"), atomically: true, encoding: .utf8)
      return
    }
    if Self.notDrawable.contains(open) {
      try "Not drawn by the Snapshot hook: \(open) (\(fixture.name)).\n".write(to: job.out.deletingPathExtension().appendingPathExtension("txt"), atomically: true, encoding: .utf8)
      return
    }
    if open == "menu" {
      try Self.writeMenu(fixture.view, look: job.look, to: job.out)
      return
    }
    controller.main.show()
    try await settle()
    // No control holds the focus: the sidebar's selection then draws as a plain fill the hook can draw (focused, it's
    // a material that comes out black).
    controller.main.window.makeFirstResponder(nil)
    try Self.open(open, in: controller, view: fixture.view)
    try await settle()
    try write(Self.image(of: controller.main.window, toolbar: fixture.view.toolbar.primary), to: job.out)
  }

  private func settle() async throws {
    // SwiftUI lays out over a few runloop turns; a sheet animates in.
    try await Task.sleep(for: .milliseconds(900))
  }

  /// The mockups' window sizes (temp/mac-app/mockups/render/src/Scenarios.swift).
  static func windowSize(fixture: String, pane: AppPane) -> NSSize {
    if pane == .comprovacions { return NSSize(width: 980, height: 1000) }
    if fixture.hasPrefix("s01") || pane == .pantalles { return NSSize(width: 980, height: 900) }
    return MainWindowController.defaultSize
  }

  // MARK: Opening what index.json names

  enum OpenError: Error { case unknown(String), notFound(String) }

  /// The images' installed version, whatever this build's is.
  static let installedVersion = "0.1.22"

  /// Every state of «Actualitzacions», by the name after `updates:`.
  static func updateState(_ name: String, in model: UpdateModel) -> Bool {
    let new = FoundUpdate(version: "0.1.23", notes: "Quina Musical 0.1.23 per a Mac (1a2b3c4d).")
    let checked = Calendar.current.date(bySettingHour: 18, minute: 5, second: 0, of: Date()) ?? Date()
    let phase: UpdatePhase
    switch name {
    case "never": return true
    case "upToDate": model.answered(nil, at: checked); return true
    case "checking": model.phase = .checking; return true
    case "failedCheck": model.phase = .failed(UpdateFailure(step: .check, reason: .network)); return true
    case "available": phase = .idle
    case "downloading": phase = .downloading(done: 36_400_000, total: 88_300_000)
    case "extracting": phase = .extracting(0.7)
    case "ready": phase = .ready
    case "installing": phase = .installing
    case "failedDownload": phase = .failed(UpdateFailure(step: .download, reason: .network))
    case "failedInstall": phase = .failed(UpdateFailure(step: .install, reason: .damaged))
    default: return false
    }
    model.answered(new, at: checked)
    model.phase = phase
    return true
  }

  static func open(_ open: String, in c: Controller, view v: AppView) throws {
    if open.isEmpty { return }
    if open == "spotify-keychain" { c.store.spotifyNeedsPermission = true; return }
    if open.hasPrefix("updates:") {
      guard updateState(String(open.dropFirst(8)), in: c.store.updates) else { throw OpenError.unknown(open) }
      return
    }
    if open == "prompt" || open == permissionAlert || open == signInAgainAlert { c.apply(v); return }
    if open == "scrolledToBottom" { c.store.scrolledToBottom = true; return }
    if open.hasPrefix("copied:") {
      let id = String(open.dropFirst(7))
      let rows = v.adreces.sections.flatMap(\.rows) + v.pantalles.screens.flatMap(\.addresses)
      guard let row = rows.first(where: { $0.id == id }), case .copy(let text) = row.copy.action else { throw OpenError.notFound(open) }
      c.store.copiedText = text
      return
    }
    if open == "sheet:spotifyJam", let link = c.store.spotify?.route?.invitation {
      c.perform(.sheet(.qr(SpotifySection.jamQR(link))))
      return
    }
    if open == "sheet:start" { c.perform(.sheet(.start)); return }
    if open == "sheet:addProjector" { c.perform(.sheet(.addProjector)); return }
    if open.hasPrefix("sheet:calibrate:"), let n = Int(open.dropFirst(16)) { c.perform(.sheet(.calibrate(screen: n))); return }
    if open == "alert:menu.quit" { c.perform(try quitAction(v)); return }
    if open.hasPrefix("alert:so.output[") {
      let title = String(open.dropFirst(16).dropLast())
      guard let o = v.so.output.options.first(where: { $0.title.hasPrefix(title) }) else { throw OpenError.notFound(open) }
      c.perform(o.action)
      return
    }
    if open.hasPrefix("alert:") || open.hasPrefix("sheet:") {
      c.perform(try button(at: String(open.drop(while: { $0 != ":" }).dropFirst()), in: v).action)
      return
    }
    throw OpenError.unknown(open)
  }

  nonisolated static func quitAction(_ v: AppView) throws -> AppAction {
    for entry in v.menu {
      if case .item(_, _, _, let action) = entry, case .cmd(let cmd, _) = action, cmd.name == "quit" { return action }
    }
    throw OpenError.notFound("menu.quit")
  }

  /// The AppButton at a path like `estat.banners[0].action` or `pantalles.screens[1].remove`.
  nonisolated static func button(at path: String, in v: AppView) throws -> AppButton {
    var node = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(v))
    for part in path.split(separator: ".") {
      var name = Substring(part)
      var indexes: [Int] = []
      while let open = name.lastIndex(of: "["), name.hasSuffix("]"), let i = Int(name[name.index(after: open)..<name.index(before: name.endIndex)]) {
        indexes.insert(i, at: 0)
        name = name[..<open]
      }
      guard let next = node[String(name)] else { throw OpenError.notFound(path) }
      node = next
      for i in indexes {
        guard case .array(let a) = node, a.indices.contains(i) else { throw OpenError.notFound(path) }
        node = a[i]
      }
    }
    return try JSONDecoder().decode(AppButton.self, from: JSONEncoder().encode(node))
  }

  // MARK: Drawing

  /// A window drawn into a bitmap, frame and toolbar included, with its sheet (or alert) composited where it sits.
  /// `toolbar`: the button in the window's toolbar (ToolbarButton), whose glass capsule the hook draws itself.
  static func image(of window: NSWindow, toolbar: AppButton?) -> CGImage? {
    guard let frame = draw(window, toolbar: toolbar) else { return nil }
    guard let sheet = window.attachedSheet, let sheetImage = draw(sheet, toolbar: nil) else { return frame }
    let scale = CGFloat(frame.width) / window.frame.width
    let ctx = CGContext(data: nil, width: frame.width, height: frame.height, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(frame, in: CGRect(x: 0, y: 0, width: frame.width, height: frame.height))
    // The window behind a sheet is dimmed, as macOS does.
    ctx.setFillColor(CGColor(gray: 0, alpha: 0.12))
    ctx.fill(CGRect(x: 0, y: 0, width: frame.width, height: frame.height))
    let r = sheet.frame
    let x = (r.minX - window.frame.minX) * scale
    let y = (r.minY - window.frame.minY) * scale
    let sheetRect = CGRect(x: x, y: y, width: r.width * scale, height: r.height * scale)
    ctx.saveGState()
    ctx.addPath(CGPath(roundedRect: sheetRect, cornerWidth: 20 * scale, cornerHeight: 20 * scale, transform: nil))
    ctx.clip()
    ctx.draw(sheetImage, in: sheetRect)
    ctx.restoreGState()
    return ctx.makeImage()
  }

  private static func draw(_ window: NSWindow, toolbar: AppButton?) -> CGImage? {
    guard let root = window.contentView?.superview ?? window.contentView else { return nil }
    root.layoutSubtreeIfNeeded()
    root.displayIfNeeded()
    guard let rep = root.bitmapImageRepForCachingDisplay(in: root.bounds) else { return nil }
    root.cacheDisplay(in: root.bounds, to: rep)
    if #available(macOS 26, *) {
      // The main window only (it has a title in its toolbar): a sheet's Form draws itself.
      let titles = all(root, "NSToolbarTitleView")
      if !titles.isEmpty, let ns = NSGraphicsContext(bitmapImageRep: rep) {
        fill(root.bounds, in: root, ns.cgContext)
        for scroll in all(root, "HostingScrollView") { (scroll as? NSScrollView)?.documentView.map { drawThroughLayers($0, in: root, onto: rep) } }
      }
      drawGlass(in: root, toolbar: toolbar, onto: rep)
      for title in titles { drawThroughLayers(title, in: root, onto: rep) }
      drawAlertContent(in: root, onto: rep)
    }
    return rep.cgImage
  }

  /// An alert (macOS 26+) is a glass panel whose labels and buttons draw only through their layers.
  private static func drawAlertContent(in root: NSView, onto rep: NSBitmapImageRep) {
    func all(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap(all) }
    let contents = all(root).filter { String(describing: type(of: $0)) == "_NSAlertContentView" }
    guard !contents.isEmpty, let ns = NSGraphicsContext(bitmapImageRep: rep) else { return }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ns
    for content in contents {
      root.effectiveAppearance.performAsCurrentDrawingAppearance {
        NSColor.windowBackgroundColor.setFill()
        NSBezierPath(roundedRect: content.convert(content.bounds, to: root), xRadius: 26, yRadius: 26).fill()
      }
      if let image = layerImage(of: content) { ns.cgContext.draw(image, in: content.convert(content.bounds, to: root)) }
    }
    NSGraphicsContext.restoreGraphicsState()
  }

  /// A pane's grouped Form, or the window's title, through its layers over the window's background: on macOS 27
  /// cacheDisplay leaves them all blank while the toolbar's button is prominent (its tinted glass).
  private static func drawThroughLayers(_ view: NSView, in root: NSView, onto rep: NSBitmapImageRep) {
    guard let ns = NSGraphicsContext(bitmapImageRep: rep),
          let image = visibleLayerImage(of: view, scale: CGFloat(rep.pixelsWide) / rep.size.width) else { return }
    let rect = view.convert(shown(view), to: root)
    fill(rect, in: root, ns.cgContext)
    ns.cgContext.draw(image, in: rect)
  }

  private static func fill(_ rect: NSRect, in root: NSView, _ ctx: CGContext) {
    root.effectiveAppearance.performAsCurrentDrawingAppearance {
      ctx.setFillColor(NSColor.windowBackgroundColor.cgColor)
      ctx.fill(rect)
    }
  }

  /// Every view of this class under `root`, itself included.
  private static func all(_ root: NSView, _ className: String) -> [NSView] {
    (String(describing: type(of: root)) == className ? [root] : []) + root.subviews.flatMap { all($0, className) }
  }

  /// A view that doesn't clip can say more than its own bounds is visible.
  private static func shown(_ view: NSView) -> NSRect { view.visibleRect.intersection(view.bounds) }

  /// The part of `view` that shows, drawn through its layers without their materials (they come out as black boxes).
  /// `under` draws in the view's own coordinates first.
  private static func visibleLayerImage(of view: NSView, scale: CGFloat, under: (NSGraphicsContext) -> Void = { _ in }) -> CGImage? {
    let visible = shown(view)
    guard visible.width > 0, visible.height > 0, let layer = view.layer,
          let ctx = CGContext(data: nil, width: Int(visible.width * scale), height: Int(visible.height * scale), bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
    ctx.scaleBy(x: scale, y: scale)
    if view.isFlipped {
      ctx.translateBy(x: 0, y: visible.height)
      ctx.scaleBy(x: 1, y: -1)
    }
    ctx.translateBy(x: -visible.minX, y: -visible.minY)
    var hidden: [CALayer] = []
    func hideMaterials(_ l: CALayer) {
      if !l.isHidden, l.delegate is NSVisualEffectView || String(describing: type(of: l)).contains("Backdrop") { l.isHidden = true; hidden.append(l) }
      l.sublayers?.forEach(hideMaterials)
    }
    hideMaterials(layer)
    let filled = fillVibrant(layer, in: view)
    under(NSGraphicsContext(cgContext: ctx, flipped: view.isFlipped))
    layer.render(in: ctx)
    hidden.forEach { $0.isHidden = false }
    filled.forEach { $0.0.fillColor = $0.1 }
    return ctx.makeImage()
  }

  /// A symbol's colours in a sidebar are shapes the window server fills with a colour matrix of what's behind them,
  /// which a layer drawn by itself leaves white: those shapes filled with the matrix's answer for the window's
  /// background. Returns each with the fill it had.
  private static func fillVibrant(_ root: CALayer, in view: NSView) -> [(CAShapeLayer, CGColor?)] {
    var behind: [CGFloat] = [1, 1, 1, 1]
    view.effectiveAppearance.performAsCurrentDrawingAppearance {
      if let c = NSColor.windowBackgroundColor.usingColorSpace(.sRGB) { behind = [c.redComponent, c.greenComponent, c.blueComponent, 1] }
    }
    var changed: [(CAShapeLayer, CGColor?)] = []
    func visit(_ l: CALayer) {
      if let filter = l.filters?.first as? NSObject, String(describing: filter) == "vibrantColorMatrix", let value = filter.value(forKey: "inputColorMatrix") as? NSValue {
        var m = [Float](repeating: 0, count: 20)
        var size = 0
        NSGetSizeAndAlignment(value.objCType, &size, nil)
        if size == MemoryLayout<Float>.size * m.count { value.getValue(&m, size: size) }
        func channel(_ row: Int) -> CGFloat {
          var sum = CGFloat(m[row * 5 + 4])
          for i in 0..<4 { sum += CGFloat(m[row * 5 + i]) * behind[i] }
          return min(max(sum, 0), 1)
        }
        let color = CGColor(srgbRed: channel(0), green: channel(1), blue: channel(2), alpha: 1)
        for case let shape as CAShapeLayer in l.sublayers ?? [] {
          changed.append((shape, shape.fillColor))
          shape.fillColor = color
        }
      }
      l.sublayers?.forEach(visit)
    }
    visit(root)
    return changed
  }

  /// The sidebar's words and symbols take their colour from the window server too (drawn by themselves they're black):
  /// each one again in the label colour, or white on the selected row.
  private static func drawSidebarWords(of table: NSTableView, in root: NSView, scale: CGFloat, onto ctx: CGContext) {
    func inks(_ l: CALayer) -> [CALayer] {
      (["ImageLayer", "CGDrawingLayer"].contains(String(describing: type(of: l))) ? [l] : []) + (l.sublayers ?? []).flatMap(inks)
    }
    for row in 0..<table.numberOfRows {
      guard let rowView = table.rowView(atRow: row, makeIfNecessary: false), let rowLayer = rowView.layer else { continue }
      var color = CGColor.white
      if !table.selectedRowIndexes.contains(row) { root.effectiveAppearance.performAsCurrentDrawingAppearance { color = NSColor.labelColor.cgColor } }
      for ink in inks(rowLayer) where !ink.bounds.isEmpty {
        guard let c = CGContext(data: nil, width: Int(ceil(ink.bounds.width * scale)), height: Int(ceil(ink.bounds.height * scale)), bitsPerComponent: 8, bytesPerRow: 0,
                                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { continue }
        c.scaleBy(x: scale, y: scale)
        c.translateBy(x: 0, y: ink.bounds.height)
        c.scaleBy(x: 1, y: -1)
        ink.render(in: c)
        c.setBlendMode(.sourceIn)
        c.setFillColor(color)
        c.fill(ink.bounds)
        if let image = c.makeImage() { ctx.draw(image, in: rowView.convert(ink.convert(ink.bounds, to: rowLayer), to: root)) }
      }
    }
  }

  /// Liquid Glass (macOS 26+: the sidebar) is the window server's material, and the lists inside it draw only
  /// through their layers: draw each glass as the window's background colour, then each list's layer on top.
  @available(macOS 26, *)
  private static func drawGlass(in root: NSView, toolbar: AppButton?, onto rep: NSBitmapImageRep) {
    func all(_ v: NSView) -> [NSView] { [v] + v.subviews.flatMap(all) }
    let glasses = all(root).compactMap { $0 as? NSGlassEffectView }.filter { !$0.isHiddenOrHasHiddenAncestor && $0.bounds.height > 100 && $0.bounds.width > 100 }
    guard !glasses.isEmpty, let ns = NSGraphicsContext(bitmapImageRep: rep) else { return }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ns
    let scale = CGFloat(rep.pixelsWide) / rep.size.width
    for g in glasses {
      let r = g.convert(g.bounds, to: root)
      root.effectiveAppearance.performAsCurrentDrawingAppearance {
        let shape = NSBezierPath(roundedRect: r, xRadius: g.cornerRadius, yRadius: g.cornerRadius)
        NSColor.windowBackgroundColor.setFill()
        shape.fill()
        NSColor.labelColor.withAlphaComponent(0.05).setFill()
        shape.fill()
      }
      // Its AppKit content (an alert's text and buttons) draws itself; lists draw only through their layers (below).
      if let content = g.contentView, let contentRep = content.bitmapImageRepForCachingDisplay(in: content.bounds) {
        content.cacheDisplay(in: content.bounds, to: contentRep)
        contentRep.draw(in: content.convert(content.bounds, to: root), from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
      }
      for table in all(g).compactMap({ $0 as? NSTableView }) {
        // The selection's material is hidden with the others: its plain colour under the row instead.
        let image = visibleLayerImage(of: table, scale: scale) { cg in
          NSGraphicsContext.saveGraphicsState()
          NSGraphicsContext.current = cg
          root.effectiveAppearance.performAsCurrentDrawingAppearance {
            for row in table.selectedRowIndexes {
              guard let rowView = table.rowView(atRow: row, makeIfNecessary: false) else { continue }
              NSColor.selectedContentBackgroundColor.setFill()
              NSBezierPath(roundedRect: rowView.frame.insetBy(dx: 10, dy: 0), xRadius: 8, yRadius: 8).fill()
            }
          }
          NSGraphicsContext.restoreGraphicsState()
        }
        if let image { ns.cgContext.draw(image, in: table.convert(shown(table), to: root)) }
        drawSidebarWords(of: table, in: root, scale: scale, onto: ns.cgContext)
      }
    }
    // The toolbar's button is a SwiftUI glass capsule (ToolbarButtonStyle) with no view of its own to draw: its capsule
    // as a plain fill under its words (the accent colour when prominent, as the glass is tinted), drawn with the bar.
    if let toolbar {
      // The last item: the sidebar's own toggle and the space beside it are items too.
      let hosts = all(root).filter { $0.superview.map { String(describing: type(of: $0)) == "NSToolbarItemViewer" } == true }
      if let host = hosts.max(by: { $0.convert($0.bounds, to: root).minX < $1.convert($1.bounds, to: root).minX }) {
        let r = host.convert(host.bounds, to: root)
        let capsule = NSBezierPath(roundedRect: r, xRadius: r.height / 2, yRadius: r.height / 2)
        root.effectiveAppearance.performAsCurrentDrawingAppearance {
          if toolbar.style == .prominent && toolbar.enabled {
            NSColor.controlAccentColor.setFill()
            capsule.fill()
          } else {
            NSColor.controlColor.setFill()
            capsule.fill()
            NSColor.separatorColor.setStroke()
            capsule.stroke()
          }
        }
      }
    }
    // The title bar (window buttons, title, toolbar) over the glass again.
    for bar in all(root) where String(describing: type(of: bar)) == "NSTitlebarContainerView" {
      guard let barRep = bar.bitmapImageRepForCachingDisplay(in: bar.bounds) else { continue }
      bar.cacheDisplay(in: bar.bounds, to: barRep)
      barRep.draw(in: bar.convert(bar.bounds, to: root), from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
    }
    NSGraphicsContext.restoreGraphicsState()
  }

  /// A view drawn through its layer tree (what the window server would composite, minus materials), at 4×.
  static func layerImage(of view: NSView) -> CGImage? {
    let scale: CGFloat = 4
    guard let layer = view.layer, view.bounds.width > 0, view.bounds.height > 0,
          let ctx = CGContext(data: nil, width: Int(view.bounds.width * scale), height: Int(view.bounds.height * scale), bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
    ctx.scaleBy(x: scale, y: scale)
    if view.isFlipped {
      ctx.translateBy(x: 0, y: view.bounds.height)
      ctx.scaleBy(x: 1, y: -1)
    }
    layer.render(in: ctx)
    return ctx.makeImage()
  }

  private func write(_ image: CGImage?, to url: URL) throws {
    guard let image else { throw OpenError.notFound("no image") }
    try Self.writePNG(image, to: url)
  }

  static func writePNG(_ image: CGImage, to url: URL) throws {
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    let rep = NSBitmapImageRep(cgImage: image)
    guard let data = rep.representation(using: .png, properties: [:]) else { throw OpenError.notFound("png") }
    try data.write(to: url)
  }

  // MARK: The menu-bar menu and icon

  /// The NSMenu built from the view, as text (titles, ⌘ keys, dimmed items), and the icon drawn as macOS draws a
  /// template image on a dark and on a light bar.
  static func writeMenu(_ v: AppView, look: Look, to url: URL) throws {
    let menu = buildMenu(v.menu, target: nil, selector: nil)
    try describe(menu, icon: v.icon).write(to: url.deletingPathExtension().appendingPathExtension("txt"), atomically: true, encoding: .utf8)
    if let icon = iconStrip(v.icon, look: look) { try writePNG(icon, to: url) }
  }

  static func describe(_ menu: NSMenu, icon: AppView.Icon) -> String {
    var lines = ["icon: badge \(icon.badge.rawValue)\(icon.title.map { ", «\($0)» beside it" } ?? ""), VoiceOver «\(icon.accessibilityLabel)»"]
    for item in menu.items {
      if item.isSeparatorItem { lines.append("  ———"); continue }
      if item.isSectionHeader { lines.append("  [\(item.title)]"); continue }
      let key = item.keyEquivalent.isEmpty ? "" : "  ⌘\(item.keyEquivalent.uppercased())"
      lines.append("  \(item.isEnabled ? "  " : "· ")\(item.title)\(key)\(item.isEnabled ? "" : "  (dimmed)")")
    }
    return lines.joined(separator: "\n") + "\n"
  }

  /// The template icon (and «Proves») on a strip of bar: white on this Mac's dark bar, black on a light one; the
  /// bar's colour follows `look` here only so both are seen.
  static func iconStrip(_ icon: AppView.Icon, look: Look) -> CGImage? {
    let image = menuBarIcon(icon.badge)
    let title = icon.title ?? ""
    let font = NSFont.menuBarFont(ofSize: 0)
    let tint: NSColor = look == .dark ? .white : .black
    let titleSize = (title as NSString).size(withAttributes: [.font: font])
    let size = NSSize(width: 12 + image.size.width + (title.isEmpty ? 0 : 4 + titleSize.width) + 12, height: 24)
    let scale: CGFloat = 4
    let ctx = CGContext(data: nil, width: Int(size.width * scale), height: Int(size.height * scale), bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.scaleBy(x: scale, y: scale)
    ctx.setFillColor(look == .dark ? CGColor(srgbRed: 0.10, green: 0.10, blue: 0.11, alpha: 1) : CGColor(srgbRed: 0.93, green: 0.93, blue: 0.94, alpha: 1))
    ctx.fill(CGRect(origin: .zero, size: size))
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    let tinted = NSImage(size: image.size, flipped: false) { r in
      image.draw(in: r)
      tint.set()
      r.fill(using: .sourceAtop)
      return true
    }
    tinted.draw(in: NSRect(x: 12, y: (size.height - image.size.height) / 2, width: image.size.width, height: image.size.height))
    if !title.isEmpty {
      (title as NSString).draw(at: NSPoint(x: 12 + image.size.width + 4, y: (size.height - titleSize.height) / 2),
                               withAttributes: [.font: font, .foregroundColor: tint])
    }
    NSGraphicsContext.restoreGraphicsState()
    return ctx.makeImage()
  }
}

// MARK: The active look

/// Snapshot runs only (their own process, never the app): windows draw with their active, key look although the app
/// is never activated (it mustn't take focus from the person at the Mac), as the mockups were drawn (their Render.swift).
@MainActor
func drawWindowsAsActive() {
  let yes: @convention(block) (AnyObject) -> Bool = { _ in true }
  let imp = imp_implementationWithBlock(yes)
  for sel in ["isKeyWindow", "isMainWindow", "_hasActiveAppearance", "_hasActiveAppearanceIgnoringKeyFocus", "_hasKeyAppearance", "_hasMainAppearance", "_isKeyWindowIgnoringFocus"] {
    let s = NSSelectorFromString(sel)
    if let m = class_getInstanceMethod(NSWindow.self, s) {
      class_replaceMethod(NSWindow.self, s, imp, method_getTypeEncoding(m))
    }
  }
  if let m = class_getInstanceMethod(NSApplication.self, #selector(getter: NSApplication.isActive)) {
    class_replaceMethod(NSApplication.self, #selector(getter: NSApplication.isActive), imp, method_getTypeEncoding(m))
  }
}

// MARK: The live hook

/// `--snapshot-dir`: after every view from the supervisor (debounced), the main window as `<n>-<code>-<pane>.png` and
/// the menu as text, so an agent can follow a real run without Screen Recording.
@MainActor
final class LiveSnapshots {
  private let dir: URL
  private var counter = 0
  private var pending: DispatchWorkItem?

  init(dir: URL) { self.dir = dir }

  func viewChanged(_ v: AppView, controller: Controller) {
    pending?.cancel()
    let work = DispatchWorkItem { [weak self, weak controller] in
      MainActor.assumeIsolated {
        guard let self, let controller else { return }
        self.counter += 1
        let base = String(format: "%03d-%@-%@", self.counter, v.code, controller.store.pane.rawValue)
        if controller.main.isOpen, let image = Snapshotter.image(of: controller.main.window, toolbar: v.toolbar.primary) {
          try? Snapshotter.writePNG(image, to: self.dir.appendingPathComponent("\(base).png"))
        }
        let menu = buildMenu(controller.menu, target: nil, selector: nil)
        try? Snapshotter.describe(menu, icon: v.icon).write(to: self.dir.appendingPathComponent("\(base)-menu.txt"), atomically: true, encoding: .utf8)
        // The status item as this Mac's menu bar draws it (the button's own drawing, in the bar's appearance).
        if let bar = controller.statusItem?.button?.window?.contentView, let image = Snapshotter.layerImage(of: bar) {
          try? Snapshotter.writePNG(image, to: self.dir.appendingPathComponent("\(base)-status-item.png"))
        }
      }
    }
    pending = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6, execute: work)
  }
}
