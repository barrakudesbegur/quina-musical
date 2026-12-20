// The throw songs (D138, D151): their tracks (data/media/throw/, decoded by tools/prep/hold.py into
// /holdaudio/<name>.flac) played from a given point at full volume on the throws slider. Each rises from silence over
// its song's rise (F33), on a curve that starts gently (riseCurve), while the scene's music (the breaks' or the end's
// set, the doors') fades out under it over the same time; that music comes back when it stops or ends, also when it
// ends while Pausa holds it. A stop keeps nothing: the machine knows where it stopped and plays it again from there.
import { THROW } from '../config.ts';
import type { AudioGraph } from './graph.ts';

/**
 * The rise's gain from 0 to 1, as `points` values for setValueCurveAtTime: the square of the time (−12 dB halfway, −2.5
 * dB at 75 %), so its first second is soft and its loudness climbs evenly, where a straight line in gain jumps at once.
 */
export function riseCurve(points = 64): Float32Array {
  return Float32Array.from({ length: points }, (_, i) => (i / (points - 1)) ** 2);
}
const RISE = riseCurve();

/** Which track, and its loudness trim (config.ts THROW.songs). */
export interface ThrowTrackRef {
  name: string;
  trimDb: number;
}

interface ThrowVoice {
  source: AudioBufferSourceNode;
  /** Its rise (F33), never touched again: a stop fades `gain`, so a stop mid-rise cancels no curve. */
  rise: GainNode;
  /** Its trim, and its stop's fade. */
  gain: GainNode;
  startAt: number;
  offsetSec: number;
  track: ThrowTrackRef;
}

export class ThrowPlayer {
  readonly graph: AudioGraph;
  /** The scene's music under it (graph.throwDuck: the songs, the sets, Hold music, the Celebration's). */
  readonly under: AudioParam;
  /** The song played to its end (not stopped). */
  onEnded: (() => void) | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private voice: ThrowVoice | null = null;
  /** The scene's music is down under a throw song: from its start until a stop, its end, or a stop while Pausa holds it
   * (`suspend` leaves it down), whichever comes first. */
  private ducked = false;
  private request = 0;

  constructor(graph: AudioGraph) {
    this.graph = graph;
    this.under = graph.throwDuck.gain;
  }

  /** Decode a track once (a slow first tap would start late). Null when it can't be had. */
  load(name: string): Promise<AudioBuffer | null> {
    let entry = this.buffers.get(name);
    if (!entry) {
      entry = fetch(`/holdaudio/${encodeURIComponent(name)}.flac`)
        .then(async (r) => (r.ok ? this.graph.ctx.decodeAudioData(await r.arrayBuffer()) : null))
        .catch((error: unknown) => {
          console.warn('throw song', name, error);
          this.buffers.delete(name);
          return null;
        });
      this.buffers.set(name, entry);
    }
    return entry;
  }

  get playing(): boolean {
    return this.voice != null;
  }

  /** Play `track` from `offsetSec` at `at`, rising to full volume over `riseSec`; the scene's music fades out under it
   * over the same time. */
  async play(at: number, offsetSec: number, track: ThrowTrackRef, riseSec: number): Promise<void> {
    const request = ++this.request;
    const buffer = await this.load(track.name);
    if (request !== this.request) return;
    const { ctx } = this.graph;
    if (!buffer) return;
    this.stopVoice(ctx.currentTime, 0.05);
    const when = Math.max(at, ctx.currentTime + 0.02);
    const offset = Math.min(Math.max(0, offsetSec + (when - at)), buffer.duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rise = ctx.createGain();
    rise.gain.setValueAtTime(0, when);
    rise.gain.setValueCurveAtTime(RISE, when, Math.max(0.01, riseSec));
    const gain = ctx.createGain();
    gain.gain.value = 10 ** (track.trimDb / 20);
    source.connect(rise).connect(gain).connect(this.graph.vol.throws);
    source.start(when, offset);
    const voice: ThrowVoice = { source, rise, gain, startAt: when, offsetSec: offset, track };
    source.onended = () => {
      if (this.voice !== voice) return;
      this.voice = null;
      this.breakBack();
      this.onEnded?.();
    };
    this.voice = voice;
    this.ducked = true;
    this.graph.glide(this.under, -80, riseSec, when);
  }

  /** Pausa (D128): it fades out from `at`; returns where it was then, or null when it isn't playing. The break music
   * stays down: it's saved by Pausa too. */
  suspend(at: number, fadeSec: number): { posSec: number; track: ThrowTrackRef } | null {
    const voice = this.voice;
    if (!voice) return null;
    const t = Math.max(at, this.graph.ctx.currentTime);
    const posSec = voice.offsetSec + (t - voice.startAt);
    this.stopVoice(t, fadeSec);
    return { posSec, track: voice.track };
  }

  /** Stop it (a tap, the scene's end, Panic): the scene's music fades back, also when Pausa had already taken it out. */
  stop(at: number = this.graph.ctx.currentTime, fadeSec: number = THROW.fadeSec): void {
    this.request++;
    this.stopVoice(at, fadeSec);
    if (this.ducked) this.breakBack(at);
  }

  private stopVoice(at: number, fadeSec: number): void {
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    const t = Math.max(at, this.graph.ctx.currentTime);
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
    voice.gain.gain.linearRampToValueAtTime(0, t + fadeSec);
    try {
      voice.source.stop(t + fadeSec + 0.02);
    } catch {}
    setTimeout(() => {
      voice.rise.disconnect();
      voice.gain.disconnect();
    }, (t - this.graph.ctx.currentTime + fadeSec) * 1000 + 300);
  }

  private breakBack(at: number = this.graph.ctx.currentTime): void {
    this.ducked = false;
    this.graph.glide(this.under, 0, THROW.breakFadeInSec, at);
  }
}
