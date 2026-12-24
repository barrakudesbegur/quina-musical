// The covers' sheet (scripts/cover-sheet.ts): the bitmaps sips writes read and written whole, and each cover's middle
// square averaged into its place, row by row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSheet, readBmp, writeBmp, type Bitmap } from '../../scripts/cover-sheet.ts';

const paint = (width: number, height: number, at: (x: number, y: number) => readonly [number, number, number]): Bitmap => {
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgb.set(at(x, y), (y * width + x) * 3);
  return { width, height, rgb };
};
const pixel = ({ width, rgb }: Bitmap, x: number, y: number) => [...rgb.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)];

test('a bitmap written reads back the same, its rows padded; top row first (a negative height) too', () => {
  const image = paint(5, 3, (x, y) => [x * 10, y * 20, 200]);
  const file = writeBmp(image);
  assert.deepEqual(readBmp(file), image);
  // sips' own: a negative height, the top row first.
  const flipped = file.slice();
  new DataView(flipped.buffer).setInt32(22, -3, true);
  assert.deepEqual(pixel(readBmp(flipped), 1, 0), pixel(image, 1, 2));
  assert.throws(() => readBmp(new Uint8Array(60)));
});

test("each cover's middle square is averaged into its place, in rows", () => {
  const red = paint(8, 8, () => [255, 0, 0]);
  // A wide one: green in the middle square, blue at the sides it leaves out.
  const wide = paint(12, 8, (x) => (x >= 2 && x < 10 ? [0, 255, 0] : [0, 0, 255]));
  const halves = paint(8, 8, (x) => (x % 2 ? [100, 100, 100] : [200, 200, 200]));
  const sheet = drawSheet([red, wide, halves], { px: 4, cols: 2 });
  assert.deepEqual([sheet.width, sheet.height], [8, 8]);
  for (const x of [0, 3]) assert.deepEqual(pixel(sheet, x, 0), [255, 0, 0]);
  for (const x of [4, 7]) assert.deepEqual(pixel(sheet, x, 3), [0, 255, 0]);
  assert.deepEqual(pixel(sheet, 0, 4), [150, 150, 150], 'averaged');
  assert.deepEqual(pixel(sheet, 7, 7), [0, 0, 0], 'no cover: black');
});
