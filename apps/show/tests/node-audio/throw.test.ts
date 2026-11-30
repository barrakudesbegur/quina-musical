// The throw songs' rise (F33) in Node, on the show's own graph: a tap's song comes up from silence over its song's
// riseSec on the squared curve (it used to be at full volume 0.15 s after the tap), while the scene's music (a break's
// set, and the doors' music, which a throw at the doors left playing at full) fades out under it over the same time, and
// comes back after it; also when the song ends while Pausa holds it (that music stayed silent before). Synthetic tones,
// so no prepared repertoire is needed: the throw song a 1 kHz tone, a break's set 300 Hz, the doors' 500 Hz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { ThrowPlayer, riseCurve, type ThrowTrackRef } from '../../engine/src/audio/throw.ts';
import { THROW } from '../../engine/src/config.ts';
import { NODE_GRAPH, SR, channelsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { SuspendRaced } from '../../engine/src/offline-render.ts';

const TONE = { throw: 1000, breaks: 300, doors: 500 } as const;
const LEVEL = 0.05;
const TRACK: ThrowTrackRef = { name: 'tone', trimDb: 0 };
const QUANTUM = 128 / SR;
const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

/** A 16-bit mono WAV of a sine: what /holdaudio/<name>.flac decodes to, for the player's own fetch. */
function sineWav(freq: number, seconds: number, amplitude: number): ArrayBuffer {
  const n = Math.round(seconds * SR);
  const view = new DataView(new ArrayBuffer(44 + 2 * n));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + 2 * n, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, 2 * SR, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, 2 * n, true);
  for (let i = 0; i < n; i++) view.setInt16(44 + 2 * i, Math.round(32767 * amplitude * Math.sin((2 * Math.PI * freq * i) / SR)), true);
  return view.buffer;
}

/** The amplitude of `freq` in the 40 ms around `t` (Goertzel over whole periods of every tone here, so they don't leak). */
function toneAt(data: Float32Array, freq: number, t: number): number {
  const N = Math.round(0.04 * SR);
  const from = Math.round((t + NODE_GRAPH.processingLatencySec) * SR - N / 2);
  const coeff = 2 * Math.cos((2 * Math.PI * freq) / SR);
  let s1 = 0;
  let s2 = 0;
  for (let i = from; i < from + N; i++) {
    const s0 = data[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (2 / N) * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
}

/** Render `seconds` of the graph with a break's set and the doors' music playing, running `steps` at their times. */
async function render(seconds: number, steps: { at: number; run: (player: ThrowPlayer) => void | Promise<void> }[]): Promise<Float32Array> {
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(1, Math.round(seconds * SR), SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    for (const [bus, freq] of [[graph.vol.breaks, TONE.breaks], [graph.vol.doors, TONE.doors]] as const) {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = LEVEL;
      osc.connect(gain).connect(bus);
      osc.start(0);
    }
    const player = new ThrowPlayer(graph);
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(sineWav(TONE.throw, seconds, LEVEL));
    try {
      assert.ok(await player.load(TRACK.name), 'the tone decodes');
    } finally {
      globalThis.fetch = fetch;
    }
    let refused: string | null = null;
    for (const step of steps) {
      const at = Math.ceil(step.at / QUANTUM - 1e-9) * QUANTUM;
      ctx.suspend(at).then(async () => {
        await step.run(player);
        await ctx.resume();
      }, (error: unknown) => (refused ??= String(error)));
    }
    const rendered = await ctx.startRendering();
    if (refused) throw new SuspendRaced(refused);
    return channelsOf(rendered)[0];
  });
  return result;
}

test('the rise is the square of the time, from 0 to 1', () => {
  const curve = riseCurve(5);
  assert.deepEqual([...curve], [0, 0.0625, 0.25, 0.5625, 1]);
});

test('a throw song rises over its riseSec on the squared curve (F33); the break\'s and the doors\' music fade out under it over the same time and back after a tap stops it', { timeout: 60_000 }, async () => {
  const rise = THROW.songs.throw.riseSec;
  const start = 1;
  const stopAt = start + rise + 2;
  const data = await render(stopAt + THROW.breakFadeInSec + 1.5, [
    { at: start - 0.05, run: (p) => p.play(start, 0, TRACK, rise) },
    { at: stopAt - 0.05, run: (p) => p.stop(stopAt) },
  ]);
  const full = toneAt(data, TONE.throw, start + rise + 1);
  const throwDb = (t: number) => db(toneAt(data, TONE.throw, t)) - db(full);
  const underDb = (freq: number, t: number) => db(toneAt(data, freq, t)) - db(toneAt(data, freq, start - 0.3));
  const at = (x: number) => start + x * rise;
  console.log(`throw ${rise} s rise: ${[0.1, 0.25, 0.5, 0.75, 1].map((x) => `${(x * rise).toFixed(1)} s ${throwDb(at(x)).toFixed(1)} dB`).join(', ')}; ` +
    `the break's set ${[0.5, 1].map((x) => `${underDb(TONE.breaks, at(x)).toFixed(1)} dB at ${(x * rise).toFixed(1)} s`).join(', ')}`);
  // Its full volume: the same tone level as the music under it had, through the same master chain.
  const before = toneAt(data, TONE.breaks, start - 0.3);
  assert.ok(Math.abs(db(full) - db(before)) < 0.5, `at full volume after its rise: ${db(full).toFixed(1)} dBFS, the break's set ${db(before).toFixed(1)} before`);
  // The old 0.15 s ramp was at full volume here; the rise is still 40 dB under it.
  assert.ok(throwDb(start + 0.15) < -30, `0.15 s in: ${throwDb(start + 0.15).toFixed(1)} dB`);
  for (const [x, want] of [[0.25, -24.1], [0.5, -12], [0.75, -5]] as const) {
    assert.ok(Math.abs(throwDb(at(x)) - want) < 1.5, `${x * 100}% into the rise: ${throwDb(at(x)).toFixed(1)} dB, the curve's ${want}`);
  }
  for (const freq of [TONE.breaks, TONE.doors]) {
    const name = freq === TONE.breaks ? "the break's set" : "the doors' music";
    assert.ok(Math.abs(underDb(freq, start - 0.05)) < 0.5, `${name} at full before the tap`);
    assert.ok(Math.abs(underDb(freq, at(0.5)) + 6) < 1, `${name} halfway down at the rise's middle: ${underDb(freq, at(0.5)).toFixed(1)} dB`);
    assert.ok(underDb(freq, at(1) + 0.1) < -40, `${name} out once the song is up: ${underDb(freq, at(1) + 0.1).toFixed(1)} dB`);
    assert.ok(Math.abs(underDb(freq, stopAt + THROW.breakFadeInSec + 0.5)) < 0.5, `${name} back after the stop: ${underDb(freq, stopAt + THROW.breakFadeInSec + 0.5).toFixed(1)} dB`);
  }
  assert.ok(throwDb(stopAt + THROW.fadeSec + 0.1) < -60, 'the tap stopped the song');
});

test("a throw song that ends while Pausa holds it brings the scene's music back (it stayed out under a −80 dB duck)", { timeout: 60_000 }, async () => {
  const rise = THROW.songs.storm.riseSec;
  const pausa = 4;
  const end = 6;
  const data = await render(end + THROW.breakFadeInSec + 1.5, [
    { at: 0.45, run: (p) => p.play(0.5, 0, TRACK, rise) },
    { at: pausa - 0.05, run: (p) => void assert.ok(p.suspend(pausa, 1.2)) },
    // Next out of Pausa (or Panic, or the end of the Game): the machine ends the song it saved.
    { at: end - 0.05, run: (p) => p.stop(end, 0) },
  ]);
  const underDb = (t: number) => db(toneAt(data, TONE.breaks, t)) - db(toneAt(data, TONE.breaks, 0.2));
  assert.ok(underDb(end - 0.2) < -40, `still out during Pausa: ${underDb(end - 0.2).toFixed(1)} dB`);
  assert.ok(Math.abs(underDb(end + THROW.breakFadeInSec + 0.5)) < 0.5, `back after the song ended: ${underDb(end + THROW.breakFadeInSec + 0.5).toFixed(1)} dB`);
});
