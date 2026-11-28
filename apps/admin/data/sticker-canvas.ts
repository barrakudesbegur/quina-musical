// A logo added in Admin becomes a sticker the way tools/logos makes the edition's (D328): die-cut.ts with the same rim
// and the same sizing (packages/ui/components/sticker-sizing.ts, which reads the numbers prepare.py reads), at the scale
// the plan's stickers are at (planScale: 1, unless the upload shrank them all by one factor), so the screens draw it
// at the same zoom as the rest. A file that already is a sticker (one of the prepared files, or one made here) is kept
// as it is. The canvas work is packages/ui sticker-canvas.ts; the pixel work is pure.
import { isSticker, makeSticker, planScale } from '../../../packages/ui/components/sticker-sizing.ts';
import { canvasResize, imagePixels } from '../../../packages/ui/components/sticker-canvas.ts';
import type { RgbaPixels } from '../../../packages/ui/components/die-cut.ts';
import { encodeLogo, type EncodedLogo } from './logo-canvas.ts';

/** An image (a file, or a same-origin path or data URL) as RGBA pixels at its own size. */
export async function readPixels(source: Blob | string): Promise<RgbaPixels> {
  if (typeof source === 'string') return imagePixels(source);
  const url = URL.createObjectURL(source);
  try {
    return await imagePixels(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const scales = new Map<string, Promise<number>>();

/** The scale the plan's stickers are at (planScale over every sponsor's logo that is a sticker), 1 when none is. */
export function planStickerScale(logos: readonly (string | null)[]): Promise<number> {
  const paths = [...new Set(logos.filter((l): l is string => !!l))].sort();
  const key = paths.join('\n');
  let job = scales.get(key);
  if (!job) {
    job = Promise.all(paths.map((p) => readPixels(p).catch(() => null)))
      .then((all) => planScale(all.filter((p): p is RgbaPixels => p !== null && isSticker(p))))
      .catch(() => 1);
    scales.set(key, job);
  }
  return job;
}

/** A transparent logo (cleaned in Admin) as its sticker, a PNG at the plan's scale; null for an empty logo. */
export async function stickerFromLogo(logo: RgbaPixels, scale: number): Promise<EncodedLogo | null> {
  const made = makeSticker(logo, canvasResize, { scale });
  if (!made) return null;
  return encodeLogo(made.pixels, { width: made.pixels.width, height: made.pixels.height });
}

/** An image as a sticker: null when it already is one (keep it as it is), else the sticker made from it. */
export async function stickerFor(source: Blob | string, scale: number): Promise<EncodedLogo | null> {
  const pixels = await readPixels(source);
  if (isSticker(pixels)) return null;
  return stickerFromLogo(pixels, scale);
}
