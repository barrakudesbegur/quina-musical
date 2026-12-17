// The phone's Heat (apps/player/logic/heat.ts): the feed's samples, kept for the round, eased as the projector eases
// them, from the projector's calm glow (7 Dec 2026: "on the player app the light bulbs show always blue, they should
// have same temperature as projector").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyPublicState, type PublicHeat, type PublicState } from '@quina/protocol';
import { HEAT_CALM, HEAT_COOL_MS, heatInScene } from '../../../../../packages/rules/heat.ts';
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
  assert.deepEqual(nextHeatSamples(samples, 'play', at('play', null), 3), [], 'the next round starts calm');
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

test('a round over: the bulbs cool from where they are to the calm glow, and stay calm whatever the feed still holds', () => {
  const FIRE = { value: 0.95, fromMs: 10_000, toMs: 25_000 };
  const round = nextHeatSamples([], 'play', at('celebration', FIRE), 30_000);
  for (const scene of ['interval', 'roundStart', 'after', 'before'] as const) {
    const over = nextHeatSamples(round, 'celebration', at(scene, FIRE), 30_000);
    assert.equal(heatShown(over, 30_000), 0.95, `${scene}: no jump`);
    let before = 0.95;
    for (let ms = 250; ms <= HEAT_COOL_MS; ms += 250) {
      const now = heatShown(over, 30_000 + ms) ?? 1;
      assert.ok(now < before && before - now < 0.06, `${scene}: cools step by step (${before} to ${now} at ${ms})`);
      before = now;
    }
    assert.equal(heatShown(over, 30_000 + HEAT_COOL_MS), HEAT_CALM);
    // The feed keeps the round's last sample until the next round starts; every later state leaves the cool-down alone.
    assert.equal(nextHeatSamples(over, scene, at(scene, FIRE), 33_000), over);
    assert.equal(nextHeatSamples(over, scene, at(scene, null), 33_000), over, 'the new round\'s Heat cleared mid-way');
  }
});

test('a phone opened in the Break, an Intro or the end is calm at once, never on the last round\'s fire', () => {
  for (const scene of ['interval', 'roundStart', 'after'] as const) assert.equal(heatShown(nextHeatSamples([], null, at(scene, S1), 60_000), 60_000), null, scene);
});

test('after the cool-down the next round heats up by itself, and the same round back shows its own Heat', () => {
  const over = nextHeatSamples([S1], 'celebration', at('interval', S1), 30_000);
  const intro = nextHeatSamples(over, 'interval', at('roundStart', null), 90_000);
  assert.equal(heatShown(intro, 90_000), HEAT_CALM);
  // Its first sample, sent during the Shuffle.
  const first = { value: 0.1, fromMs: 100_000, toMs: 115_000 };
  const shuffling = nextHeatSamples(intro, 'roundStart', at('roundStart', first), 100_000);
  assert.equal(heatShown(shuffling, 104_000), HEAT_CALM);
  const next = nextHeatSamples(shuffling, 'roundStart', at('play', first), 104_000);
  assert.equal(heatShown(next, 104_000), heatShown([first], 104_000));
  assert.equal(heatShown(next, 115_000), 0.1);
  assert.equal(heatShown(nextHeatSamples(next, 'play', at('play', { value: 0.5, fromMs: 120_000, toMs: 135_000 }), 120_000), 135_000), 0.5);
  assert.equal(heatShown(nextHeatSamples(over, 'interval', at('play', S1), 40_000), 40_000), 0.8, 'back in the round');
});

test('only a round on screen has a Heat; out of it the garland is decoration, its flames dying down on their own layer', () => {
  const scenes: PublicState['scene'][] = ['before', 'roundStart', 'play', 'check', 'celebration', 'interval', 'after'];
  assert.deepEqual(scenes.filter(heatInScene), ['play', 'check', 'celebration']);
  const css = readFileSync(new URL('../../../../player/player.css', import.meta.url), 'utf8');
  // WebKit starts no transition as an animation on the same element ends, so the flickering flame never fades itself.
  assert.match(css, /\.heat\[data-state='idle'\] \.heat__flames \{\s*transition: opacity/);
  assert.doesNotMatch(css, /\.heat__flame \{[^}]*(opacity|transition)/);
});

test('the phone\'s bulbs mix their tones from the shared mapping, not a CSS one of their own', () => {
  const css = readFileSync(new URL('../../../../player/player.css', import.meta.url), 'utf8');
  const svelte = readFileSync(new URL('../../../../player/components/Heat.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /--heat-(warm|hot):/, 'no mapping of its own in player.css');
  assert.match(svelte, /garlandTones\(/);
  assert.match(svelte, /style:--heat-warm=\{tones\.warm\}/);
  assert.match(svelte, /style:--heat-hot=\{tones\.hot\}/);
});
