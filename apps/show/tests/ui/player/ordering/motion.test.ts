// PageStack's pure part (packages/ui/components/page-stack.ts: `bar-push`, `bar-pop`, `order-sent`) and ordering's
// haptics (apps/player/ordering/haptics.ts, UX.md § 10) through its test seam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FADE_MS, POP_MS, REPLACE_MS, durationMs, scrollShift, stackChange, stackMotion } from '../../../../../../packages/ui/components/page-stack.ts';
import { ASYNC_GAP_MS, HAPTIC_PATTERNS, haptic, setHapticsEnv, ticksHere } from '../../../../../player/ordering/haptics.ts';

const timing = { easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pageMs: 340 };

test('how a stack changed: a push, a pop (one or more), a replace, or nothing on top', () => {
  assert.equal(stackChange(['root'], ['root', 'cart']), 'push');
  assert.equal(stackChange(['root', 'product', 'cart'], ['root']), 'pop', 'several pages back at once');
  assert.equal(stackChange(['root', 'cart'], ['root', 'order:1']), 'replace', 'order-sent');
  assert.equal(stackChange(['root', 'cart'], ['root', 'product', 'order:1']), 'replace', 'a top that isn\'t a plain push');
  assert.equal(stackChange(['root', 'cart'], ['root', 'cart']), 'none');
  assert.equal(stackChange(['root', 'x', 'cart'], ['root', 'cart']), 'none', 'the top stays: nothing moves');
});

test("each change's motion: the spec's slides, the veil, the pages drawn where they were while the scroller moves", () => {
  const push = stackMotion('push', false, timing, -500, 0);
  assert.deepEqual(push.incoming.keyframes, [{ transform: 'translate(100%, 0px)' }, { transform: 'translate(0, 0px)' }]);
  assert.deepEqual(push.outgoing.keyframes, [{ transform: 'translate(0, -500px)' }, { transform: 'translate(-28%, -500px)' }], 'the old page stays where it was scrolled');
  assert.deepEqual([push.incoming.durationMs, push.veil?.on, push.veil?.motion.keyframes], [340, 'outgoing', [{ opacity: 0 }, { opacity: 0.35 }]]);
  const pop = stackMotion('pop', false, timing, 120, 0);
  assert.deepEqual(pop.outgoing.keyframes, [{ transform: 'translate(0, 120px)' }, { transform: 'translate(100%, 120px)' }]);
  assert.deepEqual([pop.incoming.durationMs, pop.veil?.on], [POP_MS, 'incoming']);
  const replace = stackMotion('replace', false, timing, -40, 0);
  assert.deepEqual(replace.outgoing.keyframes, [
    { opacity: 1, transform: 'translate(0, -40px)' },
    { opacity: 0, transform: 'translate(0, -64px)' },
  ]);
  assert.equal(replace.incoming.durationMs, REPLACE_MS);
  const reduced = stackMotion('push', true, timing, -500, 0);
  assert.deepEqual([reduced.incoming.durationMs, reduced.veil], [FADE_MS, null], 'reduced motion: a crossfade');
  assert.deepEqual(reduced.outgoing.keyframes.map((k) => k['transform']), ['translate(0, -500px)', 'translate(0, -500px)'], 'nothing slides');
  assert.equal(scrollShift(500, 0), -500);
  assert.equal(scrollShift(80, 300), 220);
  assert.equal(durationMs('340ms', 1), 340);
  assert.equal(durationMs(' 0.3s ', 1), 300);
  assert.equal(durationMs('var(--x)', 340), 340);
});

test("haptics: Android's patterns once the page has had a tap; the ones that come by themselves never two within a second", () => {
  const buzzes: number[][] = [];
  let active = false;
  let now = 1000;
  setHapticsEnv({ vibrate: (p) => (buzzes.push(p), true), hasBeenActive: () => active, switchTick: false, now: () => now });
  assert.equal(haptic('add'), false, 'no tap yet: the browser would refuse');
  active = true;
  assert.equal(haptic('add'), true);
  assert.equal(haptic('ready'), true);
  now += ASYNC_GAP_MS - 1;
  assert.equal(haptic('paid'), false, 'a second async one too soon');
  assert.equal(haptic('step'), true, 'a tap\'s own one always');
  now += 1;
  assert.equal(haptic('paid'), true);
  assert.deepEqual(buzzes, [[12], [40, 80, 40, 80, 160], [8], [16, 60, 24]]);
  assert.equal(ticksHere(), false);
  setHapticsEnv({ vibrate: null, hasBeenActive: () => true, switchTick: true, now: () => 0 });
  assert.equal(haptic('ready'), false, 'an iPhone: nothing for what comes by itself');
  assert.equal(ticksHere(), true, 'an iPhone: the switch under the finger');
  setHapticsEnv(null);
  assert.deepEqual(HAPTIC_PATTERNS.refused, [40, 30, 40]);
  assert.deepEqual(HAPTIC_PATTERNS.warning, [24, 60, 24], 'something to fix before paying: softer than a refusal');
  assert.deepEqual(HAPTIC_PATTERNS.tableSaved, [16, 60, 24], 'as a card\'s link');
});
