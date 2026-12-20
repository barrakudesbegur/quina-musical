import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { ENGINE, INTERVAL } from '../../engine/src/config.ts';
import type { EngineCore } from '../../engine/src/runtime/core.ts';
import { soundTest } from '../../engine/src/runtime/sound-test.ts';
import { NODE_GRAPH, SR, channelsOf, rmsOf } from '../support/node-audio.ts';

function fixture() {
  const ctx = new OfflineAudioContext(2, SR * 13, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  const starts: [string, number][] = [];
  const player = (set: string) => ({
    start({ levelDb }: { levelDb: number }) { starts.push([set, levelDb]); },
    stop() {},
  });
  const clip = ctx.createBuffer(1, SR * 3, SR);
  clip.copyToChannel(Float32Array.from({ length: clip.length }, (_, i) => 0.1 * Math.sin(i / 12)), 0);
  const core = {
    ctx, graph, rt: { tasks: [] }, doorsPlayer: player('doors'), sets: { pausa: player('pausa'), breaks: player('breaks') },
    soundCheck: null, lastVolumes: VOLUME_DEFAULTS, lastAutoSounds: AUTO_SOUNDS_DEFAULT,
    testSnippets: { gains: new Map(), async loadIndex() {}, async get() { return clip; } },
  } as unknown as EngineCore;
  const select = (kind: 'doors' | 'breaks' | 'pausa' | 'ticks' | 'finalLap' | null) =>
    soundTest(core, { type: 'soundTest', kind, songIds: Array.from({ length: 60 }, (_, i) => i + 1), parlemDb: -14 });
  return { core, ctx, graph, select, starts };
}

test('Entrada has its own channel and only Background music gets the extra Parlem trim', () => {
  const { select, starts } = fixture();
  select('doors');
  select('breaks');
  select('pausa');
  assert.deepEqual(starts, [['doors', INTERVAL.volumeDb], ['breaks', INTERVAL.volumeDb], ['pausa', INTERVAL.volumeDb - 14]]);
});

test('the private drum runs a complete spin with changing tick speed', () => {
  const { core, select } = fixture();
  select('ticks');
  const drum = core.soundCheck?.drum;
  assert.ok(drum?.spin);
  const ticks = [];
  for (let t = 0; t < 7; t += 0.025) ticks.push(...drum.ticksDue(t));
  assert.ok(Math.abs(drum.spin.solution.traveled) >= drum.cards.length);
  assert.ok(ticks.length > 30);
  assert.ok(new Set(ticks.map(t => t.speed)).size > 10);
  select(null);
  assert.equal(core.soundCheck, null);
});

test('last lap plays alone once and then with music under the entire cue', async () => {
  const { graph, core, ctx, select } = fixture();
  graph.samples.set(ENGINE.finalLapStinger, { buffer: ctx.createBuffer(1, SR * 4, SR), normGain: 1 });
  select('finalLap');
  core.rt.tasks.shift()!.fn();
  await new Promise(resolve => setImmediate(resolve));
  const audio = channelsOf(await ctx.startRendering());
  assert.ok(rmsOf(audio, 0, SR * 5) < 1e-6);
  for (const sec of [6.2, 8, 9.9]) assert.ok(rmsOf(audio, Math.floor(sec * SR), Math.floor((sec + 0.2) * SR)) > 0.001);
});
