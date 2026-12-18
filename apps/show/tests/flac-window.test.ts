// A song's FLAC a window at a time (engine/src/audio/flac-window.ts, streamed-song.ts): the pages play a song's hook
// without waiting for its whole file. A window must hold the very samples the whole file has there, so two windows meet
// without a seam and the engine's timing stays sample-exact; it must read a small part of the file; and a chance
// look-alike of a frame header in the audio must not count as a frame. Decoded by node-web-audio-api, as the show
// process decodes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FlacFile, framesIn, parseHeader, windowFile, type RangeFetch } from '../engine/src/audio/flac-window.ts';
import { CHUNK_SEC, StreamedSong } from '../engine/src/audio/streamed-song.ts';
import { loadRepertoire } from '../relay/repertoire.ts';

const SONG = (() => {
  try {
    const file = path.join(loadRepertoire('2026').cacheDir, '12', 'mix.flac');
    return fs.existsSync(file) ? file : null;
  } catch {
    return null;
  }
})();
const skip = !SONG && 'the 2026 repertoire’s audio is not here (data/cache)';

/** The file's bytes as the relay's Range requests give them, counting what is read. */
function rangeOf(bytes: Uint8Array): RangeFetch & { read: number; calls: number } {
  const fetchRange = Object.assign(async (_url: string, from: number, to: number) => {
    const part = bytes.slice(from, Math.min(to, bytes.length - 1) + 1);
    fetchRange.read += part.length;
    fetchRange.calls++;
    return { bytes: part, size: bytes.length };
  }, { read: 0, calls: 0 });
  return fetchRange;
}

// node-web-audio-api is loaded only by the tests that decode, which need the prepared songs: CI's Linux runner has
// neither (its native library needs libpipewire), and the frame tests below run everywhere.
let ctx: Promise<BaseAudioContext> | null = null;
const audio = (): Promise<BaseAudioContext> =>
  (ctx ??= import('node-web-audio-api').then(({ OfflineAudioContext }) => new OfflineAudioContext(2, 48000, 48000) as unknown as BaseAudioContext));
const decode = async (bytes: Uint8Array): Promise<AudioBuffer> => (await audio()).decodeAudioData(bytes.slice().buffer);
let wholeSong: Promise<AudioBuffer> | null = null;
const whole = (bytes: Uint8Array) => (wholeSong ??= decode(bytes));

function maxDiff(a: AudioBuffer, aFrom: number, b: AudioBuffer, bFrom: number, length: number): number {
  let d = 0;
  for (let c = 0; c < a.numberOfChannels; c++) {
    const x = a.getChannelData(c);
    const y = b.getChannelData(c);
    for (let i = 0; i < length; i++) d = Math.max(d, Math.abs(x[aFrom + i] - y[bFrom + i]));
  }
  return d;
}

test('a window is the whole file’s own samples there, from a small part of the file', { skip }, async () => {
  const bytes = new Uint8Array(fs.readFileSync(SONG ?? ''));
  const range = rangeOf(bytes);
  const file = new FlacFile('/audio/12.flac', range);
  const info = await file.info();
  assert.equal(info.sampleRate, 48000);
  const all = await whole(bytes);
  assert.equal(all.length, info.totalSamples);
  for (const [fromSec, toSec] of [[0, 7], [61.3, 81.3], [info.totalSamples / 48000 - 9, info.totalSamples / 48000]]) {
    range.read = 0;
    const [from, to] = [Math.round(fromSec * 48000), Math.round(toSec * 48000)];
    const w = await file.window(from, to);
    assert.ok(w.startSample <= from && w.endSample >= Math.min(to, info.totalSamples), `${fromSec}–${toSec} s: frames ${w.startSample}–${w.endSample}`);
    assert.ok(range.read < bytes.length * 0.15, `${fromSec}–${toSec} s read ${range.read} of ${bytes.length} bytes`);
    const got = await decode(w.file);
    assert.equal(got.length, w.endSample - w.startSample);
    assert.equal(maxDiff(got, 0, all, w.startSample, got.length), 0, `${fromSec}–${toSec} s: the same samples`);
  }
});

test('a streamed song fills only what is asked for, and its spans meet without a seam', { skip }, async () => {
  const bytes = new Uint8Array(fs.readFileSync(SONG ?? ''));
  const all = await whole(bytes);
  const filled: [number, number][] = [];
  const song = await StreamedSong.open(await audio(), '/audio/12.flac', (_b, from, to) => filled.push([from, to]), rangeOf(bytes));
  assert.equal(song.buffer.length, all.length);
  assert.equal(song.share, 0);
  // Two spans that meet at a chunk's edge, asked for one after the other and together.
  await song.ensure(55, 68);
  await Promise.all([song.ensure(68, 79), song.ensure(70, 75)]);
  assert.ok(song.has(55, 79) && !song.has(0, 5));
  const [a, b] = [50 * 48000, 80 * 48000];
  assert.equal(maxDiff(song.buffer, a, all, a, b - a), 0, 'the same samples, the chunks’ edges included');
  assert.ok(song.buffer.getChannelData(0).subarray(0, 40 * 48000).every((x) => x === 0), 'nothing else is in');
  assert.deepEqual(filled.map(([f, t]) => [f / 48000, t / 48000]), [[0, 0], [50, 70], [70, 80]], `whole chunks of ${CHUNK_SEC} s, each once`);
  await song.fillRest(80);
  assert.equal(song.share, 1);
  assert.equal(maxDiff(song.buffer, 0, all, 0, all.length), 0, 'all of it, at last');
});

test('a frame header that turns up by chance in the audio is not a frame', () => {
  const info = { minBlock: 648, maxBlock: 648, totalSamples: 1e7 };
  const header = (n: number) => {
    // A real header: sync, 16-bit block size and 48 kHz, stereo 16-bit, frame number n (one byte), block size − 1, CRC.
    const h = [0xff, 0xf8, 0x7a, 0x18, n, 0x02, 0x87];
    let c = 0;
    for (const x of h) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
    }
    return [...h, c];
  };
  const noise = (n: number) => Array.from({ length: n }, (_, i) => (i * 37 + 11) % 251);
  const bytes = new Uint8Array([...header(5), ...noise(300), ...header(6), ...noise(300), ...header(42), ...noise(300), ...header(7), ...noise(40)]);
  assert.deepEqual(framesIn(bytes, 1000, info).map((f) => f.sample / 648), [5, 6, 7], 'frame 42 has no neighbour');
});

test('a window file is the STREAMINFO with its length and checksum unknown, then the frames', () => {
  const streamInfo = new Uint8Array(34).map((_, i) => i + 1);
  const out = windowFile({ streamInfo }, new Uint8Array([9, 9, 9]));
  assert.deepEqual([...out.subarray(0, 8)], [0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34]);
  const parsed = parseHeader(new Uint8Array([...out, ...new Uint8Array(16)]));
  assert.equal(parsed?.audioStart, 42);
  assert.equal(parsed?.totalSamples, 0);
  assert.deepEqual([...out.subarray(8 + 18, 8 + 34)], new Array(16).fill(0));
  assert.deepEqual([...out.subarray(42)], [9, 9, 9]);
});
