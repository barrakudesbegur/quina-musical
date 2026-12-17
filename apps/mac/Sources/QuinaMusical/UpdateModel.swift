// What the app knows about its updates (Updates.swift feeds it, Configuració › «Actualitzacions» draws it), and the
// row it draws as a pure function of it (updateRow, tested state by state). The words are the view's
// (AppUpdateWords, packages/protocol/app.ts); which of them shows is decided here: only the app hears Sparkle.
import Foundation
import Observation
import Sparkle

/// What Sparkle is doing now. At rest (`idle`), what shows is what the last answer was: `UpdateModel.found`, else
/// `checkedAt`, else no check yet.
enum UpdatePhase: Equatable {
  case idle
  case checking
  /// `total`: the server's content length, or nil when it gave none.
  case downloading(done: UInt64, total: UInt64?)
  case extracting(Double)
  case ready
  case installing
  case failed(UpdateFailure)
}

struct UpdateFailure: Equatable {
  enum Step: Equatable { case check, download, install }
  enum Reason: Equatable { case network, feed, damaged, place, permission, macos, other }
  var step: Step
  var reason: Reason

  /// The reason in Sparkle's error (SUErrors.h), or in what it wraps: a network error's own domain says more than
  /// Sparkle's «an error occurred while downloading».
  static func reason(_ error: NSError) -> Reason {
    if let under = error.userInfo[NSUnderlyingErrorKey] as? NSError {
      let r = reason(under)
      if r != .other { return r }
    }
    if error.domain == NSURLErrorDomain { return .network }
    guard error.domain == SUSparkleErrorDomain, let code = SUError(rawValue: OSStatus(error.code)) else { return .other }
    switch code {
    case .appcastParseError, .appcastError, .resumeAppcastError, .invalidFeedURLError: return .feed
    case .signatureError, .validationError, .unarchivingError, .notValidUpdateError: return .damaged
    case .runningFromDiskImageError, .runningTranslocated: return .place
    case .authenticationFailure, .installationAuthorizeLaterError, .installationWriteNoPermissionError: return .permission
    default: return .other
    }
  }
}

/// A version newer than this app, and its notes when the appcast has any.
struct FoundUpdate: Equatable {
  var version: String
  var notes: String?
}

/// What the section's buttons ask for.
enum UpdateStep: String, Equatable {
  case check, download, install, cancel
}

@MainActor
@Observable
final class UpdateModel {
  /// This app's version.
  let installed: String
  private(set) var found: FoundUpdate?
  /// The last check that got an answer.
  private(set) var checkedAt: Date?
  var phase: UpdatePhase = .idle
  /// `found` changed: the menus carry it too.
  @ObservationIgnored var onFound: () -> Void = {}
  /// Where the last answer is kept between launches, so a version found before a relaunch is still marked after it.
  @ObservationIgnored private let defaults: UserDefaults?

  private enum Key {
    static let checkedAt = "updateCheckedAt", version = "updateFoundVersion", notes = "updateFoundNotes"
  }

  init(installed: String = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev", defaults: UserDefaults? = nil) {
    self.installed = installed
    self.defaults = defaults
    checkedAt = defaults?.object(forKey: Key.checkedAt) as? Date
    if let version = defaults?.string(forKey: Key.version), Self.newer(version, than: installed) {
      found = FoundUpdate(version: version, notes: defaults?.string(forKey: Key.notes))
    }
  }

  /// By Sparkle's own comparison, as it chooses an update.
  static func newer(_ version: String, than installed: String) -> Bool {
    SUStandardVersionComparator.default.compareVersion(installed, toVersion: version) == .orderedAscending
  }

  /// A check's answer: a newer version, or none.
  func answered(_ update: FoundUpdate?, at now: Date = Date()) {
    let changed = found != update
    found = update
    checkedAt = now
    defaults?.set(now, forKey: Key.checkedAt)
    defaults?.set(update?.version, forKey: Key.version)
    defaults?.set(update?.notes, forKey: Key.notes)
    if changed { onFound() }
  }

  /// Something is going on (or waits for «Instal·la i reinicia»): another check would only show the same.
  var busy: Bool {
    switch phase {
    case .idle, .failed: false
    case .checking, .downloading, .extracting, .ready, .installing: true
    }
  }
}

// MARK: The row

/// The section's status row: one line of state, what goes under it, and its button.
struct UpdateRow: Equatable {
  enum Mark: Equatable { case none, ok, update, busy, warn }
  struct Button: Equatable { var title: String; var step: UpdateStep }
  var mark: Mark
  var title: String
  var detail: String?
  /// 0–1: a bar under the title.
  var progress: Double?
  var button: Button?
}

/// The row for a phase. `cancel`: `common.cancel`.
func updateRow(phase: UpdatePhase, found: FoundUpdate?, checkedAt: Date?, words w: AppUpdateWords, cancel: String) -> UpdateRow {
  func named(_ text: String) -> String { text.replacingOccurrences(of: "{version}", with: found?.version ?? "").trimmingCharacters(in: .whitespaces) }
  switch phase {
  case .idle:
    if found != nil {
      return UpdateRow(mark: .update, title: named(w.available), detail: w.availableDetail, button: .init(title: w.download, step: .download))
    }
    let check = UpdateRow.Button(title: w.check, step: .check)
    guard let checkedAt else { return UpdateRow(mark: .none, title: w.neverChecked, button: check) }
    return UpdateRow(mark: .ok, title: w.upToDate, detail: w.checkedAt.replacingOccurrences(of: "{when}", with: UpdateFormat.when(checkedAt)), button: check)
  case .checking:
    return UpdateRow(mark: .busy, title: w.checking, button: .init(title: cancel, step: .cancel))
  case .downloading(let done, let total):
    var detail: String?
    var progress: Double?
    if let total, total > 0 {
      // The server's length can be wrong either way: the bar never passes its end.
      let shown = min(done, total)
      detail = w.downloaded.replacingOccurrences(of: "{done}", with: UpdateFormat.size(shown)).replacingOccurrences(of: "{total}", with: UpdateFormat.size(total))
      progress = Double(shown) / Double(total)
    } else if done > 0 {
      detail = UpdateFormat.size(done)
    }
    return UpdateRow(mark: progress == nil ? .busy : .update, title: named(w.downloading), detail: detail, progress: progress, button: .init(title: cancel, step: .cancel))
  case .extracting(let share):
    return UpdateRow(mark: .update, title: named(w.extracting), progress: min(max(share, 0), 1))
  case .ready:
    return UpdateRow(mark: .update, title: named(w.ready), detail: w.readyDetail, button: .init(title: w.install, step: .install))
  case .installing:
    return UpdateRow(mark: .busy, title: named(w.installing), detail: w.readyDetail)
  case .failed(let failure):
    let title = switch failure.step {
    case .check: w.failedCheck
    case .download: named(w.failedDownload)
    case .install: named(w.failedInstall)
    }
    let why = switch failure.reason {
    case .network: w.reasons.network
    case .feed: w.reasons.feed
    case .damaged: w.reasons.damaged
    case .place: w.reasons.place
    case .permission: w.reasons.permission
    case .macos: w.reasons.macos
    case .other: w.reasons.other
    }
    // Trying again goes on from what failed: a download or an install downloads again.
    return UpdateRow(mark: .warn, title: title, detail: why, button: .init(title: w.retry, step: failure.step == .check ? .check : .download))
  }
}

/// Dates and sizes as the app's Catalan sentences need them, whatever the Mac's own language.
enum UpdateFormat {
  private static let locale = Locale(identifier: "ca_ES")
  /// «avui, 18:05», «ahir, 18:05», «12 des. 2026, 18:05».
  static func when(_ date: Date) -> String {
    let f = DateFormatter()
    f.locale = locale
    f.dateStyle = .medium
    f.timeStyle = .short
    f.doesRelativeDateFormatting = true
    return f.string(from: date)
  }
  /// «88,3 MB».
  static func size(_ bytes: UInt64) -> String {
    Int64(clamping: bytes).formatted(.byteCount(style: .file, spellsOutZero: false).locale(locale))
  }
}

// MARK: The menus

extension AppUpdateWords {
  /// «Hi ha una versió nova: 0.1.23», or nil with none.
  func available(_ found: FoundUpdate?) -> String? {
    found.map { available.replacingOccurrences(of: "{version}", with: $0.version) }
  }
}

/// `view.menu` with what Swift knows of the updates: while there is a newer version, «Cerca actualitzacions…» says so.
func menuEntries(_ entries: [AppMenuEntry], words: AppUpdateWords, found: FoundUpdate?) -> [AppMenuEntry] {
  guard let title = words.available(found) else { return entries }
  return entries.map { entry in
    guard case .item(_, let enabled, let key, .checkForUpdates) = entry else { return entry }
    return .item(title: title, enabled: enabled, key: key, action: .checkForUpdates)
  }
}
