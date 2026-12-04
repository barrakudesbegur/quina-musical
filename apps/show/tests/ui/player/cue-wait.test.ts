// Ordering's cues wait for the game's quiet (apps/player/device/cue-wait.ts; UX.md § 5.4, § 11.2): never inside a
// window the game keeps, never running into one, dropped past their patience.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUE_PATIENCE_MS, LANDING_QUIET_MS, ORDER_CUES, cueStart, isOrderCue, landingWindows } from '../../../../player/device/cue-wait.ts';

test('a cue sounds at once when nothing is in the way, or when the windows are behind it or after its end', () => {
  assert.equal(cueStart(1000, 240, [], 2000), 1000);
  assert.equal(cueStart(1000, 240, [{ fromMs: 0, toMs: 1000 }], 2000), 1000);
  assert.equal(cueStart(1000, 240, [{ fromMs: 1240, toMs: 3000 }], 2000), 1000);
});

test('a cue waits for the end of the window it would touch, and of the next one it would run into', () => {
  // a game cue sounding until 1100
  assert.equal(cueStart(1000, 240, [{ fromMs: 1000, toMs: 1100 }], 2000), 1100);
  // a landing's window starting 100 ms in: the 240 ms cue would run into it, so it waits for its end
  assert.equal(cueStart(1000, 240, [{ fromMs: 1100, toMs: 1500 }], 2000), 1500);
  // two windows with a gap too short for the cue between them
  const windows = [
    { fromMs: 1000, toMs: 1200 },
    { fromMs: 1300, toMs: 1600 },
  ];
  assert.equal(cueStart(1000, 240, windows, 3000), 1600);
  // a gap long enough: it fits in it
  assert.equal(cueStart(1000, 40, windows, 3000), 1200);
  // in any order
  assert.equal(cueStart(1000, 240, [...windows].reverse(), 3000), 1600);
});

test('past its deadline a cue is dropped', () => {
  assert.equal(cueStart(1000, 240, [{ fromMs: 900, toMs: 2500 }], 2000), null);
  assert.equal(cueStart(1000, 390, [{ fromMs: 900, toMs: 4900 }], 1000 + CUE_PATIENCE_MS.orderReady), 4900);
});

test('the ordering cues, their patience (the ones that ask for the player wait longest) and the landing windows', () => {
  assert.deepEqual([...ORDER_CUES].sort(), ['backToMaking', 'cartLand', 'deliveryReady', 'handedOver', 'onTheWay', 'orderExpired', 'orderGone', 'orderReady', 'paid', 'partReady', 'pickupBrought', 'placed', 'resumed']);
  const asking = ['orderReady', 'partReady', 'orderGone'];
  for (const cue of ORDER_CUES) assert.equal(CUE_PATIENCE_MS[cue], asking.includes(cue) ? 4000 : 1000, cue);
  assert.ok(isOrderCue('paid'));
  assert.ok(!isOrderCue('landing'));
  assert.deepEqual(landingWindows([10_000]), [{ fromMs: 10_000 - LANDING_QUIET_MS, toMs: 10_000 + LANDING_QUIET_MS }]);
  // a cue asked for 1 s before a landing waits until 1.5 s after it, within the ready cue's patience
  const now = 9000;
  assert.equal(cueStart(now, 390, landingWindows([10_000]), now + CUE_PATIENCE_MS.orderReady), 11_500);
  assert.equal(cueStart(now, 240, landingWindows([10_000]), now + CUE_PATIENCE_MS.paid), null);
});
