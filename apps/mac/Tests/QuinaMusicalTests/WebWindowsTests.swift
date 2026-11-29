// The WKWebView windows (WebWindows.swift, D357, D360): which display each goes on, which links leave them for the
// browser, and a projector screen never taking the person's focus.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

func window(_ id: String, kind: String, displayId: UInt32? = nil) -> AppWindow {
  AppWindow(id: id, kind: kind, title: id, url: "http://localhost:5174/projector/?screen=1", displayId: displayId, fullScreen: kind == "screen")
}

@Suite struct WebWindowPlacement {
  let builtIn = ScreenChoice(id: 1, builtIn: true)
  let hdmi = ScreenChoice(id: 7, builtIn: false)
  let usbc = ScreenChoice(id: 9, builtIn: false)

  @Test func aNamedDisplayOrNone() {
    #expect(displayFor(window("screen-1", kind: "screen", displayId: 9), among: [builtIn, hdmi, usbc]) == 9)
    #expect(displayFor(window("screen-1", kind: "screen", displayId: 1), among: [builtIn, hdmi]) == 1)
    // Its display isn't connected: it waits (never lands on the laptop's own screen).
    #expect(displayFor(window("screen-1", kind: "screen", displayId: 5), among: [builtIn, hdmi]) == nil)
  }

  @Test func unnamedScreenGoesToTheFirstExternalDisplay() {
    #expect(displayFor(window("screen-1", kind: "screen"), among: [builtIn, hdmi, usbc]) == 7)
    #expect(displayFor(window("screen-1", kind: "screen"), among: [builtIn]) == nil)
  }

  @Test func unnamedConsoleGoesToTheBuiltInDisplay() {
    #expect(displayFor(window("console", kind: "console"), among: [hdmi, builtIn]) == 1)
    #expect(displayFor(window("console", kind: "console"), among: [hdmi]) == 7)
  }
}

@Suite struct WebWindowLinks {
  let page = URL(string: "http://localhost:5174/console/")!

  @Test func thePagesOwnOriginStays() {
    #expect(!leavesPage(URL(string: "http://localhost:5174/console/?x=1")!, from: page))
    #expect(!leavesPage(URL(string: "http://localhost:5174/projector/?screen=2")!, from: page))
    #expect(!leavesPage(URL(string: "about:blank")!, from: page))
  }

  @Test func elsewhereGoesToTheBrowser() {
    #expect(leavesPage(URL(string: "https://quina.barrakudesbegur.org/console/")!, from: page))
    #expect(leavesPage(URL(string: "http://localhost:5175/console/")!, from: page))
    #expect(leavesPage(URL(string: "http://192.168.1.20:5174/console/")!, from: page))
    #expect(leavesPage(URL(string: "mailto:x@example.org")!, from: page))
  }

  @Test @MainActor func screensAreBorderlessAndNeverKey() {
    #expect(!ScreenNSWindow(contentRect: .zero, styleMask: [.borderless], backing: .buffered, defer: true).canBecomeKey)
  }
}
