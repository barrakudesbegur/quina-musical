// The sponsor sticker wall (packages/ui/components/sticker-wall.ts; D309, D339, D342): every sticker at one zoom
// (D336); the Break's two rows laid like bricks, the board's method (gen_b4.py `lap_w`): a top sticker on every joint
// of the row below, centred on it, none overlapping; both rows running edge to edge round a loop whose seam is an
// ordinary joint; an odd count laid twice so no slot is empty; the gap between the rows the gap in a row (28 px);
// shuffled per round by a seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seededOrder, stickerWall, wallPages, wallRepeats, wallSeed, type Wall, type WallOptions, type WallPlacement, type WallSticker } from '../../../../../packages/ui/components/sticker-wall.ts';

/** Prepared-sticker sizes as the logo-soup sizing gives them: badges about 455 px, wordmarks wide and short. */
const SIZES = [
  [455, 455], [996, 250], [519, 410], [787, 277], [598, 338], [887, 241], [715, 319], [459, 459], [812, 257], [413, 511],
  [1138, 202], [640, 360], [500, 420], [700, 300], [560, 380], [900, 230], [480, 470], [620, 340], [760, 280], [530, 400],
];
/** n stickers, the sizes in turn, each a touch different so no two are alike. */
const stickers = (n: number): WallSticker[] =>
  Array.from({ length: n }, (_, i) => {
    const [w, h] = SIZES[i % SIZES.length];
    const k = 1 - 0.02 * Math.floor(i / SIZES.length);
    return { id: `s${i}`, width: w * k, height: h * k };
  });

const BREAK: WallOptions = { rows: 2, height: 360, gap: 28 };
const STRIP: WallOptions = { rows: 1, height: 170, gap: 28 };
const EPS = 1e-6;

const right = (p: { x: number; width: number }) => p.x + p.width;
const row = (wall: Wall, r: 0 | 1) => wall.placed.filter((p) => p.row === r).sort((a, b) => a.x - b.x);

/** A row over three loops side by side: what the pan shows on either side of each wrap. */
function threeLoops(wall: Wall, r: 0 | 1): WallPlacement[] {
  const one = row(wall, r);
  return [-1, 0, 1].flatMap((c) => one.map((p) => ({ ...p, x: p.x + c * wall.period })));
}

/** Every rule of a two-row wall. */
function checkWall(wall: Wall, list: readonly WallSticker[], o: WallOptions, label: string): void {
  const g = o.gap;
  // one zoom; every sponsor at least once
  for (const p of wall.placed) {
    const s = list[p.index];
    assert.ok(Math.abs(p.width - s.width! * wall.zoom) < EPS && Math.abs(p.height - s.height! * wall.zoom) < EPS, `${label}: ${p.id} zoom`);
  }
  assert.deepEqual([...new Set(wall.placed.map((p) => p.index))].sort((a, b) => a - b), list.map((_, i) => i), `${label}: every sponsor shows`);
  const bottom = row(wall, 0);
  const top = row(wall, 1);
  assert.ok(top.length >= 1, `${label}: a top row`);
  // the bottom row edge to edge: the first at 0, every gap at least `gap` (a few widen where no pair fits), the wrap
  // included, none much wider than the board's (about 60 px over)
  assert.equal(bottom[0].x, 0);
  const b3 = threeLoops(wall, 0);
  for (let k = 1; k < b3.length; k++) {
    const gap = b3[k].x - right(b3[k - 1]);
    assert.ok(gap >= g - EPS, `${label}: bottom gap at ${k} is ${gap}`);
  }
  // the top row: one sticker on every joint (half a gap after each brick, the seam's too), none overlapping across the
  // wraps: no empty slot
  assert.equal(top.length, bottom.length, `${label}: a top sticker per joint`);
  const mid = bottom.map((p) => right(p) + g / 2);
  const centres = top.map((t) => t.x + t.width / 2);
  const same = (a: number, b: number) => Math.abs(((a - b) % wall.period + wall.period + EPS) % wall.period) < 2 * EPS;
  for (const j of mid) assert.ok(centres.some((c) => same(c, j)), `${label}: the joint at ${j.toFixed(0)} is empty`);
  const t3 = threeLoops(wall, 1);
  for (let k = 1; k < t3.length; k++) assert.ok(t3[k].x >= right(t3[k - 1]) + g - EPS, `${label}: top overlap at ${k}`);
  // the rows never overlap
  assert.ok(Math.min(...bottom.map((p) => p.y)) >= Math.max(...top.map((p) => p.y + p.height)) + g - EPS, `${label}: the rows overlap`);
}

test('one zoom: every sticker its natural size × the same factor, the tallest filling its row (D336)', () => {
  const list = stickers(20);
  for (const o of [BREAK, STRIP]) {
    const wall = stickerWall(list, o);
    const rowHeight = o.rows === 2 ? (o.height - o.gap) / 2 : o.height;
    assert.ok(Math.abs(wall.zoom - rowHeight / Math.max(...list.map((s) => s.height!))) < 1e-12);
    for (const p of wall.placed) assert.ok(p.y >= -EPS && p.y + p.height <= o.height + EPS, `${p.id} inside the wall's height`);
  }
});

test('the gap between the rows is the gap between stickers in a row: 28 px (D342)', () => {
  const wall = stickerWall([{ id: 'a', width: 400, height: 400 }, { id: 'b', width: 400, height: 400 }, { id: 'c', width: 400, height: 400 }], BREAK);
  const topBottom = Math.max(...row(wall, 1).map((p) => p.y + p.height));
  const bottomTop = Math.min(...row(wall, 0).map((p) => p.y));
  assert.ok(Math.abs(bottomTop - topBottom - 28) < EPS, `${bottomTop - topBottom}`);
});

test('the brick bond round a seamless loop, edge to edge, no empty slot: 1, 2, 3, odd and even, up to 70 sponsors', () => {
  for (const n of [1, 2, 3, 4, 5, 7, 8, 9, 20, 21, 69, 70]) {
    for (const seed of [1, 2, 3]) {
      const ordered = seededOrder(stickers(n), wallSeed(seed));
      checkWall(stickerWall(ordered, BREAK), ordered, BREAK, `${n}/${seed}`);
    }
  }
});

test("the seam is an ordinary joint: the lap's last top sticker half a gap after its last brick, before the next lap's first", () => {
  for (const n of [1, 2, 3, 9, 20, 64, 70]) {
    const wall = stickerWall(seededOrder(stickers(n), wallSeed(n)), BREAK);
    const bottom = row(wall, 0);
    const last = bottom[bottom.length - 1];
    const seam = right(last) + BREAK.gap / 2;
    const top = row(wall, 1);
    assert.ok(top.some((t) => Math.abs(t.x + t.width / 2 - seam) < EPS), `${n}: no top sticker on the seam`);
    // its gaps like any other: the brick gap at least the one gap, the top stickers either side clear of each other (the
    // top gap there follows the bricks under it, as anywhere: a wide first brick leaves a wider one)
    assert.ok(wall.period - right(last) >= BREAK.gap - EPS);
    const inside = top.slice(1).map((p, k) => p.x - right(top[k]));
    const wrap = top[0].x + wall.period - right(top[top.length - 1]);
    if (top.length > 1) assert.ok(wrap >= BREAK.gap - EPS, `${n}: wrap ${wrap.toFixed(1)} vs ${Math.max(...inside).toFixed(1)}`);
  }
});

test('an odd count is laid twice in a row (a two-lap loop); an even one once', () => {
  for (const n of [1, 3, 9, 21]) assert.equal(stickerWall(stickers(n), BREAK).placed.length, 2 * n, `${n}`);
  for (const n of [2, 8, 20, 64]) assert.equal(stickerWall(stickers(n), BREAK).placed.length, n, `${n}`);
});

test('a very wide sticker: still one zoom, the loop closes, nothing overlaps', () => {
  const list = [...stickers(6), { id: 'wide', width: 3200, height: 220 }];
  for (const seed of [1, 2, 3]) {
    const ordered = seededOrder(list, wallSeed(seed));
    checkWall(stickerWall(ordered, BREAK), ordered, BREAK, `wide/${seed}`);
  }
});

test('the wall looks full: the top row holds over half the loop for a real night', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const wall = stickerWall(seededOrder(stickers(70), wallSeed(seed)), BREAK);
    const cover = (r: 0 | 1) => row(wall, r).reduce((s, p) => s + p.width, 0) / wall.period;
    assert.ok(cover(0) > 0.85, `bottom ${cover(0).toFixed(2)}`);
    assert.ok(cover(1) > 0.5, `seed ${seed}: top ${cover(1).toFixed(2)}`);
  }
});

test('the pan: a short wall repeats until one loop covers the strip', () => {
  assert.equal(wallRepeats(1000, 1440), 2);
  assert.equal(wallRepeats(3000, 1440), 1);
  assert.equal(wallRepeats(0, 1440), 1);
});

test('the order is shuffled for every round: the same round, the same order; another round, another one (D339)', () => {
  const list = stickers(20);
  const ids = (round: number) => seededOrder(list, wallSeed(round)).map((s) => s.id);
  assert.deepEqual(ids(4), ids(4));
  assert.notDeepEqual(ids(4), ids(5));
  assert.deepEqual([...ids(4)].sort(), list.map((s) => s.id).sort(), 'the same stickers');
  assert.equal(new Set(Array.from({ length: 10 }, (_, r) => ids(r + 1).join())).size, 10);
  assert.deepEqual(stickerWall(seededOrder(list, wallSeed(4)), BREAK), stickerWall(seededOrder(list, wallSeed(4)), BREAK), 'and the same wall');
});

test('one row is a plain strip; a sponsor without a logo gets the average sticker area; nothing to show, no wall', () => {
  const strip = stickerWall(stickers(20), STRIP);
  assert.ok(strip.placed.every((p) => p.row === 0));
  assert.equal(strip.placed.length, 20);
  const named = stickerWall([{ id: 'a', width: 455, height: 455 }, { id: 'b', width: 800, height: 260 }, { id: 'name', aspect: 1.6 }], STRIP);
  const name = named.placed.find((p) => p.id === 'name')!;
  assert.ok(Math.abs((name.width * name.height) / named.zoom ** 2 - Math.sqrt(455 * 455 * 800 * 260)) < 1e-3);
  assert.deepEqual(stickerWall([], BREAK), { placed: [], period: 0, zoom: 0 });
});

test('reduced motion: still pages of whole stickers, every bottom sticker on one page, none cut at an edge', () => {
  for (const o of [STRIP, BREAK]) {
    for (const n of [3, 20, 64]) {
      const wall = stickerWall(seededOrder(stickers(n), wallSeed(n)), o);
      const view = 1440;
      const pages = wallPages(wall, view);
      const bottoms = pages.flatMap((p) => p.placed.filter((s) => s.row === 0));
      assert.equal(bottoms.length, row(wall, 0).length, `${n}: every brick once`);
      for (const page of pages) {
        assert.ok(page.end - page.start <= view + EPS || page.placed.filter((s) => s.row === 0).length === 1, `${n}: a page wider than the view`);
        for (const s of page.placed) assert.ok(s.x >= page.start - EPS && s.x + s.width <= page.end + EPS, `${n}: ${s.id} cut`);
      }
    }
  }
});

test('the top row hangs from one line and the bottom row stands one gap under it: the x gap between them everywhere (D342)', () => {
  for (const n of [3, 20, 64]) {
    const wall = stickerWall(seededOrder(stickers(n), wallSeed(n)), BREAK);
    const line = (BREAK.height - BREAK.gap) / 2;
    const top = row(wall, 1);
    const bottom = row(wall, 0);
    for (const t of top) assert.ok(Math.abs(t.y + t.height - line) < EPS, `${n}: ${t.id} off the line`);
    for (const b of bottom) assert.ok(Math.abs(b.y - (line + BREAK.gap)) < EPS, `${n}: ${b.id} not a gap under it`);
    // every top sticker and the two bricks under its joint: exactly the x gap apart vertically
    for (const t of top) {
      const centre = t.x + t.width / 2;
      const under = threeLoops(wall, 0).filter((b) => Math.abs(b.x + b.width + BREAK.gap / 2 - centre) < BREAK.gap || Math.abs(b.x - BREAK.gap / 2 - centre) < BREAK.gap * 3);
      for (const b of under) assert.ok(Math.abs(b.y - (t.y + t.height) - BREAK.gap) < EPS);
    }
  }
});

test("the Break's stickers tilt at most ±2°, the board's cycle, the same for the same round; a strip doesn't tilt", () => {
  const wall = (round: number) => stickerWall(seededOrder(stickers(30), wallSeed(round)), BREAK);
  for (const p of wall(4).placed) assert.ok(Math.abs(p.rotation) <= 2, `${p.id} ${p.rotation}`);
  assert.deepEqual(wall(4).placed.map((p) => [p.id, p.rotation]), wall(4).placed.map((p) => [p.id, p.rotation]));
  assert.notDeepEqual(wall(4).placed.map((p) => `${p.id}${p.rotation}`), wall(5).placed.map((p) => `${p.id}${p.rotation}`));
  assert.deepEqual(row(wall(4), 0).slice(0, 7).map((p) => p.rotation), [-2, 1, -1, 2, 0, -2, 1]);
  assert.ok(stickerWall(stickers(10), STRIP).placed.every((p) => p.rotation === 0));
});

test("the wall's box holds its stickers' height whole, its padding round it for the drop shadow (the user's 4 Dec test: a tall logo \"looks cutt off at the bottom\")", () => {
  const css = readFileSync(new URL('../../../../../packages/ui/components/sticker-wall.css', import.meta.url), 'utf8');
  const wall = css.slice(css.indexOf('.sticker-wall {'), css.indexOf('}', css.indexOf('.sticker-wall {')));
  // base.css's border-box took the padding out of the height, and the tallest sticker lost its bottom 8 px and its shadow.
  assert.match(wall, /box-sizing: content-box;/);
  assert.match(wall, /height: var\(--sticker-wall-h\);/);
  assert.match(wall, /padding-block: 0\.5rem;/);
  // every sticker is inside the wall's height, whatever its shape (one zoom: the tallest fills it)
  for (const options of [STRIP, BREAK]) {
    for (const p of stickerWall(stickers(20), options).placed) assert.ok(p.y >= -EPS && p.y + p.height <= options.height + EPS, JSON.stringify(p));
  }
});
