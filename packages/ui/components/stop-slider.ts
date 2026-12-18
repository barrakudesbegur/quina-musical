// A12 · StopSlider's rules (StopSlider.svelte): where each value sits on the rail, where a tap or a drag settles, what
// ‹ › and the arrow keys step to, and which stop the mark rings. Pure: the stops, the steps and the rail's width in.
//
// The rail is not linear in value: its drawn stops are evenly spaced, with half a gap before the first and after the
// last, and the steps between two stops divide that gap evenly (the console's Pace: 30 · 25 · 21 · 19 · 17 · 15 · 14 ·
// 11 s, the stops 30, 21, 17, 14 and 11). A value between two steps sits in proportion between them; beyond the ends,
// on the line the end gap makes, held on the rail.

import type { IconName } from './types.ts';

/** A drawn stop: its value, its icon and its name (spoken, and its title: «Ràpid, 14 s»). */
export interface SliderStop {
  value: number;
  icon: IconName;
  label: string;
}

/** A value and its place on the rail, 0 (left) … 1 (right). */
export interface Knot {
  value: number;
  place: number;
}

/**
 * Every step's place on the rail, left → right. `stops` are the drawn ones and `steps` every value it settles on (the
 * stops among them), both in the rail's order; a step not between two stops is left out.
 */
export function knots(stops: readonly number[], steps: readonly number[]): Knot[] {
  const n = stops.length;
  if (n === 0) return [];
  const out: Knot[] = [];
  for (let i = 0; i < n; i++) {
    const a = stops[i]!;
    const at = (i + 0.5) / n;
    out.push({ value: a, place: at });
    if (i === n - 1) break;
    const b = stops[i + 1]!;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const between = steps.filter((s) => s > lo && s < hi).sort((x, y) => (a > b ? y - x : x - y));
    between.forEach((s, k) => out.push({ value: s, place: at + ((k + 1) / (between.length + 1)) / n }));
  }
  return out;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** A value's place on the rail (0…1): between its two neighbouring steps in proportion; beyond the ends, held on it. */
export function placeOf(value: number, ks: readonly Knot[]): number {
  if (ks.length === 0) return 0.5;
  if (ks.length === 1) return ks[0]!.place;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!;
    const b = ks[i + 1]!;
    const lo = Math.min(a.value, b.value);
    const hi = Math.max(a.value, b.value);
    if (value >= lo && value <= hi) return a.value === b.value ? a.place : a.place + ((value - a.value) / (b.value - a.value)) * (b.place - a.place);
  }
  // Beyond an end: on the end gap's own slope, so it moves off the end stop towards the rail's edge.
  const first = ks[0]!;
  const second = ks[1]!;
  const last = ks.at(-1)!;
  const before = ks.at(-2)!;
  const ascending = last.value > first.value;
  const pastFirst = ascending ? value < first.value : value > first.value;
  const [a, b] = pastFirst ? [first, second] : [before, last];
  return clamp01(a.place + ((value - a.value) / (b.value - a.value)) * (b.place - a.place));
}

/** The step nearest a place on the rail (a tap, a drag); a tie goes to the left one. */
export function nearestStep(place: number, ks: readonly Knot[]): number | null {
  let best: Knot | null = null;
  for (const k of ks) if (!best || Math.abs(k.place - place) < Math.abs(best.place - place) - 1e-9) best = k;
  return best?.value ?? null;
}

/** The next step to the left (`-1`, ‹) or to the right (`1`, ›) of a value, by place; null at that end. */
export function stepFrom(value: number, direction: -1 | 1, ks: readonly Knot[]): number | null {
  const at = placeOf(value, ks);
  const EPS = 1e-6;
  if (direction < 0) return ks.findLast((k) => k.place < at - EPS)?.value ?? null;
  return ks.find((k) => k.place > at + EPS)?.value ?? null;
}

/** The drawn stop nearest a value's place (the handle shows its icon); a tie goes to the left one. */
export function nearestStop(value: number, stops: readonly number[], ks: readonly Knot[]): number | null {
  const at = placeOf(value, ks);
  let best: number | null = null;
  let bestOff = Infinity;
  for (const s of stops) {
    const off = Math.abs(placeOf(s, ks) - at);
    if (off < bestOff - 1e-9) {
      best = s;
      bestOff = off;
    }
  }
  return best;
}

/** How far the mark may sit from a stop's middle and still touch its ring, in px: the ring's 21 px radius (the 26 px
 *  icon, its 4 px gap and the 4 px ring) and the mark's 8 px half-width (stop-slider.css). */
export const RING_REACH_PX = 21 + 8;

/**
 * The stop whose ring the mark visibly touches (the console's: the rail icon Auto's Pace sits on): the nearest stop
 * within `reachPx` of the mark on the rail as drawn (`railPx` wide); none when the mark is clearly between two.
 */
export function ringedStop(mark: number | null, stops: readonly number[], ks: readonly Knot[], railPx: number, reachPx = RING_REACH_PX): number | null {
  if (mark === null || !(railPx > 0)) return null;
  const at = placeOf(mark, ks);
  let best: number | null = null;
  let bestPx = Infinity;
  for (const s of stops) {
    const px = Math.abs(placeOf(s, ks) - at) * railPx;
    if (px <= reachPx && px < bestPx) {
      best = s;
      bestPx = px;
    }
  }
  return best;
}
