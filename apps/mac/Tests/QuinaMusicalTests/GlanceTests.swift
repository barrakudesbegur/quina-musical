// What the user asked to read at a glance (5 Dec): «Preparat» with a green check; every symbol the views name exists
// on this Mac.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

@Suite struct Glance {
  @Test(arguments: fixtureNames())
  func symbolsExist(name: String) throws {
    let v = try load(name)
    let symbols = [v.estat.header.symbol] + (v.subtitleLevel.map { [$0.symbol] } ?? [])
    for s in symbols { #expect(NSImage(systemSymbolName: s, accessibilityDescription: nil) != nil, "\(name): \(s)") }
  }

  /// «Preparat» alone gets the green check; «Preparant» and «No preparat» none.
  @Test func preparatHasTheCheck() throws {
    for name in fixtureNames() {
      let v = try load(name)
      if v.subtitleLevel != nil { #expect(v.subtitleLevel == .ok && v.subtitle.hasPrefix("Preparat"), "\(name)") }
      if v.subtitle.hasPrefix("Preparant") || v.subtitle.hasPrefix("No preparat") { #expect(v.subtitleLevel == nil, "\(name)") }
    }
    #expect(try load("s02-ready").subtitleLevel == .ok)
    #expect(try load("s01b-preparing").subtitleLevel == nil)
  }

  /// A view from a supervisor before this field (Swift's own fixture) still decodes: no mark.
  @Test func olderViewsDecode() throws {
    let data = try Data(contentsOf: swiftFixturesDir.appendingPathComponent("comandament-permission.json"))
    let v = try JSONDecoder().decode(AppFixture.self, from: data).view
    #expect(v.subtitleLevel == nil)
  }
}
