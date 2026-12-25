// The Shuffle on the projector (ANIMATIONS.md `shuffle`): its steps on the engine's clock, and the wall the covers rise
// into. How they move is model/vortex.ts. The engine's window (`startAtMs`/`endAtMs`) plays SHUFFLE_MOTION's seconds
// (packages/rules/shuffle-motion.ts, the engine's own length), so everything is timed from the show's clock. Pure.
import { SHUFFLE_MOTION, isQuickShuffle } from '../../../packages/rules/shuffle-motion.ts';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The steps of the Shuffle. `before`: scheduled, not started; `swirl`: the covers rise and the vortex takes them;
 * `lock`: the ring is whole and slows down; `done`: over, the drum at rest. */
export type ShufflePhase = 'before' | 'swirl' | 'lock' | 'done';

export interface ShuffleTimeline {
  startAtMs: number;
  endAtMs: number;
}

/** Columns and rows that give `count` square tiles the biggest size inside `width` × `height`. */
export function gridShape(count: number, width: number, height: number): { cols: number; rows: number; tile: number } {
  if (count <= 0 || width <= 0 || height <= 0) return { cols: 0, rows: 0, tile: 0 };
  let best = { cols: 1, rows: count, tile: Math.min(width, height / count) };
  for (let cols = 2; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const tile = Math.min(width / cols, height / rows);
    if (tile > best.tile) best = { cols, rows, tile };
  }
  return best;
}

/** A square cell of the wall: its top-left corner and size (px). */
export interface Tile {
  x: number;
  y: number;
  size: number;
}

/** `count` tiles in a centred grid that fills `area`, `gapRatio` of each cell left empty. */
export function gridTiles(count: number, area: Rect, gapRatio = 0.1): Tile[] {
  const { cols, rows, tile } = gridShape(count, area.width, area.height);
  if (tile <= 0) return [];
  const size = tile * (1 - gapRatio);
  const x0 = area.x + (area.width - cols * tile) / 2 + (tile - size) / 2;
  const y0 = area.y + (area.height - rows * tile) / 2 + (tile - size) / 2;
  // The last row is centred too.
  const last = (rows - 1) * cols;
  const shift = ((rows * cols - count) * tile) / 2;
  return Array.from({ length: count }, (_, i) => ({ x: x0 + (i % cols) * tile + (i >= last ? shift : 0), y: y0 + Math.floor(i / cols) * tile, size }));
}

/** The show clock's `nowMs` as seconds into SHUFFLE_MOTION (below 0 before it starts, its whole length and past at its end). */
export function shuffleSecAt({ startAtMs, endAtMs }: ShuffleTimeline, nowMs: number): number {
  const { totalSec, lockSec } = SHUFFLE_MOTION;
  if (nowMs >= endAtMs) return totalSec + (nowMs - endAtMs) / 1000;
  if (nowMs < startAtMs) return (nowMs - startAtMs) / 1000;
  // A quick one is only the drum, from its lock to its rest.
  const from = isQuickShuffle({ startAtMs, endAtMs }) ? lockSec : 0;
  return from + ((nowMs - startAtMs) / (endAtMs - startAtMs)) * (totalSec - from);
}

export function shufflePhaseAt(timeline: ShuffleTimeline, nowMs: number): ShufflePhase {
  const t = shuffleSecAt(timeline, nowMs);
  if (t < 0) return 'before';
  if (t < SHUFFLE_MOTION.lockSec) return 'swirl';
  return t < SHUFFLE_MOTION.totalSec ? 'lock' : 'done';
}
