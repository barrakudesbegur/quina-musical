// G4 · the sponsor stickers' common scale (D328, D336), the TypeScript side of tools/logos/prepare.py: the same numbers
// (sticker-sizing.json, which prepare.py reads too) and the same sizing, so a logo added in Admin on the night becomes a
// sticker exactly as the edition's were made: die-cut.ts with a `rim` px rim, sized by the "logo soup" normalisation
// measured on the sticker itself. The screens never cut or resize a sticker: they draw each file at its natural size ×
// one zoom (sticker-collage.ts, sticker-wall.ts), so this is the only place a sticker's size is decided.
// Pure: RGBA pixels in and out, the resampling passed in (Admin's canvas; the tests' own). No DOM.
import { alphaHull, dieCut, type Point, type RgbaPixels } from './die-cut.ts';
import SIZING from './sticker-sizing.json' with { type: 'json' };

export const STICKER_SIZING = Object.freeze({
  rim: SIZING.rim,
  base: SIZING.base,
  shape: SIZING.shape,
  densityRef: SIZING.densityRef,
  densityExp: SIZING.densityExp,
  densityClamp: Object.freeze([SIZING.densityClamp[0], SIZING.densityClamp[1]] as const),
  boxAlpha: SIZING.boxAlpha,
  firstDensity: SIZING.firstDensity,
  tolerance: SIZING.tolerance,
  rounds: SIZING.rounds,
});

/** The width a sticker with this visible box and density should have (prepare.py `target_width`). */
export function targetWidth(width: number, height: number, density: number): number {
  const s = STICKER_SIZING;
  const ratio = width / height;
  const scale = Math.min(s.densityClamp[1], Math.max(s.densityClamp[0], (s.densityRef / density) ** s.densityExp));
  return ratio ** s.shape * s.base * scale;
}

export interface StickerBox {
  /** The visible box, px: the pixels whose opacity is above `boxAlpha`. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The opacity summed over the box ÷ the box's area (0–1). */
  density: number;
}

/** A sticker's visible box and density (prepare.py `sticker_box`), or null when nothing in it is visible. */
export function stickerBox(p: RgbaPixels): StickerBox | null {
  const floor = STICKER_SIZING.boxAlpha * 255;
  let minX = p.width;
  let minY = p.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (p.data[(y * p.width + x) * 4 + 3] > floor) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  let sum = 0;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) sum += p.data[(y * p.width + x) * 4 + 3];
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  return { x: minX, y: minY, width, height, density: sum / 255 / (width * height) };
}

/** Resampling, passed in: Admin draws on a canvas (smooth, high quality); the tests use their own. */
export type Resize = (p: RgbaPixels, width: number, height: number) => RgbaPixels;

export interface MadeSticker {
  pixels: RgbaPixels;
  /** The cut's convex hull in its box, 0–1 (the collage packs by it). */
  hull: Point[];
}

export interface MakeStickerOptions {
  /** die-cut.ts's closing reach, as a share of the logo's longer side (default its own). */
  reach?: number;
  /**
   * The plan's stickers' scale (`planScale`): 1 for files at the prepared scale; less when the upload shrank them all by
   * one factor, so the new one matches them, rim included.
   */
  scale?: number;
}

/**
 * A transparent logo as its sticker at the common scale (prepare.py `sticker`): resized, die-cut with a `rim` px rim, then
 * measured, until its visible width is within `tolerance` of the width the formula wants for its own box and density
 * (the rim stays `rim` px, so only the logo inside is aimed). Null for an empty logo.
 */
export function makeSticker(logo: RgbaPixels, resize: Resize, options: MakeStickerOptions = {}): MadeSticker | null {
  const s = STICKER_SIZING;
  const { width: w, height: h } = logo;
  if (!w || !h) return null;
  let k = targetWidth(w, h, s.firstDensity) / w;
  let made: RgbaPixels | null = null;
  for (let round = 0; round < s.rounds; round++) {
    const sized = resize(logo, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    const cut = dieCut(sized, { rim: s.rim / Math.max(sized.width, sized.height), ...(options.reach ? { reach: options.reach } : {}) });
    const box = stickerBox(cut.pixels);
    if (!box) return null;
    made = cut.pixels;
    const want = targetWidth(box.width, box.height, box.density);
    if (Math.abs(box.width / want - 1) < s.tolerance) break;
    k *= Math.max(want - 2 * s.rim, 1) / Math.max(box.width - 2 * s.rim, 1);
  }
  if (!made) return null;
  const scale = options.scale ?? 1;
  const pixels = scale > 0 && Math.abs(scale - 1) > 1e-3 ? resize(made, Math.max(1, Math.round(made.width * scale)), Math.max(1, Math.round(made.height * scale))) : made;
  return { pixels, hull: alphaHull(pixels, { alphaFloor: 64 }) };
}

/**
 * The scale one sticker file is at: its visible width ÷ the width the formula wants for it (1 for a prepared sticker,
 * within `tolerance`; f for one the upload shrank by f, since the formula depends only on the box's shape and density).
 * Null when nothing in it is visible.
 */
export function stickerScale(sticker: RgbaPixels): number | null {
  const b = stickerBox(sticker);
  return b ? b.width / targetWidth(b.width, b.height, b.density) : null;
}

/** The scale a set of sticker files is at: the median of their own (`stickerScale`), 1 when there are none. */
export function medianScale(scales: readonly number[]): number {
  const sorted = [...scales].sort((a, b) => a - b);
  if (!sorted.length) return 1;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The scale the plan's stickers are at: the median of each one's `stickerScale` (1 when there are none). */
export function planScale(stickers: readonly RgbaPixels[]): number {
  return medianScale(stickers.map(stickerScale).filter((s): s is number => s !== null));
}

/**
 * Whether an image is already a sticker (a prepared file, or one Admin made): it stands on transparency (its border is
 * transparent: die-cut.ts leaves 2 px round the cut) and its outline is white, the rim, all round. A transparent logo's
 * outline is its own ink; a logo on a white box isn't on transparency. True when at least 90 % of the border's pixels
 * are transparent and 95 % of the outline's (opaque, beside a transparent one or the image's edge) near white.
 */
export function isSticker(p: RgbaPixels): boolean {
  const { width: w, height: h, data } = p;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] >= 128;
  if (!w || !h) return false;
  let border = 0;
  let clear = 0;
  const edge = (x: number, y: number) => {
    border++;
    if (!solid(x, y)) clear++;
  };
  for (let x = 0; x < w; x++) for (const y of h > 1 ? [0, h - 1] : [0]) edge(x, y);
  for (let y = 1; y < h - 1; y++) for (const x of w > 1 ? [0, w - 1] : [0]) edge(x, y);
  if (clear / border < 0.9) return false;
  let outline = 0;
  let white = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      if (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) continue;
      outline++;
      const i = (y * w + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) >= 235) white++;
    }
  }
  return outline > 0 && white / outline >= 0.95;
}
