// The automatic voice cues (D198, D202–D204): a lead sound (the chime; none before the night's opening, `start`) and the
// cue's voice on the [voices] slider, the voice coming in over the chime's tail (cueTiming), while the music dips under
// them (graph.voiceDuck). The files are tools/prep/voices.py's: /voiceaudio/<name>.flac, one loudness, with
// /data/voice/index.json listing them (placeholders marked) and their lengths. A missing file plays as silence: the cue
// still ends, so what it led into follows.
import type { VoiceCue, VoiceLead } from '@quina/protocol';
import type { AudioGraph } from './graph.ts';
import { VOICE } from '../config.ts';

/**
 * When a cue's voice comes in and when the cue ends, from its start (audio clock; a length is null for no lead, or a
 * file missing). The chime is never cut short (the user, 4 Dec 2026: "dont trim the chime sound, simply overlap them on
 * the right time"): the voice comes in VOICE.chimeVoiceAtSec into it (as a shorter chime ends), and its tail rings on
 * under the voice. The cue ends with whichever ends last.
 */
export function cueTiming(start: number, leadSec: number | null, voiceSec: number | null): { voiceAt: number; end: number } {
  const voiceAt = start + (leadSec == null ? 0 : Math.min(VOICE.chimeVoiceAtSec, leadSec));
  return { voiceAt, end: Math.max(start + (leadSec ?? 0), voiceAt + (voiceSec ?? 0)) };
}

interface VoiceIndexEntry {
  name: string;
  durationSec: number;
  placeholder: boolean;
}

export class VoicePlayer {
  readonly graph: AudioGraph;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private sources: AudioBufferSourceNode[] = [];
  /** The cue playing, and when it ends (audio clock). */
  playing: { cue: VoiceCue; end: number } | null = null;
  index: VoiceIndexEntry[] = [];

  /** The voice's own lift over its file (VOICE.voiceGainDb), in front of the [voices] slider; the lead goes straight in. */
  private readonly voiceGain: GainNode;

  constructor(graph: AudioGraph) {
    this.graph = graph;
    this.voiceGain = graph.ctx.createGain();
    this.voiceGain.gain.value = 10 ** (VOICE.voiceGainDb / 20);
    this.voiceGain.connect(graph.vol.voices);
  }

  /** The index, and every file decoded ahead (they're short): a cue never waits for its audio. */
  async load(): Promise<void> {
    try {
      const index: unknown = await (await fetch('/data/voice/index.json', { cache: 'no-store' })).json();
      const list = typeof index === 'object' && index && Array.isArray((index as { voices?: unknown }).voices) ? (index as { voices: VoiceIndexEntry[] }).voices : [];
      this.index = list.filter((v) => typeof v?.name === 'string');
      for (const v of this.index) this.buffer(v.name);
      const placeholders = this.index.filter((v) => v.placeholder).length;
      if (placeholders) console.info(`voice cues: ${placeholders} of ${this.index.length} are placeholders`);
    } catch (error) {
      console.warn('voice cues: no index (tools/prep/voices.py); cues play as silence', error);
    }
  }

  private buffer(name: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p) {
      p = fetch(`/voiceaudio/${encodeURIComponent(name)}.flac`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((data) => this.graph.ctx.decodeAudioData(data))
        .catch((error) => {
          console.warn('voice cue', name, error);
          return null;
        });
      this.buffers.set(name, p);
    }
    return p;
  }

  /** The lead (null: none) from `at`, then the voice over its tail (cueTiming); the music dips under both. Returns when
   * it starts and ends (audio clock): the runtime calls `finish` at the end, which brings the music back up. */
  async play(cue: VoiceCue, lead: VoiceLead | null, at: number): Promise<{ start: number; end: number }> {
    this.stop();
    const [leadBuf, voiceBuf] = await Promise.all([lead ? this.buffer(lead) : null, this.buffer(cue)]);
    const { ctx } = this.graph;
    const start = Math.max(at, ctx.currentTime + 0.02);
    const { voiceAt, end } = cueTiming(start, leadBuf?.duration ?? null, voiceBuf?.duration ?? null);
    for (const [buffer, t, out] of [[leadBuf, start, this.graph.vol.voices], [voiceBuf, voiceAt, this.voiceGain]] as const) {
      if (!buffer) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start(t);
      this.sources.push(source);
    }
    this.duck(true, Math.max(ctx.currentTime, start - VOICE.duckSec));
    this.playing = { cue, end };
    return { start, end };
  }

  /** Stop the cue playing (skipped, Pausa, Panic): the music comes back up. */
  stop(): void {
    const now = this.graph.ctx.currentTime;
    for (const s of this.sources) {
      try {
        s.stop(now + 0.05);
      } catch {}
    }
    this.sources = [];
    if (this.playing) {
      this.playing = null;
      this.duck(false, now);
    }
  }

  /** The cue played out: the music comes back up. False when it isn't the one playing (it was stopped or replaced). */
  finish(cue: VoiceCue): boolean {
    if (this.playing?.cue !== cue) return false;
    this.playing = null;
    this.sources = [];
    this.duck(false, this.graph.ctx.currentTime);
    return true;
  }

  /** The music down under a cue, or back up after it: an exponential ramp, so it moves evenly in dB (a linear ramp in
   * gain falls fast and lands with a step on the way back up). */
  private duck(on: boolean, at: number): void {
    const param = this.graph.voiceDuck.gain;
    const t = Math.max(at, this.graph.ctx.currentTime);
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.exponentialRampToValueAtTime(10 ** ((on ? VOICE.duckDb : 0) / 20), t + (on ? VOICE.duckSec : VOICE.releaseSec));
  }
}
