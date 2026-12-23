// One sound at a time: a song, or a rendered transition, from any of its seconds. The songs play at the show's own
// loudness (each one's gain to the target), so nothing jumps between them.
import { AudioClock } from '../clock.ts';

/** Just enough for the audio thread to take the start in time. */
const AHEAD_SEC = 0.005;
const FADE_SEC = 0.004;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Context time at which the buffer's second `from` sounds. */
  at: number;
  from: number;
}

export class Player {
  private readonly ctx: AudioContext;
  private readonly clock: AudioClock;
  private voice: Voice | null = null;
  private stoppedAt = 0;
  onEnded: () => void = () => {};

  constructor(ctx: AudioContext, clock: AudioClock) {
    this.ctx = ctx;
    this.clock = clock;
  }

  get playing(): boolean {
    return this.voice != null;
  }

  /** The buffer's second heard now, or where it stopped. */
  position(): number {
    return this.voice ? this.voice.from + Math.max(0, this.clock.audible() - this.voice.at) : this.stoppedAt;
  }

  play(buffer: AudioBuffer, from: number, gainDb = 0): void {
    this.stop();
    void this.ctx.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    const at = this.ctx.currentTime + AHEAD_SEC;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(10 ** (gainDb / 20), at + FADE_SEC);
    source.connect(gain).connect(this.ctx.destination);
    const start = Math.min(Math.max(0, from), Math.max(0, buffer.duration - 0.05));
    source.start(at, start);
    const voice: Voice = { source, gain, at, from: start };
    this.voice = voice;
    source.onended = () => {
      if (this.voice !== voice) return;
      this.stoppedAt = buffer.duration;
      this.voice = null;
      this.onEnded();
    };
  }

  /** Where the next sound starts from, silent until then. */
  place(sec: number): void {
    this.stop();
    this.stoppedAt = Math.max(0, sec);
  }

  stop(): void {
    const { voice, ctx } = this;
    if (!voice) return;
    this.stoppedAt = this.position();
    this.voice = null;
    voice.source.onended = () => voice.gain.disconnect();
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE_SEC / 3);
    voice.source.stop(ctx.currentTime + 2 * FADE_SEC);
  }
}
