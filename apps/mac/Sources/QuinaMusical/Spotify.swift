import AppKit
import Foundation
import Security
import SwiftUI

struct SpotifySetup: Decodable, Equatable, Sendable {
  struct Device: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
  }
  struct Route: Decodable, Equatable, Sendable {
    let revision: String
    let invitation: String?
    let output: String
    let device: String
    let local: Bool
    let canPrepare: Bool?
    let canTest: Bool
    let testing: Bool
    let preparing: Bool
    let problem: String
  }
  let connected: Bool
  let busy: Bool
  let problem: String
  let devices: [Device]
  let selected: String
  let route: Route?
  var receiverChecked: Bool?

  // Accept Spotify's invitation text as well as a plain link. Never pass the
  // rest of the clipboard to the supervisor or watch it in the background.
  static func invitation(in text: String) -> String? {
    for word in text.split(whereSeparator: { $0.isWhitespace }) {
      guard word.count <= 1024, let url = URL(string: String(word)), url.scheme == "https",
            let host = url.host, ["spotify.link","spotify.app.link","spoti.fi","open.spotify.com"].contains(host),
            url.user == nil, url.password == nil, url.port == nil, url.path.count > 1 else { continue }
      if host == "open.spotify.com" && !url.path.hasPrefix("/socialsession/") && !url.path.hasPrefix("/jam/") { continue }
      return url.absoluteString
    }
    return nil
  }
  var ready: Bool { connected && !(route?.output.isEmpty ?? true) }
  var issue: String { problem.isEmpty ? route?.problem ?? "" : problem }
  var label: String {
    if busy && receiverChecked != nil { return "Comprovant el receptor…" }
    if busy { return "Connectant…" }
    if route?.testing == true { return "Prova de so" }
    if route?.preparing == true { return "Preparant el so…" }
    if !issue.isEmpty { return "Cal revisar-ho" }
    if !connected { return "Desconnectat" }
    if ready { return "A punt" }
    return "Connectat · falta preparar el so"
  }
  var level: AppLevel {
    if !issue.isEmpty { return .warn }
    if busy || route?.preparing == true { return .busy }
    return ready ? .ok : .off
  }
}

// A process tap lives only for one show. Rebuild it once, muted, after the
// account, device list and engine are all ready, in whichever order they arrive.
// The show recovers a receiver that was ready and got lost (night/spotify/controller.ts). A first preparation that
// fails and a changed output stay manual until the next show.
struct SpotifyStartup {
  static let manualOnly = "spotifyManualPreparation"
  private var attempted = false

  mutating func candidate(_ setup: SpotifySetup, automatic: Bool) -> String? {
    guard let route = setup.route else { attempted = false; return nil }
    if route.preparing || !route.device.isEmpty || setup.ready { attempted = true }
    guard automatic, !attempted, setup.connected, !setup.busy, setup.issue.isEmpty,
          route.local, !route.testing, route.canPrepare == true else { return nil }
    guard setup.devices.contains(where: { $0.id == "connect" }) else { return nil }
    attempted = true
    return "connect"
  }
}

// A different item from the cloud key. Only the refresh token survives a launch.
enum SpotifyKeychain {
  static var enabled: Bool {
    guard let url = Bundle.main.resourceURL else { return false }
    return FileManager.default.isExecutableFile(atPath: url.appendingPathComponent("app/connect-route").path)
  }
  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrService as String: "\(Bundle.main.bundleIdentifier ?? "Quina").spotify-connect.oauth",
     kSecAttrAccount as String: "spotify"]
  }
  enum Access: Equatable {
    case available(String)
    case missing
    case needsPermission
  }

  // This is a login (file-based) Keychain item. The data-protection
  // keychain's LAContext flag does not suppress legacy access dialogs.
  // Limit this process setting to the synchronous operation on the main
  // actor. Never change which applications have access to the item.
  @MainActor
  static func silently<T>(_ operation: () -> T) -> T? {
    var previous: DarwinBoolean = true
    guard SecKeychainGetUserInteractionAllowed(&previous) == errSecSuccess else { return nil }
    if !previous.boolValue { return operation() }
    guard SecKeychainSetUserInteractionAllowed(false) == errSecSuccess else { return nil }
    defer { SecKeychainSetUserInteractionAllowed(previous.boolValue) }
    return operation()
  }

  @MainActor
  static func load(interactive: Bool) -> Access {
    if interactive { return read() }
    return silently(read) ?? .needsPermission
  }

  private static func read() -> Access {
    var q = query
    q[kSecReturnData as String] = true
    var item: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &item)
    if status == errSecItemNotFound { return .missing }
    guard status == errSecSuccess, let data = item as? Data,
          let token = String(data: data, encoding: .utf8), !token.isEmpty else { return .needsPermission }
    return .available(token)
  }

  @MainActor
  static func store(_ value: String) -> Bool {
    // Deletion follows an explicit, confirmed disconnect. Refreshes can
    // arrive at any time, including in the middle of a round.
    if value.isEmpty { return write(value) }
    return silently { write(value) } ?? false
  }

  private static func write(_ value: String) -> Bool {
    if value.isEmpty {
      let status = SecItemDelete(query as CFDictionary)
      return status == errSecSuccess || status == errSecItemNotFound
    }
    let changes = [kSecValueData as String: Data(value.utf8)]
    let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
    if status != errSecItemNotFound { return status == errSecSuccess }
    var add = query
    add[kSecValueData as String] = Data(value.utf8)
    add[kSecAttrLabel as String] = "Quina Musical · Spotify Connect"
    add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
  }
}

struct SpotifySection: View {
  let setup: SpotifySetup
  let store: AppStore
  private var route: SpotifySetup.Route? { setup.route }
  private var locked: Bool { route?.local == false || setup.busy || route?.preparing == true }
  var body: some View {
    Section {
      LabeledContent {
        StatusLabel(text: setup.label, level: setup.level)
      } label: { Label("Spotify", systemImage: "music.note") }
      if !setup.connected {
        if setup.busy {
          HStack {
            ProgressView().controlSize(.small)
            Text("Completa la connexió al navegador.").foregroundStyle(.secondary)
            Spacer()
            Button("Cancel·la") { store.spotifyAction("cancel", nil) }
          }
        } else if store.spotifyNeedsPermission {
          HStack {
            Button("Recupera la sessió del Clauer…") { store.spotifyAction("unlock", nil) }
            Button("Connecta Spotify…") { store.spotifyAction("login", nil) }
          }
          Text("Si el Mac et demana permís, tria «Permet sempre» per recuperar la sessió automàticament.")
            .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        } else {
          Button("Connecta Spotify…") { store.spotifyAction("login", nil) }
          if !setup.problem.isEmpty {
            Button("Oblida la sessió desada") { store.spotifyAction("disconnect", nil) }
          }
        }
      } else {
        LabeledContent("Dispositiu a Spotify", value: "Quina Musical")
        if route == nil {
          Button("Comprova el receptor en silenci") { store.spotifyAction("checkReceiver", nil) }
            .disabled(locked)
            .help("Publica el dispositiu uns segons i el desconnecta sense transferir la música.")
          if setup.receiverChecked == true {
            Label("Spotify ha detectat Quina Musical. Prova acabada, receptor apagat.", systemImage: "checkmark.circle")
              .foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
          }
        }
        Toggle("Prepara el so en engegar el show",
               isOn: Binding(get: { store.spotifyAutomatic }, set: { store.spotifyAutomatic = $0 }))
          .help("Prepara el receptor en silenci i el recupera si es perd. Només sona quan el tries a la consola.")
        if let route {
          if setup.ready { LabeledContent("Sortida de Spotify", value: route.output) }
          if route.testing {
            Button("Atura la prova") { store.spotifyAction("stop", nil) }
          } else if route.local {
            HStack {
              if !setup.ready {
                Button("Activa el receptor") { store.spotifyAction("prepare", "connect") }
                  .disabled(locked || route.canPrepare != true)
              }
              if route.canTest {
                Button("Prova Spotify · 6 s") { store.spotifyAction("test", nil) }
                  .disabled(locked).help("Sona la cançó actual de Spotify per la sortida de Quina.")
              }
            }
          } else {
            Text("Per desconnectar el receptor, torna a la música local a la consola.").foregroundStyle(.secondary)
          }
        }
        Button("Desconnecta Spotify…") { store.confirmSpotifyDisconnect = true }
          .disabled(locked)
          .confirmationDialog("Desconnecta Spotify i esborra la sessió d’aquest Mac?",
                              isPresented: Binding(get: { store.confirmSpotifyDisconnect }, set: { store.confirmSpotifyDisconnect = $0 })) {
            Button("Desconnecta", role: .destructive) { store.spotifyAction("disconnect", nil) }
            Button("Cancel·la", role: .cancel) {}
          }
      }
      if !setup.issue.isEmpty { Label(setup.issue, systemImage: "exclamationmark.triangle").fixedSize(horizontal: false, vertical: true) }
      if let warning = store.spotifyWarning { Text(warning).foregroundStyle(.secondary) }
    } header: {
      Text("Spotify Connect")
    } footer: {
      Text(hint).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }
    if setup.connected, let route {
      Section {
        if let link = route.invitation {
          HStack {
            Button { store.perform(.sheet(.qr(Self.jamQR(link)))) } label: {
              Label("Mostra el QR i l’enllaç", systemImage: "qrcode")
            }
            Button { store.perform(.copy(link)) } label: {
              Label(store.copiedText == link ? "Enllaç copiat" : "Copia l’enllaç", systemImage: "doc.on.doc")
            }
          }
        }
        HStack {
          Button(route.invitation == nil ? "Enganxa l’enllaç de la Jam" : "Enganxa un altre enllaç") {
            if let link = SpotifySetup.invitation(in: NSPasteboard.general.string(forType: .string) ?? "") {
              store.inviteWarning = false
              store.spotifyAction("invite", link)
            } else { store.inviteWarning = true }
          }
          if route.invitation != nil {
            Spacer()
            Button("Esborra l’enllaç…") { store.confirmRemoveInvitation = true }
              .confirmationDialog("Vols esborrar l’enllaç de la Jam?", isPresented: Binding(
                get: { store.confirmRemoveInvitation }, set: { store.confirmRemoveInvitation = $0 }),
                titleVisibility: .visible) {
                  Button("Esborra l’enllaç", role: .destructive) {
                    store.inviteWarning = false
                    store.spotifyAction("invite", "")
                  }
                  Button("Cancel·la", role: .cancel) {}
                } message: {
                  Text("L’enllaç i el QR desapareixeran del Mac i de les consoles. La Jam continuarà a Spotify.")
                }
          }
        }
      } header: {
        Text("Jam de Spotify")
      } footer: {
        if store.inviteWarning {
          Label("No hi ha cap invitació al porta-retalls. Obre la Jam a Spotify i copia l’enllaç.", systemImage: "exclamationmark.triangle")
        } else {
          Text(route.invitation == nil ? "Copia l’enllaç a Spotify per compartir el QR amb l’equip." :
               "El QR també és al menú de la consola. Comparteix-lo només amb l’equip.")
        }
      }
    }
  }

  static func jamQR(_ link: String) -> AppQr {
    AppQr(title: "Jam de Spotify", url: link, note: "Comparteix aquesta invitació només amb l’equip.")
  }
  private var hint: String {
    if store.spotifyNeedsPermission && !setup.busy { return "La sessió està desada. Quina només et demanarà permís quan premis «Recupera la sessió del Clauer»." }
    if !setup.connected { return "Opcional. Cal Spotify Premium i Google Chrome al Mac. Pots fer tota la quina sense Spotify." }
    if route?.testing == true { return "La prova torna a la música local automàticament." }
    if setup.ready { return "A Spotify, tria «Quina Musical» a Dispositius. La consola reprendrà la cançó quan triïs Spotify." }
    if store.spotifyAutomatic { return "En engegar el show, Quina obre Chrome en segon pla i prepara el receptor en silenci. Permet l’accés a l’àudio del sistema si el Mac t’ho demana." }
    return "Engega el show i activa el receptor. Només sonarà quan triïs Spotify a la consola."
  }
}
