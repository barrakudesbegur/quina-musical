// A song decoded where it is needed first: a buffer as long as the song, filled a window at a time from the FLAC
// (flac-window.ts), the spans a page asks for first and the rest behind them. Every window holds the very samples a
// whole decode has there, at the same places, so the engine and the pages use it as any decoded song (offsets are the
// song's seconds) and two windows meet without a seam. Only the pages' tools stream (the playground and the quick
// review of the hooks); the show decodes whole songs, as it has the time.
import { FlacFile, fetchRange, type FlacInfo, type RangeFetch } from './flac-window.ts';

/** The song is filled in chunks of this many seconds: what is asked for is rounded out to them. */
export const CHUNK_SEC = 10;
/** One request at most this many chunks long. */
const RUN_CHUNKS = 4;

export class StreamedSong {
  readonly buffer: AudioBuffer;
  /** Each chunk's fill, once asked for; a fill that failed is forgotten, so it may be asked for again. */
  private readonly chunks: (Promise<void> | null)[];
  private readonly done: boolean[];
  private stopped = false;
  private behind: Promise<void> | null = null;

  private readonly ctx: BaseAudioContext;
  private readonly file: FlacFile;
  private readonly info: FlacInfo;
  /** Told of every span filled (song samples), for the pictures. */
  private readonly onFill: (buffer: AudioBuffer, from: number, to: number) => void;

  private constructor(ctx: BaseAudioContext, file: FlacFile, info: FlacInfo, onFill: (buffer: AudioBuffer, from: number, to: number) => void) {
    this.ctx = ctx;
    this.file = file;
    this.info = info;
    this.onFill = onFill;
    this.buffer = ctx.createBuffer(info.channels, info.totalSamples, info.sampleRate);
    const count = Math.ceil(info.totalSamples / this.chunkLength);
    this.chunks = new Array<Promise<void> | null>(count).fill(null);
    this.done = new Array<boolean>(count).fill(false);
  }

  /**
   * The song's buffer, still silent, once its header is read. Rejects when the file can't stream here (no Range
   * requests, or another sample rate than the context's: a window would be resampled on its own, and would not meet
   * the next one exactly); the caller decodes the whole file instead.
   */
  static async open(ctx: BaseAudioContext, url: string, onFill: (buffer: AudioBuffer, from: number, to: number) => void = () => {}, range: RangeFetch = fetchRange): Promise<StreamedSong> {
    const file = new FlacFile(url, range);
    const info = await file.info();
    if (info.sampleRate !== ctx.sampleRate) throw new Error(`${url}: ${info.sampleRate} Hz, the page plays at ${ctx.sampleRate}`);
    const song = new StreamedSong(ctx, file, info, onFill);
    onFill(song.buffer, 0, 0); // nothing in yet: a picture starts from silence, never from the whole song's peaks
    return song;
  }

  private get chunkLength(): number {
    return CHUNK_SEC * this.info.sampleRate;
  }

  /** How much of the song is in, out of 1. */
  get share(): number {
    return this.done.filter(Boolean).length / this.done.length;
  }

  private chunkRange(fromSec: number, toSec: number): [number, number] {
    const last = this.chunks.length - 1;
    const first = Math.min(last, Math.max(0, Math.floor((fromSec * this.info.sampleRate) / this.chunkLength)));
    return [first, Math.min(last, Math.max(first, Math.ceil((toSec * this.info.sampleRate) / this.chunkLength) - 1))];
  }

  /** Whether [fromSec, toSec] of the song is in. */
  has(fromSec: number, toSec: number): boolean {
    const [first, last] = this.chunkRange(fromSec, toSec);
    for (let k = first; k <= last; k++) if (!this.done[k]) return false;
    return true;
  }

  /** Resolves once [fromSec, toSec] of the song is in: what is missing is fetched, a few chunks a request. */
  ensure(fromSec: number, toSec: number): Promise<void> {
    const [first, last] = this.chunkRange(fromSec, toSec);
    for (let k = first; k <= last; k++) {
      if (this.chunks[k]) continue;
      let end = k;
      while (end + 1 <= last && !this.chunks[end + 1] && end + 1 - k < RUN_CHUNKS) end++;
      const run = this.fill(k, end);
      for (let j = k; j <= end; j++) this.chunks[j] = run;
      run.catch(() => {
        for (let j = k; j <= end; j++) if (!this.done[j]) this.chunks[j] = null;
      });
      k = end;
    }
    return Promise.all(this.chunks.slice(first, last + 1)).then(() => undefined);
  }

  private async fill(first: number, last: number): Promise<void> {
    if (this.stopped) throw new Error('song let go');
    const from = first * this.chunkLength;
    const to = Math.min(this.info.totalSamples, (last + 1) * this.chunkLength);
    const window = await this.file.window(from, to);
    const decoded = await this.ctx.decodeAudioData(window.file.buffer as ArrayBuffer);
    if (this.stopped) return;
    if (decoded.sampleRate !== this.info.sampleRate || decoded.numberOfChannels !== this.info.channels) throw new Error('a window decoded differently');
    const a = Math.max(from, window.startSample);
    const b = Math.min(to, window.startSample + decoded.length);
    for (let c = 0; c < this.info.channels; c++) this.buffer.copyToChannel(decoded.getChannelData(c).subarray(a - window.startSample, b - window.startSample), c, a);
    for (let k = first; k <= last; k++) this.done[k] = true;
    this.onFill(this.buffer, a, b);
  }

  /** Fill the rest behind what was asked for, from `fromSec` on and then from the start, a request at a time. */
  fillRest(fromSec = 0): Promise<void> {
    this.behind ??= (async () => {
      const start = this.chunkRange(fromSec, fromSec)[0];
      const order = [...this.chunks.keys()].map((k) => (k + start) % this.chunks.length);
      for (const k of order) {
        if (this.stopped) return;
        if (this.done[k]) continue;
        await this.ensure(k * CHUNK_SEC, (k + RUN_CHUNKS) * CHUNK_SEC).catch(() => {});
      }
    })();
    return this.behind;
  }

  /** Let it go: nothing more is fetched for it. */
  stop(): void {
    this.stopped = true;
  }
}
