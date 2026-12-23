// A song's FLAC read a window at a time over HTTP Range requests, so a page can play a song's hook without waiting for
// the whole file (the user, 18 Dec 2026: "picking songs in hooks or transitions should be quick. maybe streaming is a
// nice thing to look at instead of waiting for the entire file"). A whole song is about 30 MB and decodes in 2–4 s;
// 20 s round a hook is about 3 MB and decodes in tens of milliseconds.
//
// FLAC frames stand alone: each starts with a sync code, says which frame (or sample) it is, and decodes without the
// ones before it. A window is the file's STREAMINFO followed by the frames that cover it, given to the browser's own
// decoder (decodeAudioData) as a small FLAC file; at the file's own sample rate it decodes to exactly the samples the
// whole file has there (lossless, nothing resampled), so windows join without a seam. The files carry no seek table:
// a sample's byte is found by interpolation, probing a little of the file and reading the frame numbers there.

/** What the file's STREAMINFO says, and where its frames start. */
export interface FlacInfo {
  sampleRate: number;
  channels: number;
  totalSamples: number;
  minBlock: number;
  maxBlock: number;
  /** The STREAMINFO block's 34 bytes. */
  streamInfo: Uint8Array;
  /** The first frame's byte, after the metadata. */
  audioStart: number;
  /** The file's size in bytes. */
  size: number;
}

/** A frame found in the file: its first byte and its first sample. */
export interface FramePoint {
  byte: number;
  sample: number;
}

/** The metadata of a FLAC file from its first bytes; null when `bytes` ends before the last metadata block does. */
export function parseHeader(bytes: Uint8Array): Omit<FlacInfo, 'size'> | null {
  if (bytes.length < 42 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'fLaC') throw new Error('not a FLAC file');
  let at = 4;
  let streamInfo: Uint8Array | null = null;
  for (let last = false; !last;) {
    if (at + 4 > bytes.length) return null;
    last = (bytes[at] & 0x80) !== 0;
    const type = bytes[at] & 0x7f;
    const length = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    if (type === 0) streamInfo = bytes.slice(at + 4, at + 4 + length);
    at += 4 + length;
  }
  if (!streamInfo || streamInfo.length < 34) throw new Error('FLAC without STREAMINFO');
  const s = streamInfo;
  return {
    minBlock: (s[0] << 8) | s[1],
    maxBlock: (s[2] << 8) | s[3],
    sampleRate: (s[10] << 12) | (s[11] << 4) | (s[12] >> 4),
    channels: ((s[12] >> 1) & 7) + 1,
    totalSamples: (s[13] & 0x0f) * 2 ** 32 + ((s[14] << 24) >>> 0) + (s[15] << 16) + (s[16] << 8) + s[17],
    streamInfo,
    audioStart: at,
  };
}

/** CRC-8 (polynomial 0x07) of a frame header. */
function crc8(bytes: Uint8Array, from: number, to: number): number {
  let c = 0;
  for (let i = from; i < to; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
}

/** The first sample of the frame whose header starts at `i`, or null when no valid header starts there. */
export function frameSampleAt(b: Uint8Array, i: number, info: Pick<FlacInfo, 'minBlock' | 'maxBlock' | 'totalSamples'>): number | null {
  if (i + 16 > b.length || b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8) return null;
  const variable = (b[i + 1] & 1) === 1;
  const blockCode = b[i + 2] >> 4;
  const rateCode = b[i + 2] & 0x0f;
  const channels = b[i + 3] >> 4;
  const sampleSize = (b[i + 3] >> 1) & 7;
  if (blockCode === 0 || rateCode === 15 || channels > 10 || sampleSize === 3 || (b[i + 3] & 1) !== 0) return null;
  let j = i + 4;
  const first = b[j++];
  let n: number;
  let extra: number;
  if (first < 0x80) [n, extra] = [first, 0];
  else if (first >= 0xc0 && first < 0xe0) [n, extra] = [first & 0x1f, 1];
  else if (first >= 0xe0 && first < 0xf0) [n, extra] = [first & 0x0f, 2];
  else if (first >= 0xf0 && first < 0xf8) [n, extra] = [first & 0x07, 3];
  else if (first >= 0xf8 && first < 0xfc) [n, extra] = [first & 0x03, 4];
  else if (first >= 0xfc && first < 0xfe) [n, extra] = [first & 0x01, 5];
  else if (first === 0xfe) [n, extra] = [0, 6];
  else return null;
  for (let k = 0; k < extra; k++) {
    const y = b[j++];
    if ((y & 0xc0) !== 0x80) return null;
    n = n * 64 + (y & 0x3f);
  }
  if (blockCode === 6) j += 1;
  else if (blockCode === 7) j += 2;
  if (rateCode === 12) j += 1;
  else if (rateCode === 13 || rateCode === 14) j += 2;
  if (j >= b.length || crc8(b, i, j) !== b[j]) return null;
  const sample = variable ? n : n * info.minBlock;
  return sample < info.totalSamples ? sample : null;
}

/**
 * The frames whose headers lie in `b` (the file's bytes from `offset`). A header can happen by chance in the audio
 * (one in 256 pass the CRC): a frame counts only when the frame after it, or before it, is found too.
 */
export function framesIn(b: Uint8Array, offset: number, info: Pick<FlacInfo, 'minBlock' | 'maxBlock' | 'totalSamples'>): FramePoint[] {
  const found: FramePoint[] = [];
  for (let i = 0; i + 16 <= b.length; i++) {
    if (b[i] !== 0xff) continue;
    const sample = frameSampleAt(b, i, info);
    if (sample != null) found.push({ byte: offset + i, sample });
  }
  const block = info.minBlock === info.maxBlock ? info.minBlock : 0;
  if (block) {
    const samples = new Set(found.map((f) => f.sample));
    return found.filter((f) => samples.has(f.sample + block) || samples.has(f.sample - block));
  }
  // Variable block sizes: a frame counts when the next one found starts later in the song too.
  return found.filter((f, k) => (found[k + 1]?.sample ?? -1) > f.sample || (found[k - 1]?.sample ?? Infinity) < f.sample);
}

/** A small FLAC file of these frames: the STREAMINFO (its length and checksum left unknown) and the frames. */
export function windowFile(info: Pick<FlacInfo, 'streamInfo'>, frames: Uint8Array): Uint8Array {
  const s = info.streamInfo.slice(0, 34);
  s[13] &= 0xf0; // total samples: unknown
  s.fill(0, 14, 18);
  s.fill(0, 18, 34); // MD5: none
  const out = new Uint8Array(8 + 34 + frames.length);
  out.set([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34], 0); // "fLaC", the last metadata block: STREAMINFO, 34 bytes
  out.set(s, 8);
  out.set(frames, 42);
  return out;
}

/** Bytes [from, to] of a file (both included, `to` clamped to its end), and the file's whole size. */
export type RangeFetch = (url: string, from: number, to: number) => Promise<{ bytes: Uint8Array; size: number }>;

/** By an HTTP Range request (the relay serves them). */
export const fetchRange: RangeFetch = async (url, from, to) => {
  const response = await fetch(url, { headers: { range: `bytes=${from}-${to}` } });
  if (response.status !== 206) throw new Error(`${url}: no Range requests (HTTP ${response.status})`);
  const size = Number(response.headers.get('content-range')?.split('/')[1]);
  if (!Number.isFinite(size)) throw new Error(`${url}: no size`);
  return { bytes: new Uint8Array(await response.arrayBuffer()), size };
};

const HEAD_BYTES = 16 * 1024;
const PROBE_BYTES = 48 * 1024;

/** One FLAC file over Range requests: where its samples are, and the encoded frames over any span of them. */
export class FlacFile {
  private infoPromise: Promise<FlacInfo> | null = null;
  /** Frames found so far, by sample: each probe teaches where the next guess should land. */
  private points: FramePoint[] = [];

  readonly url: string;
  private readonly range: RangeFetch;

  constructor(url: string, range: RangeFetch = fetchRange) {
    this.url = url;
    this.range = range;
  }

  info(): Promise<FlacInfo> {
    this.infoPromise ??= this.readInfo();
    return this.infoPromise;
  }

  private async readInfo(): Promise<FlacInfo> {
    let { bytes, size } = await this.range(this.url, 0, HEAD_BYTES - 1);
    let head = parseHeader(bytes);
    for (let more = HEAD_BYTES * 4; !head && bytes.length < size; more *= 4) {
      ({ bytes } = await this.range(this.url, 0, Math.min(size, more) - 1));
      head = parseHeader(bytes);
    }
    if (!head) throw new Error(`${this.url}: no audio`);
    this.points = [{ byte: head.audioStart, sample: 0 }];
    return { ...head, size };
  }

  private async bytes(from: number, to: number): Promise<Uint8Array> {
    return (await this.range(this.url, from, to)).bytes;
  }

  private learn(found: readonly FramePoint[]): void {
    if (!found.length) return;
    const all = [...this.points, ...found].sort((x, y) => x.sample - y.sample);
    this.points = all.filter((p, k) => k === 0 || p.sample !== all[k - 1].sample);
  }

  /** The frame that holds `sample`: the last one starting at or before it. */
  async frameAt(sample: number): Promise<FramePoint> {
    const info = await this.info();
    const block = info.minBlock === info.maxBlock ? info.minBlock : 0;
    const lastAtOrBefore = () => this.points.filter((p) => p.sample <= sample).at(-1) ?? this.points[0];
    for (let tries = 0; tries < 32; tries++) {
      const below = lastAtOrBefore();
      const next = this.points.find((p) => p.sample > below.sample);
      // The frame right after `below` is known: `below` holds the sample. The last frame holds the rest.
      if (next && block && next.sample - below.sample === block) return below;
      if (!next && below.sample + info.maxBlock >= info.totalSamples) return below;
      const aboveByte = next?.byte ?? info.size;
      if (aboveByte - below.byte <= PROBE_BYTES * 2) {
        // Near enough: read all of it, every frame in between.
        const bytes = await this.bytes(below.byte, Math.min(info.size, aboveByte + 16) - 1);
        this.learn(framesIn(bytes, below.byte, info));
        return lastAtOrBefore();
      }
      // Interpolate between what is known, a little early so the probe likely holds the frame.
      const aboveSample = next?.sample ?? info.totalSamples;
      const share = (sample - below.sample) / (aboveSample - below.sample);
      const guess = Math.round(below.byte + share * (aboveByte - below.byte) - PROBE_BYTES / 4);
      const from = Math.min(Math.max(below.byte + 1, guess), aboveByte - PROBE_BYTES);
      const bytes = await this.bytes(from, Math.min(info.size, from + PROBE_BYTES) - 1);
      this.learn(framesIn(bytes, from, info));
    }
    throw new Error(`${this.url}: sample ${sample} not found`);
  }

  /** The byte where the frames after `sample` start (the end of the frame that holds it); the file's end after the last. */
  private async endOf(sample: number): Promise<FramePoint> {
    const info = await this.info();
    if (sample >= info.totalSamples) return { byte: info.size, sample: info.totalSamples };
    const frame = await this.frameAt(sample);
    return this.points.find((p) => p.sample > frame.sample) ?? { byte: info.size, sample: info.totalSamples };
  }

  /** The encoded frames covering samples [from, to): a small FLAC file, and the sample it starts at. */
  async window(from: number, to: number): Promise<{ startSample: number; endSample: number; file: Uint8Array }> {
    const info = await this.info();
    const start = await this.frameAt(Math.max(0, Math.min(from, info.totalSamples - 1)));
    const end = await this.endOf(Math.max(start.sample, Math.min(to, info.totalSamples)) - 1);
    const frames = await this.bytes(start.byte, end.byte - 1);
    return { startSample: start.sample, endSample: end.sample, file: windowFile(info, frames) };
  }
}

/**
 * The part of a FLAC file over samples [first, last), decoded from its frames over them alone, with the sample its buffer
 * starts at; null when the file isn't at the context's rate (decoding would resample it, so its samples wouldn't line up).
 */
export async function decodeWindow(ctx: Pick<BaseAudioContext, 'decodeAudioData'>, url: string, first: number, last: number, rate = 48000): Promise<{ buffer: AudioBuffer; startSample: number } | null> {
  const file = new FlacFile(url);
  if ((await file.info()).sampleRate !== rate) return null;
  const { file: bytes, startSample } = await file.window(Math.max(0, first), last);
  return { buffer: await ctx.decodeAudioData(bytes.buffer as ArrayBuffer), startSample };
}
