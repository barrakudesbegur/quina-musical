// A song as both ideas read it: its beats counted from its hook, and where its singer comes in before it.
import { readFrames } from '../../engine/src/frames.ts';
import type { Song } from '../render-transitions.ts';

export class Beats {
  readonly song: Song;
  readonly bpm: number;
  /** Beats a bar. */
  readonly bar: number;
  private readonly hook: number;
  constructor(song: Song) {
    this.song = song;
    this.bpm = song.analysis.tempo.bpm;
    this.bar = song.analysis.tempo.beatsPerBar;
    const { beats } = song.analysis;
    this.hook = beats.reduce((best, sec, k) => (Math.abs(sec - song.hook.downbeatSec) < Math.abs(beats[best] - song.hook.downbeatSec) ? k : best), 0);
  }
  /** Seconds in the song of beat `k` from its hook; whole and part beats, on past the ends at its tempo. */
  at(k: number): number {
    const { beats } = this.song.analysis;
    const p = this.hook + k;
    const i = Math.min(beats.length - 2, Math.max(0, Math.floor(p)));
    return beats[i] + (p - i) * (beats[i + 1] - beats[i]);
  }
  /** The beat playing at `sec` of the song. */
  beatAt(sec: number): number {
    const { beats } = this.song.analysis;
    let i = beats.findIndex((b) => b > sec) - 1;
    if (i < 0) i = sec < beats[0] ? 0 : beats.length - 2;
    return i - this.hook + (sec - beats[i]) / (beats[i + 1] - beats[i]);
  }
}
export const db = (x: number) => 10 ** (x / 20);

/** A song and its split tracks, from `fromSec` of it; `scale` brings them back to its level. */
export interface Parts {
  mix: AudioBuffer;
  drums: AudioBuffer;
  bass: AudioBuffer;
  vocals: AudioBuffer;
  fromSec: number;
  scale: number;
  /** Its sung lines, [start, end] in its seconds. */
  lines: readonly (readonly [number, number])[];
}

/** Energy (dB) of `sec` seconds of a buffer from `from`; `low`: only what a kick has (under about
 * 120 Hz); `body`: all but that. */
export function level(buffer: AudioBuffer, from: number, sec: number, band: 'all' | 'low' | 'body' = 'all'): number {
  const sr = buffer.sampleRate;
  const a = Math.max(0, Math.round(from * sr));
  const { channels } = readFrames(buffer, a, Math.min(buffer.length, a + Math.round(sec * sr)));
  const k = 1 - Math.exp((-2 * Math.PI * 120) / sr);
  let sum = 0;
  let n = 0;
  for (const c of channels) {
    let y = 0;
    let z = 0;
    for (const x of c) { y += k * (x - y); z += k * (y - z); sum += (band === 'low' ? z : band === 'body' ? x - y : x) ** 2; n++; }
  }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
}

/** The beat where the chorus's fullest bar of drums starts: what a loop of its groove is cut from. */
export function grooveBar(song: Beats, parts: Parts, bars = 6): number {
  const at = (b: number) => {
    const [x, y] = [song.at(b * song.bar), song.at((b + 1) * song.bar)];
    return level(parts.drums, x - parts.fromSec, y - x) + 0.5 * level(parts.drums, x - parts.fromSec, y - x, 'low');
  };
  return song.bar * Array.from({ length: bars }, (_, b) => b).reduce((best, b) => (at(b) > at(best) + 0.5 ? b : best), 0);
}
