import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS, type SoundTestKind } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { ENGINE, INTERVAL } from '../../engine/src/config.ts';
import type { EngineCore } from '../../engine/src/runtime/core.ts';
import { renderSuspended } from '../../engine/src/offline-render.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { soundTest } from '../../engine/src/runtime/sound-test.ts';
import { NODE_GRAPH, SR, channelsOf, rmsOf } from '../support/node-audio.ts';

function fixture() {
  const ctx = new OfflineAudioContext(2, SR * 13, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  const starts: [string, number, boolean][] = [];
  const player = (set: string) => ({
    start({ levelDb, audition }: { levelDb: number; audition: boolean }) { starts.push([set, levelDb, audition]); },
    stop() {},
  });
  const clip = ctx.createBuffer(1, SR * 3, SR);
  clip.copyToChannel(Float32Array.from({ length: clip.length }, (_, i) => 0.1 * Math.sin(i / 12)), 0);
  const core = {
    ctx, graph, rt: { tasks: [] }, doorsPlayer: player('doors'), sets: { pausa: player('pausa'), breaks: player('breaks'), end: player('end') },
    soundCheck: null, lastVolumes: VOLUME_DEFAULTS, lastAutoSounds: AUTO_SOUNDS_DEFAULT,
    testSnippets: { gains: new Map(), async loadIndex() {}, async get() { return clip; } },
  } as unknown as EngineCore;
  const select = (kind: SoundTestKind | null) =>
    soundTest(core, { type: 'soundTest', kind, songIds: Array.from({ length: 60 }, (_, i) => i + 1), parlemDb: -14 });
  return { core, ctx, graph, select, starts, clip };
}

// Schedule the full audition on the offline audio clock, allowing each decode to resolve first.
async function render(core: EngineCore, ctx: OfflineAudioContext) {
  for (;;) {
    await new Promise(resolve => setImmediate(resolve));
    const task = core.rt.tasks.sort((a, b) => a.at - b.at).shift();
    if (!task || task.at >= ctx.length / SR) break;
    task.fn();
  }
  return channelsOf(await ctx.startRendering());
}

function assertContinuous(audio: Float32Array[], fromSec: number, toSec: number) {
  for (let i = fromSec * SR; i < toSec * SR; i += SR / 50) {
    assert.ok(rmsOf(audio, i, i + SR / 50) > 0.0001, 'silence at ' + i / SR + 's');
  }
}

for (const kind of ['songs', 'songsParlem', 'check'] as const) {
  test(kind + ' keeps playing through every snippet change', async () => {
    const { ctx, core, select } = fixture();
    select(kind);
    assertContinuous(await render(core, ctx), 0.2, 12.8);
  });
}

test('a quiet pickup longer than the crossfade does not leave a hole or shift the following handover', async () => {
  const { ctx, core, select, clip } = fixture();
  const quiet = ctx.createBuffer(1, SR * 3, SR);
  const samples = new Float32Array(clip.length);
  clip.copyFromChannel(samples, 0);
  for (let i = 0; i < SR * 0.46; i++) samples[i] *= 0.02;
  quiet.copyToChannel(samples, 0);
  core.testSnippets.get = async id => id === 2 ? quiet : clip;
  select('songs');
  const audio = await render(core, ctx);
  for (let i = SR * 2; i < SR * 6; i += SR / 50) {
    assert.ok(rmsOf(audio, i, i + SR / 50) > 0.001, 'quiet handover at ' + i / SR);
  }
});

test('a late decode repeats the current hook, then plays the queued one and stops cleanly', async () => {
  const { result: audio } = await renderWithSuspends(async () => {
    const { ctx, core, select, clip } = fixture();
    let finish!: (buffer: AudioBuffer) => void;
    const pending = new Promise<AudioBuffer>(resolve => { finish = resolve; });
    core.testSnippets.get = async id => id === 2 ? null : id === 3 ? pending : clip;
    core.testSnippets.gains.set(3, -12);
    select('songs');
    await new Promise(resolve => setImmediate(resolve));
    const schedule = () => core.rt.tasks.shift()!.fn();
    return channelsOf(await renderSuspended(ctx, [
      { at: 2, run: schedule }, // the missing second clip was skipped, the third is still loading
      { at: 3, async run() {
        finish(clip);
        await new Promise(resolve => setImmediate(resolve));
      } },
      { at: 4.6, run: schedule },
      { at: 7.3, run: schedule }, // the following hook is already scheduled when Stop arrives
      { at: 7.5, run: () => select(null) },
    ]));
  });
  assertContinuous(audio, 0.2, 7.4);
  const level = (sec: number) => rmsOf(audio, sec * SR, (sec + 0.2) * SR);
  assert.ok(Math.abs(level(4) / level(1) - 1) < 0.05, 'same level on the repeat');
  assert.ok(Math.abs(level(6) / level(1) - 0.25) < 0.05, 'the late hook plays at its own trim');
  assert.ok(rmsOf(audio, SR * 7.6, SR * 13) < 1e-5, 'no late hook after Stop');
});

test('playlist players add no hidden cuts to the mixer gains', () => {
  const { select, starts } = fixture();
  select('doors');
  select('breaks');
  select('pausa');
  select('end');
  assert.deepEqual(starts, ['doors', 'breaks', 'pausa', 'end'].map(set => [set, INTERVAL.volumeDb, true]));
});

test('the private drum runs a complete spin with changing tick speed', () => {
  const { core, select } = fixture();
  select('ticks');
  const drum = core.soundCheck?.drum?.motion;
  assert.ok(drum?.spin);
  const ticks = [];
  for (let t = 0; t < 7; t += 0.025) ticks.push(...drum.ticksDue(t));
  assert.ok(Math.abs(drum.spin.solution.traveled) >= drum.cards.length);
  assert.ok(ticks.length > 30);
  assert.ok(new Set(ticks.map(t => t.speed)).size > 10);
  select(null);
  assert.equal(core.soundCheck, null);
});

test('Stop gates even drum ticks already scheduled in the lookahead window', async () => {
  const { core, ctx, select } = fixture();
  select('ticks');
  const source = ctx.createConstantSource();
  source.connect(core.soundCheck!.drum!.out);
  source.start(0.1);
  select(null);
  const audio = channelsOf(await ctx.startRendering());
  assert.ok(rmsOf(audio, SR / 10, SR / 5) < 0.0001);
});

test('last lap plays alone once and then with music under the entire cue', async () => {
  const lastLap = async (songs: number) => {
    const { graph, core, ctx, select } = fixture();
    core.lastVolumes = { ...VOLUME_DEFAULTS, songs };
    const buffer = ctx.createBuffer(1, SR * 4, SR);
    buffer.copyToChannel(Float32Array.from({ length: buffer.length }, (_, i) => 0.1 * Math.sin(i / 6)), 0);
    graph.samples.set(ENGINE.finalLapStinger, { buffer, normGain: 1 });
    select('finalLap');
    return render(core, ctx);
  };
  const cue = await lastLap(0);
  const mix = await lastLap(100);
  const music = mix.map((channel, c) => channel.map((sample, i) => sample - cue[c]![i]!));
  assert.ok(rmsOf(cue, SR, 3 * SR) > 0.001 && rmsOf(cue, 7 * SR, 9 * SR) > 0.001);
  assert.ok(rmsOf(music, 0, SR * 5) < 1e-6);
  assertContinuous(music, 6.2, 12.8);
});

test('the same signal at 0 dB matches on songs, entrance, break and background, with no second Parlem cut', async () => {
  // Use one signal to separate the fader gain from the different tracks' own dynamics.
  for (const unity of [false, true]) {
    const { ctx, graph } = fixture();
    const volumes = unity ? { ...VOLUME_DEFAULTS, doors: 100, breaks: 100, pausa: 100 } : VOLUME_DEFAULTS;
    graph.setVolumes(volumes, AUTO_SOUNDS_DEFAULT, 0);
    const paths = [graph.musicBus, graph.vol.doors, graph.vol.breaks, graph.vol.pausa];
    for (const [i, bus] of paths.entries()) {
      const tone = ctx.createOscillator();
      tone.connect(bus);
      tone.start(i + 0.1);
      tone.stop(i + 0.9);
    }
    const audio = channelsOf(await ctx.startRendering());
    const levels = paths.map((_, i) => 20 * Math.log10(rmsOf(audio, Math.round((i + 0.3) * SR), Math.round((i + 0.8) * SR))));
    const expected = unity ? [0, 0, 0, 0] : [0, -6, -6, -19.87];
    for (const [i, db] of expected.entries()) assert.ok(Math.abs(levels[i] - levels[0] - db) < 0.05, levels.join(', '));
  }
});
