// The delay's sign convention (plan §1.3): «Retard del projector» > 0 means the projector shows late; total =
// distance × 2.9 ms − lag; a calibration stores lag = distance × 2.9 − the total found.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRelayScreens } from '@quina/protocol';
import { lagFromCalibration, liveScreens, relayScreens, screenDelayMs, soundMs, totalDelayMs } from './screens.ts';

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

test("the projector pages' list (relay.screens, D349): each screen's client id, name and the delay it applies, as the relay reads it", () => {
  const presets = [{ id: 'p', name: 'P', lagMs: 48, includes: '' }];
  const screens = [
    { n: 1, name: 'Projector 1', where: 'local' as const, displayId: null, preset: 'p', lagMs: 0, distanceM: 12 },
    { n: 3, name: 'Escenari', where: 'online' as const, displayId: null, preset: null, lagMs: 0, distanceM: 12 },
  ];
  const message = relayScreens(screens, presets);
  assert.deepEqual(message.screens, [{ id: 'screen-1', name: 'Projector 1', delayMs: -13 }, { id: 'screen-3', name: 'Escenari', delayMs: 35 }]);
  assert.deepEqual(readRelayScreens(JSON.parse(JSON.stringify(message))), message.screens);
});

test('a screen is connected with its page on the relay or on the cloud (an online screen, D300, verify #3)', () => {
  const screens = [{ n: 1 }, { n: 2 }, { n: 3 }];
  const relay = [{ clientId: 'screen-1' }, { clientId: 'Tauleta-1' }, { clientId: 'screen-12' }];
  assert.deepEqual(liveScreens(screens, relay, [2], new Set([3])), [
    { n: 1, connected: true, pendingDelay: false },
    { n: 2, connected: true, pendingDelay: false },
    { n: 3, connected: false, pendingDelay: true },
  ]);
  assert.deepEqual(liveScreens(screens, [], [], new Set()).map((s) => s.connected), [false, false, false]);
});
