// Heat display: never moves at a landing, eases to new targets, both screens agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEAT_CALM, heatAt, heatOnScene } from '../../../../packages/rules/heat.ts';
import { garlandTones } from '../../../../packages/ui/motion/garland.ts';

test('heatAt holds the previous value until a sample starts, then eases to it', () => {
  const samples = [{ value: 0.8, fromMs: 10_000, toMs: 30_000 }];
  assert.equal(heatAt(samples, 5_000, 0.2), 0.2);
  const mid = heatAt(samples, 20_000, 0.2);
  assert.ok(mid > 0.2 && mid < 0.8, `mid ${mid}`);
  assert.equal(heatAt(samples, 31_000, 0.2), 0.8);
});

test('a sample that starts while the last one still eases takes over from where it got to, without a jump', () => {
  const first = { value: 0.9, fromMs: 0, toMs: 20_000 };
  const second = { value: 0.1, fromMs: 10_000, toMs: 25_000 };
  const at10 = heatAt([first], 10_000, 0.2);
  // At its start the second one is where the first had got to; then it moves towards its own value at once.
  assert.ok(Math.abs(heatAt([first, second], 10_000, 0.2) - at10) < 1e-9);
  assert.ok(Math.abs(heatAt([first, second], 10_001, 0.2) - at10) < 0.001, 'no jump');
  assert.ok(heatAt([first, second], 15_000, 0.2) < at10, 'the new one is followed, not the old one\'s end');
  assert.equal(heatAt([second, first], 26_000, 0.2), 0.1, 'in any order');
});

test('the round back from a Check or a Celebration shows its Heat as it is now; nothing else settles (7 Dec)', () => {
  const samples = [
    { value: 0.9, fromMs: 0, toMs: 10_000 },
    { value: 0.2, fromMs: 12_000, toMs: 27_000 },
    { value: 0.5, fromMs: 40_000, toMs: 55_000 },
  ];
  const now = 15_000;
  assert.ok(heatAt(samples, now, HEAT_CALM) > 0.7, 'still hot, mid-way to the Line\'s cool value');
  for (const from of ['check', 'celebration'] as const) {
    const back = heatOnScene(samples, from, 'play', now);
    assert.equal(heatAt(back, now, HEAT_CALM), 0.2, `back from ${from}: the cool value at once`);
    assert.deepEqual(back[2], samples[2], 'a sample still to come stays');
    assert.equal(heatAt(back, 41_000, HEAT_CALM) > 0.2, true);
  }
  for (const [from, to] of [['play', 'check'], ['check', 'celebration'], ['interval', 'play'], ['roundStart', 'play'], [null, 'play']] as const) {
    assert.equal(heatOnScene(samples, from, to, now), samples, `${from} → ${to} keeps them`);
  }
});

test('the bulbs\' tones: cool → gold over the first half, gold → red over the second, the same for both screens', () => {
  assert.deepEqual(garlandTones(0), { warm: 0, hot: 0, glow: 0 });
  assert.deepEqual(garlandTones(HEAT_CALM), { warm: 0.4, hot: 0, glow: 0.2 });
  assert.deepEqual(garlandTones(0.5), { warm: 1, hot: 0, glow: 0.5 });
  assert.deepEqual(garlandTones(0.75), { warm: 1, hot: 0.5, glow: 0.75 });
  assert.deepEqual(garlandTones(7), garlandTones(1));
  assert.deepEqual(garlandTones(Number.NaN), garlandTones(0));
});
