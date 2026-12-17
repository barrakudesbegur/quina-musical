// G4 · the geometry and the timing of the phone's endless sponsor list (SponsorLoop; ANIMATIONS.md › logo-drift): its
// lines, how long one lap is, which copies of the list stand where, and the drift's speed as it starts and stops. Pure.
//
// The finger and the inertia are the browser's own scrolling: the list sits in the middle of a runway far longer than
// anyone can fling through, and a few copies of it stand at whole laps near the middle of the view. A lap is a whole
// number of pixels, so a copy one lap on draws exactly what the one before it did, and the scroll can go back to the
// runway's middle by whole laps without moving a pixel on screen.
//
// Places are px down the runway's lap 0: the list's first line is at 0, the same line of copy n at n × lap.

/** The loop's fixed numbers (its speed is the app's: SponsorLoop's `drift`). */
export const SPONSOR_LOOP = Object.freeze({
  /** The runway's half, px: how far the scroll can go either way from its middle. The fastest flings cover some 10–20
   * thousand px, and it goes back to the middle whenever it rests past `recentrePx`. */
  runwayPx: 200_000,
  recentrePx: 40_000,
  /** How far the drift's one animation reaches either way, px: more than an hour at its speed before it needs folding. */
  driftSpanPx: 100_000,
  /** At least this much list beyond the view, either way, for the frames a fast fling runs ahead of the page's script. */
  marginPx: 400,
  /** Each copy is cut into layers about this tall (whole lines): iOS keeps a tall layer as tiles, which it only fills as
   * the page's script runs, and nothing runs while the list drifts; a layer this size it keeps whole. */
  layerPx: 400,
  /** A lap's multiple, px: a whole number of device pixels at every phone's density (2.625, 2.75, 3, 3.5…). */
  lapStepPx: 8,
  /** While it drifts by itself the copies are looked at this often, ms (the margin is many seconds of drift). */
  checkMs: 4_000,
});

/** The drift's speed: px a second, and how long it takes to reach it and to stop, ms. */
export interface LoopDrift {
  pxPerSec: number;
  easeInMs: number;
  easeOutMs: number;
}

/** One line of the list: its stickers' indices [from, to), its place and height, px. */
export interface LoopLine {
  from: number;
  to: number;
  top: number;
  height: number;
}

/** A few lines together, one layer: its place, and its lines. */
export interface LoopChunk {
  top: number;
  lines: LoopLine[];
}

/** The centred wrapping flow's lines (as `.sponsor-list`'s flex-wrap breaks them): as many stickers as fit the width,
 * the same gap both ways, a line as tall as its tallest sticker. */
export function loopLines(sizes: readonly { width: number; height: number }[], width: number, gap: number): LoopLine[] {
  const lines: LoopLine[] = [];
  let used = 0;
  sizes.forEach((size, i) => {
    const line = lines.at(-1);
    if (line && used + gap + size.width <= width) {
      used += gap + size.width;
      line.to = i + 1;
      line.height = Math.max(line.height, size.height);
      return;
    }
    used = size.width;
    lines.push({ from: i, to: i + 1, top: line ? line.top + line.height + gap : 0, height: size.height });
  });
  return lines;
}

/** The list's height, px (no gap after its last line). */
export function loopHeight(lines: readonly LoopLine[]): number {
  const last = lines.at(-1);
  return last ? last.top + last.height : 0;
}

/** The lines in layers at most `layerPx` tall (a taller line is a layer alone), from the first: one that is full never
 * changes as more lines come. */
export function loopChunks(lines: readonly LoopLine[], layerPx: number): LoopChunk[] {
  const chunks: LoopChunk[] = [];
  for (const line of lines) {
    const chunk = chunks.at(-1);
    if (chunk && line.top + line.height - chunk.top <= layerPx) chunk.lines.push(line);
    else chunks.push({ top: line.top, lines: [line] });
  }
  return chunks;
}

/** One lap, px: the list and the gap before it comes round again, up to the next multiple of `stepPx`. */
export function lapOf(height: number, gap: number, stepPx: number): number {
  return Math.ceil((height + gap) / stepPx) * stepPx;
}

/** How many copies of the list are needed so the view always has `margin` px of list beyond it, either way: 2 for a list
 * longer than the view and its margins. */
export function loopCopies(lap: number, view: number, margin: number): number {
  return Math.max(2, 1 + Math.ceil((view + 2 * margin) / lap));
}

/**
 * Which lap each copy stands on, for a view whose middle is at `centre`: the run of laps that reaches furthest past both
 * its ends. A copy keeps its lap while that lap is in the run, so moving on moves one copy, the one furthest behind.
 */
export function loopSlots(centre: number, lap: number, copies: number): number[] {
  const first = Math.round(centre / lap - copies / 2);
  return Array.from({ length: copies }, (_, copy) => first + modulo(copy - first, copies));
}

/** The line at a place of the runway, and where its middle is on the same lap. */
export function lineAt(place: number, lines: readonly LoopLine[], lap: number): { line: number; centre: number } | null {
  if (!lines.length) return null;
  const at = modulo(place, lap);
  let line = lines.findIndex((l) => at < l.top + l.height);
  if (line === -1) line = lines.length - 1;
  return { line, centre: place - at + lines[line].top + lines[line].height / 2 };
}

/** `px` less its whole laps, 0 up to a lap: what's left once it goes back towards the middle without moving a pixel. */
export function lapsOut(px: number, lap: number): number {
  return px - Math.round(px / lap) * lap || 0;
}

/** The drift's speed `ms` into a change from one speed to another over `overMs`, px/s (a smoothstep: no jolt either end). */
export function driftSpeed(from: number, to: number, ms: number, overMs: number): number {
  const k = overMs > 0 ? Math.min(1, Math.max(0, ms / overMs)) : 1;
  return from + (to - from) * k * k * (3 - 2 * k);
}

/**
 * Which way the list is going, from its scroll's steps: 1 down the list (it moves up the screen), −1 back up it. It
 * turns once the steps the other way add up to `turnPx`, so a finger's tremble as it lifts isn't a turn.
 */
export function headingAfter(state: { heading: 1 | -1; back: number }, step: number, turnPx = 4): { heading: 1 | -1; back: number } {
  if (step === 0) return state;
  if (Math.sign(step) === state.heading) return { heading: state.heading, back: 0 };
  const back = state.back + Math.abs(step);
  return back >= turnPx ? { heading: state.heading === 1 ? -1 : 1, back: 0 } : { heading: state.heading, back };
}

function modulo(n: number, by: number): number {
  return ((n % by) + by) % by;
}
