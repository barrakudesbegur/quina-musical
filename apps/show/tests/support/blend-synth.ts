// A short synthetic song for the Blend tests (blend-render.test.ts): integer 16-bit audio, so stretch.py and the
// TypeScript port read the very same samples. Clicks on every beat (the drums: a sharp attack, louder on the
// downbeat), a triangle bass plucked on every beat and a triangle "voice", changing note every bar, and a little noise as `other`; beats
// that drift a few ms around 140 BPM, so every bar gets its own stretch ratio. The stems are stored at stemGain 0.5
// in one window that starts after the song does, so the cut's zero padding and file offset are exercised.
//   node tests/support/blend-synth.ts --dump <dir>   writes the song for tests/support/blend-fixtures.py
import fs from 'node:fs';
import path from 'node:path';
import type { StemsMeta } from '../../engine/src/analysis.ts';
import type { BlendAnalysis } from '../../engine/src/audio/stretch/blend-plan.ts';

export const SYNTH_SR = 48000;
export const SYNTH_SONG = 900;
/** The stem window's first sample. */
const WINDOW_START = 24000;
const BEATS = 36;
const BPM = 140;
const STEMS = ['drums', 'bass', 'vocals'] as const;
type Stem = (typeof STEMS)[number];

/** The Blends the tests render from it: into a hook mid-song, and into one at the last downbeat (post-roll clamped). */
export const SYNTH_REQUESTS = [
  { hookId: `${SYNTH_SONG}-best-0`, toBpm: 133.4, bars: 2, afterBars: 1 },
  { hookId: `${SYNTH_SONG}-main-1`, toBpm: 146.1, bars: 1, afterBars: 1 },
] as const;

export interface SynthSong {
  analysis: BlendAnalysis & { schemaVersion: 1; title: string; artist: string };
  stemsMeta: StemsMeta;
  /** Stereo int16, the whole song (mix) or the window (stems, at stemGain). */
  mix: Int16Array[];
  stems: Record<Stem, Int16Array[]>;
}

/** A tiny integer PRNG (Park–Miller), the same numbers on every machine. */
function prng(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 48271) % 2147483647);
}

const clamp16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const triangle = (i: number, period: number, amp: number) => {
  const ph = i % period;
  return ph < period / 2 ? (4 * amp * ph) / period - amp : 3 * amp - (4 * amp * ph) / period;
};

export function synthSong(): SynthSong {
  const rand = prng(20261129);
  const beatSec = 60 / BPM;
  const beats = Array.from({ length: BEATS }, (_, i) => 0.37 + i * beatSec + ((rand() % 17) - 8) / 1000); // ±8 ms
  const downbeatBeatIndex = beats.map((_, i) => i).filter((i) => i % 4 === 0);
  const downbeats = downbeatBeatIndex.map((i) => beats[i]);
  const durationSec = downbeats[downbeats.length - 1] + 0.05; // the last downbeat 50 ms before the end
  const n = Math.round(durationSec * SYNTH_SR);
  const parts: Record<Stem | 'other', Float64Array[]> = {
    drums: [new Float64Array(n), new Float64Array(n)], bass: [new Float64Array(n), new Float64Array(n)],
    vocals: [new Float64Array(n), new Float64Array(n)], other: [new Float64Array(n), new Float64Array(n)],
  };
  beats.forEach((t, b) => {
    const at = Math.round(t * SYNTH_SR);
    const peak = b % 4 === 0 ? 14000 : 7000;
    const length = Math.round(0.04 * SYNTH_SR);
    for (let k = 0; k < length && at + k < n; k++) {
      const v = peak * (1 - k / length) * ((rand() % 2001) / 1000 - 1);
      parts.drums[0][at + k] += v;
      parts.drums[1][at + k] += v * 0.8;
    }
  });
  const notes = [218, 194, 245, 163];
  for (let i = 0; i < n; i++) {
    const bar = downbeats.findLastIndex((d) => d * SYNTH_SR <= i);
    const note = notes[Math.max(0, bar) % notes.length];
    const beat = Math.max(0, beats.findLastIndex((t) => t * SYNTH_SR <= i));
    const pluck = Math.max(0.25, 1 - (i - beats[beat] * SYNTH_SR) / (0.4 * SYNTH_SR)); // each beat plucks the bass again
    const bass = triangle(i, note, 5000) * pluck;
    const voice = triangle(i, Math.round(note / 2.5), 3000) * (0.6 + 0.4 * Math.abs(triangle(i, 9600, 1)));
    parts.bass[0][i] = bass;
    parts.bass[1][i] = bass;
    parts.vocals[0][i] = voice * 0.9;
    parts.vocals[1][i] = voice;
    parts.other[0][i] = (rand() % 601) - 300;
    parts.other[1][i] = (rand() % 601) - 300;
  }
  const mix = [0, 1].map((c) => Int16Array.from({ length: n }, (_, i) => clamp16(parts.drums[c][i] + parts.bass[c][i] + parts.vocals[c][i] + parts.other[c][i])));
  const windowLength = n - WINDOW_START;
  const stems = Object.fromEntries(STEMS.map((s) => [s, [0, 1].map((c) => Int16Array.from({ length: windowLength }, (_, i) => clamp16(parts[s][c][WINDOW_START + i] * 0.5)))])) as Record<Stem, Int16Array[]>;
  const hook = (id: string, k: number) => ({ id, downbeatIndex: k, valid: true });
  return {
    analysis: {
      schemaVersion: 1, songId: SYNTH_SONG, title: 'Synthetic', artist: 'blend-synth.ts',
      source: { durationSec }, tempo: { bpm: BPM }, beats, downbeats, downbeatBeatIndex,
      hooks: [hook(SYNTH_REQUESTS[0].hookId, 4), hook(SYNTH_REQUESTS[1].hookId, downbeats.length - 1)],
    },
    stemsMeta: {
      schemaVersion: 1, songId: SYNTH_SONG, sampleRate: SYNTH_SR, stems: [...STEMS], stemGain: 0.5,
      windows: [{ startSample: WINDOW_START, lengthSamples: windowLength, startSec: WINDOW_START / SYNTH_SR, endSec: n / SYNTH_SR }],
    },
    mix,
    stems,
  };
}

/** Planar int16 as a decoder gives it: float32, sample / 32768. */
export const toFloat = (channels: readonly Int16Array[]): Float32Array<ArrayBuffer>[] => channels.map((ch) => Float32Array.from(ch, (v) => v / 32768));

/** Interleaved little-endian int16, as raw PCM. */
function interleaved(channels: readonly Int16Array[]): Buffer {
  const out = Buffer.alloc(channels[0].length * channels.length * 2);
  for (let i = 0; i < channels[0].length; i++) channels.forEach((ch, c) => out.writeInt16LE(ch[i], (i * channels.length + c) * 2));
  return out;
}

if (import.meta.main && process.argv[2] === '--dump') {
  const dir = process.argv[3];
  const song = synthSong();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify({ analysis: song.analysis, stemsMeta: song.stemsMeta, requests: SYNTH_REQUESTS }));
  fs.writeFileSync(path.join(dir, 'mix.s16'), interleaved(song.mix));
  for (const s of STEMS) fs.writeFileSync(path.join(dir, `${s}.s16`), interleaved(song.stems[s]));
}
