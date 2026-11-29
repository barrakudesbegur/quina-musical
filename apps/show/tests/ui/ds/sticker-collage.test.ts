// The sticker collage (packages/ui/components/sticker-collage.ts; D285, D287): a Celebration's sponsor stickers spread
// over the screen round the title (F9, 29 Nov: never packed together) within the size and tilt thresholds, the same for
// the same seed, never on an obstacle, never nearer each other than the look's gap, every sticker at its natural size ×
// one zoom (D328, D336: no headline favour, no size variety).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLAGE_LOOKS,
  boxObstacle,
  cosDeg,
  placedPolygon,
  sinDeg,
  stickerCollage,
  stickerCollagePages,
  type Collage,
  type CollageOptions,
  type CollageSticker,
  type Point,
  type StickerPlacement,
} from '../../../../../packages/ui/components/sticker-collage.ts';

// ---------------------------------------------------------------------------------------------------- the scenes
/** The projector's Quina Celebration as built on a 16:9 screen (1920 × 1080 box px, F7): the tilted «QUINA!» and the gold
 * round plate under it in the middle, the garland across the top (the region starts under it); no ninos (F9). */
const PROJECTOR: CollageOptions = {
  ...COLLAGE_LOOKS.projector,
  region: { x: 24, y: 124, width: 1872, height: 932 },
  obstacles: [boxObstacle({ x: 570, y: 284, width: 780, height: 278 }, -5), boxObstacle({ x: 779, y: 594, width: 362, height: 164 }, 2)],
  seed: '3:bingo@1764358800000',
};

/** The same on a 4:3 screen (1440 × 1080). */
const PROJECTOR_43: CollageOptions = {
  ...PROJECTOR,
  region: { x: 24, y: 124, width: 1392, height: 932 },
  obstacles: [boxObstacle({ x: 330, y: 284, width: 780, height: 278 }, -5), boxObstacle({ x: 539, y: 594, width: 362, height: 164 }, 2)],
};

/** A phone's Celebration box between the shout and «Tancar» (390 × 844, the panel 342 wide). */
const PHONE: CollageOptions = {
  ...COLLAGE_LOOKS.phone,
  region: { x: 0, y: 0, width: 342, height: 400 },
  seed: '3:bingo@1764358800000',
};

/** Logos' shapes as they come: badges, wordmarks, boxes, a tall one; die-cut hulls for some. */
const ASPECTS: (Omit<CollageSticker, 'width' | 'height'> & { aspect: number })[] = [
  { id: 'sa-pizza', aspect: 1.05 },
  { id: 'els-perduts', aspect: 1, hull: octagon() },
  { id: 'blauet', aspect: 4.2 },
  { id: 'padel-indians', aspect: 1.35 },
  { id: '141', aspect: 1, hull: octagon() },
  { id: 'bar-de-placa', aspect: 1.6 },
  { id: 'tocineria', aspect: 0.8 },
  { id: 'hotel-classic', aspect: 2.1 },
  { id: 'zig-zag', aspect: 1.2 },
  { id: 'set-vetes', aspect: 2.8 },
  { id: 'figa', aspect: 3.4 },
  { id: 'kumade', aspect: 1.5 },
  { id: 'begu-u', aspect: 1.25 },
  { id: 'can-kai', aspect: 2.4 },
  { id: 'nepoca', aspect: 0.9 },
];

/** As prepared stickers: a natural size from the logo-soup sizing (about equal areas, ±15 % from their density). */
const SHAPES: CollageSticker[] = ASPECTS.map(({ aspect, ...s }, i) => {
  const width = Math.sqrt(aspect) * 455 * (0.85 + 0.075 * (i % 5));
  return { ...s, width, height: width / aspect };
});

function octagon(): Point[] {
  return Array.from({ length: 8 }, (_, i) => ({ x: 0.5 + 0.5 * cosDeg(i * 45 - 180 + 22.5) / cosDeg(22.5), y: 0.5 + 0.5 * sinDeg(i * 45 - 180 + 22.5) / cosDeg(22.5) }));
}

const hullOf = (p: StickerPlacement, stickers: readonly CollageSticker[]) => placedPolygon(p, stickers[p.index].hull);

// ---------------------------------------------------------------------------------------------------- geometry (independent of the module's SAT)
function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function inside(poly: readonly Point[], p: Point): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const s = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    if (s === 0) continue;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** Whether two convex polygons share any area: an edge crossing, or one inside the other. */
function overlap(a: readonly Point[], b: readonly Point[]): boolean {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return inside(a, b[0]) || inside(b, a[0]);
}

/** The distance between two convex polygons (0 when they share any area): the least from a corner of one to an edge
 * of the other. */
function distance(a: readonly Point[], b: readonly Point[]): number {
  if (overlap(a, b)) return 0;
  const toSegment = (p: Point, q: Point, r: Point) => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / len)) : 0;
    return Math.hypot(p.x + t * dx - r.x, p.y + t * dy - r.y);
  };
  let least = Infinity;
  for (const [from, to] of [[a, b], [b, a]] as const) {
    for (let i = 0; i < to.length; i++) for (const r of from) least = Math.min(least, toSegment(to[i], to[(i + 1) % to.length], r));
  }
  return least;
}

/** Each sticker's gap to its nearest neighbour (px). */
function nearestGaps(c: Collage, stickers: readonly CollageSticker[]): number[] {
  const polys = c.placed.map((p) => hullOf(p, stickers));
  return polys.map((a, i) => Math.min(...polys.map((b, j) => (i === j ? Infinity : distance(a, b)))));
}

const aspectOf = (s: CollageSticker) => (s.width && s.height ? s.width / s.height : (s.aspect ?? 1.6));

/** Every rule a collage keeps, checked from the outside. */
function checkCollage(c: Collage, stickers: readonly CollageSticker[], o: CollageOptions): void {
  const region = { ...o.region, height: c.height };
  const polys = c.placed.map((p) => hullOf(p, stickers));
  c.placed.forEach((p, k) => {
    const poly = polys[k];
    // its whole image, tilted, transparent corners and all, `clearance` inside the region
    for (const q of [...poly, ...placedPolygon(p)]) {
      const m = o.clearance - 1e-6;
      assert.ok(q.x >= region.x + m && q.x <= region.x + region.width - m && q.y >= region.y + m && q.y <= region.y + region.height - m, `${p.id} leaves the region`);
    }
    for (const ob of o.obstacles ?? []) assert.ok(!overlap(poly, ob.points), `${p.id} touches an obstacle`);
    // sizes: the file's natural size × the collage's one zoom; no side over the ceiling's
    const s = stickers[p.index];
    const aspect = aspectOf(s);
    if (s.width) assert.ok(Math.abs(p.width / s.width - c.zoom) < 1e-9, `${p.id} is drawn at ${p.width / s.width}, not ${c.zoom}`);
    assert.ok(Math.max(p.width, p.height) <= o.ceiling.side + 1e-6, `${p.id} is ${p.width.toFixed(1)} wide`);
    assert.ok(Math.abs(p.width / p.height - aspect) < 1e-9, `${p.id} keeps its shape`);
    // tilts: within the range, a wide one's ends rising at most `rise` of its height
    const tilt = Math.abs(p.rotation);
    assert.ok(tilt <= o.tilt.max + 1e-9, `${p.id} tilts ${tilt}°`);
    assert.ok((aspect / 2) * sinDeg(tilt) <= o.tilt.rise + 1e-3, `${p.id}'s ends rise too much`);
    assert.ok(tilt >= Math.min(o.tilt.min, 1) / 2 - 1e-9, `${p.id} is tilted (${tilt}°)`);
  });
  // never nearer each other than the look's gap (F9: spread out, never touching)
  for (let a = 0; a < polys.length; a++) {
    for (let b = a + 1; b < polys.length; b++) assert.ok(distance(polys[a], polys[b]) >= o.gap - 1e-6, `${c.placed[a].id} and ${c.placed[b].id} are ${distance(polys[a], polys[b]).toFixed(1)} px apart`);
  }
  // the entry order: 0 first, every order once
  assert.deepEqual(c.placed.map((p) => p.order), c.placed.map((_, i) => i));
  assert.ok(c.unit <= o.ceiling.unit + 1e-9);
}

// ---------------------------------------------------------------------------------------------------- the tests
for (const n of [1, 2, 3, 5, 6, 7, 10, 15]) {
  for (const [shape, o] of [['16:9', PROJECTOR], ['4:3', PROJECTOR_43]] as const) {
    test(`projector ${shape}, ${n} sticker(s): inside the region, off every obstacle, apart, within the size and tilt thresholds`, () => {
      const stickers = SHAPES.slice(0, n);
      const pages = stickerCollagePages(stickers, o);
      const all = pages.flatMap((p) => p.placed.map((s) => s.index)).sort((a, b) => a - b);
      assert.deepEqual(all, stickers.map((_, i) => i), 'every sticker on exactly one page');
      for (const page of pages) checkCollage(page, stickers, o);
      // a real night's Celebrations have 1 to 7 sponsors (2026's plan): always one page
      if (n <= 7) assert.equal(pages.length, 1, 'up to seven fit at once');
    });
  }

  test(`phone, ${n} sticker(s): one collage that grows downward when needed, every rule kept`, () => {
    const stickers = SHAPES.slice(0, n);
    const c = stickerCollage(stickers, { ...PHONE, grow: 1600 });
    assert.equal(c.overflow.length, 0);
    assert.equal(c.placed.length, n);
    checkCollage(c, stickers, PHONE);
  });
}

test('the same seed draws the same collage; another seed another one', () => {
  const stickers = SHAPES.slice(0, 6);
  const a = stickerCollage(stickers, PROJECTOR);
  assert.deepEqual(stickerCollage(stickers, { ...PROJECTOR }), a);
  const b = stickerCollage(stickers, { ...PROJECTOR, seed: '4:line@1764359900000' });
  assert.notDeepEqual(b.placed, a.placed);
});

test('fewer sponsors, bigger stickers', () => {
  const units = [1, 3, 6, 10].map((n) => stickerCollagePages(SHAPES.slice(0, n), PROJECTOR)[0].unit);
  for (let i = 1; i < units.length; i++) assert.ok(units[i] <= units[i - 1], `${units}`);
  assert.ok(units[0] > units[1] && units[0] >= 1.6 * PROJECTOR.floor.height, `one sponsor is the biggest: ${units}`);
  // on a free region one sponsor takes the ceiling
  assert.equal(stickerCollage(SHAPES.slice(0, 1), { ...PROJECTOR, obstacles: [] }).unit, PROJECTOR.ceiling.unit);
});

test('the headline sponsor (first in plan order) enters first, at the same zoom as the rest: no bigger (D336)', () => {
  const stickers = SHAPES.slice(0, 6).map((s) => ({ ...s, width: 300, height: 200, hull: null }));
  const c = stickerCollage(stickers, PROJECTOR);
  const head = c.placed.find((p) => p.index === 0)!;
  assert.equal(head.order, 0);
  for (const p of c.placed) assert.ok(Math.abs(p.width - head.width) < 1e-9 && Math.abs(p.height - head.height) < 1e-9, `${p.id}`);
});

test('one zoom: every sticker keeps its natural size relative to the others, with no seeded variety', () => {
  const stickers: CollageSticker[] = [
    { id: 'head', width: 520, height: 330 },
    { id: 'badge', width: 455, height: 455 },
    { id: 'wordmark', width: 996, height: 250 },
    { id: 'small', width: 300, height: 260 },
  ];
  for (const seed of ['a', 'b', 'c']) {
    const c = stickerCollage(stickers, { ...PROJECTOR, seed, region: { x: 0, y: 0, width: 4000, height: 4000 }, obstacles: [], ceiling: { unit: 200, side: 1000 } });
    assert.equal(c.placed.length, 4);
    for (const p of c.placed) {
      const s = stickers[p.index];
      assert.ok(Math.abs(p.width / s.width! - c.zoom) < 1e-12 && Math.abs(p.height / s.height! - c.zoom) < 1e-12, `${seed}: ${p.id}`);
    }
    // the wordmark stays wider than the badge, the small one smaller, exactly as the files are
    const by = (id: string) => c.placed.find((p) => p.id === id)!;
    assert.ok(Math.abs(by('wordmark').width / by('badge').width - 996 / 455) < 1e-9);
  }
});

test('the zoom stops where the longest side reaches the ceiling', () => {
  const stickers: CollageSticker[] = [{ id: 'long', width: 2000, height: 250 }, { id: 'badge', width: 455, height: 455 }];
  const c = stickerCollage(stickers, { ...PROJECTOR, region: { x: 0, y: 0, width: 4000, height: 4000 }, obstacles: [] });
  assert.ok(Math.abs(Math.max(...c.placed.map((p) => p.width)) - PROJECTOR.ceiling.side) < 1e-6);
});

test('a sponsor without a logo (its name) gets the set\'s average area at its aspect, and none of it changes the others', () => {
  const logos: CollageSticker[] = [{ id: 'a', width: 455, height: 455 }, { id: 'b', width: 800, height: 260 }];
  const withName = [...logos, { id: 'name', aspect: 1.6 }];
  const o = { ...PROJECTOR, region: { x: 0, y: 0, width: 4000, height: 4000 }, obstacles: [], ceiling: { unit: 200, side: 1000 } };
  const c = stickerCollage(withName, o);
  const name = c.placed.find((p) => p.id === 'name')!;
  const mean = Math.sqrt(455 * 455 * 800 * 260);
  assert.ok(Math.abs((name.width * name.height) / c.zoom ** 2 - mean) < 1e-6 * mean);
  assert.equal(c.zoom, stickerCollage(logos, o).zoom);
});

test("a very wide or very tall logo still fits, its tilt kept small enough that its ends don't rise", () => {
  const stickers: CollageSticker[] = [{ id: 'wide', width: 1600, height: 200 }, { id: 'tall', width: 200, height: 800 }, { id: 'badge', width: 455, height: 455 }];
  const c = stickerCollage(stickers, PROJECTOR);
  assert.equal(c.placed.length, 3);
  checkCollage(c, stickers, PROJECTOR);
  const wide = c.placed.find((p) => p.id === 'wide')!;
  assert.ok(Math.abs(wide.rotation) < 4, `${wide.rotation}`);
});

test('spread over the screen, never packed together (F9): well apart on average, on both sides of the title', () => {
  for (const [shape, o, title] of [['16:9', PROJECTOR, { left: 570, right: 1350 }], ['4:3', PROJECTOR_43, { left: 330, right: 1110 }]] as const) {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      const stickers = SHAPES.slice(0, n);
      const c = stickerCollage(stickers, o);
      const gaps = nearestGaps(c, stickers);
      const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
      // packed, the gaps were the rims' overlap (−6 px); spread, the mean is well over the least gap allowed
      assert.ok(mean >= 1.5 * o.gap, `${shape} ${n}: a mean gap of ${mean.toFixed(0)} px (${gaps.map((g) => g.toFixed(0))})`);
      assert.ok(c.placed.some((p) => p.x < title.left) && c.placed.some((p) => p.x > title.right), `${shape} ${n}: both sides of the title`);
    }
  }
  // the whole width: from one side of the screen to the other
  const seven = stickerCollage(SHAPES.slice(0, 7), PROJECTOR);
  const xs = seven.placed.map((p) => p.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.7 * PROJECTOR.region.width, `${xs.map((x) => x.toFixed(0))}`);
});

test('on a wide screen, four or more use the room beside the title as well as the room under its plate', () => {
  // (at 4:3 the title leaves too little room beside it for a sticker at these sizes)
  for (const n of [4, 5, 6, 7]) {
    const c = stickerCollage(SHAPES.slice(0, n), PROJECTOR);
    assert.ok(c.placed.some((p) => p.y < 594) && c.placed.some((p) => p.y > 758), `${n}: ${c.placed.map((p) => p.y.toFixed(0))}`);
  }
});

test('the tilts alternate sides in plan order, so neighbours lean apart', () => {
  const c = stickerCollage(SHAPES.slice(0, 6).map((s) => ({ id: s.id, hull: s.hull, width: 480, height: 400 })), PROJECTOR);
  const byIndex = [...c.placed].sort((a, b) => a.index - b.index);
  const signs = byIndex.map((p) => Math.sign(p.rotation));
  // the planned tilt alternates; a sticker may take its mirror image when only that fits, so most still alternate
  const alternations = signs.slice(1).filter((s, i) => s !== signs[i]).length;
  assert.ok(alternations >= 3, `${signs}`);
});

test('more than fit at the floor: pages in plan order, split evenly, each at its own best zoom within the limits', () => {
  const small: CollageOptions = { ...PROJECTOR, region: { x: 0, y: 0, width: 700, height: 420 }, obstacles: [] };
  const pages = stickerCollagePages(SHAPES, small);
  assert.ok(pages.length >= 2);
  assert.ok(pages[0].placed.some((p) => p.index === 0), 'the headline on the first page');
  const firsts = pages.map((p) => Math.min(...p.placed.map((s) => s.index)));
  for (let i = 1; i < firsts.length; i++) assert.ok(firsts[i] > firsts[i - 1]);
  const counts = pages.map((p) => p.placed.length);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `balanced: ${counts}`);
  for (const page of pages) {
    assert.ok(page.unit >= small.floor.height - 1e-9 && page.unit <= small.ceiling.unit + 1e-9);
    checkCollage(page, SHAPES, small);
  }
});

test('10 sponsors that need two pages: 5 + 5, not 8 + 2', () => {
  const ten = SHAPES.slice(0, 10);
  // a region where about eight fit at the floor
  for (let height = 480; height <= 900; height += 40) {
    const o: CollageOptions = { ...PROJECTOR, region: { x: 0, y: 0, width: 900, height }, obstacles: [] };
    const pages = stickerCollagePages(ten, o);
    if (pages.length !== 2) continue;
    assert.deepEqual(pages.map((p) => p.placed.length), [5, 5]);
    assert.deepEqual(pages.flatMap((p) => p.placed.map((s) => s.index)).sort((a, b) => a - b), ten.map((_, i) => i));
    return;
  }
  assert.fail('no region gave two pages');
});

test('a phone grows the region downward only when the floor needs it', () => {
  const few = stickerCollage(SHAPES.slice(0, 3), { ...PHONE, grow: 1600 });
  assert.equal(few.height, PHONE.region.height);
  const many = stickerCollage(SHAPES, { ...PHONE, grow: 1600 });
  assert.ok(many.height > PHONE.region.height);
  assert.ok(many.unit < PHONE.floor.height * 1.05, 'grown just enough to place them all near the floor');
  const none = stickerCollage(SHAPES, PHONE);
  assert.ok(none.overflow.length > 0, 'without grow the rest wait for a page');
});

test('nothing to place, or nowhere to place it', () => {
  assert.deepEqual(stickerCollage([], PROJECTOR).placed, []);
  const tiny = stickerCollage(SHAPES.slice(0, 2), { ...PROJECTOR, region: { x: 0, y: 0, width: 100, height: 80 }, obstacles: [] });
  assert.deepEqual(tiny.placed, []);
  assert.deepEqual(tiny.overflow, [0, 1]);
  assert.deepEqual(stickerCollagePages(SHAPES.slice(0, 2), { ...PROJECTOR, region: { x: 0, y: 0, width: 100, height: 80 }, obstacles: [] }), []);
});

test("its own sine and cosine agree with Math's to 1e-12 over the tilts", () => {
  for (let d = -30; d <= 30; d += 0.25) {
    assert.ok(Math.abs(sinDeg(d) - Math.sin((d * Math.PI) / 180)) < 1e-12);
    assert.ok(Math.abs(cosDeg(d) - Math.cos((d * Math.PI) / 180)) < 1e-12);
  }
});

test('the time budget: once per Celebration, well inside the title slam before the stickers enter', () => {
  // Each size's fastest of three runs, so a load spike on the shared machine (several sessions' agents at once) slows
  // one run, not the packing. About 10–40 ms on a quiet laptop (28 Nov); a mid phone is about four times slower, and
  // the stickers enter at 900 ms.
  const runs: number[] = [];
  for (const n of [5, 10, 15]) {
    const times = Array.from({ length: 3 }, () => {
      const t0 = performance.now();
      stickerCollagePages(SHAPES.slice(0, n), PROJECTOR);
      return performance.now() - t0;
    });
    runs.push(Math.min(...times));
  }
  assert.ok(Math.max(...runs) < 600, `${runs.map((ms) => ms.toFixed(1))} ms`);
});
