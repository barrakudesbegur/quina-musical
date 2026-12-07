// The doors on the console (the user, 4 Dec 2026): the time to the start (logic/doors.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCountdown } from '../../../../console/logic/doors.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const MIN = 60_000;

test('the start: whole minutes rounded up, as the Break ring counts; «Ara» at it; then how late, in the Drift chip\'s words', () => {
  assert.deepEqual(startCountdown(NOW + 42 * MIN, NOW), { kind: 'ahead', minutes: 42 });
  assert.deepEqual(startCountdown(NOW + 41 * MIN + 1000, NOW), { kind: 'ahead', minutes: 42 });
  assert.deepEqual(startCountdown(NOW + 1000, NOW), { kind: 'ahead', minutes: 1 }, 'the last minute is «1»');
  assert.deepEqual(startCountdown(NOW, NOW), { kind: 'now' });
  assert.deepEqual(startCountdown(NOW - 20_000, NOW), { kind: 'now' }, "the Drift chip's «a l'hora»");
  assert.deepEqual(startCountdown(NOW - 3 * MIN, NOW), { kind: 'late', drift: '+3 min' });
  assert.equal(S.before.startIn(42), "d'aquí a 42 min");
  assert.equal(S.before.startIn(80), "d'aquí a 1 h 20 min", 'hours past an hour, as the phones say it');
});
