// The stickers' upload (logos.ts, D328): every file shrunk by ONE common factor, the largest at which all fit the
// cloud's limit, so their relative sizes stay; each with its JPEG XL. Synthetic images only (no real logos, D307).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { commonFactor, logoFiles, MAX_LOGO_BYTES, scaledSize, uploadLogos } from './logos.ts';

/** A PNG of random RGBA noise (incompressible, so its bytes grow with its area): w × h × 4 bytes, about. */
function noisePng(width: number, height: number, seed: number): Buffer {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width * 4; x++) raw[y * (width * 4 + 1) + 1 + x] = random();
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body) >>> 0, 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const pixels = (file: string) => {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  return [Number(/pixelWidth:\s*(\d+)/.exec(out)?.[1]), Number(/pixelHeight:\s*(\d+)/.exec(out)?.[1])];
};

test('commonFactor: 1 when everything fits; else the largest factor that fits, to within 0.005; null when nothing does', () => {
  assert.equal(commonFactor(() => true), 1);
  // A file of 400 "KB" at factor 1 whose bytes go with its area: it fits under 300 at f ≤ √(300/400) ≈ 0.866.
  const tried: number[] = [];
  const f = commonFactor((factor) => {
    tried.push(factor);
    return 400 * factor * factor <= 300;
  });
  assert.ok(f !== null && f <= Math.sqrt(300 / 400) && f > Math.sqrt(300 / 400) - 0.005, String(f));
  assert.ok(tried.includes(f), 'the factor returned is one that was tested');
  assert.equal(commonFactor(() => false), null);
  // --factor caps it: the cap when everything fits there, else the largest under it that fits
  assert.equal(commonFactor(() => true, 0.6), 0.6);
  const capped = commonFactor((factor) => factor <= 0.45, 0.6)!;
  assert.ok(capped <= 0.45 && capped > 0.45 - 0.006, String(capped));
});

test('scaledSize: each side rounded, never under 1 px', () => {
  assert.deepEqual(scaledSize(996, 250, 0.5), { width: 498, height: 125 });
  assert.deepEqual(scaledSize(455, 3, 0.1), { width: 46, height: 1 });
});

test("logoFiles: the list's names are relative to its own folder unless --dir says, and sponsors without one are named", () => {
  const list = { sponsors: [{ id: 'a', logoFile: 'sticker/a.png' }, { id: 'b', logoFile: 'sticker/b.png' }, { id: 'x', logoFile: 7 }] };
  const sponsors = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const own = logoFiles(sponsors, list, '/tmp/logos-2026/upload.json');
  assert.deepEqual([...own.files], [['a', '/tmp/logos-2026/sticker/a.png'], ['b', '/tmp/logos-2026/sticker/b.png']]);
  assert.deepEqual(own.without, ['c']);
  assert.equal(logoFiles(sponsors, list, '/tmp/logos-2026/upload.json', '/elsewhere').files.get('a'), '/elsewhere/sticker/a.png');
  assert.deepEqual(logoFiles(sponsors, null, '/tmp/u.json').without, ['a', 'b', 'c']);
});

test('uploadLogos: every sticker shrunk by one common factor when one is over the limit, keeping their relative sizes', { skip: process.platform !== 'darwin' && 'sips is macOS only' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-edition-stickers-'));
  try {
    // Over the limit alone (about 360 KB), and two small ones that would fit as they are.
    const sizes: Record<string, [number, number]> = { big: [300, 300], wide: [240, 60], round: [120, 120] };
    const files = new Map<string, string>();
    for (const [id, [w, h]] of Object.entries(sizes)) {
      const file = path.join(dir, `${id}.png`);
      fs.writeFileSync(file, noisePng(w, h, w * 7 + h));
      files.set(id, file);
    }
    assert.ok(fs.statSync(files.get('big')!).size > MAX_LOGO_BYTES);
    const posts: { name: string; bytes: Uint8Array }[] = [];
    const jxls: string[] = [];
    const post = async (bytes: Uint8Array, _type: string, name: string) => {
      posts.push({ name, bytes });
      return `/media/${'0'.repeat(31)}${posts.length}.png`;
    };
    const dry = await uploadLogos(files, { yes: false, post, putJxl: async (key) => void jxls.push(key), log: () => {} });
    assert.equal(posts.length, 0, 'a dry run sends nothing');
    const factor = dry[0]!.factor;
    assert.ok(factor < 1 && factor > 0.75, String(factor));
    for (const r of dry) {
      assert.equal(r.problem, null);
      assert.equal(r.factor, factor, 'one factor for all');
      assert.deepEqual([r.width, r.height], [Math.round(sizes[r.sponsorId]![0] * factor), Math.round(sizes[r.sponsorId]![1] * factor)]);
      assert.ok(r.bytes <= MAX_LOGO_BYTES);
    }
    const real = await uploadLogos(files, { yes: true, post, putJxl: async (key) => void jxls.push(key), log: () => {} });
    assert.deepEqual(posts.map((p) => p.name), ['big', 'wide', 'round']);
    // What went up is the shrunk file: its own pixel size.
    const sent = path.join(dir, 'sent.png');
    fs.writeFileSync(sent, posts[1]!.bytes);
    assert.deepEqual(pixels(sent), [real[1]!.width, real[1]!.height]);
    // Each one's JPEG XL went to its key, where there is one.
    assert.equal(jxls.length, real.filter((r) => r.jxlBytes !== null).length);
    for (const r of real) if (r.jxlBytes !== null) assert.ok(r.jxlBytes <= MAX_LOGO_BYTES);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('uploadLogos: a set that already fits goes up byte for byte, at factor 1', { skip: process.platform !== 'darwin' && 'sips is macOS only' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-edition-stickers-'));
  try {
    const file = path.join(dir, 'small.png');
    const png = noisePng(80, 40, 3);
    fs.writeFileSync(file, png);
    const posts: Uint8Array[] = [];
    const [r] = await uploadLogos(new Map([['small', file]]), { yes: true, post: async (bytes) => (posts.push(bytes), '/media/0123456789abcdef0123456789abcdef.png'), log: () => {} });
    assert.equal(r!.factor, 1);
    assert.deepEqual([r!.width, r!.height], [80, 40]);
    assert.deepEqual(Buffer.from(posts[0]!), png);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('uploadLogos --factor: every sticker at the cap when they all fit there, one factor for all', { skip: process.platform !== 'darwin' && 'sips is macOS only' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-edition-stickers-'));
  try {
    const sizes: Record<string, [number, number]> = { round: [200, 200], wide: [300, 75] };
    const files = new Map<string, string>();
    for (const [id, [w, h]] of Object.entries(sizes)) {
      const file = path.join(dir, `${id}.png`);
      fs.writeFileSync(file, noisePng(w, h, w + h));
      files.set(id, file);
    }
    const lines: string[] = [];
    const out = await uploadLogos(files, { yes: false, post: async () => '', maxFactor: 0.6, log: (l) => lines.push(l) });
    for (const r of out) {
      assert.equal(r.factor, 0.6);
      assert.deepEqual([r.width, r.height], [Math.round(sizes[r.sponsorId]![0] * 0.6), Math.round(sizes[r.sponsorId]![1] * 0.6)]);
    }
    assert.ok(lines.some((l) => /common factor 0\.600 .*capped by --factor 0\.6/.test(l)), lines.join('\n'));
    await assert.rejects(uploadLogos(files, { yes: false, post: async () => '', maxFactor: 1.5, log: () => {} }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
