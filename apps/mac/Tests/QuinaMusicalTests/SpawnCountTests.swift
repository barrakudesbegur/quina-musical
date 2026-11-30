// When the app spawns the supervisor again (SupervisorClient's SpawnCount): three failed spawns in a row and it spawns
// only every 5 s, with Swift's own alert. A supervisor that answered and then died within 30 s used to start the count
// again at its connect, so one that kept dying soon after connecting was respawned at once, forever.
import Foundation
import Testing
@testable import QuinaMusical

@Suite struct SpawnCounts {
  let t0 = Date(timeIntervalSince1970: 1_800_000_000)

  @Test func aSupervisorThatDiesSoonAfterAnsweringIsAFailedSpawn() {
    var count = SpawnCount()
    for (i, pid) in [101, 102, 103].enumerated() {
      let answered = t0.addingTimeInterval(Double(i) * 10)
      count.answered(pid: pid_t(pid), at: answered)
      let counted = count.exited(pid: pid_t(pid), code: 1, at: answered.addingTimeInterval(5))
      #expect(counted, "died 5 s after it answered")
    }
    #expect(count.failed == 3)
    #expect(count.slow, "three in a row: every 5 s, and the alert")
  }

  @Test func oneThatRanThirtySecondsStartsTheCountAgain() {
    var count = SpawnCount()
    let neverAnswered = count.exited(pid: 201, code: 1, at: t0)
    #expect(neverAnswered, "one that never answered")
    count.answered(pid: 202, at: t0)
    let quick = count.exited(pid: 202, code: 1, at: t0.addingTimeInterval(29.9))
    #expect(quick)
    #expect(count.failed == 2)
    count.answered(pid: 203, at: t0.addingTimeInterval(40))
    let working = count.exited(pid: 203, code: 1, at: t0.addingTimeInterval(40 + SpawnCount.stableAfter))
    #expect(!working, "it ran 30 s: a working one")
    #expect(count.failed == 0)
    #expect(!count.slow)
  }

  @Test func theFirstAnswerCountsAndTheLockIsNoFailure() {
    var count = SpawnCount()
    count.answered(pid: 301, at: t0)
    // A reconnect to the same supervisor later doesn't make it any younger.
    count.answered(pid: 301, at: t0.addingTimeInterval(25))
    let ranLong = count.exited(pid: 301, code: 0, at: t0.addingTimeInterval(31))
    #expect(!ranLong)
    // 3: another supervisor holds this home's lock and answers instead.
    let lock = count.exited(pid: 302, code: 3, at: t0)
    #expect(!lock)
    count.spawnFailed()
    #expect(count.failed == 1)
  }
}
