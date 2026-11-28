// A long line of text on the projector shrinks to fit, never «…» (D344: the song's title under the drum). From its
// largest size it shrinks until it fits one line, down to a floor that still reads from the back of the tent; below the
// floor it wraps to two balanced lines at the floor's size. Only when even that can't fit (one huge word, or two lines
// too long at the floor) does it go under the floor, to whatever fits: the whole text beats a cut one. Pure: the widths
// come in as a function (render/text-fit.ts measures them on the real fonts), so the tests use made-up ones.

/** The width of `text` on one line at font size `size` (px), everything the line's box needs included. */
export type MeasureText = (text: string, size: number) => number;

/** The sizes a line may take (px): its largest (the agreed look) and the floor it wraps at. */
export interface FitRange {
  max: number;
  min: number;
}

export interface TextFit {
  /** The font size (px), whole pixels. */
  size: number;
  /** 1, or 2 when it wraps (the CSS balances the two lines). */
  lines: 1 | 2;
}

/**
 * The size and line count for `text` in a box `width` px wide. Widths scale with the size (every spacing of the
 * line is in em), so one measurement at the largest size gives the one-line size directly.
 */
export function fitText(text: string, measure: MeasureText, width: number, range: FitRange): TextFit {
  const max = Math.floor(range.max);
  const min = Math.min(Math.floor(range.min), max);
  const natural = measure(text, max);
  if (natural <= width || width <= 0) return { size: max, lines: 1 };
  const oneLine = shrunk(max, natural, width);
  if (oneLine >= min) return { size: oneLine, lines: 1 };
  const twoLines = longestOfBestSplit(text, measure, min);
  if (twoLines === null) return { size: Math.max(1, oneLine), lines: 1 };
  if (twoLines <= width) return { size: min, lines: 2 };
  return { size: Math.max(1, shrunk(min, twoLines, width)), lines: 2 };
}

/** The whole-pixel size at which a line `measured` px wide at `size` fits `width`. */
function shrunk(size: number, measured: number, width: number): number {
  return Math.floor((size * width) / measured);
}

/**
 * The longer line's width at `size` of the most even break of `text` into two lines at a space (what CSS's
 * `text-wrap: balance` picks for two lines), or null for a single word.
 */
export function longestOfBestSplit(text: string, measure: MeasureText, size: number): number | null {
  const words = text.split(' ').filter(Boolean);
  if (words.length < 2) return null;
  let best = Infinity;
  for (let i = 1; i < words.length; i++) {
    const longer = Math.max(measure(words.slice(0, i).join(' '), size), measure(words.slice(i).join(' '), size));
    best = Math.min(best, longer);
  }
  return best;
}
