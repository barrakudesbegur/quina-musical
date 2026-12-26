// Every buffer the engine builds sounds in Node (plan §3): node-web-audio-api loses what is written through
// getChannelData() once a source holds the buffer, so each builder fills its buffer before any source is given it, and
// a decoded song is read a window at a time (frames.ts). Each builder here plays its buffer and must be heard: the drum's
// ticks (their noise buffer), the reverb's impulse response, the pad's snare roll, the pre-verb's swell, a spinback, a
// scratch's grain, and, on the night's files, a stem window and a Hold music loop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { DrumRoll } from '../../engine/src/audio/padhold.ts';
import { HoldMusic, type HoldTrack } from '../../engine/src/audio/holdmusic.ts';
import { StemStore } from '../../engine/src/audio/stems.ts';
import { renderPreverb } from '../../engine/src/audio/preverb.ts';
import { drumTick } from '../../engine/src/audio/synth/clicks.ts';
import { checkAnalysis } from '../../engine/src/analysis.ts';
import { fakeAnalysis } from '../../engine/src/landing-renders.ts';
import { renderSuspended, type SuspendStep } from '../../engine/src/offline-render.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, channelsOf, rmsOf, useNightMedia } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';

// The graph loads its sound effects as it is built: from the night's files when they are here.
if (!SKIP_WITHOUT_NIGHT) useNightMedia();
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
/** Heard: louder than −60 dBFS RMS over [from, to) seconds. */
function assertHeard(channels: Float32Array[], from: number, to: number, what: string): void {
  const level = db(rmsOf(channels, Math.round(from * SR), Math.round(to * SR)));
  assert.ok(level > -60, `${what}: ${level.toFixed(1)} dBFS between ${from} and ${to} s`);
}

/** Render `seconds` of a fresh graph after `build` (its steps at their times). */
async function render(seconds: number, build: (ctx: OfflineAudioContext, graph: AudioGraph) => SuspendStep[] | void | Promise<SuspendStep[] | void>): Promise<Float32Array[]> {
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, Math.round(seconds * SR), SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    const steps = (await build(ctx, graph)) ?? [];
    return channelsOf(steps.length ? await renderSuspended(ctx, steps) : await ctx.startRendering());
  });
  return result;
}

/** A noise song for a deck (DeckOptions wants an analysis). */
function noiseSong(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, Math.round(seconds * SR), SR);
  for (let c = 0; c < 2; c++) buffer.copyToChannel(Float32Array.from({ length: buffer.length }, () => (Math.random() * 2 - 1) * 0.3), c);
  return buffer;
}

test("the drum's ticks (their noise buffer)", async () => {
  const out = await render(0.5, (ctx, graph) => {
    for (let i = 0; i < 4; i++) drumTick(ctx, graph.drumBus, 0.1 + i * 0.08, 12);
  });
  assertHeard(out, 0.1, 0.4, 'ticks');
});

test("the reverb's impulse response", async () => {
  const out = await render(1, (ctx, graph) => {
    graph.reverb.ret.disconnect();
    graph.reverb.ret.connect(ctx.destination);
    const click = ctx.createBuffer(1, 16, SR);
    click.copyToChannel(Float32Array.of(1), 0);
    const source = ctx.createBufferSource();
    source.buffer = click;
    source.connect(graph.reverb.input);
    source.start(0.1);
  });
  assertHeard(out, 0.15, 0.6, 'the reverb tail');
});

test("the pad's snare roll (its noise buffer)", async () => {
  const out = await render(1.2, (_ctx, graph) => {
    const roll = new DrumRoll(graph);
    const steps: SuspendStep[] = [{ at: 0.05, run: () => roll.start(0.1, { t0: 0.1, beatSec: 0.25 }, 1) }];
    for (let t = 0.075; t < 1.1; t += 0.025) steps.push({ at: t, run: () => roll.tick(t) });
    return steps;
  });
  assertHeard(out, 0.15, 1.0, 'the roll');
});

test("the pre-verb's swell", async () => {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const source = ctx.createBuffer(2, 3 * SR, SR);
  for (let c = 0; c < 2; c++) source.copyToChannel(Float32Array.from({ length: source.length }, (_, i) => (i === SR ? 0.9 : 0)), c);
  const swell = await renderPreverb(source, { fromSec: 1, durSec: 0.5, rt60: 1.5, fadeInSec: 0.02 });
  const out = await render(swell.duration + 0.2, (ctx2) => {
    const s = ctx2.createBufferSource();
    s.buffer = swell;
    s.connect(ctx2.destination);
    s.start(0.1);
  });
  assertHeard(out, 0.1 + swell.duration * 0.8, 0.1 + swell.duration, "the swell's end");
});

test('a spinback (the song reversed into a new buffer)', async () => {
  const out = await render(2, (ctx, graph) => {
    const deck = new Deck(graph, { songId: 1, buffer: noiseSong(ctx, 20), analysis: fakeAnalysis({ songId: 1, bpm: 120, seconds: 20, hookBar: 1 }) });
    deck.spinback({ at: 0.5, fromPos: 10, seconds: 1.5, rateFrom: 3, dur: 1 });
  });
  assertHeard(out, 0.55, 1.2, 'the spinback');
});

test("a scratch's grain (rendered into a new buffer)", async () => {
  const out = await render(1.5, (ctx, graph) => {
    const deck = new Deck(graph, { songId: 1, buffer: noiseSong(ctx, 20), analysis: fakeAnalysis({ songId: 1, bpm: 120, seconds: 20, hookBar: 1 }) });
    return [{
      at: 0.2,
      run: () => deck.playScratch({
        at: 0.5, until: 1.0, source: { from: 'mix' }, offset: 8, gainDb: 0, hpfHz: 100,
        strokes: [{ t0: 0.5, t1: 0.75, p0: 0, p1: 0.25, ease: true }, { t0: 0.75, t1: 1.0, p0: 0.25, p1: 0, ease: true }],
        gate: [[0.5, 1], [1.0, 1]],
      }),
    }];
  });
  assertHeard(out, 0.55, 0.95, 'the scratch');
});

test('a stem window (a slice of the decoded stem)', { skip: SKIP_WITHOUT_NIGHT }, async () => {
  useNightMedia();
  const ctx = new OfflineAudioContext(2, SR, SR);
  const analysis = checkAnalysis(await (await fetch('/analysis/50.json')).json());
  const stems = new StemStore(ctx);
  await stems.ensure(50, analysis);
  const hook = analysis.hooks.find((h) => h.valid && stems.forHook(50, h.id)?.parts.length);
  const window = hook ? stems.forHook(50, hook.id) : null;
  const part = window?.parts[0];
  const buffer = part ? window.buffers[part] : undefined;
  assert.ok(hook && window && part && buffer, 'song 50 has a stem around a hook');
  // Landed: its parts go, its levels and sentences stay. Still to come after all (Enrere): decoded again, that hook alone.
  stems.letGo(50);
  assert.deepEqual([stems.forHook(50, hook.id), stems.barLevels(50) != null], [null, true]);
  await stems.ensure(50, analysis, [hook.id]);
  assert.deepEqual([...(stems.songs.get(50)?.hooks.keys() ?? [])], [hook.id]);
  assert.equal(stems.forHook(50, hook.id)?.buffers[part]?.length, buffer.length);
  const offset = Math.max(0, hook.downbeatSec - window.startSec);
  const out = await render(1.2, (ctx2) => {
    const s = ctx2.createBufferSource();
    s.buffer = buffer;
    s.connect(ctx2.destination);
    s.start(0.1, offset);
  });
  assertHeard(out, 0.1, 1.1, `the ${part} stem`);
});

test('a Hold music loop (cut from the decoded track)', { skip: SKIP_WITHOUT_NIGHT }, async () => {
  useNightMedia();
  const ctx = new OfflineAudioContext(2, SR, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  const hold = new HoldMusic(graph);
  const name = 'directed-by-robert-b-weide';
  const meta = await (await fetch(`/data/hold/${name}.json`)).json() as { loops: { startSample: number; endSample: number }[] };
  const loop = meta.loops[0];
  const track: HoldTrack = { title: name, name, label: { title: null, artist: null, cover: null }, mood: 'error', fanfare: true, preferred: 1, next: 0,
    loops: [{ startSample: loop.startSample, endSample: loop.endSample, gainDb: 0, bpm: null, kind: 'bars', withIntro: false, bars: 16, beatsPerBar: 4 }] };
  await hold.decodeLoops(track);
  const buffer = track.loops[0].buffer;
  assert.ok(buffer, 'the loop is cut');
  assert.equal(buffer.length, loop.endSample - loop.startSample);
  const out = await render(1.2, (ctx2) => {
    const s = ctx2.createBufferSource();
    s.buffer = buffer;
    s.connect(ctx2.destination);
    s.start(0.1);
  });
  assertHeard(out, 0.1, 1.1, 'the loop');
});
