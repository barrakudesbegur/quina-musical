// What only Swift can see or do for the supervisor: the media keys (D356), notifications (D354, D369 (5)), the
// displays (NSScreen) and the output devices (CoreAudio, with their latencies; node-engine/swift/latency.swift).
import AppKit
import CoreAudio
import CoreGraphics
import MediaPlayer
import UserNotifications

// MARK: Media keys

/// ⏭ and ⏯ while any app is in front, with no permission (MPRemoteCommandCenter, tested in mac-app-form.md). Only
/// while the show runs: stopped, the keys go back to whatever app last played.
@MainActor
final class MediaKeys {
  private let onKey: (String) -> Void
  private var active = false
  private var targets: [Any] = []

  init(onKey: @escaping (String) -> Void) { self.onKey = onKey }

  func update(running: Bool, title: String, subtitle: String) {
    let center = MPRemoteCommandCenter.shared()
    if running && !active {
      active = true
      targets = [
        center.nextTrackCommand.addTarget { [weak self] _ in self?.onKey("next"); return .success },
        center.togglePlayPauseCommand.addTarget { [weak self] _ in self?.onKey("playPause"); return .success },
        center.playCommand.addTarget { [weak self] _ in self?.onKey("playPause"); return .success },
        center.pauseCommand.addTarget { [weak self] _ in self?.onKey("playPause"); return .success },
      ]
      for c in [center.nextTrackCommand, center.togglePlayPauseCommand, center.playCommand, center.pauseCommand] { c.isEnabled = true }
      center.previousTrackCommand.isEnabled = false  // ⏮ does nothing (D356: Enrere needs a long press)
    } else if !running && active {
      active = false
      for c in [center.nextTrackCommand, center.togglePlayPauseCommand, center.playCommand, center.pauseCommand] {
        c.removeTarget(nil)
        c.isEnabled = false
      }
      targets = []
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      MPNowPlayingInfoCenter.default().playbackState = .stopped
    }
    if active {
      // Now Playing must claim playback for the keys to arrive here (re-asserted at every view).
      MPNowPlayingInfoCenter.default().nowPlayingInfo = [MPMediaItemPropertyTitle: title, MPMediaItemPropertyArtist: subtitle]
      MPNowPlayingInfoCenter.default().playbackState = .playing
    }
  }

  func stop() { update(running: false, title: "", subtitle: "") }
}

// MARK: Notifications

/// macOS notifications: a new FALLA while the window is closed (the supervisor's `notify`, D354) and the one-time
/// note on the first close (D369 (5)). Clicking one opens the window on its pane.
@MainActor
final class Notifier: NSObject, UNUserNotificationCenterDelegate {
  private let onOpen: (AppPane?) -> Void

  /// `askPermission`: false in verify runs (the person grants it on the first real launch).
  init(askPermission: Bool, onOpen: @escaping (AppPane?) -> Void) {
    self.onOpen = onOpen
    super.init()
    let center = UNUserNotificationCenter.current()
    center.delegate = self
    if askPermission { center.requestAuthorization(options: [.alert, .sound]) { _, _ in } }
  }

  func post(id: String, title: String, body: String, pane: AppPane?) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    if let pane { content.userInfo = ["pane": pane.rawValue] }
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
  }

  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                          withCompletionHandler completionHandler: @escaping () -> Void) {
    let pane = (response.notification.request.content.userInfo["pane"] as? String).flatMap(AppPane.init(rawValue:))
    DispatchQueue.main.async { self.onOpen(pane) }
    completionHandler()
  }

  /// A banner even while the app is in front (the window may be closed with the app active).
  nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                          withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .sound])
  }
}

// MARK: Displays

enum Displays {
  /// Every NSScreen as the supervisor reads it.
  @MainActor static func current() -> [AppDisplay] {
    NSScreen.screens.compactMap { screen in
      guard let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return nil }
      let id = CGDirectDisplayID(number.uint32Value)
      let f = screen.frame
      return AppDisplay(id: id, name: screen.localizedName, builtIn: CGDisplayIsBuiltin(id) != 0,
                        mirrored: CGDisplayIsInMirrorSet(id) != 0,
                        frame: .init(x: f.origin.x, y: f.origin.y, width: f.width, height: f.height))
    }
  }
}

// MARK: CoreAudio

enum AudioDevices {
  private static func prop<T: BitwiseCopyable>(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope,
                              _ initial: T, element: AudioObjectPropertyElement = kAudioObjectPropertyElementMain) -> T? {
    var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: element)
    guard AudioObjectHasProperty(id, &addr) else { return nil }
    var v = initial
    var size = UInt32(MemoryLayout<T>.size)
    return AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &v) == noErr ? v : nil
  }

  private static func string(_ id: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String? {
    var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var value: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &value) == noErr, let v = value else { return nil }
    return v.takeRetainedValue() as String
  }

  private static func ids(_ object: AudioObjectID, _ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope) -> [AudioObjectID] {
    var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(object, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    var list = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(object, &addr, 0, nil, &size, &list) == noErr else { return [] }
    return list
  }

  static func transport(_ t: UInt32) -> String {
    switch t {
    case kAudioDeviceTransportTypeBuiltIn: "builtin"
    case kAudioDeviceTransportTypeUSB: "usb"
    case kAudioDeviceTransportTypeHDMI: "hdmi"
    case kAudioDeviceTransportTypeDisplayPort: "displayport"
    case kAudioDeviceTransportTypeThunderbolt: "thunderbolt"
    case kAudioDeviceTransportTypePCI: "pci"
    case kAudioDeviceTransportTypeFireWire: "firewire"
    case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE: "bluetooth"
    case kAudioDeviceTransportTypeAirPlay: "airplay"
    case kAudioDeviceTransportTypeVirtual: "virtual"
    case kAudioDeviceTransportTypeAggregate, kAudioDeviceTransportTypeAutoAggregate: "aggregate"
    default: "unknown"
    }
  }

  /// Every output device, with the latencies Chrome sums into outputLatency (device latency, stream latency).
  static func current() -> [AppAudioDevice] {
    let system = AudioObjectID(kAudioObjectSystemObject)
    let out = kAudioDevicePropertyScopeOutput
    let defaultId: AudioDeviceID = prop(system, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, AudioDeviceID(0)) ?? 0
    return ids(system, kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal).compactMap { dev in
      let streams = ids(dev, kAudioDevicePropertyStreams, out)
      guard !streams.isEmpty, let uid = string(dev, kAudioDevicePropertyDeviceUID) else { return nil }
      let volume: Float32? = prop(dev, kAudioDevicePropertyVolumeScalar, out, Float32(0))
        ?? prop(dev, kAudioDevicePropertyVolumeScalar, out, Float32(0), element: 1)
      let mute: UInt32? = prop(dev, kAudioDevicePropertyMute, out, UInt32(0))
      return AppAudioDevice(
        uid: uid,
        name: string(dev, kAudioObjectPropertyName) ?? uid,
        transport: transport(prop(dev, kAudioDevicePropertyTransportType, kAudioObjectPropertyScopeGlobal, UInt32(0)) ?? 0),
        isDefault: dev == defaultId,
        latencyFrames: Int(prop(dev, kAudioDevicePropertyLatency, out, UInt32(0)) ?? 0),
        streamLatencyFrames: Int(prop(streams[0], kAudioStreamPropertyLatency, kAudioObjectPropertyScopeGlobal, UInt32(0)) ?? 0),
        sampleRate: prop(dev, kAudioDevicePropertyNominalSampleRate, out, Float64(0)) ?? 0,
        volume: volume.map { Double($0) },
        muted: mute.map { $0 != 0 }
      )
    }
  }
}
