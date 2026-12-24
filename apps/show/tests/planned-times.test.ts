// The planned times (D672, @quina/protocol planned-times.ts): the rounds' total, `roundMinutes` on average, shared out by
// how long each one really takes, so Admin's times and the phones' Horari before the show are true. The expected lengths
// are the engine's own: its config, and its forecast with nobody steering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANDED_SONG_SEC, ROUND_ALLOWANCES_SEC, ROUND_SONGS, breakSecAfter, checkGamePlan, expectedRoundSecs, firstPlaySec, plannedEndMs, plannedRoundMinutes, plannedTimes,
  roundMinutesForEnd, roundSide, type RoundKind,
} from '@quina/protocol';
import { SCHEDULE } from '../engine/src/config.ts';
import { nightWalk, priorLearned, type NightRound } from '../engine/src/plan/night.ts';
import { autoPaceSec, gapsOf, roundSongs } from '../engine/src/plan/pace.ts';
import { plan2026 } from './support/repertoire-2026.ts';

const MIN = 60_000;
const SIX = Date.UTC(2026, 11, 27, 17, 0);
const clock = (ms: number) => new Date(ms + 60 * MIN).toISOString().slice(11, 16);
/** About the cards 2025 sold. */
const CARDS: Record<RoundKind, number> = { normal: 200, special: 150, desgraciat: 150 };

test("the engine's Schedule starts from the same allowances and songs, and lands its songs as the planned lengths count them", () => {
  assert.deepEqual([SCHEDULE.welcomeSec, SCHEDULE.introSec, SCHEDULE.lineCheckSec, SCHEDULE.bingoCheckSec], [ROUND_ALLOWANCES_SEC.welcome, ROUND_ALLOWANCES_SEC.intro, ROUND_ALLOWANCES_SEC.line, ROUND_ALLOWANCES_SEC.finish]);
  for (const kind of ['normal', 'special', 'desgraciat'] as const) {
    assert.ok(Math.abs(roundSongs(kind, SCHEDULE, null, CARDS[kind]) - ROUND_SONGS[kind]) <= 1, `${kind}: ${roundSongs(kind, SCHEDULE, null, CARDS[kind])} songs`);
    const pace = autoPaceSec(kind);
    const gaps = gapsOf(kind, { pace, auto: false, cards: CARDS[kind] });
    const landed = { repeat: pace * gaps.repeat, firstPlay: firstPlaySec(pace) * gaps.firstPlay };
    for (const key of ['repeat', 'firstPlay'] as const) assert.ok(Math.abs(LANDED_SONG_SEC[kind][key] - landed[key]) <= 0.06, `${kind}, ${key}: ${LANDED_SONG_SEC[kind][key]} s against the engine's ${landed[key].toFixed(2)}: recalibrated? update LANDED_SONG_SEC`);
  }
});

test("each round's expected length is the engine's own forecast's, unsteered, within 20 s", () => {
  const plan = plan2026(SIX);
  const unplayed: Record<number, number> = { 1: 70, 2: 70 };
  const rounds = plan.rounds.map((r): NightRound => {
    const songs = roundSongs(r.kind, SCHEDULE, null, CARDS[r.kind]);
    const firstPlays = (songs * unplayed[roundSide(r)]!) / 70;
    unplayed[roundSide(r)]! -= firstPlays;
    const pace = autoPaceSec(r.kind);
    return { number: r.number, kind: r.kind, songs, landed: 0, firstPlays: (firstPlays * (songs - 1)) / songs, pace, gaps: gapsOf(r.kind, { pace, auto: false, cards: CARDS[r.kind] }), steerable: r.kind === 'normal', lineDone: r.kind === 'desgraciat' };
  });
  const breaks = rounds.map((r, i) => (i < rounds.length - 1 ? { plannedSec: breakSecAfter(plan, r.number, 0), throw: r.number === 6 } : null));
  const walk = nightWalk({ nowMs: SIX, now: { at: 'before', startMs: SIX }, rounds, breaks, learned: priorLearned() });
  const expected = expectedRoundSecs(plan.rounds);
  walk.starts.forEach((s, i) => {
    const end = walk.starts[i + 1] ? walk.starts[i + 1]!.startMs - 1000 * breaks[i]!.plannedSec : walk.endMs;
    assert.ok(Math.abs((end - s.startMs) / 1000 - expected[i]!) <= 20, `round ${s.number}: ${expected[i]!.toFixed(0)} s against the forecast's ${((end - s.startMs) / 1000).toFixed(0)}`);
  });
});

test('2026: from 18:00 with 2-minute Breaks and an average of 17.5 minutes, the night ends at 22:00, each round its own length', () => {
  const plan = plan2026(SIX);
  assert.deepEqual([plan.schedule.roundMinutes, plan.schedule.intervalMinutes], [17.5, 2], "the edition's file has the decided lengths");
  assert.equal(clock(plannedEndMs(plan)!), '22:00');
  const minutes = plannedRoundMinutes(plan);
  assert.ok(Math.abs(minutes.reduce((a, b) => a + b, 0) - 12 * 17.5) < 1e-9, 'together, twelve times the average');
  // Quina 1 has the welcome and only new songs; Quina 6 (round 7) starts the second pool; the Desgraciat is the shortest.
  assert.equal(Math.max(...minutes), minutes[0]);
  assert.equal(Math.min(...minutes), minutes[5]);
  assert.ok(minutes[6]! > minutes[4]! + 2 && minutes[1]! > minutes[4]!, minutes.map((m) => m.toFixed(1)).join(', '));
  const times = plannedTimes(plan)!;
  assert.equal(times.starts.get(1), SIX);
  const last = times.starts.get(12)! + minutes[11]! * MIN;
  assert.ok(Math.abs(last - times.endMs) < 1, 'the last round ends the night');
  for (let i = 1; i < 12; i++) {
    const gap = times.starts.get(i + 1)! - times.starts.get(i)! - minutes[i - 1]! * MIN;
    assert.ok(Math.abs(gap - (i === 6 ? 10 : 2) * MIN) < 1, `the Break after round ${i}, the Descans its 10 minutes`);
  }
});

test("the end sets the average: whatever the minute picked, the plan's end is that minute exactly, and the plan stays valid", () => {
  const plan = plan2026(SIX);
  assert.equal(roundMinutesForEnd(plan, SIX + 240 * MIN), 17.5);
  for (const intervalMinutes of [1, 2, 3]) {
    for (let minute = 200; minute <= 300; minute++) {
      const base = { ...plan, schedule: { ...plan.schedule, intervalMinutes } };
      const roundMinutes = roundMinutesForEnd(base, SIX + minute * MIN)!;
      const checked = checkGamePlan({ ...base, schedule: { ...base.schedule, roundMinutes } });
      assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
      // Horari rounds «Fi» up to the quarter hour: a fraction of a millisecond over 22:00 would say 22:15.
      assert.equal(plannedEndMs(JSON.parse(JSON.stringify(checked.plan))), SIX + minute * MIN);
    }
  }
  assert.ok(roundMinutesForEnd(plan, SIX + 10 * MIN)! < 1, 'too early for its Breaks: under the least the plan allows');
  assert.equal(roundMinutesForEnd({ ...plan, schedule: { ...plan.schedule, startAtMs: null } }, SIX), null);
  assert.equal(plannedTimes({ ...plan, schedule: { ...plan.schedule, startAtMs: null } }), null);
});

test('another edition: any rounds, no sides, share the same way', () => {
  const rounds = (['normal', 'normal', 'desgraciat'] as const).map((kind, i) => ({ number: i + 1, kind }));
  const minutes = plannedRoundMinutes({ rounds, schedule: { roundMinutes: 20 } });
  assert.ok(Math.abs(minutes.reduce((a, b) => a + b, 0) - 60) < 1e-9 && minutes[0]! > minutes[1]! && minutes[1]! > minutes[2]!);
  assert.deepEqual(plannedRoundMinutes({ rounds: [], schedule: { roundMinutes: 20 } }), []);
});
