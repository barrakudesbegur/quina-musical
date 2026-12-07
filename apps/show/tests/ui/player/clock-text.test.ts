// D114: a clock time's am/pm keeps its case under Londrina's capitals; the phone wraps it in `.unit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockTextParts } from '../../../../player/logic/clock-text.ts';
import { formatMinutes, minutesLeft } from '../../../../../packages/rules/time.ts';
import { S } from '../../../../player/strings.ts';

test("each clock time's am/pm is its own part, held to its time by a no-break space", () => {
  assert.deepEqual(clockTextParts('Comencem cap a les 10:00 pm (4:59)'), [
    { text: 'Comencem cap a les 10:00\u00a0', unit: false },
    { text: 'pm', unit: true },
    { text: ' (4:59)', unit: false },
  ]);
  assert.deepEqual(clockTextParts('3:03 am'), [
    { text: '3:03\u00a0', unit: false },
    { text: 'am', unit: true },
  ]);
});

test('no clock time, no unit: words that happen to hold am or pm stay whole', () => {
  assert.deepEqual(clockTextParts('Comença d’aquí a uns 4:59'), [{ text: 'Comença d’aquí a uns 4:59', unit: false }]);
  assert.deepEqual(clockTextParts('Campana pmt am'), [{ text: 'Campana pmt am', unit: false }]);
  assert.deepEqual(clockTextParts(''), [{ text: '', unit: false }]);
});

test('the countdowns to a start are in words, whole minutes rounded up, hours past an hour (the user, 7 Dec 2026)', () => {
  const NOW = 1_000_000;
  assert.equal(minutesLeft(NOW + 12 * 60_000, NOW), 12);
  assert.equal(minutesLeft(NOW + 11 * 60_000 + 1000, NOW), 12, 'rounded up');
  assert.equal(minutesLeft(NOW + 40_000, NOW), 1, 'the last minute reads 1, never «<1» (F31)');
  assert.equal(minutesLeft(NOW, NOW), 0);
  assert.equal(minutesLeft(NOW - 5000, NOW), 0, 'past it');
  assert.equal(minutesLeft(null, NOW), 0);
  assert.equal(formatMinutes(12), '12 min');
  assert.equal(formatMinutes(1), '1 min');
  assert.equal(formatMinutes(59), '59 min');
  assert.equal(formatMinutes(60), '1 h');
  assert.equal(formatMinutes(80), '1 h 20 min');
  assert.equal(formatMinutes(125), '2 h 5 min');
  assert.equal(S.startCountdown(formatMinutes(minutesLeft(NOW + 80 * 60_000, NOW))), 'Falten 1 h 20 min');
  assert.equal(S.startsIn(formatMinutes(3)), 'Comença d’aquí a 3 min');
  assert.doesNotMatch(S.startCountdown(formatMinutes(minutesLeft(NOW + 24 * 60_000 + 33_000, NOW))), /\d:\d\d/, 'no m:ss');
});
