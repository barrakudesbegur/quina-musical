// The delay's sign convention (plan §1.3): «Retard del projector» > 0 means the projector shows late; total =
// distance × 2.9 ms − lag; a calibration stores lag = distance × 2.9 − the total found.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lagFromCalibration, screenDelayMs, soundMs, totalDelayMs } from './screens.ts';

test('the sound takes about 2.9 ms per metre (12 m ≈ 35 ms, D349)', () => {
  assert.equal(soundMs(12), 35);
  assert.equal(soundMs(0), 0);
  assert.equal(soundMs(18), 52);
});

test('a late projector draws earlier: total = sound − lag', () => {
  assert.equal(totalDelayMs(0, 12), 35, 'a projector with no lag waits for the sound');
  assert.equal(totalDelayMs(48, 12), -13, 'one 48 ms late draws 13 ms ahead');
});

test('a calibration keeps only the projector\'s own lag: the same preset works at another distance', () => {
  const lag = lagFromCalibration(-13, 12);
  assert.equal(lag, 48);
  assert.equal(totalDelayMs(lag, 12), -13, 'round trip');
  assert.equal(totalDelayMs(lag, 20), soundMs(20) - 48, 'another venue, the same lag');
});

test('a screen\'s delay: its preset\'s lag, or its own typed one; a preset gone from the file reads as «A mà»', () => {
  const presets = [{ id: 'p', name: 'P', lagMs: 48, includes: '' }];
  const screen = { n: 1, name: 'Projector 1', where: 'local' as const, displayId: null, preset: 'p', lagMs: 120, distanceM: 12 };
  assert.equal(screenDelayMs(screen, presets), -13);
  assert.equal(screenDelayMs({ ...screen, preset: null }, presets), 35 - 120);
  assert.equal(screenDelayMs({ ...screen, preset: 'gone' }, presets), 35 - 120);
});
