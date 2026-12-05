// The chime «Anunci» rings (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode"),
// on its slider [chime] («Campaneta»), straight to the master: Parlem ducks the music under it, the chime itself never
// is. The file is tools/prep/voices.py's, served as /voiceaudio/chime.flac (the voice folder keeps its name from the
// voice cues it held until 5 Dec 2026). Decoded ahead, so a ring never waits for it; a missing file rings as silence,
// and the ring still ends.
import type { AudioGraph } from './graph.ts';

export class ChimePlayer {
  readonly graph: AudioGraph;
  private buffer: Promise<AudioBuffer | null> | null = null;
  private source: AudioBufferSourceNode | null = null;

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
    const buffer = await this.load();
    this.stop();
    const { ctx } = this.graph;
    const start = Math.max(at, ctx.currentTime + 0.02);
    if (!buffer) return { start, end: start };
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.graph.vol.chime);
    source.start(start);
    source.onended = () => {
      if (this.source === source) this.source = null;
    };
    this.source = source;
    return { start, end: start + buffer.duration };
  }

  /** Silence it at once (Panic). */
  stop(): void {
    const source = this.source;
    if (!source) return;
    this.source = null;
    try {
      source.stop(this.graph.ctx.currentTime + 0.03);
    } catch {}
  }
}
