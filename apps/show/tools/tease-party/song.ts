// A song as both ideas read it: its beats counted from its hook, and where its singer comes in before it.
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
