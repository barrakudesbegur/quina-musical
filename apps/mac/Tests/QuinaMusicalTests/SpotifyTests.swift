import Foundation
import Security
import Testing
@testable import QuinaMusical

@Suite struct SpotifyTests {
  @Test func jamImportsOnlySpotifyInvites() {
    #expect(SpotifySetup.invitation(in: "Join https://spotify.link/abc tomorrow") == "https://spotify.link/abc")
    #expect(SpotifySetup.invitation(in: "https://open.spotify.com/track/123") == nil)
    #expect(SpotifySetup.invitation(in: "https://spotify.link.example.org/abc") == nil)
    #expect(SpotifySetup.invitation(in: "private text") == nil)
  }
  @Test func preparationIsSeparateFromLogin() throws {
    let line = #"{"type":"spotify","setup":{"connected":true,"busy":false,"problem":"","selected":"","devices":[],"route":null}}"#
    guard case .spotify(let setup, let refresh) = try JSONDecoder().decode(AppOutbound.self, from: Data(line.utf8)) else {
      Issue.record("Setup message discarded")
      return
    }
    #expect(refresh == nil)
    #expect(!setup.ready)
    #expect(setup.connected)
  }
  @Test func controlMessageNamesTheCurrentScene() throws {
    let message = AppInbound.spotify(action: "test", secret: nil, device: nil, revision: "doors")
    let data = try JSONEncoder().encode(message)
    let values = try JSONDecoder().decode([String:String].self, from: data)
    #expect(values == ["type":"spotify", "action":"test", "revision":"doors"])
  }
  @Test func automaticPreparationReachesTheSupervisor() throws {
    let message = AppInbound.spotify(action: "automatic", secret: nil, device: nil, revision: nil, automatic: false)
    let object = try JSONSerialization.jsonObject(with: JSONEncoder().encode(message)) as? NSDictionary
    #expect(object == ["type": "spotify", "action": "automatic", "automatic": false])
  }
}

extension SpotifyTests {
  private func setup(_ devices: [String], canPrepare: Bool = true, busy: Bool = false) -> SpotifySetup {
    SpotifySetup(connected: true, busy: busy, problem: "",
                 devices: devices.map { .init(id: $0, name: "Quina Musical") },
                 selected: "", route: .init(revision: "scene", invitation: nil, output: "", device: "",
                                            local: true, canPrepare: canPrepare, canTest: false, testing: false,
                                            preparing: false, problem: ""))
  }

  @Test func automaticPreparationUsesOnlyConnectOncePerEligibleShow() {
    var startup = SpotifyStartup()
    func choose(_ setup: SpotifySetup, automatic: Bool = true) -> String? {
      startup.candidate(setup, automatic: automatic)
    }
    let known = setup(["connect"])
    #expect(choose(known, automatic: false) == nil)
    #expect(choose(setup(["connect"], canPrepare: false)) == nil)
    #expect(choose(setup(["connect"], busy: true)) == nil)
    #expect(choose(setup([])) == nil)
    #expect(choose(setup(["another"])) == nil)
    #expect(choose(known) == "connect")
    #expect(choose(known) == nil)
    let between = SpotifySetup(connected: true, busy: false, problem: "", devices: [], selected: "", route: nil)
    #expect(choose(between) == nil)
    #expect(choose(known) == "connect")
  }
}

extension SpotifyTests {
  @MainActor @Test func backgroundAccessIsSilentAndRestoresTheProcessSetting() throws {
    func allowed() throws -> Bool {
      var flag: DarwinBoolean = true
      #expect(SecKeychainGetUserInteractionAllowed(&flag) == errSecSuccess)
      return flag.boolValue
    }
    let before = try allowed()
    let observed = SpotifyKeychain.silently {
      let outer = try? allowed()
      let inner = SpotifyKeychain.silently { try? allowed() }
      return [outer, inner ?? nil, try? allowed()]
    }
    #expect(observed == [false, false, false])
    #expect(try allowed() == before)
  }
}
