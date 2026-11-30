// When the Break ends (the user's F31): ± minutes and a clock time at the night's place, as the console sends them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTERVAL_END_MAX_SEC } from '@quina/protocol';
import { fromNightWallTime, nightWallTime } from '../../../../../packages/rules/time.ts';
import { BREAK_END_STEPS, breakEndAt, breakRing, readTimeField, shiftBreakEnd, timeFieldValue } from '../../../../console/logic/break-end.ts';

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

test('the native time field (F51): its value at the night\'s place, and back', () => {
  assert.equal(timeFieldValue(T + 14 * MIN), '22:14');
  assert.equal(timeFieldValue(fromNightWallTime({ year: 2026, month: 11, day: 30, hour: 0, minute: 5, second: 0 })), '00:05', 'midnight is 00');
  assert.deepEqual(readTimeField('22:14'), { hour: 22, minute: 14 });
  assert.deepEqual(readTimeField('07:05:30'), { hour: 7, minute: 5 }, 'seconds, if a browser adds them');
  assert.equal(readTimeField(''), null, 'cleared');
  assert.equal(readTimeField('25:00'), null);
});

test('the ring (F51): whole minutes left, rounded up, as the projector; «Ara» (null) once the time is up', () => {
  const b = breakOf(T, T + 10 * MIN);
  assert.deepEqual(breakRing(b, T), { minutes: 10, left: 1 });
  assert.deepEqual(breakRing(b, T + 5 * MIN + 1000), { minutes: 5, left: 0.498 }, '4:59 left reads 5');
  assert.equal(breakRing(b, T + 10 * MIN - 1000).minutes, 1, 'the last minute reads 1, never <1');
  assert.deepEqual(breakRing(b, T + 10 * MIN), { minutes: null, left: 0 });
  assert.deepEqual(breakRing(b, T + 12 * MIN), { minutes: null, left: 0 }, 'run over: still «Ara»');
});
