// G4 · a sponsor's name plate, its text as large as the plate allows (a sponsor without a sticker file yet: «1701»,
// «S&S», «LocadeAmor»). It wraps only at spaces, never inside a word, and the font shrinks until the longest word fits
// the plate's width and the lines its height, down to `min` px (12 CSS px on the phones, the size a plate's name still
// reads at). If even that is too wide, the plate widens to fit the word rather than cut it. Fitted once the plate has
// a size and the fonts are in, and again whenever the plate's size changes.
//
// Measure each name once in a reference font size. All the trial sizes then use the same glyph widths in memory.
// Changing the DOM at each trial once caused hundreds of layouts on a single page of prizes.
import { measureLineStats, prepareWithSegments } from '@chenglou/pretext';

/** A plate's font sizes to try, px. */
export interface FitRange {
  min: number;
  max: number;
}

/**
 * The largest font size in each [min, max] (to 0.5 px) at which it fits; `min` when none does. `fitsAll` is asked for
 * every plate at once: a size for each plate still searching, null for one already done. Pure.
 */
export function largestFits(ranges: readonly FitRange[], fitsAll: (sizes: readonly (number | null)[]) => readonly boolean[]): number[] {
  const lo = ranges.map((r) => r.min);
  const hi = ranges.map((r) => r.max);
  const done = ranges.map((r) => r.max <= r.min);
  // The ceiling first: most short names fit at it.
  const ceiling = ranges.map((r, i) => (done[i] ? null : r.max));
  if (ceiling.some((s) => s !== null)) {
    const fits = fitsAll(ceiling);
    ranges.forEach((r, i) => {
      if (ceiling[i] !== null && fits[i]) {
        lo[i] = r.max;
        done[i] = true;
      }
    });
  }
  for (;;) {
    const sizes = ranges.map((_, i) => (done[i] || hi[i] - lo[i] <= 0.5 ? null : (lo[i] + hi[i]) / 2));
    if (sizes.every((s) => s === null)) break;
    const fits = fitsAll(sizes);
    sizes.forEach((size, i) => {
      if (size === null) return;
      if (fits[i]) lo[i] = size;
      else hi[i] = size;
    });
  }
  return ranges.map((r, i) => Math.max(r.min, lo[i]));
}

/** A plate to fit: `text` is its only child. */
interface Plate {
  plate: HTMLElement;
  text: HTMLElement;
  min: number;
  width: number;
  height: number;
}

const REFERENCE = 64;
const LEADING = 1.05;

/** Read every name and plate before writing any size. A larger reference font limits rounding
 *  error when scaling the width. A whole word has to fit even if Pretext could split it. */
function fitPlates(plates: readonly Plate[]): void {
  const todo = plates.map(({ plate, text, min, width, height }) => {
    const style = getComputedStyle(text);
    const prepared = prepareWithSegments(text.textContent ?? '', `${style.fontWeight} ${REFERENCE}px ${style.fontFamily}`);
    const longest = Math.max(...Array.from(prepared.widths));
    return { plate, text, min, prepared, longest, width, height, outer: plate.offsetWidth };
  });
  const sizes = largestFits(
    todo.map((p) => ({ min: p.min, max: p.height / LEADING })),
    (tries) => todo.map((p, i) => {
      const size = tries[i];
      if (size == null) return false;
      const available = (p.width - 0.5) * REFERENCE / size;
      if (p.longest > available) return false;
      const { lineCount } = measureLineStats(p.prepared, available);
      return lineCount <= 3 && Math.ceil(size * LEADING) * lineCount <= p.height + 0.5;
    }),
  );
  todo.forEach((p, i) => {
    p.text.style.fontSize = `${sizes[i]}px`;
    const word = p.longest * p.min / REFERENCE;
    if (word > p.width) p.plate.style.minWidth = `${Math.ceil(word + 1 + p.outer - p.width)}px`;
  });
}

/** The plates kept fitted, with the size each was last fitted at. */
const kept = new WeakMap<Element, Plate>();
let observer: ResizeObserver | null = null;

/** One observer for every plate: a page's plates all come in one callback, and are fitted together. */
function plateObserver(): ResizeObserver {
  observer ??= new ResizeObserver((entries) => {
    const due: Plate[] = [];
    for (const entry of entries) {
      const plate = kept.get(entry.target);
      const box = entry.contentRect;
      if (!plate || !box.width || !box.height || (box.width === plate.width && box.height === plate.height)) continue;
      plate.width = box.width;
      plate.height = box.height;
      due.push(plate);
    }
    if (due.length) void document.fonts.ready.then(() => {
      // A plate may need to widen at the smallest font. Keep that write out of resize delivery.
      requestAnimationFrame(() => fitPlates(due.filter((p) => kept.get(p.plate) === p && p.plate.isConnected)));
    });
  });
  return observer;
}

/** Keep `plate`'s text fitted: now (once the fonts are in) and on every resize. Returns the stop. */
export function keepFitted(plate: HTMLElement, text: HTMLElement, min = 12): () => void {
  if (typeof ResizeObserver !== 'function') return () => {};
  kept.set(plate, { plate, text, min, width: 0, height: 0 });
  const shared = plateObserver();
  shared.observe(plate);
  return () => {
    shared.unobserve(plate);
    kept.delete(plate);
  };
}
