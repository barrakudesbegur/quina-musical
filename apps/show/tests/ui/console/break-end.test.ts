// When the Break ends (the user's F31): ± minutes and a clock time at the night's place, as the console sends them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTERVAL_END_MAX_SEC } from '@quina/protocol';
import { fromNightWallTime, nightWallTime } from '../../../../../packages/rules/time.ts';
import { BREAK_END_STEPS, breakEndAt, clock12, hour24, shiftBreakEnd } from '../../../../console/logic/break-end.ts';

const MIN = 60_000;
/** 29 Nov 2026, 10:00 pm at the night's place. */
const T = fromNightWallTime({ year: 2026, month: 11, day: 29, hour: 22, minute: 0, second: 0 });
const breakOf = (sinceMs: number, guideEndMs: number) => ({ sinceMs, guideEndMs });

test('the steps: −5, −1, +1, +5 minutes', () => {
  assert.deepEqual([...BREAK_END_STEPS], [-5, -1, 1, 5]);
});

test('± minutes move the end; +1 once it ran over counts from now; −1 never goes before now while it runs', () => {
  const b = breakOf(T - 5 * MIN, T + 10 * MIN);
  assert.equal(shiftBreakEnd(b, 1, T), T + 11 * MIN);
  assert.equal(shiftBreakEnd(b, -5, T), T + 5 * MIN);
  assert.equal(shiftBreakEnd(breakOf(T - 5 * MIN, T + 3 * MIN), -5, T), T, 'with 3 minutes left, −5 ends it now');
  const over = breakOf(T - 20 * MIN, T - 2 * MIN);
  assert.equal(shiftBreakEnd(over, 1, T), T + MIN, 'run over: one more minute from now');
  assert.equal(shiftBreakEnd(over, -1, T), T - 3 * MIN, 'run over: earlier stays in the past (no later end from a −)');
  assert.equal(shiftBreakEnd(breakOf(T, T + 2 * MIN), -5, T), T, 'never before the Break started');
  const long = breakOf(T, T + INTERVAL_END_MAX_SEC * 1000 - MIN);
  assert.equal(shiftBreakEnd(long, 5, T), T + INTERVAL_END_MAX_SEC * 1000, 'nor past what the engine takes');
});

test('a clock time at the night\'s place: the moment nearest the current end, so past midnight is tomorrow', () => {
  const b = breakOf(T - 5 * MIN, T + 10 * MIN);
  const at = breakEndAt(b, 22, 25);
  assert.deepEqual([nightWallTime(at).hour, nightWallTime(at).minute, nightWallTime(at).day], [22, 25, 29]);
  const late = breakEndAt(breakOf(T + 100 * MIN, T + 115 * MIN), 0, 10);
  assert.deepEqual([nightWallTime(late).hour, nightWallTime(late).minute, nightWallTime(late).day], [0, 10, 30], '11:55 pm + : 12:10 am is tomorrow');
  assert.equal(breakEndAt(b, 21, 0), b.sinceMs, 'a time before the Break started: it ends at its start (run over)');
});

test('the 12-hour picker: 12 am is midnight, 12 pm noon', () => {
  assert.deepEqual(clock12(T + 14 * MIN), { hour: 10, minute: 14, period: 'pm' });
  assert.deepEqual(clock12(fromNightWallTime({ year: 2026, month: 11, day: 30, hour: 0, minute: 5, second: 0 })), { hour: 12, minute: 5, period: 'am' });
  assert.deepEqual([hour24({ hour: 12, period: 'am' }), hour24({ hour: 12, period: 'pm' }), hour24({ hour: 10, period: 'pm' }), hour24({ hour: 9, period: 'am' })], [0, 12, 22, 9]);
});
