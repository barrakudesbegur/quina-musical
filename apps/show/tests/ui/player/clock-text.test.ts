// D114: a clock time's am/pm keeps its case under Londrina's capitals; the phone wraps it in `.unit`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockTextParts, longCountdown } from '../../../../player/logic/clock-text.ts';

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

test('the countdown to the start shows hours past an hour, m:ss under it', () => {
  assert.equal(longCountdown(0), '0:00');
  assert.equal(longCountdown(59.4), '0:59');
  assert.equal(longCountdown(4 * 60 + 5), '4:05');
  assert.equal(longCountdown(59 * 60 + 59), '59:59');
  assert.equal(longCountdown(3600), '1:00:00');
  assert.equal(longCountdown(3600 + 4 * 60 + 5), '1:04:05');
  assert.equal(longCountdown(-3), '0:00');
});
