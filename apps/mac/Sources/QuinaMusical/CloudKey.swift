// The laptop's cloud key (D382): «Vincula amb el núvol» opens the organizers' sign-in (the same login as Admin) in an
// ephemeral ASWebAuthenticationSession; behind it the Worker (apps/cloud/src/laptop-key.ts) answers with a redirect to
// `quinamusical-auth://key?state&id&secret&cloud&by`, which the session catches. The app checks the state it made and
// that the key comes from the cloud it signed in at, keeps the key in the Keychain (service `<bundle id>.cloud-key`)
// and sends it to the supervisor after every hello; «Desvincula aquest portàtil…» removes it. Never a file.
import AppKit
import AuthenticationServices
import Foundation
import Security

/// app.ts AppCloudKey: the laptop's Access service token, where it came from, and who signed in.
struct AppCloudKey: Codable, Equatable, Sendable {
  var id: String
  var secret: String
  var cloud: String
  var by: String
}

/// The sign-in's pure parts (tested in CloudKeyTests): the state, the URL it opens, and the callback it accepts.
enum CloudSignIn {
  static let callbackScheme = "quinamusical-auth"
  static let callbackHost = "key"

  enum Problem: Error, Equatable {
    /// The view's URL isn't https (or http on this machine, a verify run's wrangler dev).
    case badSignInURL
    /// Not `quinamusical-auth://key?…`, or a parameter twice.
    case notTheCallback
    /// Not the state this sign-in made: never this app's request.
    case otherState
    case missing(String)
    /// The key names another cloud than the one signed in at.
    case otherCloud(String)
  }

  /// 32 random bytes as base64url (43 characters; the Worker takes 16 to 128 of A-Z a-z 0-9 - _).
  static func makeState() -> String {
    var bytes = [UInt8](repeating: 0, count: 32)
    let rc = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    precondition(rc == errSecSuccess, "SecRandomCopyBytes: \(rc)")
    return Data(bytes).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }

  /// The view's sign-in URL with `?state=`: https, or http on this machine only.
  static func startURL(_ text: String, state: String) -> Result<URL, Problem> {
    guard var c = URLComponents(string: text), let scheme = c.scheme?.lowercased(), let host = c.host?.lowercased(), !host.isEmpty else { return .failure(.badSignInURL) }
    guard scheme == "https" || (scheme == "http" && ["localhost", "127.0.0.1", "::1"].contains(host)) else { return .failure(.badSignInURL) }
    c.queryItems = [URLQueryItem(name: "state", value: state)]
    guard let url = c.url else { return .failure(.badSignInURL) }
    return .success(url)
  }

  /// scheme://host[:port], as the Worker's `url.origin` writes it.
  static func origin(of url: URL) -> String? {
    guard let c = URLComponents(url: url, resolvingAgainstBaseURL: false), let scheme = c.scheme?.lowercased(), let host = c.host?.lowercased() else { return nil }
    let shown = host.contains(":") ? "[\(host)]" : host
    return "\(scheme)://\(shown)\(c.port.map { ":\($0)" } ?? "")"
  }

  /// The callback, checked: this app's scheme and host, the state it made, all four values, and the cloud it signed in at.
  static func parseCallback(_ url: URL, state: String, signedInAt: URL) -> Result<AppCloudKey, Problem> {
    guard let c = URLComponents(url: url, resolvingAgainstBaseURL: false), c.scheme?.lowercased() == callbackScheme, c.host == callbackHost else { return .failure(.notTheCallback) }
    var values: [String: String] = [:]
    for item in c.queryItems ?? [] {
      if values[item.name] != nil { return .failure(.notTheCallback) }
      values[item.name] = item.value ?? ""
    }
    guard let got = values["state"], !state.isEmpty, got == state else { return .failure(.otherState) }
    for name in ["id", "secret", "cloud", "by"] where (values[name] ?? "").trimmingCharacters(in: .whitespaces).isEmpty {
      return .failure(.missing(name))
    }
    let cloud = values["cloud"]!
    guard let expected = origin(of: signedInAt), cloud == expected else { return .failure(.otherCloud(cloud)) }
    return .success(AppCloudKey(id: values["id"]!, secret: values["secret"]!, cloud: cloud, by: values["by"]!))
  }
}

/// The key in the login Keychain: one generic password, service `<bundle id>.cloud-key` (the verify build has its own).
enum CloudKeychain {
  static var service: String { "\(Bundle.main.bundleIdentifier ?? "org.barrakudesbegur.quina-musical").cloud-key" }
  static let account = "laptop"

  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
  }

  static func load() -> AppCloudKey? {
    var q = query
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
    return try? JSONDecoder().decode(AppCloudKey.self, from: data)
  }

  /// Replaces the key; false when the Keychain refused it (the app then says the sign-in failed).
  static func save(_ key: AppCloudKey) -> Bool {
    guard let data = try? JSONEncoder().encode(key) else { return false }
    let update: [String: Any] = [kSecValueData as String: data]
    let status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
    if status == errSecSuccess { return true }
    guard status == errSecItemNotFound else { NSLog("quina: the Keychain refused the cloud key (\(status))"); return false }
    var add = query
    add[kSecValueData as String] = data
    add[kSecAttrLabel as String] = "Quina Musical: clau del núvol"
    let added = SecItemAdd(add as CFDictionary, nil)
    if added != errSecSuccess { NSLog("quina: the Keychain refused the cloud key (\(added))") }
    return added == errSecSuccess
  }

  static func delete() {
    let status = SecItemDelete(query as CFDictionary)
    if status != errSecSuccess && status != errSecItemNotFound { NSLog("quina: the Keychain didn't remove the cloud key (\(status))") }
  }
}

/// One sign-in at a time, in an ephemeral web session (no cookies kept: every laptop signs in afresh).
@MainActor
final class CloudSignInSession: NSObject, ASWebAuthenticationPresentationContextProviding {
  enum Outcome {
    case linked(AppCloudKey)
    /// The person closed the sign-in: nothing to say.
    case cancelled
    case failed(CloudSignIn.Problem)
  }

  private var session: ASWebAuthenticationSession?
  private weak var anchor: NSWindow?

  var running: Bool { session != nil }

  func start(urlText: String, on window: NSWindow, done: @escaping (Outcome) -> Void) {
    guard session == nil else { return }
    let state = CloudSignIn.makeState()
    let url: URL
    switch CloudSignIn.startURL(urlText, state: state) {
    case .success(let u): url = u
    case .failure(let p): done(.failed(p)); return
    }
    anchor = window
    let s = ASWebAuthenticationSession(url: url, callback: .customScheme(CloudSignIn.callbackScheme)) { [weak self] callback, error in
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          self?.session = nil
          if let callback {
            switch CloudSignIn.parseCallback(callback, state: state, signedInAt: url) {
            case .success(let key): done(.linked(key))
            case .failure(let p): NSLog("quina: the sign-in's callback refused: \(p)"); done(.failed(p))
            }
          } else if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
            done(.cancelled)
          } else {
            NSLog("quina: the sign-in ended without a key: \(error.map { "\($0)" } ?? "no callback")")
            done(.failed(.notTheCallback))
          }
        }
      }
    }
    s.prefersEphemeralWebBrowserSession = true
    s.presentationContextProvider = self
    session = s
    if !s.start() {
      session = nil
      done(.failed(.notTheCallback))
    }
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    anchor ?? NSApp.keyWindow ?? NSApp.windows.first ?? NSWindow()
  }
}
