# The Mac app's form (D350, D357), researched and prototyped on this Mac, 29 Nov 2026

By an orchestrator's research agent, after the user chose a plain macOS look (D357). Prototypes lived in a scratch folder; the repo was untouched.

## Recommendation

A small native app: an AppKit shell with SwiftUI content, compiled from a `Package.swift` with `swift build` (no Xcode project), assembled and signed by a TypeScript script in the repo, all from one `npm run mac`. The app spawns one long-lived Node "supervisor" that runs the engine, the relay, the link, the Wii remote (node-hid), the preflight, and every rule and word the window shows. The two talk newline-delimited JSON over a Unix socket. Swift only does what only Swift can do: the menu-bar icon and menu, the window drawn with standard controls (SwiftUI's grouped `Form`, which looks like System Settings), notifications, the media keys (`MPRemoteCommandCenter`), keeping the Mac awake, placing windows on displays, and supervising and reattaching to Node.

Why: the risky points work natively without permissions or a paid account, tested: the media keys reached a menu-bar-only app while another app was in front, with no Accessibility or Input Monitoring permission; an ad-hoc-signed local build posts notifications, and their permission survived a rebuild. The bundle is about 120 KB (Electron 258 MB, which failed both tests out of the box before D357).

On Swift as a second language (the setup session's pushback): Swift stays a dumb view. Node sends a TypeScript-computed view model, Catalan labels included; Swift renders it and sends back commands. Logic and strings stay in TypeScript under `node --test`; Swift stays at about 1,000–1,500 lines.

On Chrome: move the laptop's own projector screens and Console into WKWebView windows inside the app, removing Chrome from the night laptop, after a half-day check on a real second display (the drum's look and landing timing in WebKit against Chrome).

## Comparison of the native options

| | AppKit shell + SwiftUI content (recommended) | SwiftUI only (`MenuBarExtra` + `Window`) | AppKit only |
|---|---|---|---|
| Menu-bar-only mode | `NSStatusItem` + `NSMenu` rebuilt from Node's state; activation policy `.accessory` with the window closed, `.regular` while open (tested) | `MenuBarExtra` with `LSUIElement` (tested); opening a window or sheet from non-view code is awkward | as the left column (tested) |
| Control window | `NSWindow` hosting SwiftUI views (`Form(.grouped)`, `Toggle`, `Picker`, `List`, sheets); the QR from CoreImage (tested) | the same views, less glue | `NSStackView`/`NSTableView` by hand, about 3× the code |
| Builds with Command Line Tools only | yes, if the SwiftUI code avoids `@State`, `@Entry` and `#Preview` (tested) | same restriction (tested) | yes (tested) |
| Maintenance | small declarative views, closest to Svelte; glue in AppKit | least code, lifecycle corners need AppKit anyway | the most Swift |

The same in every native option:

| Requirement | How |
|---|---|
| Media keys with another app in front | `MPRemoteCommandCenter` with `nowPlayingInfo` and `playbackState = .playing`: ⏯ arrives as `togglePlayPause`, ⏭ as `nextTrack`; no permission needed (tested). A `CGEventTap` would need Accessibility or Input Monitoring and wouldn't stop ⏯ reaching Music.app |
| Notifications | `UNUserNotificationCenter` in a real bundle; ad-hoc signing works and the system asks once; refused from a temp folder (tested); the permission is kept per bundle id across rebuilds (tested) |
| Talking to Node | a Unix socket with newline-delimited JSON, typed in `@quina/protocol` with a small `Codable` copy in Swift; no port, not on the LAN; Node survives an app crash and the relaunched app reattaches |
| Supervising Node | `Process` with a termination handler and restart (tested: about 1 s); Node's Homebrew path written into the app at build time (a Finder-launched app has no shell PATH); optionally a LaunchAgent with `KeepAlive {SuccessfulExit: false}` |
| Keeping awake, App Nap | `ProcessInfo.beginActivity` (idle system and display sleep disabled, latency-critical) replaces caffeinate; Node's audio clock steady with the window closed (about 35 s tested) |
| Audio device | entirely in Node: node-web-audio-api 2.3.0 loads from its prebuilt binary, lists outputs, has `setSinkId` (tested) |
| Wii remote | node-hid 3.4.0 loads from its prebuilt binary (tested: 19 HID devices listed) |
| Build and size | `swift build -c release` about 8 s with Xcode, 34 s with Command Line Tools only; a TypeScript step writes `Info.plist`, copies the binary and signs; binary 116–161 KB |

## WKWebView windows instead of Chrome on the night laptop

The pages play no sound after D348. Better: the app puts each local screen on its display itself (a borderless window per `NSScreen`, cursor hidden; Chrome's kiosk can't choose a display); the Chrome profiles, flags, setup step and preflight checks go; Chrome can't update itself or take the media keys. Needs code: `inactiveSchedulingPolicy = .none` (no throttling when covered), `isInspectable = true` (devtools through Safari), a reload when the web process dies, opening `window.open` links in the browser. Could break: the projector page has only been checked in Chrome (the Safari 18 lint covers player, console, ui and ds, not stage); the e2e runs Chrome only, so a Playwright WebKit project is needed for the stage pages; the drum's look might differ from the agreed boards; an app crash blanks the local screens for a second or two (the music doesn't stop: Node is separate). Online projectors on other computers stay in their own browsers.

## Risks for a 4-week timeline

1. Command Line Tools-only builds: in the macOS 27 SDK `@State` is a macro whose plugin ships only with Xcode; model state in `@Observable` classes (that works) and refuse `@State`, `@Entry` and `#Preview` with a grep check, or require Xcode on every building laptop.
2. Permissions lost on rebuild with ad-hoc signing: the designated requirement is the code hash, so Input Monitoring or Accessibility grants drop on any change. It matters only if the Wii remote needs Input Monitoring (unknown until 22 Dec; the media-key route needs none). A fixed self-signed certificate keeps the requirement stable across builds (tested with a throwaway keychain); setup could create it once.
3. Media keys taken by another app (whichever last played: Music, Spotify, a YouTube tab): the app re-asserts Now Playing at start and at each scene change, the preflight warns about running media apps or "Use F1, F2… as standard function keys", Now Playing stays generic.
4. Notifications are refused from /private/tmp: the build output lives in the repo or ~/Applications; Focus hides them; the menu-bar icon is the backstop.
5. Not verified: macOS's Local Network prompt for the relay's LAN listener under an app; long-run App Nap (a 3-hour soak); the real Wii remote (22 Dec).
6. Swift as a second language: contained by the dumb-view rule; a macOS CI job is free on a public repo; the menu can be smoke-tested through System Events.

## Tried

An AppKit prototype (one `swiftc` file, ad-hoc signed, about 5 s to build): a menu-bar item, a WKWebView window showing a page served by its Node child, notifications, media keys forwarded to Node in about 2 ms with another app in front and no permissions; a killed child restarted; force-killing the app left no orphan. A SwiftUI prototype (SwiftPM, `MenuBarExtra`, a grouped `Form`): built and ran; with Command Line Tools only it failed on `@State` and built once `@State` was removed. A self-signed certificate test: the designated requirement stayed the same across two builds. Electron 45.3.2 (before D357): both native modules loaded, but media keys and notifications failed as an app.
