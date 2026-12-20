// The quick review's sound: one song playing from its run-up into the hook, with a count on the bar before the landing
// and a bell on it, or the hook landing out of silence as the engine starts a song (its pickup first). Songs play at the
// show's own loudness (each one's gain to the target), so the volume is set once.
import { AudioClock } from '../clock.ts';
import { bell, metronomeClick } from '../audio/synth/clicks.ts';

const START_AHEAD_SEC = 0.05;
const COUNT_LEVEL = 0.35;
/** The grains heard while the wave is dragged: their length, their fades and their level against the song's. */
const SCRUB = { grainSec: 0.09, fadeSec: 0.015, level: 0.5 } as const;

/** What to play: a decoded song, from where, and the moments to mark (song seconds). */
export interface Cue {
  buffer: AudioBuffer;
  from: number;
  /** The landing: a bell on it. */
  landing: number;
  /** The beats counted before it. */
  count: readonly number[];
  gainDb: number;
  /** Out of silence: the song starts at `from` only when its moment comes, after the count. */
  fromSilence?: boolean;
}

interface Voice {
  source: AudioBufferSourceNode;
  /** Context time at which the song's second `from` sounds. */
  at: number;
  from: number;
  marks: GainNode;
}

export class SongPlayer {
  readonly ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  private readonly clock = new AudioClock(this.ctx);
  private readonly out = this.ctx.createGain();
  private voice: Voice | null = null;
  /** Where the song was when it stopped. */
  private stoppedAt = 0;
  onEnded: () => void = () => {};

  constructor() {
    this.out.connect(this.ctx.destination);
  }

  set volume(v: number) {
    this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.01);
  }

  get playing(): boolean {
    return this.voice != null;
  }

  /** The song second heard now (before `from` while the count out of silence runs). */
  position(): number {
    return this.voice ? this.voice.from + (this.clock.audible() - this.voice.at) : this.stoppedAt;
  }

  play({ buffer, from, landing, count, gainDb, fromSilence = false }: Cue, marksOn: boolean): void {
    this.stop();
    void this.ctx.resume();
    const { ctx } = this;
    const start = Math.min(Math.max(0, from), Math.max(0, buffer.duration - 0.1));
    // Out of silence the count runs before the song starts; else it runs over the song.
    const first = fromSilence && marksOn ? Math.min(start, ...count) : start;
    const at = ctx.currentTime + START_AHEAD_SEC + (start - first);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 10 ** (gainDb / 20);
    source.connect(gain).connect(this.out);
    source.start(at, start);
    const marks = ctx.createGain();
    marks.connect(this.out);
    if (marksOn) {
      for (const [i, beat] of count.entries()) if (beat >= first - 1e-6) metronomeClick(ctx, marks, at + beat - start, { accent: i === 0, level: COUNT_LEVEL });
      if (landing >= start) bell(ctx, marks, at + landing - start, { strong: true, level: COUNT_LEVEL });
    }
    const voice: Voice = { source, at, from: start, marks };
    this.voice = voice;
    source.onended = () => {
      if (this.voice !== voice) return;
      this.stoppedAt = buffer.duration;
      this.voice = null;
      this.onEnded();
    };
  }

  /**
   * A grain of the song at `sec` while its wave is dragged (vinyl-style scrubbing): a short piece, quieter than the song,
   * faster or slower as the hand moves, faded in and out so the grains never click. Nothing else plays meanwhile.
   */
  grain(buffer: AudioBuffer, sec: number, gainDb: number, rate: number): void {
    void this.ctx.resume();
    const { ctx } = this;
    const at = ctx.currentTime + 0.005;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    const level = SCRUB.level * 10 ** (gainDb / 20);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + SCRUB.fadeSec);
    gain.gain.setValueAtTime(level, at + SCRUB.grainSec - SCRUB.fadeSec);
    gain.gain.linearRampToValueAtTime(0, at + SCRUB.grainSec);
    source.connect(gain).connect(this.out);
    source.start(at, Math.min(Math.max(0, sec), Math.max(0, buffer.duration - 0.2)));
    source.stop(at + SCRUB.grainSec);
    source.onended = () => gain.disconnect();
    this.stoppedAt = sec;
  }

  seek(sec: number): void {
    this.stop();
    this.stoppedAt = sec;
  }

  stop(): void {
    const { voice } = this;
    if (!voice) return;
    this.stoppedAt = this.position();
    this.voice = null;
    voice.source.onended = null;
    voice.source.stop();
    voice.marks.disconnect(); // the marks still to come go with it
  }
}
