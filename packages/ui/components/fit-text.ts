// G4 · a sponsor's name plate, its text as large as the plate allows (a sponsor without a sticker file yet: «1701»,
// «S&S», «LocadeAmor»). It wraps only at spaces, never inside a word, and the font shrinks until the longest word fits
// the plate's width and the lines its height, down to `min` px (12 CSS px on the phones, the size a plate's name still
// reads at). If even that is too wide, the plate widens to fit the word rather than cut it. Fitted once the plate has
// a size and the fonts are in, and again whenever the plate's size changes.
//
// Every plate that needs it is fitted together, in lockstep: each try sets every plate's font size, then reads them
// all, so a page of plates costs one layout a try, not one a plate a try (a Premis page with a dozen plates laid the
// whole page out 340 times, 400 ms a step at 4× CPU throttling: the user's "the page freezes", 4 Dec 2026).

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
}

/** Fit every plate's text into it, together: one layout a try (the writes, then the reads). */
function fitPlates(plates: readonly Plate[]): void {
  // Read every box first.
  const boxes = plates.map(({ plate }) => {
    const style = getComputedStyle(plate);
    const width = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = plate.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return { plate, width, height, outer: plate.clientWidth };
  });
  const todo = plates.map((p, i) => ({ ...p, ...boxes[i] })).filter((p) => p.width > 0 && p.height > 0);
  if (!todo.length) return;
  for (const { text } of todo) text.style.webkitLineClamp = 'unset';
  const sizes = largestFits(
    todo.map((p) => ({ min: p.min, max: p.height / 1.05 })),
    (tries) => {
      todo.forEach((p, i) => {
        const size = tries[i];
        if (size != null) p.text.style.fontSize = `${size}px`;
      });
      return todo.map((p, i) => tries[i] != null && p.text.scrollWidth <= p.width + 0.5 && p.text.scrollHeight <= p.height + 0.5);
    },
  );
  todo.forEach((p, i) => {
    p.text.style.fontSize = `${sizes[i]}px`;
  });
  // At the floor a word may still be wider than the plate: the plate widens to it.
  const wide = todo.map((p) => p.text.scrollWidth);
  todo.forEach((p, i) => {
    if (wide[i] > p.width + 0.5) p.plate.style.minWidth = `${Math.ceil(wide[i] + p.outer - p.width)}px`;
    p.text.style.webkitLineClamp = '';
  });
}

/** The plates kept fitted, with the size each was last fitted at. */
const kept = new WeakMap<Element, Plate & { width: number; height: number }>();
let observer: ResizeObserver | null = null;

/** One observer for every plate: a page's plates all come in one callback, and are fitted together. */
function plateObserver(): ResizeObserver {
  observer ??= new ResizeObserver((entries) => {
    const due: Plate[] = [];
    for (const entry of entries) {
      const plate = kept.get(entry.target);
      const box = entry.contentRect;
      if (!plate || !box.width || (box.width === plate.width && box.height === plate.height)) continue;
      plate.width = box.width;
      plate.height = box.height;
      due.push(plate);
    }
    if (due.length) void (document.fonts?.ready ?? Promise.resolve()).then(() => fitPlates(due.filter((p) => p.plate.isConnected)));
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
