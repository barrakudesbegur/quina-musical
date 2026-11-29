// swift-tools-version: 6.0
// The Mac app's shell (D360, temp/mac-app/plan.md §1.6): AppKit with SwiftUI content, a dumb view of the Node
// supervisor's AppView (packages/protocol/app.ts). Built by `npm run mac` (tools/build.ts) with `swift build -c release`;
// it must build with the Command Line Tools alone, so no `@State`, `@Entry` or `#Preview` (build.ts greps for them).
import PackageDescription

let package = Package(
  name: "QuinaMusical",
  platforms: [.macOS(.v15)],
  targets: [
    .executableTarget(
      name: "QuinaMusical",
      path: "Sources/QuinaMusical",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
    .testTarget(
      name: "QuinaMusicalTests",
      dependencies: ["QuinaMusical"],
      path: "Tests/QuinaMusicalTests",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
  ]
)
