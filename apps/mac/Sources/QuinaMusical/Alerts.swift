// Standard alerts (D369 (1), HIG Alerts): «Cancel·la» always, Esc cancels, never a default button on a destructive
// choice; the caution symbol only where the view says loss is possible (`critical`), the red button only where it
// says `destructive`. One alert at a time, as a sheet on the main window.
import AppKit

@MainActor
final class Alerts {
  private var shown: (id: String?, alert: NSAlert, window: NSWindow)?
  /// Alerts taken away without an answer (the view no longer asks, or a newer one replaced them): their completion
  /// sends nothing.
  private var withdrawn = Set<ObjectIdentifier>()

  /// The NSAlert for an AppAlert, its buttons in the HIG's order (confirm rightmost).
  static func make(_ a: AppAlert) -> NSAlert {
    let alert = NSAlert()
    alert.messageText = a.title
    alert.informativeText = a.message
    alert.alertStyle = a.critical ? .critical : .informational
    let confirm = alert.addButton(withTitle: a.confirm)
    let cancel = alert.addButton(withTitle: a.cancel)
    cancel.keyEquivalent = "\u{1b}"
    if a.destructive {
      confirm.hasDestructiveAction = true
      confirm.keyEquivalent = ""
    }
    return alert
  }

  /// A one-button alert: an ack's message, or a refusal.
  static func makeMessage(_ text: String, button: String) -> NSAlert {
    let alert = NSAlert()
    alert.messageText = text
    alert.alertStyle = .informational
    alert.addButton(withTitle: button)
    return alert
  }

  /// The alert on screen, if any (the test socket clicks its buttons).
  var current: NSAlert? { shown?.alert }
  var currentId: String? { shown?.id }

  /// Shows `a` on `window`; `done(true)` after its confirm button, `done(false)` after «Cancel·la».
  func show(_ a: AppAlert, id: String? = nil, on window: NSWindow, done: @escaping (Bool) -> Void) {
    present(Alerts.make(a), id: id, on: window) { done($0 == .alertFirstButtonReturn) }
  }

  func showMessage(_ text: String, button: String, on window: NSWindow) {
    present(Alerts.makeMessage(text, button: button), id: nil, on: window) { _ in }
  }

  /// Takes the alert with this id away without answering it (the view no longer asks).
  func withdraw(id: String) {
    guard let c = shown, c.id == id else { return }
    take(c.alert, from: c.window)
  }

  private func take(_ alert: NSAlert, from window: NSWindow) {
    withdrawn.insert(ObjectIdentifier(alert))
    window.endSheet(alert.window, returnCode: .cancel)
  }

  private func present(_ alert: NSAlert, id: String?, on window: NSWindow, done: @escaping (NSApplication.ModalResponse) -> Void) {
    // One at a time: the newer question replaces the older (its cancel isn't sent: the person never answered).
    if let c = shown { take(c.alert, from: c.window) }
    shown = (id, alert, window)
    alert.beginSheetModal(for: window) { [weak self] response in
      guard let self else { return }
      if self.shown?.alert === alert { self.shown = nil }
      if self.withdrawn.remove(ObjectIdentifier(alert)) != nil { return }
      done(response)
    }
  }
}
