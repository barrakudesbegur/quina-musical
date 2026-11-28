// The sponsor sticker wall (packages/ui/components/sticker-wall.ts; D309, D339): every sticker at one zoom (D336), the
// Break's two rows laid like bricks (each top sticker centred on a joint of the row below, none overlapping), shuffled
// per round by a seed, and a loop that repeats with no seam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededOrder, stickerWall, wallRepeats, wallSeed, type Wall, type WallOptions, type WallSticker } from '../../../../../packages/ui/components/sticker-wall.ts';

/** Prepared-sticker sizes as the logo-soup sizing gives them: badges about 455 px, wordmarks wide and short. */
const STICKERS: WallSticker[] = [
  [455, 455], [996, 250], [519, 410], [787, 277], [598, 338], [887, 241], [715, 319], [459, 459], [812, 257], [413, 511],
  [1138, 202], [640, 360], [500, 420], [700, 300], [560, 380], [900, 230], [480, 470], [620, 340], [760, 280], [530, 400],
].map(([width, height], i) => ({ id: `s${i}`, width, height }));

const BREAK: WallOptions = { rows: 2, height: 360, gap: 24, rowGap: 12 };
const STRIP: WallOptions = { rows: 1, height: 170, gap: 28, rowGap: 0 };

const right = (p: { x: number; width: number }) => p.x + p.width;

/** The bottom row's joints in one period, and the seam's (the gap before the next copy's first sticker). */
function joints(wall: Wall, gap: number): number[] {
  const bottom = wall.placed.filter((p) => p.row === 0).sort((a, b) => a.x - b.x);
  return [...bottom.slice(0, -1).map((p) => right(p) + gap / 2), wall.period - gap / 2];
}

/** Every sticker of two periods side by side, per row: what the pan shows across the seam. */
function twoPeriods(wall: Wall, row: 0 | 1) {
  const one = wall.placed.filter((p) => p.row === row).sort((a, b) => a.x - b.x);
  return [...one, ...one.map((p) => ({ ...p, x: p.x + wall.period }))];
}

test('one zoom: every sticker is its natural size × the same factor, the tallest filling its row (D336)', () => {
  for (const o of [BREAK, STRIP]) {
    const wall = stickerWall(STICKERS, o);
    const rowHeight = o.rows === 2 ? (o.height - o.rowGap) / 2 : o.height;
    assert.ok(Math.abs(wall.zoom - rowHeight / Math.max(...STICKERS.map((s) => s.height!))) < 1e-12);
    for (const p of wall.placed) {
      const s = STICKERS[p.index];
      assert.ok(Math.abs(p.width - s.width! * wall.zoom) < 1e-9 && Math.abs(p.height - s.height! * wall.zoom) < 1e-9, p.id);
      assert.ok(p.y >= -1e-9 && p.y + p.height <= o.height + 1e-9, `${p.id} inside the wall's height`);
    }
    assert.deepEqual(wall.placed.map((p) => p.index).sort((a, b) => a - b), STICKERS.map((_, i) => i), 'every sticker once');
  }
});

test('the brick bond: each top sticker centred on a joint of the bottom row, no two stickers overlapping', () => {
  for (let n = 3; n <= STICKERS.length; n++) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const list = seededOrder(STICKERS.slice(0, n), wallSeed(seed));
      const wall = stickerWall(list, BREAK);
      const at = joints(wall, BREAK.gap);
      const tops = wall.placed.filter((p) => p.row === 1);
      for (const t of tops) assert.ok(at.some((j) => Math.abs(t.x + t.width / 2 - j) < 1e-6), `${n}/${seed}: ${t.id} is on no joint`);
      for (const row of [0, 1] as const) {
        const shown = twoPeriods(wall, row);
        for (let k = 1; k < shown.length; k++) assert.ok(shown[k].x >= right(shown[k - 1]) + BREAK.gap - 1e-6, `${n}/${seed}: row ${row} overlaps at ${k}`);
      }
      // the rows don't overlap each other either
      const bottomTop = Math.min(...wall.placed.filter((p) => p.row === 0).map((p) => p.y));
      for (const t of tops) assert.ok(t.y + t.height <= bottomTop + 1e-6);
    }
  }
});

test('the wall looks full: the bottom row closed, the top holding over half its width, the rows about as many', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const wall = stickerWall(seededOrder(STICKERS, wallSeed(seed)), BREAK);
    const cover = (row: 0 | 1) => wall.placed.filter((p) => p.row === row).reduce((s, p) => s + p.width, 0) / wall.period;
    assert.ok(cover(0) > 0.85, `bottom ${cover(0).toFixed(2)}`);
    assert.ok(cover(1) > 0.5, `seed ${seed}: top ${cover(1).toFixed(2)}`);
    const counts = [0, 1].map((r) => wall.placed.filter((p) => p.row === r).length);
    assert.ok(Math.abs(counts[0] - counts[1]) <= Math.ceil(STICKERS.length / 4), `${counts}`);
  }
});

test('the seamless loop: the pattern repeats every period, with the same gaps across the seam as inside', () => {
  for (const seed of [1, 2, 3]) {
    const wall = stickerWall(seededOrder(STICKERS, wallSeed(seed)), BREAK);
    const bottom = twoPeriods(wall, 0);
    // the bottom row: the gap is exactly `gap` everywhere, the seam included
    for (let k = 1; k < bottom.length; k++) assert.ok(Math.abs(bottom[k].x - right(bottom[k - 1]) - BREAK.gap) < 1e-6, `bottom gap at ${k}`);
    const first = wall.placed.filter((p) => p.row === 0).sort((a, b) => a.x - b.x)[0];
    assert.equal(first.x, 0);
  }
  // a short wall repeats until one loop covers the strip
  assert.equal(wallRepeats(1000, 1440), 2);
  assert.equal(wallRepeats(3000, 1440), 1);
  assert.equal(wallRepeats(0, 1440), 1);
});

test('the order is shuffled for every round: the same round, the same order; another round, another one (D339)', () => {
  const ids = (round: number) => seededOrder(STICKERS, wallSeed(round)).map((s) => s.id);
  assert.deepEqual(ids(4), ids(4));
  assert.notDeepEqual(ids(4), ids(5));
  assert.deepEqual([...ids(4)].sort(), STICKERS.map((s) => s.id).sort(), 'the same stickers');
  const rounds = new Set(Array.from({ length: 10 }, (_, r) => ids(r + 1).join()));
  assert.equal(rounds.size, 10);
  assert.deepEqual(stickerWall(seededOrder(STICKERS, wallSeed(4)), BREAK), stickerWall(seededOrder(STICKERS, wallSeed(4)), BREAK), 'and the same wall');
});

test('one row is a plain strip; a sponsor without a logo gets the average sticker area; nothing to show, no wall', () => {
  const strip = stickerWall(STICKERS, STRIP);
  assert.ok(strip.placed.every((p) => p.row === 0));
  const named = stickerWall([{ id: 'a', width: 455, height: 455 }, { id: 'b', width: 800, height: 260 }, { id: 'name', aspect: 1.6 }], STRIP);
  const name = named.placed.find((p) => p.id === 'name')!;
  assert.ok(Math.abs((name.width * name.height) / named.zoom ** 2 - Math.sqrt(455 * 455 * 800 * 260)) < 1e-3);
  assert.deepEqual(stickerWall([], BREAK), { placed: [], period: 0, zoom: 0 });
  // two stickers can't make a wall's second row: one row, at the two-row zoom
  assert.ok(stickerWall(STICKERS.slice(0, 2), BREAK).placed.every((p) => p.row === 0));
});
