// The sponsor stickers' common scale on the TypeScript side (packages/ui/components/sticker-sizing.ts; D328, D336): the
// same formula and numbers as tools/logos/prepare.py (both read sticker-sizing.json; both are checked against
// tools/logos/sizing-samples.json), and Admin's later stickers made the way the edition's were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { RgbaPixels } from '../../../../../packages/ui/components/die-cut.ts';
import { isSticker, makeSticker, medianScale, planScale, STICKER_SIZING, stickerBox, stickerScale, targetWidth, type Resize } from '../../../../../packages/ui/components/sticker-sizing.ts';
import { PHONE_STICKERS, phoneStickerSize } from '../../../../../packages/ui/components/sticker-zoom.ts';

const ROOT = path.resolve(import.meta.dirname, '../../../../..');

/** Area-averaging resample (supersampled 4 × 4 per output pixel, premultiplied): enough for test shapes. */
const resize: Resize = (p, width, height) => {
  const out = new Uint8ClampedArray(width * height * 4);
  const n = 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const sx = Math.min(p.width - 1, Math.floor(((x + (i + 0.5) / n) * p.width) / width));
          const sy = Math.min(p.height - 1, Math.floor(((y + (j + 0.5) / n) * p.height) / height));
          const k = (sy * p.width + sx) * 4;
          const al = p.data[k + 3];
          r += p.data[k] * al;
          g += p.data[k + 1] * al;
          b += p.data[k + 2] * al;
          a += al;
        }
      }
      const o = (y * width + x) * 4;
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / (n * n);
    }
  }
  return { width, height, data: out };
};

function logo(width: number, height: number, paint: (x: number, y: number) => boolean, rgb: [number, number, number] = [200, 30, 60]): RgbaPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (paint(x, y)) data.set([...rgb, 255], (y * width + x) * 4);
  return { width, height, data };
}

const DISC = logo(120, 120, (x, y) => Math.hypot(x - 59.5, y - 59.5) < 58);
const WORDMARK = logo(600, 100, (x, y) => y > 15 && y < 85 && x % 60 < 46);

test('the formula agrees with prepare.py on the shared sample boxes (tools/logos/sizing-samples.json)', () => {
  const { samples } = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/logos/sizing-samples.json'), 'utf8')) as {
    samples: { width: number; height: number; density: number; targetWidth: number }[];
  };
  assert.ok(samples.length >= 5);
  for (const s of samples) assert.ok(Math.abs(targetWidth(s.width, s.height, s.density) - s.targetWidth) < 1e-3, `${s.width}×${s.height} @ ${s.density}`);
});

test('the numbers are the shared file prepare.py reads', () => {
  const shared = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/ui/components/sticker-sizing.json'), 'utf8')) as Record<string, unknown>;
  assert.equal(STICKER_SIZING.rim, shared.rim);
  assert.equal(STICKER_SIZING.base, shared.base);
  assert.deepEqual([...STICKER_SIZING.densityClamp], shared.densityClamp);
});

test("stickerBox measures the visible box and its density, as prepare.py's sticker_box", () => {
  // A 20 × 10 box at (4, 5): its right half solid, its left half only its first column.
  const p = logo(30, 20, (x, y) => y >= 5 && y < 15 && ((x >= 14 && x < 24) || x === 4));
  const box = stickerBox(p);
  assert.deepEqual({ x: box?.x, y: box?.y, width: box?.width, height: box?.height }, { x: 4, y: 5, width: 20, height: 10 });
  assert.ok(Math.abs((box?.density ?? 0) - 110 / 200) < 1e-9);
  assert.equal(stickerBox(logo(5, 5, () => false)), null);
});

test('a logo made into a sticker in Admin gets the width the formula wants for its box, and the 20 px rim', () => {
  for (const source of [DISC, WORDMARK]) {
    const made = makeSticker(source, resize);
    assert.ok(made);
    const box = stickerBox(made.pixels)!;
    const want = targetWidth(box.width, box.height, box.density);
    assert.ok(Math.abs(box.width / want - 1) < 0.02, `${box.width} vs ${want.toFixed(1)}`);
    // The rim: from the sticker's edge to the first logo pixel, along the middle row, about `rim` px.
    const row = Math.round(box.y + box.height / 2);
    let firstInk = -1;
    for (let x = 0; x < made.pixels.width && firstInk < 0; x++) {
      const i = (row * made.pixels.width + x) * 4;
      if (made.pixels.data[i + 3] > 200 && made.pixels.data[i + 1] < 120) firstInk = x;
    }
    assert.ok(Math.abs(firstInk - box.x - STICKER_SIZING.rim) <= 3, `rim ${firstInk - box.x}`);
    assert.ok(made.hull.length >= 3);
  }
});

test('the plan scale is 1 for stickers at the prepared scale, and the common factor of stickers shrunk by one', () => {
  const stickers = [DISC, WORDMARK].map((l) => makeSticker(l, resize)!.pixels);
  assert.ok(Math.abs(planScale(stickers) - 1) < 0.02);
  const shrunk = stickers.map((s) => resize(s, Math.round(s.width * 0.6), Math.round(s.height * 0.6)));
  assert.ok(Math.abs(planScale(shrunk) - 0.6) < 0.03, String(planScale(shrunk)));
  assert.equal(planScale([]), 1);
  // A new sticker at that scale matches them: its width ÷ the formula's is the plan's.
  const matched = makeSticker(DISC, resize, { scale: planScale(shrunk) })!;
  assert.ok(Math.abs(planScale([matched.pixels]) - planScale(shrunk)) < 0.03);
});

test('each file says its own scale; the phone draws files uploaded at factor 1 and at 0.6 the same size', () => {
  const prepared = [DISC, WORDMARK].map((l) => makeSticker(l, resize)!.pixels);
  const shrunk = prepared.map((s) => resize(s, Math.round(s.width * 0.6), Math.round(s.height * 0.6)));
  for (const s of prepared) assert.ok(Math.abs(stickerScale(s)! - 1) < 0.02);
  for (const s of shrunk) assert.ok(Math.abs(stickerScale(s)! - 0.6) < 0.03, String(stickerScale(s)));
  assert.equal(stickerScale(logo(10, 10, () => false)), null);
  assert.equal(medianScale([]), 1);
  assert.equal(medianScale([0.6, 0.62, 0.59]), 0.6);
  // logo-sticker.ts uploadScale is planScale over the files: the phone's sizes match within a pixel
  const at = (files: RgbaPixels[]) => files.map((f) => phoneStickerSize(f, planScale(files), PHONE_STICKERS.flowMaxWidth));
  const [disc1, word1] = at(prepared);
  const [disc06, word06] = at(shrunk);
  assert.ok(Math.abs(disc1.width - 66) < 3, `round ${disc1.width}`);
  for (const [a, b] of [[disc1, disc06], [word1, word06]]) assert.ok(Math.abs(a.width - b.width) < 1.5 && Math.abs(a.height - b.height) < 1.5, `${a.width}×${a.height} vs ${b.width}×${b.height}`);
});

test('a sticker is recognised by its white outline; a transparent logo is not one', () => {
  assert.equal(isSticker(makeSticker(WORDMARK, resize)!.pixels), true);
  assert.equal(isSticker(WORDMARK), false);
  assert.equal(isSticker(logo(10, 10, () => false)), false);
  // a logo on a white box (a JPEG): its outline is white, but it doesn't stand on transparency
  assert.equal(isSticker(logo(60, 40, () => true, [255, 255, 255])), false);
});
