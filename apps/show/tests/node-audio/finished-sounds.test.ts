// A finished song and a finished build leave nothing for the render thread to work out (audio/quiet-filter.ts): the load at
// rest climbed all night long until the sound broke up at every landing (24 Dec 2026, the whole-night run). Real time, on no
// device, so it takes about half a minute; the garbage collector runs here on demand, as it does by itself on the night.
import assert from 'node:assert/strict';
import test from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';
import type { Analysis } from '../../engine/src/analysis.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { checkSuspense } from '../../engine/src/audio/synth/check-suspense.ts';
import { shuffleSound } from '../../engine/src/audio/synth/shuffle.ts';
import { clap, downlifter, impact, riser, snareRoll, stomp, swell } from '../../engine/src/audio/synth/fx.ts';
import { createShowContext, installWebAudioGlobals } from '../../engine/src/hosts/node/audio.ts';

v8.setFlagsFromString('--expose-gc');
const collect = vm.runInNewContext('gc') as () => void;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** What 100 songs, 50 builds and 50 suspenses may leave: 0.1.72 left 0.06 to 0.08, for ever; nothing left measures 0.01. */
const REST_LOAD = 0.03;

test('finished songs, builds, suspenses and Shuffles cost the render thread nothing', { timeout: 90_000 }, async () => {
  installWebAudioGlobals();
  const ctx = createShowContext({ kind: 'none' });
  let load = 1;
  ctx.renderCapacity.onupdate = (e) => {
    load = e.averageLoad;
  };
  ctx.renderCapacity.start({ updateInterval: 0.5 });
  try {
    const graph = new AudioGraph(ctx, { processingLatencySec: 0.008 });
    const buffer = ctx.createBuffer(2, 48_000 * 2, 48_000);
    for (let c = 0; c < 2; c++) buffer.copyToChannel(Float32Array.from({ length: buffer.length }, () => (Math.random() - 0.5) * 0.2), c);
    for (let i = 0; i < 100; i++) {
      const at = ctx.currentTime + 0.02;
      const deck = new Deck(graph, { songId: i, buffer, analysis: {} as Analysis, trimDb: -3 });
      deck.start(at, 0, 1);
      deck.stop(at + 0.25);
      setTimeout(() => deck.dispose(), 500);
      if (i % 2 === 0) {
        riser(ctx, graph.synthBus, { t0: at, t1: at + 0.6 });
        snareRoll(ctx, graph.synthBus, { t0: at, t1: at + 0.6, beat: 0.15 });
        swell(ctx, graph.synthBus, { t0: at, t1: at + 0.5 });
        downlifter(ctx, graph.synthBus, { t0: at, t1: at + 0.6 });
        impact(ctx, graph.fxBus, at + 0.6);
        clap(ctx, graph.fxBus, at + 0.3);
        stomp(ctx, graph.fxBus, at + 0.4);
        // A Check's suspense, every other one ended by a press.
        const suspense = checkSuspense(ctx, graph.fxBus, { start: at, end: at + 1.4, heartbeats: [0, 0.4, 0.8] });
        if (i % 4 === 0) setTimeout(() => suspense.stop(ctx.currentTime + 0.05), 700);
      }
      // A round's Shuffle.
      if (i % 25 === 0) shuffleSound(ctx, graph.fxBus, graph.drumBus, at);
      await sleep(60);
    }
    // The longest tail (the impact's) and the ringing of what ended normally, then the lowest of a few looks.
    let rest = 1;
    for (let k = 0; k < 6 && rest > REST_LOAD; k++) {
      await sleep(2_500);
      collect();
      await sleep(1_100);
      rest = Math.min(rest, load);
    }
    assert.ok(rest <= REST_LOAD, `the render load at rest is ${rest.toFixed(3)}: something finished is still being worked out`);
  } finally {
    ctx.renderCapacity.stop();
    await ctx.close();
  }
});
