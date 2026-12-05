// What the user asked to read at a glance (5 Dec): «Preparat» with a green check, every address's two symbols, and
// the So level's word where there is no level; every symbol the views name exists on this Mac.
import AppKit
import Foundation
import Testing
@testable import QuinaMusical

@Suite struct Glance {
  @Test(arguments: fixtureNames())
  func symbolsExist(name: String) throws {
    let v = try load(name)
    let rows = v.adreces.sections.flatMap(\.rows) + v.pantalles.screens.flatMap(\.addresses)
    var symbols = [v.estat.header.symbol] + (v.subtitleLevel.map { [$0.symbol] } ?? [])
    for r in rows {
      let page = try #require(r.pageSymbol, "\(name): \(r.id)")
      let place = try #require(r.placeSymbol, "\(name): \(r.id)")
      symbols += [page, place]
    }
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

  /// The level row shows either the meter (the show runs) or its word, never an empty meter for a show that's stopped.
  @Test func levelOrItsWord() throws {
    for name in fixtureNames() {
      let level = try load(name).so.level
      #expect((level.value == nil) == (level.off != nil), "\(name)")
    }
  }

  /// A view from a supervisor before these fields (Swift's own fixture) still decodes: no marks, no symbols, no word.
  @Test func olderViewsDecode() throws {
    let data = try Data(contentsOf: swiftFixturesDir.appendingPathComponent("comandament-permission.json"))
    let v = try JSONDecoder().decode(AppFixture.self, from: data).view
    #expect(v.subtitleLevel == nil)
    #expect(v.so.level.off == nil)
    #expect(v.adreces.sections.flatMap(\.rows).allSatisfy { $0.pageSymbol == nil && $0.placeSymbol == nil })
  }
}
