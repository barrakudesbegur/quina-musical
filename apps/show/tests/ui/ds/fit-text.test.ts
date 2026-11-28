// A sponsor's name plate, its text as large as the plate allows (packages/ui/components/fit-text.ts): the largest size
// that fits, never under the floor (12 CSS px on the phones), and words never broken (the CSS wraps only at spaces).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { largestFit } from '../../../../../packages/ui/components/fit-text.ts';

test('the largest size that fits, to half a pixel; the floor when nothing fits; the ceiling when it all fits', () => {
  // a word 6 px wide per px of font, in a 70 px plate: fits up to 11.67 px
  const fitsWidth = (size: number) => size * 6 <= 70;
  const got = largestFit(8, 40, fitsWidth);
  assert.ok(got <= 70 / 6 && got > 70 / 6 - 0.5, String(got));
  assert.equal(largestFit(12, 40, fitsWidth), 12, 'never under the floor');
  assert.equal(largestFit(12, 30, () => true), 30);
});

test('no name plate breaks inside a word: they wrap only at spaces', () => {
  for (const file of ['sponsor-sticker.css', 'sticker-wall.css', 'sticker-collage.css']) {
    const css = readFileSync(new URL(`../../../../../packages/ui/components/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(css, /overflow-wrap: anywhere/, file);
  }
});
