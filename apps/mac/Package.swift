// swift-tools-version: 6.0
// The Mac app's shell (D360, temp/mac-app/plan.md §1.6): AppKit with SwiftUI content, a dumb view of the Node
// supervisor's AppView (packages/protocol/app.ts). Built by `npm run mac` (tools/build.ts) with `swift build -c release`;
// it must build with the Command Line Tools alone, so no `@State`, `@Entry` or `#Preview` (build.ts greps for them).
// Sparkle (D379) updates the app: pinned to one release (bundle.ts SPARKLE_VERSION says the same, and the release
// workflow's generate_appcast comes from that release); build.ts copies Sparkle.framework into Contents/Frameworks,
// where the executable's rpath finds it.
import PackageDescription

let package = Package(
  name: "QuinaMusical",
  platforms: [.macOS(.v15)],
  dependencies: [
    .package(url: "https://github.com/sparkle-project/Sparkle", exact: "2.10.1"),
  ],
  targets: [
    .executableTarget(
      name: "QuinaMusical",
      dependencies: [.product(name: "Sparkle", package: "Sparkle")],
      path: "Sources/QuinaMusical",
      swiftSettings: [.swiftLanguageMode(.v5)],
      linkerSettings: [.unsafeFlags(["-Xlinker", "-rpath", "-Xlinker", "@executable_path/../Frameworks"])]
    ),
    .testTarget(
      name: "QuinaMusicalTests",
      dependencies: ["QuinaMusical", .product(name: "Sparkle", package: "Sparkle")],
      path: "Tests/QuinaMusicalTests",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
  ]
)
