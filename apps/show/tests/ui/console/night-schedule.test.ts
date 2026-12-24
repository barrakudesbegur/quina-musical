// The guide's «Horari» tab (apps/console/logic/night-schedule.ts, script-text.ts autoText): the rounds with their real and
// expected times, the Breaks between them, whether the night is on time and what Auto does, from the state alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShowState } from '@quina/protocol';
import { NIGHT_MOMENTS, nightPlan, type NightMomentName } from '../../../../../packages/ui/fixtures/night.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import type { GamePlan } from '../../../../../packages/ui/plan.ts';
import { STEADY_MS, autoNote, nightColumns, nightEnd, nightRows, steadyMinute, type NightRow } from '../../../../console/logic/night-schedule.ts';
import { autoText } from '../../../../console/script-text.ts';

const MIN = 60_000;
/** 6:00 pm in Begur on 27 December. */
const SIX = Date.UTC(2026, 11, 27, 17, 0);

function at(name: NightMomentName): { state: ShowState; plan: GamePlan } {
  const now = SIX + NIGHT_MOMENTS[name].at * MIN;
  return { state: FIXTURES[name]!(now).state, plan: nightPlan(name, now, SAMPLE_PLAN) };
}
const minute = (ms: number | null): number | null => (ms === null ? null : (ms - SIX) / MIN);
/** A row in short: its round (or «b» and the round before), its state and its start, and how long it took. */
const short = (r: NightRow) => (r.kind === 'round' ? [r.number, r.state, minute(r.startMs), r.tookMin] : [`b${r.afterRound}`, r.state, r.minutes]);
const rowsAt = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
  const { state, plan } = at(name);
  return nightRows(patch(state), plan);
};
const words = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
  const { state, plan } = at(name);
  const note = autoNote(patch(state), plan);
  return note && autoText(note).replaceAll('\u00a0', ' ');
};

test('mid-night: the rounds played with their real start and length, the one in play with its expected end, the rest as forecast', () => {
  const rows = rowsAt('hoursLate');
  assert.deepEqual(rows.map(short), [
    [1, 'done', 3, 23], ['b1', 'done', 4],
    [2, 'done', 30, 20], ['b2', 'done', 4],
    [3, 'done', 54, 21], ['b3', 'done', 3],
    [4, 'done', 78, 18], ['b4', 'done', 2],
    [5, 'done', 98, 19], ['b5', 'done', 2],
    [6, 'done', 119, 12], ['b6', 'done', 13],
    [7, 'done', 144, 19], ['b7', 'done', 2],
    [8, 'now', 165, null], ['b8', 'next', null],
    [9, 'next', 184, null], ['b9', 'next', null],
    [10, 'next', 200, null], ['b10', 'next', null],
    [11, 'next', 216, null], ['b11', 'next', null],
    [12, 'next', 232, null],
  ]);
  const { state } = at('hoursLate');
  const ends = rows.flatMap((r) => (r.kind === 'round' && r.endMs !== null ? [[r.number, r.endMs, r.won]] : []));
  assert.deepEqual(ends, [[8, state.schedule.roundEndMs, false]], "only the round in play has an end: the header's flag");
  assert.deepEqual(rows.filter((r) => r.kind === 'break' && r.long).map((r) => r.kind === 'break' && r.afterRound), [6], "the Throw's Break is the long one");
});

test('at the doors every round is to come; in the long Descans it is the one going on, and no round is; after the night all are over', () => {
  const doors = rowsAt('hoursDoors');
  assert.ok(doors.every((r) => r.state === 'next'));
  assert.deepEqual([doors[0], doors.at(-1)].map((r) => r?.kind === 'round' && minute(r.startMs)), [0, 208]);
  assert.deepEqual(doors.filter((r) => r.kind === 'break').map((r) => r.minutes), [null, null, null, null, null, 10, null, null, null, null, null], 'only the long one has a length yet: Auto sets the others');
  const rows = rowsAt('hoursBreak');
  assert.deepEqual(rows.filter((r) => r.state === 'now').map(short), [['b6', 'now', 10]]);
  const over = rowsAt('hoursAfter');
  assert.ok(over.every((r) => r.state === 'done'));
  assert.deepEqual(short(over.at(-1)!), [12, 'done', 219, 22]);
});

test("a round's intro is it going on, and its win stays at its end through its Celebration", () => {
  const intro = rowsAt('hoursBreak', (s) => ({
    ...s, scene: 'roundStart', interval: null, intro: { round: 7, kind: 'normal', cardType: 'normal', side: 2, sinceMs: SIX + 129 * MIN },
    schedule: { ...s.schedule, played: [...s.schedule.played!, { number: 7, startMs: SIX + 129 * MIN, endMs: null }] },
  }));
  assert.deepEqual(intro.slice(10, 14).map(short), [[6, 'done', 107, 11], ['b6', 'done', 11], [7, 'now', 129, null], ['b7', 'next', null]]);
  const won = rowsAt('hoursLate', (s) => ({ ...s, scene: 'celebration', winners: [{ round: 8, kind: 'bingo', cardId: 5, claimId: 'c', winningSongId: 1, position: 40, atMs: SIX + 171 * MIN, name: null, notes: null }] }));
  assert.ok(won.some((r) => r.kind === 'round' && r.number === 8 && r.state === 'now' && r.won));
});

test('an older engine sends no real times: the rounds over say so without a time, and the one going on keeps its expected end', () => {
  const old = (s: ShowState): ShowState => ({ ...s, schedule: { ...s.schedule, played: undefined, night: { ...s.schedule.night!, coming: undefined } } });
  assert.deepEqual(rowsAt('hoursHand', old).slice(0, 8).map(short), [[1, 'done', null, null], ['b1', 'done', null], [2, 'done', null, null], ['b2', 'done', null], [3, 'now', null, null], ['b3', 'next', null], [4, 'next', 65, null], ['b4', 'next', null]], "nor the console's own starts: the phones', 2 minutes before here");
  // A laptop that took over by hand from a round's code: the same for what it never saw.
  const byHand = rowsAt('hoursHand', (s) => ({ ...s, schedule: { ...s.schedule, played: [{ number: 3, startMs: null, endMs: null }] } }));
  assert.deepEqual(byHand.slice(2, 5).map(short), [[2, 'done', null, null], ['b2', 'done', null], [3, 'now', null, null]]);
});

test('two columns, parted by the long Descans; a night without one parts at its middle', () => {
  const [first, second] = nightColumns(rowsAt('hoursLate'));
  assert.deepEqual([first.at(-1), second[0], second.at(-1)].map((r) => r && short(r)[0]), [6, 'b6', 12]);
  const { state, plan } = at('hoursLate');
  const even = nightColumns(nightRows(state, { ...plan, schedule: { ...plan.schedule, throws: [] } }));
  assert.deepEqual(even.map((rows) => rows.filter((r) => r.kind === 'round').length), [6, 6]);
  assert.equal(even[1][0]?.kind, 'round');
  // One right after Quina 1 parts nothing.
  const early = nightColumns(nightRows(state, { ...plan, schedule: { ...plan.schedule, throws: [{ afterRound: 1, minutes: 10 }] } }));
  assert.deepEqual(early.map((rows) => rows.filter((r) => r.kind === 'round').length), [6, 6]);
  assert.deepEqual(nightColumns(nightRows(state, null)), [[], []], 'no plan, no rows');
});

test("on time or not: the header's Drift in whole minutes, the moon's end and the plan's; nothing to compare with without a start", () => {
  const end = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
    const e = nightEnd(patch(at(name).state));
    return [e.over, minute(e.endMs), e.target && minute(e.target.endMs), e.target?.drift.way, e.target?.drift.minutes, e.target?.drift.tone];
  };
  assert.deepEqual(end('hoursLate'), [false, 252, 232, 'late', 20, 'outOfReach']);
  assert.deepEqual(end('hoursBreak'), [false, 240, 232, 'late', 8, 'late']);
  assert.deepEqual(end('hoursFirst').slice(3), ['onTime', 1, 'onTime']);
  assert.deepEqual(end('hoursBreak', (s) => ({ ...s, schedule: { ...s.schedule, gameDriftSec: -200 } })).slice(3), ['early', 3, 'early']);
  // 5 min 40 s late: «6 min», and the end 6 minutes after the plan's, never 5.
  assert.deepEqual(end('hoursBreak', (s) => ({ ...s, schedule: { ...s.schedule, gameDriftSec: 340, gameEndMs: s.schedule.night!.targetEndMs + 340_000 } })).slice(1, 5), [238, 232, 'late', 6]);
  assert.deepEqual(end('hoursAfter'), [true, 241, 232, 'late', 9, 'late']);
  assert.deepEqual(end('hoursNoStart').slice(0, 3), [false, 238, null]);
});

test('what Auto does, in plain words: its songs and the next Break, its limit, the rounds it never touches, or that it is off', () => {
  assert.equal(words('hoursLate'), '«Auto» fa les cançons un 20% més curtes. El pròxim descans durarà 1 min. Ja no pot anar més de pressa.');
  assert.equal(words('hoursBreak'), '«Auto» fa les cançons un 12% més curtes. El pròxim descans durarà 1 min 55 s.');
  assert.equal(words('hoursDoors'), '«Auto» fa les cançons un 2% més llargues. El pròxim descans durarà 3 min 10 s.');
  assert.equal(words('hoursFirst'), '«Auto» no ha de canviar el ritme. El pròxim descans durarà 3 min.');
  assert.equal(words('hoursHand'), '«Auto» està apagat: heu triat el «Ritme» a mà.');
  assert.equal(words('hoursEspecial'), "L'Especial va al seu ritme: «Auto» no la toca.");
  assert.equal(words('hoursNoStart'), null, 'no target to aim at');
  assert.equal(words('hoursAfter'), null, 'the night is over');
  // In the Desgraciat, which Auto never steers, the next Break is the long one: the length is the next short one's.
  const desgraciat = (s: ShowState): ShowState => ({ ...s, scene: 'play', interval: null, outOfPlay: null, round: { ...s.round, number: 6, kind: 'desgraciat' } });
  assert.equal(words('hoursBreak', desgraciat), 'El Desgraciat va al seu ritme. Després, «Auto» farà les cançons un 12% més curtes. El pròxim descans curt durarà 1 min 55 s.');
});

test("a coming start keeps its minute until its forecast really moves, and never shows one gone by", () => {
  const noon = SIX + 100 * MIN;
  assert.equal(steadyMinute(noon + 20_000, undefined, SIX), noon);
  assert.equal(steadyMinute(noon + 40_000, noon, SIX), noon, 'the nearest minute is the next one, but the time shown is still close');
  assert.equal(steadyMinute(noon + STEADY_MS, noon, SIX), noon + MIN);
  assert.equal(steadyMinute(noon - 40_000, noon + MIN, SIX), noon - MIN);
  assert.equal(steadyMinute(noon, noon, noon + 2 * MIN + 5000), noon + 2 * MIN, 'due already: now');
});
