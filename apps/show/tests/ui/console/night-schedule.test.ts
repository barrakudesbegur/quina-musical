// The guide's «Horari» tab (apps/console/logic/night-schedule.ts, script-text.ts autoText): the rounds with their real and
// expected starts and how far they are from the plan's, the long Descans, how the night will end and what Auto does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plannedTimes, type ShowState } from '@quina/protocol';
import { NIGHT_MOMENTS, nightPlan, type NightMomentName } from '../../../../../packages/ui/fixtures/night.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import type { GamePlan } from '../../../../../packages/ui/plan.ts';
import { STEADY_MS, autoNote, nightColumns, nightEnd, nightRows, shownStarts, steadyMinute, type NightRow } from '../../../../console/logic/night-schedule.ts';
import { autoText } from '../../../../console/script-text.ts';

const MIN = 60_000;
/** 6:00 pm in Begur on 27 December. */
const SIX = Date.UTC(2026, 11, 27, 17, 0);

function at(name: NightMomentName): { state: ShowState; plan: GamePlan } {
  const now = SIX + NIGHT_MOMENTS[name].at * MIN;
  return { state: FIXTURES[name]!(now).state, plan: nightPlan(name, now, SAMPLE_PLAN) };
}
const minute = (ms: number | null): number | null => (ms === null ? null : (ms - SIX) / MIN);
/** A row in short: its round, its state and its start; the long Break «b» and the round before, its state and its minutes. */
const short = (r: NightRow) => (r.kind === 'round' ? [r.number, r.state, minute(r.startMs)] : [`b${r.afterRound}`, r.state, r.minutes]);
const rowsAt = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
  const { state, plan } = at(name);
  return nightRows(patch(state), plan);
};
const words = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
  const { state, plan } = at(name);
  const note = autoNote(patch(state), plan);
  return note && autoText(note).replaceAll('\u00a0', ' ');
};

/** Each round's difference from the plan as the tab shows it: +8, -3, 0 for «a l'hora», '' for nothing; «!» where time was lost. */
const deltas = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s): string[] => {
  const { state, plan } = at(name);
  const rows = nightRows(patch(state), plan);
  const starts = shownStarts(rows, new Map(), SIX + NIGHT_MOMENTS[name].at * MIN);
  return rows.flatMap((r) => {
    if (r.kind !== 'round') return [];
    const d = starts.get(r.number)?.delta;
    return [!d ? '' : d.way === 'onTime' ? '0' : `${d.way === 'late' ? '+' : '-'}${d.minutes}${d.losing ? '!' : ''}`];
  });
};

test('mid-night: the rounds played with their real start, the one in play with its expected end, the rest as forecast, the long Descans among them', () => {
  const rows = rowsAt('hoursLate');
  assert.deepEqual(rows.map(short), [
    [1, 'done', 3], [2, 'done', 33], [3, 'done', 57], [4, 'done', 82], [5, 'done', 104], [6, 'done', 124], ['b6', 'done', 13],
    [7, 'done', 150], [8, 'now', 175], [9, 'next', 195], [10, 'next', 211], [11, 'next', 227], [12, 'next', 243],
  ]);
  const { state } = at('hoursLate');
  const ends = rows.flatMap((r) => (r.kind === 'round' && r.endMs !== null ? [[r.number, r.endMs, r.won]] : []));
  assert.deepEqual(ends, [[8, state.schedule.roundEndMs, false]], "only the round in play has an end: the header's flag");
});

test('at the doors every round is to come; in the long Descans it is the one going on, and no round is; after the night all are over', () => {
  const doors = rowsAt('hoursDoors');
  assert.ok(doors.every((r) => r.state === 'next'));
  assert.deepEqual(doors.filter((r) => r.kind === 'break').map(short), [['b6', 'next', 10]]);
  const rows = rowsAt('hoursBreak');
  assert.deepEqual(rows.filter((r) => r.state === 'now').map(short), [['b6', 'now', 10]]);
  assert.ok(rows.every((r) => r.kind === 'break' || !r.afterBreakNow), 'the band says it, not the next round too');
  assert.ok(rowsAt('hoursAfter').every((r) => r.state === 'done'));
});

test("a short Break marks the round it leads to; a round's intro is it going on, and its win stays at its end through its Celebration", () => {
  assert.deepEqual(rowsAt('hoursEarly').flatMap((r) => (r.kind === 'round' && r.afterBreakNow ? [short(r)] : [])), [[4, 'next', 62]]);
  assert.ok(rowsAt('hoursEarly').every((r) => r.state !== 'now'));
  const intro = rowsAt('hoursBreak', (s) => ({
    ...s, scene: 'roundStart', interval: null, intro: { round: 7, kind: 'normal', cardType: 'normal', side: 2, sinceMs: SIX + 132 * MIN },
    schedule: { ...s.schedule, played: [...s.schedule.played!, { number: 7, startMs: SIX + 132 * MIN, endMs: null }] },
  }));
  assert.deepEqual(intro.slice(5, 8).map(short), [[6, 'done', 111], ['b6', 'done', 11], [7, 'now', 132]]);
  const won = rowsAt('hoursLate', (s) => ({ ...s, scene: 'celebration', winners: [{ round: 8, kind: 'bingo', cardId: 5, claimId: 'c', winningSongId: 1, position: 40, atMs: SIX + 183 * MIN, name: null, notes: null }] }));
  assert.ok(won.some((r) => r.kind === 'round' && r.number === 8 && r.state === 'now' && r.won));
});

test('an older engine sends no real times: the rounds over say so without a time, and the one going on keeps its expected end', () => {
  const old = (s: ShowState): ShowState => ({ ...s, schedule: { ...s.schedule, played: undefined, night: { ...s.schedule.night!, coming: undefined } } });
  assert.deepEqual(rowsAt('hoursHand', old).slice(0, 4).map(short), [[1, 'done', null], [2, 'done', null], [3, 'now', null], [4, 'next', 69]], "nor the console's own starts: the phones', 2 minutes before here");
  assert.deepEqual(deltas('hoursHand', old).slice(0, 4), ['', '', '', '+5!']);
  // A laptop that took over by hand from a round's code: the same for what it never saw.
  const byHand = rowsAt('hoursHand', (s) => ({ ...s, schedule: { ...s.schedule, played: [{ number: 3, startMs: null, endMs: null }] } }));
  assert.deepEqual(byHand.slice(1, 3).map(short), [[2, 'done', null], [3, 'now', null]]);
});

test('each start against the plan: how late or early, strong where minutes were lost on the way there, nothing on a coming one on time', () => {
  assert.deepEqual(deltas('hoursLate'), ['+3!', '+8!', '+12!', '+18!', '+21!', '+22', '+27!', '+30!', '+31', '+28', '+25', '+22'], 'lost until Quina 8, then Auto wins it back');
  assert.deepEqual(deltas('hoursEarly'), ['0', '0', '-2', '-2', '-3', '-3', '-3', '-4', '-3', '-3', '-3', '-3']);
  assert.deepEqual(deltas('hoursFirst'), ['0', ...Array<string>(11).fill('')], 'under two minutes is on time: said once it is real');
  assert.deepEqual(deltas('hoursNoStart'), Array<string>(12).fill(''), 'no plan to compare with');
  // The planned starts are the one shared function's, whatever the plan.
  const { state, plan } = at('hoursLate');
  const planned = plannedTimes(plan)!.starts;
  assert.ok(nightRows(state, plan).every((r) => r.kind === 'break' || r.plannedMs === planned.get(r.number)));
});

test("two columns that never mix the night's halves: the long Descans ends the first, under the Desgraciat; a night without one near its middle parts there", () => {
  const { state, plan } = at('hoursLate');
  const shape = (p: GamePlan | null) => nightColumns(nightRows(state, p)).map((column) => column.map((r) => (r.kind === 'break' ? `b${r.afterRound}` : r.number)));
  assert.deepEqual(shape(plan), [[1, 2, 3, 4, 5, 6, 'b6'], [7, 8, 9, 10, 11, 12]]);
  assert.deepEqual(shape({ ...plan, schedule: { ...plan.schedule, throws: [] } }), [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]]);
  assert.deepEqual(shape({ ...plan, schedule: { ...plan.schedule, throws: [{ afterRound: 1, minutes: 10 }] } }), [[1, 'b1', 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]], 'elsewhere it stays among its rounds');
  assert.deepEqual(shape(null), [[], []], 'no plan, no rows');
});

test("on time or not: the header's Drift in whole minutes, the moon's end and the plan's; nothing to compare with without a start", () => {
  const end = (name: NightMomentName, patch: (s: ShowState) => ShowState = (s) => s) => {
    const e = nightEnd(patch(at(name).state));
    return [e.over, minute(e.endMs), e.target && minute(e.target.endMs), e.target?.drift.way, e.target?.drift.minutes, e.target?.drift.tone];
  };
  assert.deepEqual(end('hoursLate'), [false, 260, 240, 'late', 20, 'outOfReach']);
  assert.deepEqual(end('hoursBreak'), [false, 248, 240, 'late', 8, 'late']);
  assert.deepEqual(end('hoursFirst').slice(3), ['onTime', 1, 'onTime']);
  assert.deepEqual(end('hoursBreak', (s) => ({ ...s, schedule: { ...s.schedule, gameDriftSec: -200 } })).slice(3), ['early', 3, 'early']);
  // 5 min 40 s late: «6 min», and the end 6 minutes after the plan's, never 5.
  assert.deepEqual(end('hoursBreak', (s) => ({ ...s, schedule: { ...s.schedule, gameDriftSec: 340, gameEndMs: s.schedule.night!.targetEndMs + 340_000 } })).slice(1, 5), [246, 240, 'late', 6]);
  assert.deepEqual(end('hoursAfter'), [true, 249, 240, 'late', 9, 'late']);
  assert.deepEqual(end('hoursNoStart').slice(0, 3), [false, 238, null]);
});

test('what Auto does, in plain words: its songs and the next Break, its limit, the rounds it never touches, or that it is off', () => {
  assert.equal(words('hoursLate'), '«Auto» fa les cançons un 30% més curtes. El pròxim descans durarà 1 min. Ja no pot anar més de pressa.');
  assert.equal(words('hoursBreak'), '«Auto» fa les cançons un 10% més curtes. El pròxim descans durarà 1 min 40 s.');
  assert.equal(words('hoursDoors'), '«Auto» fa les cançons un 2% més llargues. El pròxim descans durarà 2 min 5 s.');
  assert.equal(words('hoursFirst'), '«Auto» no ha de canviar el ritme. El pròxim descans durarà 2 min.');
  assert.equal(words('hoursHand'), '«Auto» està apagat: heu triat el «Ritme» a mà. Tornarà sol quan acabi la quina.');
  assert.equal(words('hoursEspecial'), "L'Especial va al seu ritme: «Auto» no la toca.");
  assert.equal(words('hoursNoStart'), null, 'no target to aim at');
  assert.equal(words('hoursAfter'), null, 'the night is over');
  // In the Desgraciat, which Auto never steers, the next Break is the long one: the length is the next short one's.
  const desgraciat = (s: ShowState): ShowState => ({ ...s, scene: 'play', interval: null, outOfPlay: null, round: { ...s.round, number: 6, kind: 'desgraciat' } });
  assert.equal(words('hoursBreak', desgraciat), 'El Desgraciat va al seu ritme. Després, «Auto» farà les cançons un 10% més curtes. El pròxim descans curt durarà 1 min 40 s.');
});

test("a coming start keeps its minute until its forecast really moves, and never shows one gone by", () => {
  const noon = SIX + 100 * MIN;
  assert.equal(steadyMinute(noon + 20_000, undefined, SIX), noon);
  assert.equal(steadyMinute(noon + 40_000, noon, SIX), noon, 'the nearest minute is the next one, but the time shown is still close');
  assert.equal(steadyMinute(noon + STEADY_MS, noon, SIX), noon + MIN);
  assert.equal(steadyMinute(noon - 40_000, noon + MIN, SIX), noon - MIN);
  assert.equal(steadyMinute(noon, noon, noon + 2 * MIN + 5000), noon + 2 * MIN, 'due already: now');
});
