// The chime «Anunci» rings (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode"),
// on its slider [chime] («Campaneta»), straight to the master: Parlem ducks the music under it, the chime itself never
// is. The file is tools/prep/voices.py's, served as /voiceaudio/chime.flac (the voice folder keeps its name from the
// voice cues it held until 5 Dec 2026). Decoded ahead, so a ring never waits for it; a missing file rings as silence,
// and the ring still ends.
// Each ring has its own gain, so Parlem's tap off fades it out (CHIME.fadeSec) and Panic cuts it.
import { CHIME } from '../config.ts';
import type { AudioGraph } from './graph.ts';

export class ChimePlayer {
  readonly graph: AudioGraph;
  private buffer: Promise<AudioBuffer | null> | null = null;
  private ringing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** Counts rings and stops, so a stop while a ring waits for its file keeps that ring silent. */
  private turn = 0;

  constructor(graph: AudioGraph) {
    this.graph = graph;
  }

  /** Fetch and decode the chime (once). */
  load(): Promise<AudioBuffer | null> {
    this.buffer ??= fetch('/voiceaudio/chime.flac')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => this.graph.ctx.decodeAudioData(data))
      .catch((error: unknown) => {
        console.warn('the chime (tools/prep/voices.py): it rings as silence', error);
        return null;
      });
    return this.buffer;
  }

  /** Ring it from `at` (audio clock), cutting one still ringing. Returns when it starts and ends. */
  async ring(at: number): Promise<{ start: number; end: number }> {
    const turn = ++this.turn;
    const buffer = await this.load();
    const { ctx } = this.graph;
    const start = Math.max(at, ctx.currentTime + 0.02);
    // Stopped (or rung again) while it loaded: this ring stays silent.
    if (!buffer || turn !== this.turn) return { start, end: start };
    this.fadeOut(CHIME.cutSec);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    source.connect(gain).connect(this.graph.vol.chime);
    source.start(start);
    const ringing = { source, gain };
    source.onended = () => {
      gain.disconnect();
      if (this.ringing === ringing) this.ringing = null;
    };
    this.ringing = ringing;
    return { start, end: start + buffer.duration };
  }

  /** Fade it out over `fadeSec` from `at` (Parlem's tap off: CHIME.fadeSec; Panic: CHIME.cutSec), and any ring still
   * waiting for its file with it. */
  stop(fadeSec: number, at = this.graph.ctx.currentTime): void {
    this.turn++;
    this.fadeOut(fadeSec, at);
  }

  private fadeOut(fadeSec: number, at = this.graph.ctx.currentTime): void {
    const ringing = this.ringing;
    if (!ringing) return;
    this.ringing = null;
    const from = Math.max(at, this.graph.ctx.currentTime);
    const g = ringing.gain.gain;
    g.cancelScheduledValues(from);
    g.setValueAtTime(g.value, from);
    g.linearRampToValueAtTime(0, from + fadeSec);
    try {
      ringing.source.stop(from + fadeSec);
    } catch {}
  }
}
