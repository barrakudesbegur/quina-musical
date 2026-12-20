// Build-only Dock badge. Keep generated iconsets out of the source tree.
import AppKit

let input = CommandLine.arguments[1]
let output = URL(fileURLWithPath: CommandLine.arguments[2])
guard let icon = NSImage(contentsOfFile: input) else { fatalError("Missing icon") }
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
  for scale in [1, 2] {
    let px = size * scale
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px,
                                  bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                  colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let context = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    context.cgContext.scaleBy(x: CGFloat(px) / 1024, y: CGFloat(px) / 1024)
    icon.draw(in: NSRect(x: 0, y: 0, width: 1024, height: 1024))
    let badge = NSBezierPath(roundedRect: NSRect(x: 126, y: 70, width: 772, height: 322), xRadius: 86, yRadius: 86)
    NSColor.black.setFill()
    badge.fill()
    NSColor.systemOrange.setStroke()
    badge.lineWidth = 28
    badge.stroke()
    let label = NSAttributedString(string: "DEV", attributes: [
      .font: NSFont.systemFont(ofSize: 255, weight: .black), .foregroundColor: NSColor.white,
    ])
    label.draw(at: NSPoint(x: 512 - label.size().width / 2, y: 238 - label.size().height / 2))
    NSGraphicsContext.restoreGraphicsState()
    let name = "icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(name))
  }
}
