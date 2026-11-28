// G4 · the sponsor sticker wall (D309, D339): every sponsor's prepared sticker (D328) in one row or two, panning
// slowly without end, for the projector before the night (one row) and the Break (two rows, D339: "make that sponsors
// are placed like briks in a wall, the top layer centered on the touching points on the ones below. and for every
// round they shuffle order"). All stickers at one zoom, their natural size × it (D336), so their sizes stay exactly in
// proportion: the zoom fits the tallest sticker to its row's height.
//
// The brick bond: the stickers go about in the shuffled order (each place looks at the next four), the top row first.
// A top sticker is always centred on a joint of the bottom row (the middle of the gap between two bottom stickers),
// clear of the top sticker before it by `gap`: of the next four, the widest that sits on the next joint, else the first
// that sits on the joint after it (it skips one, never two). When none does, the widest of the next four goes on the
// bottom row, which makes the next joint. Two top stickers on neighbouring joints fit only when the bottom sticker
// between them is at least as wide as their average, so the wide stickers (wordmarks) end up mostly below and the
// narrow ones (badges) above: the top row holds about two thirds of the bottom's width, with gaps where a joint was
// skipped. That's the closest a centred-on-the-joint rule allows with these widths. The loop: the wall repeats every `period` (the bottom row's
// length with its gap, so the seam is an ordinary joint), and while the top row's last sticker would overlap the next
// copy's first, it is laid on the bottom row instead, so the pan has no seam or jump.
//
// Pure and deterministic: no DOM, no clock, no Math.random. The same seed (the round) gives the same order on the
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
  /** Between neighbours in a row, px (the joint a top sticker centres on is the middle of it). */
  gap: number;
  /** Between the two rows, px. */
  rowGap: number;
}

export interface WallPlacement {
  id: string;
  /** Its index in the input. */
  index: number;
  /** 0 the bottom row, 1 the top. */
  row: 0 | 1;
  /** Its box in one period of the wall, px: left and top, size at the wall's zoom. A top sticker's box may start
   * before 0 or end past `period`: the next copy is drawn `period` to the right. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Wall {
  /** In the order they go on (left to right per row). */
  placed: WallPlacement[];
  /** One loop's length, px: the wall repeats every `period`. */
  period: number;
  /** The one zoom: each sticker's natural size × this. */
  zoom: number;
}

/** A name sticker's shape: the projector's tile, 240 × 150. */
const NAME_ASPECT = 1.6;
/** A top sticker that would skip more joints than this goes to the bottom row instead. */
const MAX_SKIP = 1;
/** How many of the next stickers in the shuffled order are looked at for each place (the rest keep their order). */
const LOOK_AHEAD = 4;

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

/** The wall for these stickers, in their given order (shuffle them first with `seededOrder`). */
export function stickerWall(stickers: readonly WallSticker[], o: WallOptions): Wall {
  if (!stickers.length) return { placed: [], period: 0, zoom: 0 };
  const reference = referenceArea(stickers);
  const natural = stickers.map((s) => {
    if (s.width && s.height && s.width > 0 && s.height > 0) return { width: s.width, height: s.height };
    const aspect = s.aspect && s.aspect > 0 ? s.aspect : NAME_ASPECT;
    const width = Math.sqrt(reference * aspect);
    return { width, height: width / aspect };
  });
  const rows = o.rows === 2 && stickers.length >= 3 ? 2 : 1;
  const rowHeight = rows === 2 ? (o.height - o.rowGap) / 2 : o.height;
  const zoom = rowHeight / Math.max(...natural.map((n) => n.height));
  const sized = natural.map((n) => ({ width: n.width * zoom, height: n.height * zoom }));
  const g = o.gap;

  // Rows as lists of input indices; the top row's centres, one per top sticker. `low`: stickers kept on the bottom row.
  let bottom: number[] = [];
  let top: { index: number; centre: number }[] = [];
  const lay = (low: ReadonlySet<number>): number => {
    bottom = [];
    top = [];
    let bottomRight = -g; // the right edge of the bottom row so far (its next sticker starts at bottomRight + g)
    let topRight = -Infinity;
    const joints: number[] = []; // the bottom row's joints so far, left to right
    let nextJoint = 0; // the first joint a top sticker may still use
    const waiting = stickers.map((_, i) => i);
    while (waiting.length) {
      const near = waiting.slice(0, LOOK_AHEAD);
      // The top row first: of the next few stickers, the widest that sits on the next joint, clear of the top sticker
      // before it by the gap; else the first that sits on the joint after it.
      let up = -1;
      let at = -1;
      if (rows === 2 && bottom.length >= 2) {
        const fits = (i: number, j: number) => !low.has(i) && j < joints.length && joints[j] - sized[i].width / 2 >= topRight + g - 1e-9;
        for (let j = nextJoint; j <= nextJoint + MAX_SKIP && up < 0; j++) {
          near.forEach((i, k) => {
            if (fits(i, j) && (up < 0 || sized[i].width > sized[near[up]].width)) {
              up = k;
              at = j;
            }
          });
        }
      }
      if (up >= 0) {
        const i = waiting.splice(up, 1)[0];
        top.push({ index: i, centre: joints[at] });
        topRight = joints[at] + sized[i].width / 2;
        nextJoint = at + 1;
        continue;
      }
      // Else the widest of the next few goes on the bottom row: it makes the next joint, as far right as it can.
      let wide = 0;
      near.forEach((i, k) => {
        if (sized[i].width > sized[near[wide]].width) wide = k;
      });
      const i = waiting.splice(wide, 1)[0];
      if (bottom.length) joints.push(bottomRight + g / 2);
      bottom.push(i);
      bottomRight += g + sized[i].width;
    }
    return bottomRight + g;
  };

  // The seam: while the top row's last sticker would overlap the next copy's first, it goes to the bottom row.
  const low = new Set<number>();
  let period = lay(low);
  while (top.length) {
    const first = top[0];
    const last = top[top.length - 1];
    const firstLeft = first.centre - sized[first.index].width / 2;
    const lastRight = last.centre + sized[last.index].width / 2;
    if (lastRight + g <= period + firstLeft + 1e-9) break;
    low.add(last.index);
    period = lay(low);
  }

  const bandTop = (row: 0 | 1) => (rows === 2 && row === 0 ? rowHeight + o.rowGap : 0);
  const placed: WallPlacement[] = [];
  let x = 0;
  for (const i of bottom) {
    const { width, height } = sized[i];
    placed.push({ id: stickers[i].id, index: i, row: 0, x, y: bandTop(0) + (rowHeight - height) / 2, width, height });
    x += width + g;
  }
  for (const t of top) {
    const { width, height } = sized[t.index];
    placed.push({ id: stickers[t.index].id, index: t.index, row: 1, x: t.centre - width / 2, y: bandTop(1) + (rowHeight - height) / 2, width, height });
  }
  return { placed, period, zoom };
}

/**
 * How many times the wall repeats in one loop of the pan, so a loop is never narrower than the strip and no gap ever
 * shows at its end (as the logo strip's `loopRepeats`): 1 for a long wall, more for a short one.
 */
export function wallRepeats(period: number, viewPx: number): number {
  if (!(period > 0) || !(viewPx > 0)) return 1;
  return Math.max(1, Math.ceil(viewPx / period));
}
