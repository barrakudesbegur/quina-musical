// Fitting the scenes to the screen (29 Nov, the user's F7; D276): the projected picture is the whole screen, so the box
// the scenes are laid out in IS the screen. It is scaled so the reference box (1440×1080, the boards') just fits, and
// then is as big as the screen at that scale: 1080 box px high and as wide as the screen (1440 at 4:3, 1728 at 16:10,
// 1920 at 16:9, 2560 at 2560×1080), or 1440 wide and taller on a screen taller than 4:3. Nothing is letterboxed. Pure.

export interface BoxFit {
  /** Screen px per box px. */
  scale: number;
  /** The box, in box px: the whole screen, never smaller than the reference box. */
  width: number;
  height: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function fitBox(viewWidth: number, viewHeight: number, boxWidth: number, boxHeight: number): BoxFit {
  if (viewWidth <= 0 || viewHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) return { scale: 0, width: boxWidth, height: boxHeight };
  const scale = Math.min(viewWidth / boxWidth, viewHeight / boxHeight);
  return { scale, width: Math.max(boxWidth, round2(viewWidth / scale)), height: Math.max(boxHeight, round2(viewHeight / scale)) };
}

/**
 * A paper rain's piece count on a canvas `width` px wide, for `count` pieces per reference box width: a wider screen's
 * rain (16:10, 16:9: the canvas is the whole screen) is as dense as the 4:3 one, never sparser.
 */
export function paperCount(count: number, width: number, boxWidth: number): number {
  if (boxWidth <= 0 || !(width > boxWidth)) return count;
  return Math.round((count * width) / boxWidth);
}

/** The drum's band on the screen (px): the whole width, at the box's band height. */
export function bandOnScreen(fit: BoxFit, band: { top: number; height: number }): { top: number; height: number } {
  return { top: band.top * fit.scale, height: band.height * fit.scale };
}

/**
 * The credits' loop (`credits`): the list drawn twice, one under the other `gapPx` apart, rolling up by one list and its
 * gap, then starting over, so it is seamless and the window is full from the first frame. `distancePx` and `ms` at
 * `pxPerSec`; null when the list fits the `viewPx` window (it stands still).
 */
export function creditsLoop(contentPx: number, gapPx: number, viewPx: number, pxPerSec: number): { distancePx: number; ms: number } | null {
  if (contentPx <= viewPx || pxPerSec <= 0) return null;
  const distancePx = contentPx + gapPx;
  return { distancePx, ms: Math.round((distancePx / pxPerSec) * 1000) };
}

/**
 * The credits under reduced motion: still pages of whole rows (`rows`: each row's top and height, px, in order), as
 * many rows on a page as fit `capacityPx` (a row taller than that is a page alone). Row indices per page.
 */
export function creditsPages(rows: readonly { top: number; height: number }[], capacityPx: number): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let from = 0;
  rows.forEach((row, i) => {
    if (page.length && row.top + row.height - from > capacityPx) {
      pages.push(page);
      page = [];
    }
    if (!page.length) from = row.top;
    page.push(i);
  });
  if (page.length) pages.push(page);
  return pages;
}
