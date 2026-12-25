// The Shuffle's sound (audio/synth/shuffle.ts), rendered: it follows the picture's own numbers, ends, and goes with a
// Shuffle that is dropped.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SHUFFLE_MOTION as M } from '../../../../packages/rules/shuffle-motion.ts';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { ShuffleSound } from '../../engine/src/audio/synth/shuffle.ts';
import { NODE_GRAPH, SR } from '../support/node-audio.ts';

/** The rendered sound from 0.5 s on, with `during` acting on it once scheduled; its level between two times into it. */
async function render(during: (sound: ShuffleSound, graph: AudioGraph) => void = () => {}, quick = false): Promise<(from: number, to: number) => number> {
  const ctx = new OfflineAudioContext(1, SR * 10, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  const sound = new ShuffleSound(graph);
  sound.start(0.5, quick);
  during(sound, graph);
  const data = (await ctx.startRendering()).getChannelData(0);
  return (from, to) => {
    const part = data.subarray(Math.round((0.5 + from) * SR), Math.round((0.5 + to) * SR));
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  };
}

test('the whoosh grows with the vortex, the clack lands on the lock, and it ends with the Shuffle', async () => {
  const level = await render();
  assert.equal(level(-0.5, 0), 0);
  assert.ok(level(0.1, M.upSec) > 0.002, 'the rise');
  assert.ok(level(M.waveSec, M.waveEndSec) > 0.001, 'the wave');
  assert.ok(level(M.coreSec - 0.3, M.coreSec + 0.3) > 4 * level(M.pullSec + 0.2, M.pullSec + 0.8), 'louder as it tightens');
  const clack = level(M.lockSec, M.lockSec + 0.05);
  assert.ok(clack > 2 * level(M.coreSec - 0.3, M.coreSec + 0.3) && clack > 5 * level(M.lockSec - 0.05, M.lockSec - 0.01), 'the clack over everything, at the lock');
  assert.ok(level(M.totalSec + 0.1, M.totalSec + 1) < 1e-4);
});

test('without its show, only the drum: its clack at once, softer, over in a moment', async () => {
  const [quick, whole] = [await render(undefined, true), await render()];
  const clack = quick(0, 0.05);
  assert.ok(clack > 0.01 && clack < whole(M.lockSec, M.lockSec + 0.05));
  assert.ok(quick(1.2, 8) < 1e-4);
});

test('a dropped Shuffle takes its sound with it, the clack to come included', async () => {
  const level = await render((sound) => sound.stop(0.15));
  assert.ok(level(0, M.totalSec) < 1e-4);
});

test("after Panic, the transitions' buses replaced a moment later don't take the Shuffle's sound", async () => {
  const plain = await render();
  const level = await render((_, graph) => graph.resetTransient());
  for (const [from, to] of [[M.coreSec - 0.3, M.coreSec + 0.3], [M.lockSec, M.lockSec + 0.05]] as const) assert.ok(level(from, to) > 0.7 * plain(from, to), `${from.toFixed(1)} s`);
});
