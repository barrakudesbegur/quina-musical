// G4 · the sponsor sticker wall (D309, D339, D342): every sponsor's prepared sticker (D328) in one row or two, panning
// slowly without end, for the projector before the night (one row) and the Break (two rows, D339: "make that sponsors
// are placed like briks in a wall, the top layer centered on the touching points on the ones below. and for every
// round they shuffle order"). All stickers at one zoom, their natural size × it (D336), so their sizes stay exactly in
// proportion: the zoom fits the tallest sticker to its row's height. The gap between the rows is the gap between
// stickers in a row (D342).
//
// The wall is a loop of laps (D342: "it should show a logo there as well, and can be half outside the screen... they
// should pan seamlesly"), the same method as the board's (Projector-Descans-D342, the board agent's gen_b4.py `lap_w`):
// - one lap is the round's shuffled sequence; an odd count is laid twice in a row (a two-lap loop), so bricks and top
//   stickers always pair up and no joint is ever empty;
// - the lap starts with a brick at 0 and a top sticker on the joint after it; then, again and again, the next brick
//   and the next top sticker are taken from the next `window` in the order, the pair whose fit is closest: the brick
//   between the last top sticker and the new one at least as wide as their average (else its joint widens by what's
//   missing), as little slack as can be, the fewest places moved;
// - the lap's last top sticker sits on the joint between its last brick and the next lap's first (that gap widened if
//   the two top stickers need it, as any other), so the seam is an ordinary joint;
// - a top sticker sits half a gap after the brick before it: where the gap after a brick widened, it is that far from
//   the brick before, not in the widened gap's middle (as the board);
// - of the windows 3 to 12, the lap whose gaps stray least from the one gap (both rows, the seam included) wins.
// Every top sticker is centred on its joint, so the top row's gaps vary with the bricks under them, and a few bottom
// gaps widen where no pair fits. The rows are one gap apart, the gap in a row (D342).
//
// Pure and deterministic: no DOM, no clock, no Math.random. The same seed (the round) gives the same wall on the
// projector and after a reload.
import { hashString, mulberry32, referenceArea } from './sticker-collage.ts';

export interface WallSticker {
  /** Carried to its placement (the sponsor's index or id). */
  id: string;
  /** The sticker file's natural size, px. None: a sponsor without a logo (its name), which gets the set's average
   * area at `aspect`. */
  width?: number;
  height?: number;
  aspect?: number;
}

export interface WallOptions {
  /** 1: a strip (before the night); 2: the Break's brick wall (D339). */
  rows: 1 | 2;
  /** The wall's height, px: both rows and the gap between them. */
  height: number;
  /** Between neighbours in a row, and between the two rows (D342), px. */
  gap: number;
}

export interface WallPlacement {
  id: string;
  /** Its index in the input. */
  index: number;
  /** 0 the bottom row, 1 the top. */
  row: 0 | 1;
  /** Its box in one period of the wall, px: left and top, size at the wall's zoom. A top sticker's box may start
   * before 0 or end past `period`: the wall repeats every `period`, so the copies either side carry the rest. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise (CSS `rotate`) about its centre: the Break's small tilt (WALL_TILTS), 0 in a one-row strip. */
  rotation: number;
}

export interface Wall {
  /** Left to right per row (the bottom row's first at x 0). A sponsor may appear more than once (a short list repeats). */
  placed: WallPlacement[];
  /** One loop's length, px: the wall repeats every `period`. */
  period: number;
  /** The one zoom: each sticker's natural size × this. */
  zoom: number;
}

/** A name sticker's shape: the projector's tile, 240 × 150. */
const NAME_ASPECT = 1.6;
/** The Break's tilts, degrees, in turn along each row (the board's gen_b4.py wall4: ±2° at most); the order is the
 * round's shuffle, so the tilts are seeded with it. */
export const WALL_TILTS = Object.freeze([-2, 1, -1, 2, 0, -2, 1]);
/** The windows tried (how many of the next stickers in the order each pair may come from); the evenest lap wins. */
const WINDOWS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/** The list in a seeded order (Fisher–Yates on the seed's own random source): the same seed, the same order. */
export function seededOrder<T>(list: readonly T[], seed: string): T[] {
  const out = [...list];
  const random = mulberry32(hashString(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The seed for a round's wall (D339: shuffled for every round): the same round, the same order. */
export const wallSeed = (round: number | string): string => `sponsor-wall:${round}`;

interface Laid {
  /** Input indices and their left edges, left to right from x 0. */
  bottom: { index: number; x: number }[];
  /** Input index and centre, left to right: top sticker k on the joint after brick k. */
  top: { index: number; centre: number }[];
  period: number;
}

/** The wall for these stickers, in their given order (shuffle them first with `seededOrder`). A top sticker's centre
 * may pass `period` (the seam's): the next copy carries it. */
export function stickerWall(stickers: readonly WallSticker[], o: WallOptions): Wall {
  if (!stickers.length) return { placed: [], period: 0, zoom: 0 };
  const reference = referenceArea(stickers);
  const natural = stickers.map((s) => {
    if (s.width && s.height && s.width > 0 && s.height > 0) return { width: s.width, height: s.height };
    const aspect = s.aspect && s.aspect > 0 ? s.aspect : NAME_ASPECT;
    const width = Math.sqrt(reference * aspect);
    return { width, height: width / aspect };
  });
  const g = o.gap;
  const rowHeight = o.rows === 2 ? (o.height - g) / 2 : o.height;
  const zoom = rowHeight / Math.max(...natural.map((n) => n.height));
  const widths = natural.map((n) => n.width * zoom);
  const heights = natural.map((n) => n.height * zoom);

  let laid: Laid;
  if (o.rows === 1) {
    let x = 0;
    const bottom = stickers.map((_, index) => {
      const at = { index, x };
      x += widths[index] + g;
      return at;
    });
    laid = { bottom, top: [], period: x };
  } else {
    // an odd count laid twice in a row: bricks and top stickers pair up
    const sequence = stickers.map((_, i) => i);
    if (sequence.length % 2) sequence.push(...sequence);
    const laps = WINDOWS.map((window) => lap(sequence, widths, g, window));
    laid = laps.reduce((best, l) => (l.uneven < best.uneven - 1e-9 ? l : best));
  }

  // Two rows (the board's wall4): the top row hangs from one line, every top sticker's bottom on it; the bottom row
  // stands one gap under that line, every brick's top on it, so the two rows are the x gap apart everywhere (D342). The
  // stickers tilt by the board's cycle, the bricks from its start, the top row three on. A strip: centred, no tilt.
  const two = o.rows === 2;
  const tilt = (k: number) => (two ? WALL_TILTS[k % WALL_TILTS.length] : 0);
  const placed: WallPlacement[] = [];
  laid.bottom.forEach(({ index: i, x }, k) => {
    placed.push({ id: stickers[i].id, index: i, row: 0, x, y: two ? rowHeight + g : (rowHeight - heights[i]) / 2, width: widths[i], height: heights[i], rotation: tilt(k) });
  });
  laid.top.forEach((t, k) => {
    placed.push({ id: stickers[t.index].id, index: t.index, row: 1, x: t.centre - widths[t.index] / 2, y: rowHeight - heights[t.index], width: widths[t.index], height: heights[t.index], rotation: tilt(k + 3) });
  });
  return { placed, period: laid.period, zoom };
}

/** One lap for a window (the board's `lap_w`): the bricks with their gaps, the top stickers on their joints, the lap's
 * length, and how far its gaps stray from the one gap (`uneven`, px summed over both rows and the seam). */
function lap(sequence: readonly number[], widths: readonly number[], g: number, window: number): Laid & { uneven: number } {
  const queue = [...sequence];
  const bottom: { index: number; x: number }[] = [];
  const top: { index: number; centre: number }[] = [];
  const first = queue.shift()!;
  bottom.push({ index: first, x: 0 });
  let joint = widths[first] + g / 2;
  top.push({ index: queue.length ? queue.shift()! : first, centre: joint });
  while (queue.length) {
    const last = widths[top[top.length - 1].index];
    const near = queue.slice(0, window);
    let best: { key: [number, number, number]; i: number; j: number; slack: number } | null = null;
    for (let i = 0; i < near.length; i++) {
      for (let j = 0; j < near.length; j++) {
        if (i === j && near.length > 1) continue;
        // the brick under the joint between the last top sticker and this one, against their average width
        const slack = widths[near[i]] - (last + widths[near[j]]) / 2;
        const key: [number, number, number] = [slack < 0 ? 1 : 0, Math.abs(slack), i + j];
        if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && (key[1] < best.key[1] - 1e-9 || (Math.abs(key[1] - best.key[1]) <= 1e-9 && key[2] < best.key[2])))) best = { key, i, j, slack };
      }
    }
    const { i, j, slack } = best!;
    const brick = queue[i];
    const above = queue[j];
    for (const k of [i, j].sort((a, b) => b - a)) queue.splice(k, 1);
    // a brick too narrow for the two top stickers either side of its joint: its gap before it widens by what's missing
    const x = joint + g / 2 + Math.max(0, -slack);
    bottom.push({ index: brick, x });
    joint = x + widths[brick] + g / 2;
    top.push({ index: above, centre: joint });
  }
  // the seam: the last top sticker on the joint between the last brick and the next lap's first, widened if need be
  const end = bottom[bottom.length - 1];
  const need = (widths[top[top.length - 1].index] + widths[top[0].index]) / 2 + g;
  const have = g / 2 + widths[bottom[0].index] + g / 2;
  // As every other joint: the top sticker half a gap after its brick, and the gap after it widened by the shortfall.
  // (gen_b4.py puts it in the middle of the widened gap, which leaves the two top stickers overlapping by half the
  // shortfall when a pair doesn't fit at the seam.)
  const extra = Math.max(0, need - have);
  const lastRight = end.x + widths[end.index];
  top[top.length - 1].centre = lastRight + g / 2;
  const period = lastRight + g + extra;
  // how uneven: every top gap and every bottom gap's distance from the one gap, the seam's too
  let uneven = 0;
  for (let k = 0; k < top.length; k++) {
    const a = top[k];
    const b = k + 1 < top.length ? top[k + 1] : { ...top[0], centre: top[0].centre + period };
    uneven += Math.abs(b.centre - widths[b.index] / 2 - (a.centre + widths[a.index] / 2) - g);
  }
  for (let k = 0; k < bottom.length; k++) {
    const nextX = k + 1 < bottom.length ? bottom[k + 1].x : period;
    uneven += Math.abs(nextX - (bottom[k].x + widths[bottom[k].index]) - g);
  }
  return { bottom, top, period, uneven };
}

/** One still page of the wall (reduced motion): its span of one period, px, and the stickers wholly inside it. */
export interface WallPage {
  start: number;
  end: number;
  placed: WallPlacement[];
}

/**
 * The wall as still pages of whole stickers (reduced motion: no sticker cut at a page's edges): runs of the bottom row
 * that fit `viewPx`, each with the top stickers wholly over it. Every bottom sticker is on one page; a top sticker
 * across two pages' edge waits for the pan (it is on neither). One sticker wider than the view is a page alone.
 */
export function wallPages(wall: Wall, viewPx: number): WallPage[] {
  const bottom = wall.placed.filter((p) => p.row === 0).sort((a, b) => a.x - b.x);
  const top = wall.placed.filter((p) => p.row === 1);
  const pages: WallPage[] = [];
  let run: WallPlacement[] = [];
  const close = () => {
    if (!run.length) return;
    const start = run[0].x;
    const end = run[run.length - 1].x + run[run.length - 1].width;
    pages.push({ start, end, placed: [...run, ...top.filter((t) => t.x >= start - 1e-9 && t.x + t.width <= end + 1e-9)] });
    run = [];
  };
  for (const p of bottom) {
    if (run.length && p.x + p.width - run[0].x > viewPx) close();
    run.push(p);
  }
  close();
  return pages;
}

/**
 * How many times the wall repeats in one loop of the pan, so a loop is never narrower than the strip and no gap ever
 * shows at its end (as the logo strip's `loopRepeats`): 1 for a long wall, more for a short one.
 */
export function wallRepeats(period: number, viewPx: number): number {
  if (!(period > 0) || !(viewPx > 0)) return 1;
  return Math.max(1, Math.ceil(viewPx / period));
}
