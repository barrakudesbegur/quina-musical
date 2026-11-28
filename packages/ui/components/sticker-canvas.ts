// G4 · the browser side of making a sticker (sticker-sizing.ts is the pure side): reading an image's pixels, the
// canvas's resampling, and the finished sticker as a PNG data URL. Admin uses it for a logo added on the night; the
// design system's gallery uses it to make its synthetic stickers (never real logos, D307).
import type { RgbaPixels } from './die-cut.ts';
import { makeSticker, type MakeStickerOptions, type Resize } from './sticker-sizing.ts';

function canvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.max(1, width);
  c.height = Math.max(1, height);
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d unavailable');
  ctx.imageSmoothingQuality = 'high';
  return { canvas: c, ctx };
}

/** Pixels → a canvas of their own size. */
export function pixelsCanvas(p: RgbaPixels): HTMLCanvasElement {
  const { canvas: c, ctx } = canvas(p.width, p.height);
  const image = ctx.createImageData(p.width, p.height);
  image.data.set(p.data);
  ctx.putImageData(image, 0, 0);
  return c;
}

/** The canvas's smooth resampling, in halving steps when it shrinks (sharper than one big jump). */
export const canvasResize: Resize = (p, width, height) => {
  let current = pixelsCanvas(p);
  while (current.width / 2 >= width && current.height / 2 >= height) {
    const { canvas: half, ctx } = canvas(Math.round(current.width / 2), Math.round(current.height / 2));
    ctx.drawImage(current, 0, 0, half.width, half.height);
    current = half;
  }
  const { ctx } = canvas(width, height);
  ctx.drawImage(current, 0, 0, width, height);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
};

/**
 * An image's pixels (a same-origin path, a data URL, an SVG), drawn at its natural size × `scale` (an SVG drawn
 * bigger stays sharp). Throws when it can't be read.
 */
export async function imagePixels(src: string, scale = 1): Promise<RgbaPixels> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const { ctx } = canvas(width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}

/** Pixels as a PNG data URL. */
export function pngDataUrl(p: RgbaPixels): string {
  return pixelsCanvas(p).toDataURL('image/png');
}

/** A transparent logo's sticker at the common scale (sticker-sizing.ts makeSticker), as a PNG data URL; null if empty. */
export function stickerDataUrl(logo: RgbaPixels, options: MakeStickerOptions = {}): string | null {
  const made = makeSticker(logo, canvasResize, options);
  return made ? pngDataUrl(made.pixels) : null;
}
