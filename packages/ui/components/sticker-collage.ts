// G4 · the sticker collage (D285, D287): a Celebration's sponsor stickers slapped on the screen by their shapes, in the
// free space round the title (the user, 28 Nov: "places them together dynamically based on their sizes and space
// available (including around the QUINA! in the projector, not just under it), and within some rotation and size
// thresholds"), spread out over it (29 Nov, F9: "try that they get more spread out, they tend to get as close as
// possible"). The projector (apps/stage) lays out with it; the gallery shows the phone's look.
//
// How: each sticker is the prepared file (tools/logos, D328) at its natural size × one zoom for the whole collage, so
// their sizes stay exactly in proportion (D336: no bigger headline sponsor, no random size variety); the prepared
// files already have the sizes that look even. Each gets a seeded tilt, alternating sides, that a wide one keeps small.
// The zoom is the one at which the stickers cover `fill` of the free space (the region less the obstacles), kept
// between the floor (the set's average sticker readable from the back of the room) and the ceiling; when they can't
// all be placed at it, the largest below it that places them, found by bisection. A sticker's room is its distance to
// the stickers already placed and the obstacles, and to the region's edges counted double (an edge is half a
// neighbour, so none hugs it); never less than `gap` to another sticker, and each sticker's whole rectangle (its image,
// tilted) inside the region, `clearance` in from its edges. For one zoom the stickers go in one at a time,
// the headline (first in plan order) first, then the longest, each in the spot whose room is nearest half the even
// spacing (so the free space isn't cut into pieces too small for the rest): a coarse grid of spots, then a fine one
// round the best, a little seeded noise choosing between spots almost as good. Then they settle apart: each in turn
// slides to more room while it can, round after round, so the gaps even out over the whole space (a blue-noise
// spread, F9). When even the floor can't place them all, the first that fit make a page and the rest wait for the next
// (as `sponsor-pages`), or, on a phone, the region grows downward and the screen scrolls.
//
// Pure and deterministic: no DOM, no clock, no Math.random. The same seed (the Celebration's key) draws the same
// collage on every reload, and on every engine (its own sine, so V8 and Safari agree to the bit).

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollageSticker {
  /** Carried to its placement (the sponsor's id). */
  id: string;
  /** The sticker file's natural size, px (its image's naturalWidth × naturalHeight). None: a sticker drawn on the
   * screen (a sponsor without a logo, its name), which gets the set's average area at its `aspect`. */
  width?: number;
  height?: number;
  /** Width ÷ height, for a sticker without a natural size (default: the floor box's). */
  aspect?: number;
  /** Its outline's convex hull in the image's box, normalised to 0–1 (die-cut.ts `alphaHull` of the file's alpha);
   * none: the whole box. */
  hull?: readonly Point[] | null;
}

/** Something the stickers keep off: a convex polygon in the region's px (a tilted title's corners, a plate's). */
export interface CollageObstacle {
  points: readonly Point[];
}

export interface CollageLook {
  /** The readability floor: every sticker at least fills this box (contain), as a logo on a LogoTile of this size. */
  floor: { width: number; height: number };
  /** The most a sticker may take: the size unit never passes `unit` (a sticker shaped like the floor box is then
   * `unit` high), and no sticker's side is ever longer than `side` (a wide wordmark, a tall logo). */
  ceiling: { unit: number; side: number };
  /** Degrees each way. `rise`: a tilt never lifts a sticker's end by more than this share of its height, so a wide
   * wordmark tilts less than a badge. */
  tilt: { min: number; max: number; rise: number };
  /** The least room between two stickers, px (F9: spread out, never touching). */
  gap: number;
  /** From the obstacles and the region's edges, px. */
  clearance: number;
  /** The share of the free space (the region less its obstacles) the stickers' boxes cover at the zoom aimed for. */
  fill: number;
}

export interface CollageOptions extends CollageLook {
  /** The box to fill, px. */
  region: Box;
  obstacles?: readonly CollageObstacle[];
  /** The same seed draws the same collage: the Celebration's key. */
  seed: string;
  /** When the floor can't place them all, the region may grow downward to this height (a phone's screen scrolls);
   * without it the rest overflow to the next page. */
  grow?: number;
  /** The largest size unit allowed (a later page keeps the first page's). */
  maxUnit?: number;
  /** The natural area (px²) the unit is measured on: by default the set's geometric mean (a later page keeps the
   * whole set's, so one zoom holds across the pages). */
  reference?: number;
}

export interface StickerPlacement {
  id: string;
  /** Its index in the input (the plan's order). */
  index: number;
  /** Its centre, px, in the region's coordinates. */
  x: number;
  y: number;
  /** The image's box, px, before the tilt. */
  width: number;
  height: number;
  /** Degrees, clockwise (CSS `rotate`), about the centre. */
  rotation: number;
  /** When it enters and how it stacks: 0 first and lowest (the headline), then the two sides of the middle in turn. */
  order: number;
}

export interface Collage {
  /** In entry order. */
  placed: StickerPlacement[];
  /** Input indices that didn't fit even at the floor: the next page's. */
  overflow: number[];
  /** The size unit it settled on: the height of a sticker of the reference area shaped like the floor box (px). */
  unit: number;
  /** The one zoom every sticker is drawn at: its natural size × this. */
  zoom: number;
  /** The region's height it used (more than asked when it grew). */
  height: number;
}

/**
 * The two screens' looks (28 Nov). Projector: the floor is the SponsorStrip's 240 × 150 tile, agreed readable from the
 * back of the room (the board's rule): the set's average sticker, shaped like it, is at least that big; the ceiling
 * twice the floor (a single sponsor at 480 × 300, the size the board's one-sponsor tile had), no side over 560 px (under
 * 40 % of the screen). Phone: the floor 112 × 70, the design system's 68–70 px phone logo tile (components-v2.md › G4),
 * which at reading distance is about twice the visual angle of the projector's floor from the back row, and three still
 * fit across a 390 px phone; the ceiling 288 × 180, no side over 300 px (the panel is 342). Tilts 3–9°, the ninos' own
 * range; a wordmark's ends rise at most a quarter of its height. Spread out (F9, 29 Nov): never nearer than 48 px to
 * each other on the projector (12 on a phone), covering about a quarter of the free space (a third on a phone, whose
 * panel is small). No headline favour and no size variety (D336): one zoom for all.
 */
export const COLLAGE_LOOKS = Object.freeze({
  projector: Object.freeze<CollageLook>({
    floor: { width: 240, height: 150 },
    ceiling: { unit: 300, side: 560 },
    tilt: { min: 3, max: 9, rise: 0.25 },
    gap: 48,
    clearance: 14,
    fill: 0.25,
  }),
  phone: Object.freeze<CollageLook>({
    floor: { width: 112, height: 70 },
    ceiling: { unit: 180, side: 300 },
    tilt: { min: 3, max: 9, rise: 0.25 },
    gap: 12,
    clearance: 6,
    fill: 0.33,
  }),
});

/** The whole box as a hull, for a sticker that has none yet (a sponsor with no logo: its name on a tile). */
const BOX_HULL: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** The collage for one page: as many stickers as fit, in plan order, the rest in `overflow`. */
export function stickerCollage(stickers: readonly CollageSticker[], options: CollageOptions): Collage {
  const plan = stickerPlan(stickers, options);
  const region = options.region;
  if (!stickers.length) return { placed: [], overflow: [], unit: 0, zoom: 0, height: region.height };
  // The unit is the height of a reference-area sticker shaped like the floor box: one zoom is unit ÷ that height at 1×.
  const unitAtOne = Math.sqrt(plan.reference / (options.floor.width / options.floor.height));
  const zoomOf = (unit: number) => unit / unitAtOne;
  // No sticker's side over the ceiling's: the zoom stops where the longest side reaches it (then the floor gives way).
  const longestSide = Math.max(...plan.map((p) => Math.max(p.width, p.height)));
  const hi = Math.min(options.ceiling.unit, options.maxUnit ?? Infinity, (options.ceiling.side / longestSide) * unitAtOne);
  const lo = Math.min(options.floor.height, hi);
  const all = plan.map((_, i) => i);
  const attempt = (unit: number, ids: readonly number[], box: Box) => place(plan, ids, zoomOf(unit), box, options);
  const finish = (placed: StickerPlacement[], box: Box) => entryOrder(settle(plan, placed, box, options), box);
  // The unit aimed for: the stickers' boxes cover `fill` of the free space (F9: spread out, never packed), within the
  // floor and the ceiling; below it when they can't all be placed at it.
  const aimFor = (ids: readonly number[], box: Box) => {
    const area = ids.reduce((sum, i) => sum + plan[i].width * plan[i].height, 0);
    const free = Math.max(0, box.width * box.height - (options.obstacles ?? []).reduce((sum, ob) => sum + polygonArea(ob.points), 0));
    const zoom = area > 0 ? Math.sqrt((options.fill * free) / area) : 0;
    return Math.min(hi, Math.max(lo, zoom * unitAtOne));
  };

  // Everything fits at the floor: the unit aimed for, or the largest below it that still places them all.
  let box = region;
  let atFloor = attempt(lo, all, box);
  if (!atFloor && options.grow && options.grow > region.height) {
    const step = Math.max(8, Math.round(region.width / 8));
    let h = region.height;
    while (!atFloor && h < options.grow) {
      h = Math.min(options.grow, h + step);
      box = { ...region, height: h };
      atFloor = attempt(lo, all, box);
    }
  }
  if (atFloor) {
    const { unit, placed } = largest(lo, aimFor(all, box), atFloor, (u) => attempt(u, all, box));
    return { placed: finish(placed, box), overflow: [], unit, zoom: zoomOf(unit), height: box.height };
  }

  // A page: the longest run of the plan's order that fits at the floor (the headline first, always).
  let k = 0;
  let best: StickerPlacement[] = [];
  let left = 1;
  let right = plan.length - 1;
  while (left <= right) {
    const mid = (left + right) >> 1;
    const got = attempt(lo, all.slice(0, mid), box);
    if (got) {
      k = mid;
      best = got;
      left = mid + 1;
    } else right = mid - 1;
  }
  if (!k) return { placed: [], overflow: all, unit: lo, zoom: zoomOf(lo), height: box.height };
  const ids = all.slice(0, k);
  const { unit, placed } = largest(lo, aimFor(ids, box), best, (u) => attempt(u, ids, box));
  return { placed: finish(placed, box), overflow: all.slice(k), unit, zoom: zoomOf(unit), height: box.height };
}

/**
 * Every page, when they don't all fit one at the floor: as few pages as the floor allows, the plan's order split evenly
 * across them (10 that need two pages: 5 + 5, not 8 + 2), each page packed at its own best zoom within the same limits
 * (the unit measured on the whole set, so a zoom means the same on every page). One page when they fit; none when not
 * even one fits.
 */
export function stickerCollagePages(stickers: readonly CollageSticker[], options: CollageOptions): Collage[] {
  if (!stickers.length) return [];
  const reference = options.reference ?? referenceArea(stickers);
  const seedOf = (k: number) => (k ? `${options.seed}#${k + 1}` : options.seed);
  const first = stickerCollage(stickers, { ...options, reference });
  if (!first.overflow.length) return first.placed.length ? [first] : [];
  if (!first.placed.length) return [];
  // the fewest pages: the first run that fits at the floor sets how many a page can hold
  for (let count = Math.ceil(stickers.length / first.placed.length); count <= stickers.length; count++) {
    const pages: Collage[] = [];
    let at = 0;
    for (let k = 0; k < count; k++) {
      const size = Math.ceil((stickers.length - at) / (count - k));
      const ids = Array.from({ length: size }, (_, n) => at + n);
      at += size;
      const page = stickerCollage(
        ids.map((i) => stickers[i]),
        { ...options, reference, seed: seedOf(k) },
      );
      if (page.overflow.length || !page.placed.length) break;
      pages.push({ ...page, placed: page.placed.map((p) => ({ ...p, index: ids[p.index] })), overflow: [] });
    }
    if (pages.length === count) return pages;
  }
  return [];
}

/** A sticker's outline as placed: its hull (or its box) tilted and moved to its spot, px. */
export function placedPolygon(p: Pick<StickerPlacement, 'x' | 'y' | 'width' | 'height' | 'rotation'>, hull?: readonly Point[] | null): Point[] {
  const c = cosDeg(p.rotation);
  const s = sinDeg(p.rotation);
  return (hull?.length ? hull : BOX_HULL).map((q) => {
    const dx = (q.x - 0.5) * p.width;
    const dy = (q.y - 0.5) * p.height;
    return { x: p.x + dx * c - dy * s, y: p.y + dx * s + dy * c };
  });
}

/** An obstacle from a box tilted about its centre (a title rotated −5°, a plate rotated 2°), as CSS draws it. */
export function boxObstacle(box: Box, rotation = 0): CollageObstacle {
  return { points: placedPolygon({ x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height, rotation }) };
}

// ---------------------------------------------------------------------------------------------------- the plan
interface Planned {
  id: string;
  aspect: number;
  /** Its natural size, px: the file's, or for a sticker without one the set's average area at its aspect. */
  width: number;
  height: number;
  hull: readonly Point[];
  /** Its seeded tilt, degrees. */
  tilt: number;
}

const sized = (s: CollageSticker) => !!s.width && !!s.height && s.width > 0 && s.height > 0 && Number.isFinite(s.width) && Number.isFinite(s.height);

/** The set's geometric mean natural area (px²): what one size unit is measured on. 1 when no sticker has a size. */
export function referenceArea(stickers: readonly CollageSticker[]): number {
  const areas = stickers.filter(sized).map((s) => s.width! * s.height!);
  return areas.length ? Math.exp(areas.reduce((sum, a) => sum + Math.log(a), 0) / areas.length) : 1;
}

/** Each sticker's natural size and tilt, from the seed; the plan carries the reference area. */
function stickerPlan(stickers: readonly CollageSticker[], o: CollageOptions): Planned[] & { reference: number } {
  const random = mulberry32(hashString(o.seed));
  const side = random() < 0.5 ? -1 : 1;
  const reference = o.reference ?? referenceArea(stickers);
  const floorAspect = o.floor.width / o.floor.height;
  const plan = stickers.map((s, i) => {
    const given = sized(s);
    const aspect = given ? s.width! / s.height! : Number.isFinite(s.aspect) && s.aspect! > 0 ? s.aspect! : floorAspect;
    const width = given ? s.width! : Math.sqrt(reference * aspect);
    const height = given ? s.height! : width / aspect;
    // A tilt that lifts a wide sticker's end by at most `rise` of its height: sin θ ≤ 2·rise / aspect.
    const most = Math.min(o.tilt.max, asinDeg(Math.min(1, (2 * o.tilt.rise) / aspect)));
    const least = Math.min(o.tilt.min, most / 2);
    const tilt = (i % 2 ? -side : side) * (least + (most - least) * random());
    return { id: s.id, aspect, width, height, hull: s.hull?.length ? s.hull : BOX_HULL, tilt };
  });
  return Object.assign(plan, { reference });
}

/** A sticker's box at one zoom: its natural size × the zoom, the same factor for every sticker (D328, D336). */
function sizeAt(p: Planned, zoom: number): { width: number; height: number } {
  return { width: p.width * zoom, height: p.height * zoom };
}

/** Bisect the size unit between a unit that places them (`lo`, placed as `got`) and `hi`. */
function largest(lo: number, hi: number, got: StickerPlacement[], at: (unit: number) => StickerPlacement[] | null): { unit: number; placed: StickerPlacement[] } {
  const top = hi > lo ? at(hi) : null;
  if (top) return { unit: hi, placed: top };
  let a = lo;
  let b = hi;
  let best = got;
  // to within 1 % of the floor: about eight attempts
  while (b - a > lo * 0.01) {
    const mid = (a + b) / 2;
    const placed = at(mid);
    if (placed) {
      a = mid;
      best = placed;
    } else b = mid;
  }
  return { unit: a, placed: best };
}

/**
 * The order they slap on and stack in: the headline first, then the two sides of the region's middle in turn, each
 * side's nearest to the headline first, so the screen fills evenly as they come and no half stays empty meanwhile.
 */
function entryOrder(placed: StickerPlacement[], region: Box): StickerPlacement[] {
  const head = placed.find((p) => p.index === 0) ?? placed[0];
  if (!head) return [];
  const middle = region.x + region.width / 2;
  const dist = (p: StickerPlacement) => (p.x - head.x) ** 2 + (p.y - head.y) ** 2;
  const byDistance = (a: StickerPlacement, b: StickerPlacement) => dist(a) - dist(b) || a.index - b.index;
  const rest = placed.filter((p) => p !== head);
  const sides = [rest.filter((p) => p.x < middle).sort(byDistance), rest.filter((p) => p.x >= middle).sort(byDistance)];
  const out = [head];
  // the other side from the headline's first
  for (let side = head.x < middle ? 1 : 0; sides[0].length || sides[1].length; side = 1 - side) out.push((sides[side].length ? sides[side] : sides[1 - side]).shift()!);
  return out.map((p, order) => ({ ...p, order }));
}

// ---------------------------------------------------------------------------------------------------- the placing
/** A fixed convex shape with its edge normals and its extent along them. */
interface Shape {
  points: readonly Point[];
  axes: Point[];
  ranges: [number, number][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function shapeOf(points: readonly Point[]): Shape {
  const axes = normals(points);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const q of points) {
    if (q.x < minX) minX = q.x;
    if (q.y < minY) minY = q.y;
    if (q.x > maxX) maxX = q.x;
    if (q.y > maxY) maxY = q.y;
  }
  return { points, axes, ranges: axes.map((n) => extent(points, n)), minX, minY, maxX, maxY };
}

function normals(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 1e-9) out.push({ x: -dy / len, y: dx / len });
  }
  return out;
}

function extent(points: readonly Point[], n: Point): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const q of points) {
    const d = q.x * n.x + q.y * n.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

/**
 * A sticker at one size and tilt, against the fixed shapes: its outline relative to its centre, and for each fixed
 * shape the separating axes with both extents, so a spot costs only additions to test.
 */
class Mover {
  readonly offsets: Point[];
  /** The outline's extents (what the stickers keep apart by). */
  readonly box: { minX: number; minY: number; maxX: number; maxY: number };
  /** The whole image's extents, tilted: its rectangle, transparent corners and all, which stays inside the region. */
  readonly frame: { minX: number; minY: number; maxX: number; maxY: number };
  private readonly axes: Point[];
  private readonly own: [number, number][];

  constructor(hull: readonly Point[], width: number, height: number, rotation: number) {
    this.offsets = placedPolygon({ x: 0, y: 0, width, height, rotation }, hull);
    const s = shapeOf(this.offsets);
    this.box = { minX: s.minX, minY: s.minY, maxX: s.maxX, maxY: s.maxY };
    const f = shapeOf(placedPolygon({ x: 0, y: 0, width, height, rotation }));
    this.frame = { minX: f.minX, minY: f.minY, maxX: f.maxX, maxY: f.maxY };
    this.axes = s.axes;
    this.own = s.ranges;
  }

  /** The test against one fixed shape: the axes to check and both extents on each (the mover's relative to its centre). */
  against(shape: Shape): { axes: Point[]; mine: [number, number][]; theirs: [number, number][] } {
    const axes = [...this.axes, ...shape.axes];
    const mine = [...this.own, ...shape.axes.map((n) => extent(this.offsets, n))];
    const theirs = [...this.axes.map((n) => extent(shape.points, n)), ...shape.ranges];
    return { axes, mine, theirs };
  }
}

interface Test {
  shape: Shape;
  gap: number;
  axes: Point[];
  mine: [number, number][];
  theirs: [number, number][];
}

/**
 * How far a sticker centred at (cx, cy) stands from a fixed shape, px (negative when they overlap): the widest gap along
 * any axis that parts them, their boxes' and their edges' normals. A lower bound of the true distance, exact for two
 * shapes side by side; it is the separating-axis test, so a spot is clear of the shape by `gap` when this is ≥ `gap`.
 */
function separation(t: Test, cx: number, cy: number, box: Mover['box']): number {
  let best = Math.max(t.shape.minX - (cx + box.maxX), cx + box.minX - t.shape.maxX, t.shape.minY - (cy + box.maxY), cy + box.minY - t.shape.maxY);
  for (let i = 0; i < t.axes.length; i++) {
    const n = t.axes[i];
    const at = cx * n.x + cy * n.y;
    const g = Math.max(t.theirs[i][0] - (t.mine[i][1] + at), t.mine[i][0] + at - t.theirs[i][1]);
    if (g > best) best = g;
  }
  return best;
}

/** An edge of the region counts this many times its distance against a neighbour's: an edge is half a neighbour, so
 * the stickers keep about half their spacing from it and none hugs it. */
const EDGE = 2;
/** The seeded noise, as a share of the region's diagonal (about 30 px on the projector): it chooses between spots
 * almost as roomy, so each Celebration draws its own spread without loosening it. */
const NOISE = 0.015;
/**
 * Placing aims each sticker at this share of the even spacing (the gap the stickers would have, spread evenly over the
 * free space), no more: a spot with more room than that counts as less roomy by as much again, so the stickers go in as
 * the tightest spot with room enough and the free space isn't cut into pieces too small for the rest (a plain
 * roomiest-spot placing fits half as many at the floor). Settling then spreads them as far apart as it can.
 */
const CAP_SHARE = 0.5;

/**
 * The room a sticker has at (cx, cy), px: its least distance to the fixed shapes (the obstacles and the stickers placed)
 * and, counted `EDGE` times, to the region's edges; -Infinity where it can't go (outside the region less `clearance`, or
 * nearer a shape than its gap). Room past `cap` counts against it (placing's aim, CAP_SHARE). Plus the spot's seeded
 * noise. Higher is better.
 */
function roomer(m: Mover, tests: readonly Test[], region: Box, clearance: number, key: string, cap: number): (cx: number, cy: number) => number {
  const x0 = region.x + clearance - m.frame.minX;
  const x1 = region.x + region.width - clearance - m.frame.maxX;
  const y0 = region.y + clearance - m.frame.minY;
  const y1 = region.y + region.height - clearance - m.frame.maxY;
  const seed = hashString(key);
  const jitter = NOISE * Math.sqrt(region.width * region.width + region.height * region.height);
  return (cx, cy) => {
    if (cx < x0 || cx > x1 || cy < y0 || cy > y1) return -Infinity;
    let room = EDGE * Math.min(cx - x0, x1 - cx, cy - y0, y1 - cy);
    for (const t of tests) {
      const d = separation(t, cx, cy, m.box);
      if (d < t.gap) return -Infinity;
      if (d < room) room = d;
    }
    return (room > cap ? 2 * cap - room : room) + jitter * noise(seed, Math.round(cx), Math.round(cy));
  };
}

/**
 * How crowded a sticker is at (cx, cy): the sum of 1 / distance² to each fixed shape (the obstacles and the other
 * stickers) and to each of the region's edges (its distance counted `EDGE` times); Infinity where it can't go. Every
 * neighbour pushes, the nearest most, so settling on it spreads the stickers evenly over the free space, where the least
 * distance alone would leave a sticker held by one edge stuck in a corner of the space. Lower is better.
 */
function crowder(m: Mover, tests: readonly Test[], region: Box, clearance: number): (cx: number, cy: number) => number {
  const x0 = region.x + clearance - m.frame.minX;
  const x1 = region.x + region.width - clearance - m.frame.maxX;
  const y0 = region.y + clearance - m.frame.minY;
  const y1 = region.y + region.height - clearance - m.frame.maxY;
  const push = (d: number) => 1 / Math.max(1, d) ** 2;
  return (cx, cy) => {
    if (cx < x0 || cx > x1 || cy < y0 || cy > y1) return Infinity;
    let crowd = push(EDGE * (cx - x0 + clearance)) + push(EDGE * (x1 - cx + clearance)) + push(EDGE * (cy - y0 + clearance)) + push(EDGE * (y1 - cy + clearance));
    for (const t of tests) {
      const d = separation(t, cx, cy, m.box);
      if (d < t.gap) return Infinity;
      crowd += push(d);
    }
    return crowd;
  };
}

/** One attempt: place `ids` (the plan's indices) at one zoom, or null when one of them finds no spot. */
function place(plan: readonly Planned[], ids: readonly number[], zoom: number, region: Box, o: CollageOptions): StickerPlacement[] | null {
  const obstacles = (o.obstacles ?? []).filter((ob) => ob.points.length >= 3).map((ob) => shapeOf(ob.points));
  const fixed: { shape: Shape; gap: number }[] = obstacles.map((shape) => ({ shape, gap: o.clearance }));
  const placed: StickerPlacement[] = [];
  // The headline first, then the longest (hardest to fit) first; ties in plan order.
  const sizes = new Map(ids.map((i) => [i, sizeAt(plan[i], zoom)]));
  const free = Math.max(1, region.width * region.height - obstacles.reduce((sum, sh) => sum + polygonArea(sh.points), 0));
  const mean = [...sizes.values()].reduce((sum, z) => sum + Math.sqrt(z.width * z.height), 0) / Math.max(1, sizes.size);
  const cap = Math.max(o.gap, CAP_SHARE * (Math.sqrt(free / Math.max(1, ids.length)) - mean));
  const order = [...ids].sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : 0) || longest(sizes.get(b)!) - longest(sizes.get(a)!) || a - b);
  for (const i of order) {
    const p = plan[i];
    const { width, height } = sizes.get(i)!;
    let spot: { x: number; y: number; rotation: number } | null = null;
    // its own tilt; if no spot takes it, its mirror image, then half of it
    for (const rotation of [p.tilt, -p.tilt, p.tilt / 2]) {
      const m = new Mover(p.hull, width, height, rotation);
      const found = bestSpot(m, region, roomer(m, fixed.map(({ shape, gap }) => ({ shape, gap, ...m.against(shape) })), region, o.clearance, `${o.seed}|${i}`, cap));
      if (found) {
        spot = { ...found, rotation };
        break;
      }
    }
    if (!spot) return null;
    const placement = { id: p.id, index: i, x: spot.x, y: spot.y, width, height, rotation: spot.rotation, order: 0 };
    placed.push(placement);
    fixed.push({ shape: shapeOf(placedPolygon(placement, p.hull)), gap: o.gap });
  }
  return placed;
}

const longest = (s: { width: number; height: number }) => Math.max(s.width, s.height);

/** A convex polygon's area (either winding), px². */
function polygonArea(points: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

/**
 * Settle: each sticker in turn, the headline last, slides where it is less crowded (`crowder`) in shrinking steps (64
 * down to 2 px) while it touches nothing, six rounds, so the stickers push each other apart, the gaps even out and the
 * spread relaxes over the whole free space, like blue noise.
 */
function settle(plan: readonly Planned[], placed: StickerPlacement[], region: Box, o: CollageOptions): StickerPlacement[] {
  const out = placed.map((p) => ({ ...p }));
  const obstacles = (o.obstacles ?? []).filter((ob) => ob.points.length >= 3).map((ob) => ({ shape: shapeOf(ob.points), gap: o.clearance }));
  const shapes = out.map((p) => shapeOf(placedPolygon(p, plan[p.index].hull)));
  for (let round = 0; round < 6; round++) {
    for (let k = out.length - 1; k >= 0; k--) {
      const p = out[k];
      const m = new Mover(plan[p.index].hull, p.width, p.height, p.rotation);
      const tests: Test[] = [...obstacles, ...shapes.filter((_, j) => j !== k).map((shape) => ({ shape, gap: o.gap }))].map(({ shape, gap }) => ({ shape, gap, ...m.against(shape) }));
      const crowd = crowder(m, tests, region, o.clearance);
      let { x, y } = p;
      let r = crowd(x, y);
      for (const step of [64, 32, 16, 8, 4, 2]) {
        for (let moved = true, tries = 0; moved && tries < 24; tries++) {
          moved = false;
          for (const [dx, dy] of DIRECTIONS) {
            const nr = crowd(x + dx * step, y + dy * step);
            if (nr < r) {
              x += dx * step;
              y += dy * step;
              r = nr;
              moved = true;
            }
          }
        }
      }
      if (x !== p.x || y !== p.y) {
        out[k] = { ...p, x, y };
        shapes[k] = shapeOf(placedPolygon(out[k], plan[p.index].hull));
      }
    }
  }
  return out;
}

const DIRECTIONS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
] as const;

/** The roomiest spot for one sticker (`room`, -Infinity where it can't go): a coarse grid over the region, then a fine
 * one round the few best. */
function bestSpot(m: Mover, region: Box, room: (x: number, y: number) => number): { x: number; y: number } | null {
  const x0 = region.x - m.frame.minX;
  const x1 = region.x + region.width - m.frame.maxX;
  const y0 = region.y - m.frame.minY;
  const y1 = region.y + region.height - m.frame.maxY;
  if (x0 > x1 || y0 > y1) return null;
  const step = Math.max(4, Math.max(region.width, region.height) / 28);
  const found: { x: number; y: number; r: number }[] = [];
  const nx = Math.floor((x1 - x0) / step);
  const ny = Math.floor((y1 - y0) / step);
  for (let gy = 0; gy <= ny; gy++) {
    for (let gx = 0; gx <= nx; gx++) {
      // spread the grid evenly over the span, both ends included
      const x = nx ? x0 + ((x1 - x0) * gx) / nx : (x0 + x1) / 2;
      const y = ny ? y0 + ((y1 - y0) * gy) / ny : (y0 + y1) / 2;
      const r = room(x, y);
      if (r > -Infinity) found.push({ x, y, r });
    }
  }
  found.sort((a, b) => b.r - a.r);
  let best = found[0] ?? null;
  if (!best) {
    // Nothing on the coarse grid: the fine grid everywhere, a last look for a tight spot.
    const fine = step / 3;
    for (let y = y0; y <= y1; y += fine) for (let x = x0; x <= x1; x += fine) {
      const r = room(x, y);
      if (r > -Infinity && (!best || r > best.r)) best = { x, y, r };
    }
    return best ? { x: best.x, y: best.y } : null;
  }
  // The fine grid round the four roomiest coarse spots.
  const fine = step / 5;
  for (const c of found.slice(0, 4)) {
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const x = c.x + dx * fine;
        const y = c.y + dy * fine;
        const r = room(x, y);
        if (r > best.r) best = { x, y, r };
      }
    }
  }
  return { x: best.x, y: best.y };
}

// ---------------------------------------------------------------------------------------------------- the numbers
/** FNV-1a, 32 bits: a seed string to a number. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small seeded random source in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seeded value in [0, 1) for a spot, the same whatever order the spots are looked at in. */
function noise(seed: number, x: number, y: number): number {
  let h = seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Sine and cosine of a small angle in degrees by their series (only + and ×, which every engine rounds alike; tilts
// stay under 30°, where the error is below 1e-12). Math.sin may differ in its last bit between engines.
const RAD = Math.PI / 180;
export function sinDeg(deg: number): number {
  const x = deg * RAD;
  const x2 = x * x;
  return x * (1 - (x2 / 6) * (1 - (x2 / 20) * (1 - (x2 / 42) * (1 - (x2 / 72) * (1 - (x2 / 110) * (1 - x2 / 156))))));
}
export function cosDeg(deg: number): number {
  const x = deg * RAD;
  const x2 = x * x;
  return 1 - (x2 / 2) * (1 - (x2 / 12) * (1 - (x2 / 30) * (1 - (x2 / 56) * (1 - (x2 / 90) * (1 - x2 / 132)))));
}
/** asin in degrees by bisection on sinDeg, for 0–1 (to 0.01°). */
function asinDeg(v: number): number {
  if (v >= 1) return 90;
  let a = 0;
  let b = 90;
  for (let i = 0; i < 14; i++) {
    const mid = (a + b) / 2;
    if (sinDeg(mid) < v) a = mid;
    else b = mid;
  }
  return a;
}
