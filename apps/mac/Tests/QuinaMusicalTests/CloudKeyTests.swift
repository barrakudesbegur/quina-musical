// «Vincula amb el núvol» (D382), the parts a test can run (ASWebAuthenticationSession itself can't): the state, the URL
// the session opens, and the callback the app accepts (its state, its four values, the cloud it signed in at).
import Foundation
import Testing
@testable import QuinaMusical

@Suite struct CloudKeyTests {
  let signedInAt = URL(string: "https://quina.barrakudesbegur.org/api/laptop/key?state=abc")!

  func callback(_ query: String) -> URL { URL(string: "quinamusical-auth://key?\(query)")! }

  @Test func theStateIsRandomBase64url() {
    let a = CloudSignIn.makeState()
    let b = CloudSignIn.makeState()
    #expect(a != b)
    #expect(a.count == 43)
    #expect(a.range(of: #"^[A-Za-z0-9_-]{43}$"#, options: .regularExpression) != nil, "what the Worker takes")
  }

  @Test func theSignInURLCarriesTheState() throws {
    let url = try CloudSignIn.startURL("https://quina.barrakudesbegur.org/api/laptop/key", state: "S_t-1").get()
    #expect(url.absoluteString == "https://quina.barrakudesbegur.org/api/laptop/key?state=S_t-1")
    #expect(try CloudSignIn.startURL("http://localhost:8787/api/laptop/key", state: "x").get().absoluteString == "http://localhost:8787/api/laptop/key?state=x")
    #expect(throws: CloudSignIn.Problem.badSignInURL) { try CloudSignIn.startURL("http://quina.barrakudesbegur.org/api/laptop/key", state: "x").get() }
    #expect(throws: CloudSignIn.Problem.badSignInURL) { try CloudSignIn.startURL("quinamusical-auth://key", state: "x").get() }
    #expect(throws: CloudSignIn.Problem.badSignInURL) { try CloudSignIn.startURL("", state: "x").get() }
  }

  @Test func origins() {
    #expect(CloudSignIn.origin(of: signedInAt) == "https://quina.barrakudesbegur.org")
    #expect(CloudSignIn.origin(of: URL(string: "http://localhost:8787/api/laptop/key")!) == "http://localhost:8787")
    #expect(CloudSignIn.origin(of: URL(string: "HTTPS://Quina.Barrakudesbegur.org/x")!) == "https://quina.barrakudesbegur.org")
  }

  @Test func theCallbackGivesTheKey() throws {
    let url = callback("state=abc&id=laptop.access&secret=s3cr%2Bet&cloud=https%3A%2F%2Fquina.barrakudesbegur.org&by=ana%40barrakudesbegur.org")
    let key = try CloudSignIn.parseCallback(url, state: "abc", signedInAt: signedInAt).get()
    #expect(key == AppCloudKey(id: "laptop.access", secret: "s3cr+et", cloud: "https://quina.barrakudesbegur.org", by: "ana@barrakudesbegur.org"))
  }

  @Test func anotherStateIsRefused() {
    let q = "id=i&secret=s&cloud=https%3A%2F%2Fquina.barrakudesbegur.org&by=a%40b.org"
    #expect(throws: CloudSignIn.Problem.otherState) { try CloudSignIn.parseCallback(callback("state=other&\(q)"), state: "abc", signedInAt: signedInAt).get() }
    #expect(throws: CloudSignIn.Problem.otherState) { try CloudSignIn.parseCallback(callback(q), state: "abc", signedInAt: signedInAt).get() }
    #expect(throws: CloudSignIn.Problem.otherState) { try CloudSignIn.parseCallback(callback("state=&\(q)"), state: "", signedInAt: signedInAt).get() }
  }

  @Test func everyValueIsNeeded() {
    let all = ["state=abc", "id=i", "secret=s", "cloud=https%3A%2F%2Fquina.barrakudesbegur.org", "by=a%40b.org"]
    for (i, name) in ["id", "secret", "cloud", "by"].enumerated() {
      var parts = all
      parts[i + 1] = "\(name)="
      #expect(throws: CloudSignIn.Problem.missing(name)) { try CloudSignIn.parseCallback(callback(parts.joined(separator: "&")), state: "abc", signedInAt: signedInAt).get() }
      parts.remove(at: i + 1)
      #expect(throws: CloudSignIn.Problem.missing(name)) { try CloudSignIn.parseCallback(callback(parts.joined(separator: "&")), state: "abc", signedInAt: signedInAt).get() }
    }
  }

  @Test func onlyThisAppsCallbackFromTheCloudItSignedInAt() {
    let q = "state=abc&id=i&secret=s&by=a%40b.org"
    #expect(throws: CloudSignIn.Problem.otherCloud("https://evil.example")) {
      try CloudSignIn.parseCallback(callback("\(q)&cloud=https%3A%2F%2Fevil.example"), state: "abc", signedInAt: signedInAt).get()
    }
    #expect(throws: CloudSignIn.Problem.notTheCallback) {
      try CloudSignIn.parseCallback(URL(string: "otherapp://key?\(q)&cloud=https%3A%2F%2Fquina.barrakudesbegur.org")!, state: "abc", signedInAt: signedInAt).get()
    }
    #expect(throws: CloudSignIn.Problem.notTheCallback) {
      try CloudSignIn.parseCallback(URL(string: "quinamusical-auth://other?\(q)&cloud=https%3A%2F%2Fquina.barrakudesbegur.org")!, state: "abc", signedInAt: signedInAt).get()
    }
    #expect(throws: CloudSignIn.Problem.notTheCallback, "a value twice") {
      try CloudSignIn.parseCallback(callback("\(q)&cloud=https%3A%2F%2Fquina.barrakudesbegur.org&id=j"), state: "abc", signedInAt: signedInAt).get()
    }
    // A verify run's wrangler dev: the key's cloud is the local origin it signed in at.
    let local = URL(string: "http://localhost:8787/api/laptop/key?state=abc")!
    #expect((try? CloudSignIn.parseCallback(callback("\(q)&cloud=http%3A%2F%2Flocalhost%3A8787"), state: "abc", signedInAt: local).get())?.cloud == "http://localhost:8787")
  }
}
