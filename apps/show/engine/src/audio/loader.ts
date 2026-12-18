// Fetch + decode songs (FLAC, decoded once by the browser) and their analysis, with a sliding window
// so only a handful of decoded songs (≈92 MB each for 4 minutes at 48 kHz stereo float32) stay in memory. decodedMB()
// counts that float32 size, which is what a song keeps resident in Node too (measured, M4b: the one-day check's
// ~200 MB a song were the whole-channel copies getChannelData() makes there, which frames.ts reads no longer make).
// Every analysis is checked against the contract in analysis.ts before it is used.
import { checkAnalysis } from '../analysis.ts';
import type { Analysis } from '../analysis.ts';
import { StreamedSong } from './streamed-song.ts';

/** JSON fetched at run time: unknown until a checker has looked at it. */
export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/** A JSON object (not null); its fields are still unknown. */
export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** A decoded song with its checked analysis. */
export interface DecodedSong {
  buffer: AudioBuffer;
  analysis: Analysis;
}

/** A song in the window: `song` is null until it is decoded; `promise` settles then (or fails). */
interface SongEntry {
  promise: Promise<DecodedSong>;
  song: DecodedSong | null;
  /** The song filled where it is asked for (`stream`), else null: decoded whole. */
  streamed: StreamedSong | null;
}

export interface SongUrls {
  audioUrl?: (id: number) => string;
  analysisUrl?: (id: number) => string;
  /**
   * Stream the songs (streamed-song.ts): ensure() resolves as soon as the song's buffer exists, still silent, and
   * span() fills what is about to play. The pages' tools do; the show decodes whole songs. `onFill` hears of each
   * span filled (the pictures).
   */
  stream?: { onFill?: (buffer: AudioBuffer, from: number, to: number) => void } | null;
}

export class SongLoader {
  ctx: BaseAudioContext;
  audioUrl: (id: number) => string;
  analysisUrl: (id: number) => string;
  entries: Map<number, SongEntry>;
  stream: SongUrls['stream'];

  constructor(ctx: BaseAudioContext, { audioUrl = (id) => `/audio/${id}.flac`, analysisUrl = (id) => `/analysis/${id}.json`, stream = null }: SongUrls = {}) {
    this.ctx = ctx;
    this.audioUrl = audioUrl;
    this.analysisUrl = analysisUrl;
    this.stream = stream;
    this.entries = new Map(); // id → { promise, song }
  }

  // Resolves to { buffer, analysis } once decoded; repeated calls share the same promise.
  ensure(id: number): Promise<DecodedSong> {
    let entry = this.entries.get(id);
    if (!entry && this.stream) {
      const created: SongEntry = { song: null, streamed: null, promise: Promise.resolve(null as unknown as DecodedSong) };
      created.promise = Promise.all([
        StreamedSong.open(this.ctx, this.audioUrl(id), this.stream.onFill).catch((error: unknown) => {
          console.warn('streaming', id, error, '— decoding it whole');
          return null;
        }),
        fetchJson(this.analysisUrl(id)),
      ]).then(async ([streamed, json]) => {
        const analysis = checkAnalysis(json);
        created.streamed = streamed;
        const song = { buffer: streamed?.buffer ?? (await this.wholeBuffer(id)), analysis };
        created.song = song;
        return song;
      });
      created.promise.catch(() => this.entries.delete(id));
      this.entries.set(id, created);
      entry = created;
    }
    if (!entry) {
      const created: SongEntry = {
        song: null,
        streamed: null,
        promise: Promise.all([
          fetch(this.audioUrl(id)).then((r) => {
            if (!r.ok) throw new Error(`audio ${id}: HTTP ${r.status}`);
            return r.arrayBuffer();
          }),
          fetchJson(this.analysisUrl(id)),
        ]).then(async ([bytes, json]) => {
          const analysis = checkAnalysis(json);
          const song = { buffer: await this.ctx.decodeAudioData(bytes), analysis };
          created.song = song;
          return song;
        }),
      };
      created.promise.catch(() => this.entries.delete(id));
      this.entries.set(id, created);
      entry = created;
    }
    return entry.promise;
  }

  private async wholeBuffer(id: number): Promise<AudioBuffer> {
    const response = await fetch(this.audioUrl(id));
    if (!response.ok) throw new Error(`audio ${id}: HTTP ${response.status}`);
    return this.ctx.decodeAudioData(await response.arrayBuffer());
  }

  /** Resolves once [fromSec, toSec] of the song can play: at once for a song decoded whole. */
  async span(id: number, fromSec: number, toSec: number): Promise<DecodedSong> {
    const song = await this.ensure(id);
    await this.entries.get(id)?.streamed?.ensure(fromSec, toSec);
    return song;
  }

  /** Whether [fromSec, toSec] of the song can play now. */
  has(id: number, fromSec: number, toSec: number): boolean {
    const entry = this.entries.get(id);
    return Boolean(entry?.song) && (entry?.streamed?.has(fromSec, toSec) ?? true);
  }

  /** Fill the rest of a streamed song behind what plays (from `fromSec` on, then from its start). */
  fillRest(id: number, fromSec = 0): void {
    void this.entries.get(id)?.streamed?.fillRest(fromSec);
  }

  isReady(id: number): boolean {
    return Boolean(this.entries.get(id)?.song);
  }

  get(id: number): DecodedSong | null {
    return this.entries.get(id)?.song ?? null;
  }

  // Keep only the given ids decoded.
  retain(ids: readonly (number | null | undefined)[]): void {
    const keep = new Set(ids.filter((id) => id != null));
    for (const [id, entry] of [...this.entries]) {
      if (keep.has(id)) continue;
      entry.streamed?.stop();
      this.entries.delete(id);
    }
  }

  decodedMB(): number {
    let bytes = 0;
    for (const { song } of this.entries.values()) if (song) bytes += song.buffer.length * song.buffer.numberOfChannels * 4;
    return Math.round(bytes / 1e6);
  }
}
