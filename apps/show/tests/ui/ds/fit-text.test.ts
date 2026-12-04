// A sponsor's name plate, its text as large as the plate allows (packages/ui/components/fit-text.ts): the largest size
// that fits, never under the floor (12 CSS px on the phones), and words never broken (the CSS wraps only at spaces).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { largestFits } from '../../../../../packages/ui/components/fit-text.ts';

test('the largest size that fits, to half a pixel; the floor when nothing fits; the ceiling when it all fits', () => {
  // a word 6 px wide per px of font, in a 70 px plate: fits up to 11.67 px
  const fitsWidth = (size: number) => size * 6 <= 70;
  const one = (min: number, max: number, fits: (size: number) => boolean) => largestFits([{ min, max }], ([s]) => [s != null && fits(s)])[0];
  const got = one(8, 40, fitsWidth);
  assert.ok(got <= 70 / 6 && got > 70 / 6 - 0.5, String(got));
  assert.equal(one(12, 40, fitsWidth), 12, 'never under the floor');
  assert.equal(one(12, 30, () => true), 30);
  assert.equal(one(12, 10, () => false), 12, 'a plate too small to try: the floor');
});

test('every plate is fitted together: one ask a try for all of them, each to its own size', () => {
  // three plates whose words are 6, 3 and 1 px wide per px of font, in 70 px; the last fits at its ceiling
  const per = [6, 3, 1];
  let asks = 0;
  const sizes = largestFits(per.map(() => ({ min: 8, max: 40 })), (tries) => {
    asks++;
    return tries.map((s, i) => s != null && s * per[i] <= 70);
  });
  assert.ok(sizes[0] <= 70 / 6 && sizes[0] > 70 / 6 - 0.5, String(sizes[0]));
  assert.ok(sizes[1] <= 70 / 3 && sizes[1] > 70 / 3 - 0.5, String(sizes[1]));
  assert.equal(sizes[2], 40);
  assert.ok(asks <= 8, `the ceiling and a bisection of 32 px to half a pixel, for all three at once (${asks} asks)`);
});

test('no name plate breaks inside a word: they wrap only at spaces', () => {
  for (const file of ['sponsor-sticker.css', 'sticker-wall.css', 'sticker-collage.css']) {
    const css = readFileSync(new URL(`../../../../../packages/ui/components/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(css, /overflow-wrap: anywhere/, file);
  }
});
