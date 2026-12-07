// The phone's Heat (apps/player/logic/heat.ts): the feed's samples, kept for the round, eased as the projector eases
// them, from the projector's calm glow (7 Dec 2026: "on the player app the light bulbs show always blue, they should
// have same temperature as projector").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyPublicState, type PublicHeat, type PublicState } from '@quina/protocol';
import { HEAT_CALM } from '../../../../../packages/rules/heat.ts';
import { heatDisplay } from '../../../../stage/model/garland.ts';
import { HEAT_KEEP, heatShown, nextHeatSamples } from '../../../../player/logic/heat.ts';

const at = (scene: PublicState['scene'], heat: PublicHeat | null): PublicState => ({ ...emptyPublicState('26'), scene, heat });
const S1 = { value: 0.8, fromMs: 10_000, toMs: 25_000 };
const S2 = { value: 0.3, fromMs: 30_000, toMs: 45_000 };

test('each new sample is kept once; none before the Game; a new round (no Heat) clears them', () => {
  let samples = nextHeatSamples([], null, at('play', null), 0);
  assert.deepEqual(samples, []);
  samples = nextHeatSamples(samples, 'play', at('play', S1), 0);
  assert.equal(nextHeatSamples(samples, 'play', at('play', S1), 1), samples, 'the same sample again: unchanged');
  samples = nextHeatSamples(samples, 'play', at('play', S2), 2);
  assert.deepEqual(samples, [S1, S2]);
  assert.deepEqual(nextHeatSamples(samples, 'interval', at('roundStart', null), 3), [], 'the next round starts calm');
  let many: readonly PublicHeat[] = [];
  for (let i = 0; i < 10; i++) many = nextHeatSamples(many, 'play', at('play', { value: i / 10, fromMs: i * 1000, toMs: i * 1000 + 500 }), 0);
  assert.equal(many.length, HEAT_KEEP);
});

test('the phone shows the projector\'s value at every moment: the same samples, the same calm glow before them', () => {
  const samples = [S1, S2];
  assert.equal(heatShown([], 0), null, 'no Heat yet: the calm decoration');
  for (const nowMs of [0, 9_999, 12_000, 20_000, 27_000, 33_000, 50_000]) {
    assert.equal(heatShown(samples, nowMs), heatDisplay(samples, nowMs, false), `at ${nowMs}`);
  }
  assert.equal(heatShown([S1], 5_000), HEAT_CALM);
});

test('back from a Check or a Celebration the phone shows the Heat as it is now, as the projector does', () => {
  const samples = nextHeatSamples([S1], 'play', at('play', S2), 0);
  const back = nextHeatSamples(samples, 'celebration', at('play', S2), 35_000);
  assert.equal(heatShown(back, 35_000), 0.3);
  assert.ok(heatShown(nextHeatSamples(samples, 'play', at('play', S2), 35_000), 35_000) > 0.3, 'within play it eases on');
  // The feed keeps sending the same sample with its own end: the settled one stays settled.
  const later = nextHeatSamples(back, 'play', at('play', S2), 36_000);
  assert.equal(later, back);
  assert.equal(heatShown(later, 36_000), 0.3);
});

test('the phone\'s bulbs mix their tones from the shared mapping, not a CSS one of their own', () => {
  const css = readFileSync(new URL('../../../../player/player.css', import.meta.url), 'utf8');
  const svelte = readFileSync(new URL('../../../../player/components/Heat.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /--heat-(warm|hot):/, 'no mapping of its own in player.css');
  assert.match(svelte, /garlandTones\(/);
  assert.match(svelte, /style:--heat-warm=\{tones\.warm\}/);
  assert.match(svelte, /style:--heat-hot=\{tones\.hot\}/);
});
