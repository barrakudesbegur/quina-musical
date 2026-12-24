// Horari's rows (logic/timeline.ts, board Mobil-B-J2; D150, D152; the user, 4 Dec 2026): "Venda de cartrons" when the
// plan has the doors' time, the night's opening, the rounds, a «Descans» after each planned Throw's round with its
// minutes, and the end of the night. Past rows carry their real start (no "~"); the rest a live "~" prediction walked
// forward from the latest real moment, late nights included, each round its own share (@quina/protocol plannedTimes) of
// one pace fitted to the cloud's expected end, so no row is squeezed and «Fi» follows the rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPublic, emptyPublicState, type PublicRound, type PublicState } from '../../../../player/feed/public.ts';
import { END_ROUNDING_MS, END_SLACK_MS, OPENING_MINUTES, ROUND_RANGE, timelineKey, timelineOf, type TimelineRow } from '../../../../player/logic/timeline.ts';
import { S } from '../../../../player/strings.ts';
import { plannedRoundMinutes, plannedTimes } from '@quina/protocol';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { plannedEndMs, publicPlan, type GamePlan } from '../../../../../packages/ui/plan.ts';
import type { PublicSchedule } from '../../../../player/feed/public.ts';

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
/** Times to a hundredth of a minute (the rounds' shares aren't whole minutes). */
const round2 = (ms: number | null) => (ms === null ? null : Math.round((100 * (ms - T)) / MIN) / 100);
const times = (rows: readonly TimelineRow[]) => rows.map((r) => [timelineKey(r), round2(r.atMs), r.predicted]);
/** `minutes` after T, as `times` has them. */
const m = (minutes: number) => Math.round(100 * minutes) / 100;
/** Each round's planned minutes from its Shuffle on: Quina 1's length has the opening in it. */
const lengthsOf = (plan: Parameters<typeof plannedRoundMinutes>[0]) => plannedRoundMinutes(plan).map((min, i) => (i === 0 ? min - OPENING_MINUTES : min));
const TIMED_MIN = lengthsOf(TIMED);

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
    ['doors', -30, false],
    ['opening', -1, false],
    ['round:1', 2, false],
    ['throw:1', 21, false],
    ['round:2', 30, false],
    ['round:3', 58, false],
  ]);
  assert.deepEqual(rows.slice(0, 6).map((r) => r.state), ['done', 'done', 'done', 'done', 'done', 'current']);
  const older = state({ rounds: [round(1, T + 2 * MIN, true), round(2, T + 30 * MIN, true), round(3, T + 58 * MIN, false)] });
  const unknown = timelineOf(TIMED, older, NOW);
  assert.deepEqual([unknown[0].atMs, of(unknown, 'throw')[0].atMs], [null, null], 'an older cloud: no time rather than a guess');
});

test('rows to come: "~" from the latest real moment, at the plan\'s pace, never before now', () => {
  const rows = timelineOf(TIMED, state(), NOW);
  // Quina 3 started at T+58: its own planned minutes, then the 10-minute Descans, then Quina 4, its minutes and an Interval.
  const end3 = 58 + TIMED_MIN[2];
  assert.deepEqual(times(rows).slice(5, 8), [
    ['throw:3', m(end3), true],
    ['round:4', m(end3 + 10), true],
    ['round:5', m(end3 + 10 + TIMED_MIN[3] + 5), true],
  ]);
  // The round ran long: 40 minutes in, it still has 2 minutes to go, and everything after moves with it.
  const late = timelineOf(TIMED, state(), T + 98 * MIN);
  assert.deepEqual(times(late).slice(5, 7), [
    ['throw:3', 100, true],
    ['round:4', 110, true],
  ]);
});

test('the night starting late: the opening is due now, Quina 1 after it, and every row after it moves', () => {
  const rows = timelineOf(DOORS, state(BEFORE), T + 12 * MIN);
  assert.deepEqual(times(rows).slice(0, 4), [
    ['doors', -30, false],
    ['opening', 12, true],
    ['round:1', 12 + OPENING_MINUTES, true],
    ['throw:1', m(12 + OPENING_MINUTES + TIMED_MIN[0]), true],
  ]);
  assert.deepEqual(times(timelineOf(DOORS, state(BEFORE), T - 40 * MIN)).slice(1, 3), [['opening', 0, true], ['round:1', OPENING_MINUTES, true]], 'on time: the plan\'s start, then the opening\'s minutes');
  assert.equal(timelineOf(PLAIN, state(BEFORE), T).find((r) => r.kind === 'opening')?.atMs, null, 'no planned start: no time');
  // The user, 18 Dec: "the times that are in the past should not have «~»": the doors' time once it's past.
  const doors = (nowMs: number) => timelineOf(DOORS, state(BEFORE), nowMs).find((r) => r.kind === 'doors');
  assert.equal(doors(T - 31 * MIN)?.predicted, true, 'the doors still to come: "~"');
  assert.equal(doors(T - 30 * MIN)?.predicted, false, 'the doors now or past: no "~", even before the opening');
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
  assert.deepEqual(times(rows).find((r) => r[0] === 'round:4'), ['round:4', 95, true]);
  const over = timelineOf(TIMED, state({ scene: 'interval', rounds, interval: { ...interval, guideEndMs: T + 82 * MIN } }), T + 84 * MIN);
  assert.deepEqual(times(over).find((r) => r[0] === 'round:4'), ['round:4', 84, true], 'its end passed: now');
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

/** 2026's night (D192, docs/event.md): Quines 1–5, the Desgraciat, a 10-minute Descans with the throw, Quines 6–10, the
 * Especial last; the doors at 17:00, the start at 18:00 (T), the plan's 25-minute rounds and 3-minute Intervals. */
const NIGHT_PLAN: GamePlan = {
  ...SAMPLE_PLAN,
  rounds: Array.from({ length: 12 }, (_, i) => ({
    ...SAMPLE_PLAN.rounds[0],
    number: i + 1,
    kind: i === 5 ? 'desgraciat' : i === 11 ? 'special' : 'normal',
  })),
  schedule: { doorsAtMs: T - 60 * MIN, startAtMs: T, roundMinutes: 25, intervalMinutes: 3, throws: [{ afterRound: 6, minutes: 10 }] },
};
const NIGHT = publicPlan(NIGHT_PLAN, []);
/** The breaks between the 12 rounds: ten Intervals and the Descans. */
const BREAKS = 10 * 3 + 10;
/** The rows' times, in minutes from T. */
const clock = (rows: readonly TimelineRow[]) => Object.fromEntries(rows.map((r) => [timelineKey(r), round2(r.atMs)]));

/**
 * Every predicted row in order, no two at the same minute, each round to come its planned share (of `plan`) of one average
 * length, a Descans its minutes, and «Fi» after the last round by its length. Returns that average.
 */
function assertConsistent(rows: readonly TimelineRow[], label: string, plan: Parameters<typeof plannedRoundMinutes>[0] = NIGHT_PLAN, intervalMinutes = 3): number {
  const shares = plannedRoundMinutes({ rounds: plan.rounds, schedule: { roundMinutes: 1 } });
  const next = rows.filter((r) => r.predicted && r.kind !== 'doors');
  for (let i = 1; i < next.length; i++) {
    assert.ok((next[i].atMs ?? 0) - (next[i - 1].atMs ?? 0) >= MIN, `${label}: ${timelineKey(next[i])} at least a minute after ${timelineKey(next[i - 1])}`);
  }
  const rounds = rows.filter((r): r is Extract<TimelineRow, { kind: 'round' }> => r.kind === 'round');
  const lengths: number[] = [];
  rounds.forEach((r, i) => {
    if (!r.predicted) return;
    const after = rows[rows.indexOf(r) + 1];
    // Without «Fi» (before the night it's the plan's, rounded), the last round's length isn't known.
    if (!after) return;
    const end = after.kind === 'throw' ? (after.atMs ?? 0) : after.kind === 'end' ? after.atMs : (rounds[i + 1]?.atMs ?? 0) - intervalMinutes * MIN;
    lengths.push(((end - (r.atMs ?? 0)) / MIN + (i === 0 ? OPENING_MINUTES : 0)) / shares[i]);
    if (after.kind === 'throw') assert.equal(((rounds[i + 1].atMs ?? 0) - (after.atMs ?? 0)) / MIN, after.minutes, `${label}: the Descans lasts its minutes`);
  });
  assert.ok(lengths.length > 0, `${label}: rounds to come`);
  for (const l of lengths) assert.ok(Math.abs(l - lengths[0]) < 0.05, `${label}: every round to play at one pace (${lengths.map((x) => x.toFixed(2)).join(', ')})`);
  assert.ok(lengths[0] >= ROUND_RANGE[0] - 0.01 && lengths[0] <= ROUND_RANGE[1] + 0.01, `${label}: a plausible round (${lengths[0]})`);
  return Math.round(100 * lengths[0]) / 100;
}

test("the cloud's expected end: one pace for every round to play, so «Fi» is the cloud's end and no row is squeezed", () => {
  const planned = timelineOf(TIMED, state(), NOW);
  const plannedEnd = of(planned, 'end')[0].atMs;
  // What is left of Quina 3, then rounds 4–8, the Descans after Quina 3 and four Intervals.
  const rest = TIMED_MIN.slice(3).reduce((a, b) => a + b, 0);
  assert.equal(round2(plannedEnd), m(58 + TIMED_MIN[2] + 10 + rest + 4 * 5), "without it, the plan's pace: the last round's predicted end");
  assert.equal(assertConsistent(planned, 'plan', TIMED, 5), 20);
  // The engine expects the night 27 minutes later: every round still to play stretches alike to meet it.
  const fitted = timelineOf(TIMED, state({ gameEndMs: plannedEnd + 27 * MIN }), NOW);
  assert.ok(Math.abs((of(fitted, 'end')[0].atMs ?? 0) - (plannedEnd + 27 * MIN)) < 1000, '«Fi» at the cloud\'s end, to the second');
  const unit = assertConsistent(fitted, 'fitted', TIMED, 5);
  assert.ok(Math.abs(unit - 20 * (1 + 27 / (TIMED_MIN[2] + rest))) < 0.02, `Quina 3 and the rounds after it share the 27 minutes (${unit})`);
  // An end out of reach (it would take 4-minute rounds): the shortest plausible round, and «Fi» follows the rows.
  const tight = timelineOf(TIMED, state({ gameEndMs: NOW + 20 * MIN }), NOW);
  assert.equal(assertConsistent(tight, 'tight', TIMED, 5), ROUND_RANGE[0]);
  assert.ok((of(tight, 'end')[0].atMs ?? 0) > NOW + 20 * MIN, '«Fi» after the last round, not squeezed into it');
});

/** The rows without «Fi»: before the night, «Fi» is the plan's end rounded up, not the last round's. */
const noEnd = (rows: readonly TimelineRow[]) => rows.filter((r) => r.kind !== 'end');
/** NIGHT_PLAN's «Final previst» (12 rounds of 25 minutes and the breaks) rounded up to the quarter hour, from T. */
const NIGHT_PLAN_END = Math.round(((Math.ceil((T + (12 * 25 + BREAKS) * MIN) / (15 * MIN)) * 15 * MIN - T) / MIN) * 100) / 100;

test("2026's night before the start: the opening first, Quina 1 after it, one pace to the cloud's end plus the opening", () => {
  // The engine expects 22:00 counting from Quina 1's Shuffle at 18:00; the opening comes before it.
  const rows = timelineOf(NIGHT, state({ ...BEFORE, gameEndMs: T + 240 * MIN }), T - 30 * MIN);
  const unit = assertConsistent(noEnd(rows), 'before');
  assert.ok(Math.abs(unit - (240 + OPENING_MINUTES - BREAKS) / 12) < 0.05, `an average round: (245 − ${BREAKS}) / 12 minutes (${unit})`);
  const t = clock(rows);
  assert.deepEqual([t.doors, t.opening, t['round:1']], [-60, 0, OPENING_MINUTES], 'the doors, the opening at the plan\'s start, Quina 1 after it');
  assert.equal(t.end, NIGHT_PLAN_END, "«Fi» before the night: the plan's end, rounded up to the quarter hour");
  assert.equal(m((t['round:7'] ?? 0) - (t['throw:6'] ?? 0)), 10);
  // No cloud end yet: the plan's 25-minute rounds, consistent all the same.
  const plain = timelineOf(NIGHT, state(BEFORE), T - 30 * MIN);
  assert.equal(assertConsistent(noEnd(plain), 'plan'), 25);
  assert.equal(clock(plain).end, NIGHT_PLAN_END);
  // Its rows are Admin's planned times: each round's start, Quina 1 after the opening that starts it.
  const starts = plannedTimes(NIGHT)!.starts;
  for (const row of of(plain, 'round')) assert.equal(round2(row.atMs), round2((starts.get(row.number) ?? 0) + (row.number === 1 ? OPENING_MINUTES * MIN : 0)), timelineKey(row));
});

test("2026's night starting late: everything moves, still at one pace", () => {
  // 18:20 and nobody has pressed «Començar la nit»: the engine's end counts from now.
  const now = T + 20 * MIN;
  const rows = timelineOf(NIGHT, state({ ...BEFORE, gameEndMs: now + 240 * MIN }), now);
  assertConsistent(noEnd(rows), 'late');
  const t = clock(rows);
  assert.deepEqual([t.opening, t['round:1'], t.end], [20, 20 + OPENING_MINUTES, NIGHT_PLAN_END], "«Fi» still the plan's, rounded up: the walk ends before it");
  // The opening going on for 8 minutes: Quina 1 due now, and the engine's end (from now) is the end.
  const intro = { round: 1, kind: 'normal' as const, sinceMs: now };
  const on = timelineOf(NIGHT, state({ ...BEFORE, scene: 'roundStart', intro, gameEndMs: now + 248 * MIN }), now + 8 * MIN);
  assertConsistent(on, 'opening long');
  assert.deepEqual([clock(on).opening, clock(on)['round:1'], clock(on).end], [20, 28, 28 + 240]);
});

test("2026's night mid-way: real times behind, Quina 4 in play, the rest at the engine's pace", () => {
  const rounds = [
    round(1, T + 6 * MIN, true, { introAtMs: T, breakAtMs: T + 24 * MIN }),
    round(2, T + 28 * MIN, true, { breakAtMs: T + 45 * MIN }),
    round(3, T + 48 * MIN, true, { breakAtMs: T + 66 * MIN }),
    round(4, T + 70 * MIN, false),
  ];
  const now = T + 80 * MIN;
  const rows = timelineOf(NIGHT, state({ rounds, gameEndMs: T + 245 * MIN }), now);
  const t = clock(rows);
  assert.deepEqual([t.opening, t['round:1'], t['round:2'], t['round:3'], t['round:4']], [0, 6, 28, 48, 70], 'when they really began');
  assert.ok(rows.filter((r) => r.kind === 'round' && r.number <= 4).every((r) => !r.predicted));
  const unit = assertConsistent(rows, 'mid-way');
  assert.equal(t.end, 245);
  const share4 = plannedRoundMinutes({ ...NIGHT_PLAN, schedule: { roundMinutes: 1 } })[3];
  assert.ok(Math.abs((t['round:5'] ?? 0) - (70 + unit * share4 + 3)) < 0.05, 'Quina 4 its share of the same pace, then an Interval');
});

test("2026's night with a long round: it still has a little to go, nothing after it is squeezed", () => {
  const rounds = [round(1, T + 6 * MIN, true, { introAtMs: T, breakAtMs: T + 24 * MIN }), round(2, T + 28 * MIN, false)];
  // Quina 2 has run 45 minutes; the engine expects the night to end at 22:40.
  const now = T + 73 * MIN;
  const rows = timelineOf(NIGHT, state({ rounds, gameEndMs: T + 280 * MIN }), now);
  const t = clock(rows);
  assert.equal(t['round:3'], 73 + 2 + 3, 'Quina 2 ends in 2 minutes, then an Interval');
  assertConsistent(rows, 'long round');
  assert.equal(t.end, 280);
  // A night so late its end is out of reach of plausible rounds: the longest, and «Fi» after them.
  const far = timelineOf(NIGHT, state({ rounds, gameEndMs: T + 900 * MIN }), now);
  assert.equal(assertConsistent(far, 'far'), ROUND_RANGE[1]);
  assert.ok((of(far, 'end')[0].atMs ?? 0) < T + 900 * MIN);
});

test('after the night: no end row; every row done with its real time', () => {
  const rounds = SAMPLE_PLAN.rounds.map((r) => round(r.number, T + r.number * 25 * MIN, true, { introAtMs: T + r.number * 25 * MIN - MIN, breakAtMs: T + r.number * 25 * MIN + 20 * MIN }));
  const after = timelineOf(DOORS, state({ scene: 'after', rounds }), T + 300 * MIN);
  assert.equal(after.some((r) => r.kind === 'end'), false);
  assert.ok(after.every((r) => r.state === 'done' && !r.predicted));
});

/**
 * The 27 Dec night as planned (D672): doors at 17:00, «Benvinguda» at 18:00 (Begur, CET), twelve rounds of 17.5 minutes on
 * average, ten 2-minute Intervals and the 10-minute Descans after the Desgraciat: «Final previst» 22:00.
 */
const SIX = Date.UTC(2026, 11, 27, 17, 0);
const at = (h: number, m: number, s = 0) => Date.UTC(2026, 11, 27, h - 1, m, s);
const NIGHT26 = publicPlan(
  { ...NIGHT_PLAN, schedule: { doorsAtMs: SIX - 60 * MIN, startAtMs: SIX, roundMinutes: 17.5, intervalMinutes: 2, throws: [{ afterRound: 6, minutes: 10 }] } },
  [],
);
/** The engine's timetable: rounds `from`..12 starting `startOf(n)`, the end at `endMs`. */
const timetable = (from: number, startOf: (n: number) => number, endMs: number): PublicSchedule => ({
  rounds: Array.from({ length: 13 - from }, (_, i) => ({ number: from + i, startMs: startOf(from + i) })),
  endMs,
});
const predictedRows = (rows: readonly TimelineRow[]) => rows.filter((r) => r.predicted && r.kind !== 'doors');

test("«Fi» before the night: the plan's «Final previst» rounded up to the quarter hour (22:00 stays, 21:52 → ~22:00)", () => {
  assert.equal(plannedEndMs(NIGHT26), at(22, 0), "Admin's «Final previst»");
  assert.equal(END_ROUNDING_MS, 15 * MIN);
  const endOf = (plan: typeof NIGHT26, s: PublicState | null, nowMs = at(17, 30)) => of(timelineOf(plan, s, nowMs), 'end')[0];
  const end = (s: PublicState | null, nowMs?: number) => endOf(NIGHT26, s, nowMs);
  const earlier = { ...NIGHT26, schedule: { ...NIGHT26.schedule, roundMinutes: 16, intervalMinutes: 3 } };
  assert.deepEqual([plannedEndMs(earlier), endOf(earlier, state(BEFORE)).atMs], [at(21, 52), at(22, 0)]);
  assert.deepEqual([end(state(BEFORE)).atMs, end(state(BEFORE)).predicted], [at(22, 0), true], 'no laptop yet: the walk ends before it');
  assert.equal(end(null).atMs, at(22, 0), 'no feed at all');
  const steered = timetable(1, (n) => at(18, 5) + (n - 1) * 19 * MIN, at(21, 49, 31));
  assert.equal(end(state({ ...BEFORE, schedule: steered })).atMs, at(22, 0), "the engine's forecast at 21:50: still 22:00");
  // Auto leaves the forecast a couple of minutes loose: 22:02 is still the plan's 22:00, never 22:15.
  const loose = timetable(1, (n) => at(18, 5) + (n - 1) * 19 * MIN, at(22, 0) + END_SLACK_MS);
  assert.equal(end(state({ ...BEFORE, schedule: loose })).atMs, at(22, 0), 'a forecast a few minutes past it');
  const late = timetable(1, (n) => at(18, 20) + (n - 1) * 19 * MIN, at(22, 7));
  assert.equal(end(state({ ...BEFORE, schedule: late })).atMs, at(22, 15), 'a forecast well past it (a late start): that one, rounded up');
  // «Benvinguda» begins: from then, the live end to the minute, even before 22:00.
  const intro = { round: 1, kind: 'normal' as const, sinceMs: at(18, 1) };
  const on = end(state({ ...BEFORE, scene: 'roundStart', intro, schedule: steered }), at(18, 2));
  assert.deepEqual([on.atMs, on.predicted], [at(21, 50), true]);
});

test("rows to come take the engine's timetable, to the minute; past and current rows keep their real times", () => {
  const rounds = [
    round(1, at(18, 6), true, { introAtMs: at(18, 0), breakAtMs: at(18, 22) }),
    round(2, at(18, 25), true, { breakAtMs: at(18, 41) }),
    round(3, at(18, 44), true, { breakAtMs: at(19, 0) }),
    round(4, at(19, 3), false),
  ];
  const now = at(19, 10, 20);
  // Rounds 5–12, 18 minutes apart from 19:22:40 (a Descans of 10 after the Desgraciat, round 6); the end at 21:47:29.
  const schedule = timetable(5, (n) => at(19, 22, 40) + (n - 5) * 18 * MIN + (n >= 7 ? 7 * MIN : 0), at(21, 47, 29));
  const rows = timelineOf(NIGHT26, state({ rounds, schedule }), now);
  const t = (key: string) => rows.find((r) => timelineKey(r) === key);
  assert.deepEqual([t('opening')?.atMs, t('round:1')?.atMs, t('round:4')?.atMs], [at(18, 0), at(18, 6), at(19, 3)], 'when they really began');
  assert.ok(rows.filter((r) => r.kind === 'round' && r.number <= 4).every((r) => !r.predicted), 'no «~» on them');
  assert.deepEqual([t('round:5')?.atMs, t('round:5')?.predicted], [at(19, 23), true], "the engine's start, to the minute");
  assert.equal(t('round:6')?.atMs, at(19, 41));
  assert.equal(t('round:7')?.atMs, at(20, 6));
  assert.deepEqual([t('throw:6')?.atMs, t('throw:6')?.predicted], [at(19, 56), true], "the Descans its 10 minutes before Quina 7");
  assert.deepEqual([t('end')?.atMs, t('end')?.predicted], [at(21, 47), true], '«Fi»: the forecast to the minute, before 22:00 too');
});

test("the engine starts Quina 1 with its opening: Horari still gives «Benvinguda» the plan's start and Quina 1 five minutes later", () => {
  const engine = timetable(1, (n) => (n === 1 ? at(18, 0) : at(18, 26) + (n - 2) * 19 * MIN), at(22, 1));
  const rows = timelineOf(NIGHT26, state({ ...BEFORE, schedule: engine }), at(17, 30));
  const atOf = (r: readonly TimelineRow[], key: string) => r.find((x) => timelineKey(x) === key)?.atMs;
  assert.deepEqual([atOf(rows, 'opening'), atOf(rows, 'round:1'), atOf(rows, 'round:2')], [at(18, 0), at(18, 5), at(18, 26)]);
  const late = timelineOf(NIGHT26, state({ ...BEFORE, schedule: engine }), at(18, 7));
  assert.deepEqual([atOf(late, 'opening'), atOf(late, 'round:1')], [at(18, 7), at(18, 12)], 'nobody has started yet: both move');
});

test('no row ever shows a «~» time already past, whatever the timetable says', () => {
  const rounds = [round(1, at(18, 6), true, { introAtMs: at(18, 0), breakAtMs: at(18, 22) }), round(2, at(18, 25), false)];
  const now = at(18, 50);
  // A forecast a few minutes stale: Quina 3 due at 18:44, before now.
  const stale = timetable(3, (n) => at(18, 44) + (n - 3) * 19 * MIN, at(21, 40));
  const rows = timelineOf(NIGHT26, state({ rounds, schedule: stale }), now);
  for (const row of predictedRows(rows)) assert.ok((row.atMs ?? 0) >= now, `${timelineKey(row)} not before now`);
  assert.equal(rows.find((r) => timelineKey(r) === 'round:3')?.atMs, now, 'due now');
  // Before the night, a timetable from the past: the opening and Quina 1 now, never a «~» behind.
  const before = timelineOf(NIGHT26, state({ ...BEFORE, schedule: timetable(1, (n) => at(18, 5) + (n - 1) * 19 * MIN, at(21, 50)) }), at(18, 12));
  for (const row of predictedRows(before)) assert.ok((row.atMs ?? 0) >= at(18, 12), `before: ${timelineKey(row)} not before now`);
  assert.ok(before.every((r) => r.kind === 'doors' || !r.predicted || r.atMs !== null));
});

test("without the engine's timetable (an older cloud or engine), the phone's own walk, unchanged", () => {
  const rounds = [round(1, at(18, 6), true, { introAtMs: at(18, 0), breakAtMs: at(18, 22) }), round(2, at(18, 25), false)];
  const now = at(18, 40);
  const walked = timelineOf(NIGHT26, state({ rounds, gameEndMs: at(21, 50) }), now);
  assert.deepEqual(timelineOf(NIGHT26, state({ rounds, gameEndMs: at(21, 50), schedule: null }), now), walked, 'null: the walk');
  assert.ok(Math.abs((of(walked, 'end')[0].atMs ?? 0) - at(21, 50)) < 1000, "the walk fitted to the cloud's end");
  // After the night, a timetable left over changes nothing: no «Fi», every row real.
  const all = NIGHT26.rounds.map((r) => round(r.number, SIX + r.number * 19 * MIN, true));
  const after = timelineOf(NIGHT26, state({ scene: 'after', rounds: all, schedule: timetable(12, () => at(21, 40), at(21, 55)) }), at(22, 10));
  assert.equal(after.some((r) => r.kind === 'end' || r.predicted), false);
});
