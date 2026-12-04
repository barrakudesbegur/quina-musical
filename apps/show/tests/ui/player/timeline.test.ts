// Horari's rows (logic/timeline.ts, board Mobil-B-J2; D150, D152; the user, 4 Dec 2026): "Venda de cartrons" when the
// plan has the doors' time, the night's opening, the rounds, a «Descans» after each planned Throw's round with its
// minutes, and the end of the night. Past rows carry their real start (no "~"); the rest a live "~" prediction walked
// forward from the latest real moment, late nights included, fitted to the cloud's expected end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPublic, emptyPublicState, type PublicRound, type PublicState } from '../../../../player/feed/public.ts';
import { timelineKey, timelineOf, type TimelineRow } from '../../../../player/logic/timeline.ts';
import { plannedStarts } from '../../../../player/logic/view.ts';
import { S } from '../../../../player/strings.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { publicPlan } from '../../../../../packages/ui/plan.ts';

const MIN = 60_000;
const T = 1_700_000_000_000;
const PLAIN = publicPlan(SAMPLE_PLAN, [1, 2, 3]);
const THROWS = [{ afterRound: 1, minutes: 5 }, { afterRound: 3, minutes: 10 }];
const TIMED = { ...PLAIN, schedule: { startAtMs: T, roundMinutes: 20, intervalMinutes: 5, throws: THROWS } };
const DOORS = { ...TIMED, schedule: { ...TIMED.schedule, doorsAtMs: T - 30 * MIN } };
const ONE_THROW = { ...TIMED, schedule: { ...TIMED.schedule, throws: [{ afterRound: 3, minutes: 10 }] } };
const round = (number: number, startedAtMs: number, ended: boolean, extra: Partial<PublicRound> = {}): PublicRound => ({ number, kind: 'normal', startedAtMs, lineConfirmed: false, ended, landings: [], ...extra });
/** Quines 1 and 2 done, 3 being played since T + 58 min (its intro and the breaks after 1 and 2 recorded). */
const ROUNDS = [
  round(1, T + 2 * MIN, true, { introAtMs: T - MIN, breakAtMs: T + 21 * MIN }),
  round(2, T + 30 * MIN, true, { introAtMs: T + 27 * MIN, breakAtMs: T + 52 * MIN }),
  round(3, T + 58 * MIN, false, { introAtMs: T + 56 * MIN }),
];
const NOW = T + 65 * MIN;
const state = (patch: Partial<PublicState> = {}): PublicState => ({ ...emptyPublicState('26'), gameId: 'g', scene: 'play', rounds: ROUNDS, gameEndMs: null, ...patch });
const BEFORE = { scene: 'before', rounds: [], gameEndMs: null } as const;
const of = <K extends TimelineRow['kind']>(rows: readonly TimelineRow[], kind: K) => rows.filter((r): r is Extract<TimelineRow, { kind: K }> => r.kind === kind);
const times = (rows: readonly TimelineRow[]) => rows.map((r) => [timelineKey(r), r.atMs, r.predicted]);

test("planned starts count a planned Throw's break in place of the Interval it replaces (D192)", () => {
  const starts = plannedStarts(TIMED);
  assert.equal(starts?.get(1), T);
  assert.equal(starts?.get(2), T + 25 * MIN, 'a round and the 5-minute break with the Throw after Quina 1 (no Interval on top)');
  assert.equal(starts?.get(3), T + 50 * MIN, 'two rounds, that break and an Interval');
  assert.equal(starts?.get(4), T + 80 * MIN, 'three rounds, and the 10-minute break with the Throw after Quina 3');
  assert.equal(starts?.get(8), T + 180 * MIN, '7 rounds, 5 Intervals and the two Throws\' breaks');
});

test('the order: the doors, the opening, the rounds with each Descans after its round, the end', () => {
  const keys = timelineOf(DOORS, state(), NOW).map(timelineKey);
  assert.deepEqual(keys.slice(0, 7), ['doors', 'opening', 'round:1', 'throw:1', 'round:2', 'round:3', 'throw:3']);
  assert.equal(keys.at(-1), 'end');
  assert.equal(new Set(keys).size, keys.length, 'every row has its own key');
  assert.deepEqual(timelineOf(TIMED, state(), NOW).map(timelineKey).slice(0, 2), ['opening', 'round:1'], 'no doors time: the opening first');
  assert.deepEqual(timelineOf({ ...DOORS, rounds: [] }, null, NOW), [], 'nothing planned: no rows');
  assert.deepEqual(timelineOf(null, null, NOW), [], 'nothing at all: no rows');
});

test('past rows show when they really began, without "~": the opening, the rounds, a Descans', () => {
  const rows = timelineOf(DOORS, state(), NOW);
  assert.deepEqual(times(rows).slice(0, 6), [
    ['doors', T - 30 * MIN, false],
    ['opening', T - MIN, false],
    ['round:1', T + 2 * MIN, false],
    ['throw:1', T + 21 * MIN, false],
    ['round:2', T + 30 * MIN, false],
    ['round:3', T + 58 * MIN, false],
  ]);
  assert.deepEqual(rows.slice(0, 6).map((r) => r.state), ['done', 'done', 'done', 'done', 'done', 'current']);
  const older = state({ rounds: [round(1, T + 2 * MIN, true), round(2, T + 30 * MIN, true), round(3, T + 58 * MIN, false)] });
  const unknown = timelineOf(TIMED, older, NOW);
  assert.deepEqual([unknown[0].atMs, of(unknown, 'throw')[0].atMs], [null, null], 'an older cloud: no time rather than a guess');
});

test('rows to come: "~" from the latest real moment, at the plan\'s pace, never before now', () => {
  const rows = timelineOf(TIMED, state(), NOW);
  // Quina 3 started at T+58: its 20 minutes end at T+78, then the 10-minute Descans, then Quina 4 at T+88.
  assert.deepEqual(times(rows).slice(5, 8), [
    ['throw:3', T + 78 * MIN, true],
    ['round:4', T + 88 * MIN, true],
    ['round:5', T + 113 * MIN, true],
  ]);
  // The round ran long: 30 minutes in, its end is now, and everything after moves with it.
  const late = timelineOf(TIMED, state(), T + 88 * MIN);
  assert.deepEqual(times(late).slice(5, 7), [
    ['throw:3', T + 88 * MIN, true],
    ['round:4', T + 98 * MIN, true],
  ]);
});

test('the night starting late: the opening is due now, and every row after it moves', () => {
  const rows = timelineOf(DOORS, state(BEFORE), T + 12 * MIN);
  assert.deepEqual(times(rows).slice(0, 4), [
    ['doors', T - 30 * MIN, true],
    ['opening', T + 12 * MIN, true],
    ['round:1', T + 12 * MIN, true],
    ['throw:1', T + 32 * MIN, true],
  ]);
  assert.deepEqual(times(timelineOf(DOORS, state(BEFORE), T - 40 * MIN)).slice(1, 3), [['opening', T, true], ['round:1', T, true]], 'on time: the plan\'s start');
  assert.equal(timelineOf(PLAIN, state(BEFORE), T).find((r) => r.kind === 'opening')?.atMs, null, 'no planned start: no time');
});

test('the opening going on («Començar la nit»): its real time and «Ara»; Quina 1 comes after it', () => {
  const intro = { round: 1, kind: 'normal' as const, sinceMs: T + 3 * MIN };
  const rows = timelineOf(DOORS, state({ ...BEFORE, scene: 'roundStart', intro }), T + 9 * MIN);
  assert.deepEqual(rows.slice(0, 3).map((r) => [timelineKey(r), r.state, r.atMs, r.predicted]), [
    ['doors', 'done', T - 30 * MIN, false],
    ['opening', 'current', T + 3 * MIN, false],
    ['round:1', 'next', T + 9 * MIN, true],
  ]);
});

test('a Descans going on: its real start and «Ara»; the next round at the end the console set', () => {
  const rounds = [...ROUNDS.slice(0, 2), round(3, T + 58 * MIN, true)];
  const interval = { nextRound: 4, sinceMs: T + 80 * MIN, guideEndMs: T + 95 * MIN };
  const rows = timelineOf(TIMED, state({ scene: 'interval', rounds, interval }), T + 84 * MIN);
  const descans = of(rows, 'throw')[1];
  assert.deepEqual([descans.state, descans.atMs, descans.predicted], ['current', T + 80 * MIN, false]);
  assert.deepEqual(times(rows).find((r) => r[0] === 'round:4'), ['round:4', T + 95 * MIN, true]);
  const over = timelineOf(TIMED, state({ scene: 'interval', rounds, interval: { ...interval, guideEndMs: T + 82 * MIN } }), T + 84 * MIN);
  assert.deepEqual(times(over).find((r) => r[0] === 'round:4'), ['round:4', T + 84 * MIN, true], 'its end passed: now');
});

test('the applyPublic reducer keeps when an intro and a Break began on their rounds', () => {
  let s = applyPublic(emptyPublicState('26'), [{ kind: 'intro', intro: { round: 1, kind: 'normal', sinceMs: T } }]);
  s = applyPublic(s, [{ kind: 'round', round: round(1, T + 4 * MIN, false) }, { kind: 'intro', intro: null }]);
  assert.equal(s.rounds[0].introAtMs, T, 'the intro on screen for it, as the round starts');
  s = applyPublic(s, [{ kind: 'roundEnded', round: 1 }, { kind: 'interval', interval: { nextRound: 2, sinceMs: T + 30 * MIN, guideEndMs: T + 33 * MIN } }]);
  assert.equal(s.rounds[0].breakAtMs, T + 30 * MIN);
  s = applyPublic(s, [{ kind: 'interval', interval: null }, { kind: 'round', round: round(2, T + 35 * MIN, false) }]);
  assert.deepEqual([s.rounds[0].introAtMs, s.rounds[0].breakAtMs, s.rounds[1].introAtMs], [T, T + 30 * MIN, undefined], 'kept once the Break is over; no intro seen for 2');
  s = applyPublic(s, [{ kind: 'round', round: round(1, T + 40 * MIN, false) }]);
  assert.equal(s.rounds.find((r) => r.number === 1)?.introAtMs, T, 'a round restarted keeps its intro');
});

test('«Descans» with its minutes from the plan; numbered only when the night has several', () => {
  const one = of(timelineOf(ONE_THROW, state(), NOW), 'throw');
  assert.deepEqual(one.map((r) => [r.order, r.count, r.minutes]), [[1, 1, 10]]);
  const two = of(timelineOf(TIMED, state(), NOW), 'throw');
  assert.deepEqual(two.map((r) => [r.order, r.count, r.minutes]), [[1, 2, 5], [2, 2, 10]]);
  assert.deepEqual([S.scheduleBreak, S.scheduleThrow(1), S.scheduleThrow(2), S.scheduleMinutes(10)], ['Descans', 'Primer descans', 'Segon descans', '10 min']);
  const unsorted = { ...TIMED, schedule: { ...TIMED.schedule, throws: [...THROWS].reverse() } };
  assert.deepEqual(timelineOf(unsorted, state(), NOW), timelineOf(TIMED, state(), NOW), 'numbered by their rounds, whatever order the plan lists them in');
  assert.equal(timelineOf(PLAIN, state(), NOW).some((r) => r.kind === 'throw'), false, 'no planned Throws: no Descans');
});

test("the cloud's expected end: the end row, and the rounds to play stretch or shrink to meet it", () => {
  const planned = timelineOf(TIMED, state(), NOW);
  const plannedEnd = of(planned, 'end')[0].atMs;
  assert.equal(plannedEnd, T + 208 * MIN, "without it, the last round's predicted end");
  // The engine expects the night 27 minutes later: Quina 3's 13 minutes left and five more rounds share it.
  const toPlay = 13 + 5 * 20;
  const fitted = timelineOf(TIMED, state({ gameEndMs: plannedEnd + 27 * MIN }), NOW);
  assert.equal(of(fitted, 'end')[0].atMs, plannedEnd + 27 * MIN);
  const scale = 1 + 27 / toPlay;
  assert.equal(of(fitted, 'throw')[1].atMs, NOW + 13 * MIN * scale, 'Quina 3 ends later');
  const last = fitted.filter((r) => r.kind === 'round').at(-1);
  assert.equal(Math.round(((last?.atMs ?? 0) + 20 * MIN * scale - T) / MIN), 235, 'the last round ends at the cloud\'s end');
  assert.equal(of(timelineOf(TIMED, state({ gameEndMs: NOW }), NOW), 'throw')[1].atMs, NOW + 13 * MIN * 0.5, 'never squeezed below half');
});

test('after the night: no end row; every row done with its real time', () => {
  const rounds = SAMPLE_PLAN.rounds.map((r) => round(r.number, T + r.number * 25 * MIN, true, { introAtMs: T + r.number * 25 * MIN - MIN, breakAtMs: T + r.number * 25 * MIN + 20 * MIN }));
  const after = timelineOf(DOORS, state({ scene: 'after', rounds }), T + 300 * MIN);
  assert.equal(after.some((r) => r.kind === 'end'), false);
  assert.ok(after.every((r) => r.state === 'done' && !r.predicted));
});
