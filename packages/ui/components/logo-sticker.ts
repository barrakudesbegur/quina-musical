// G4 · a sponsor's sticker as the screens show it (D309, D328): the plan's `logo` IS the sticker, a file made by
// tools/logos (or by Admin for a logo added later, sticker-sizing.ts), white die-cut backing included, every file at
// one common scale. Nothing is cut or resized here: the screens draw the file as it is, at its natural size × the one
// zoom of the collage, strip or list it is in, so the sponsors stay exactly in proportion (D336).
//
// One fetch per sticker: the file is read the way the screens show it, a <picture> offering its JPEG XL first and the
// PNG as the fallback (packages/ui/data/media.ts), and `src` is the one the browser chose (`currentSrc`), so the
// screens' <img src> is served from the cache instead of fetching the other format too. What is read: its natural
// size; (only for the collage, `stickerHull`) its outline's convex hull from the decoded image's own alpha (die-cut.ts
// `alphaHull`); and (only for the phone's fixed zoom, `uploadScale`) the scale the files are at, as Admin infers the
// plan's (sticker-sizing.ts planScale): the upload may shrink every file by one common factor (tools/edition logos.ts),
// so a screen whose zoom is a fixed number works in the prepared files' units, natural size ÷ that scale. /media/ paths
// are same-origin on the cloud and on the relay, so a canvas may read them. Each file once per page (memoised by its
// path).
import { imageSources } from '../data/media.ts';
import { alphaHull, type Point, type RgbaPixels } from './die-cut.ts';
import { isSticker, medianScale, stickerScale } from './sticker-sizing.ts';

export interface LogoSticker {
  /** The file to show (`<img src>`): the format the browser chose, already in its cache. */
  src: string;
  /** Its natural size, px: what one zoom multiplies (at the upload's scale: `uploadScale`). */
  width: number;
  height: number;
  /** The decoded image (for the hull). */
  readonly image: HTMLImageElement;
}

/** The sticker's alpha floor for its hull: half opaque, the cut's own antialiased edge. */
const HULL_ALPHA = 128;

const read = new Map<string, Promise<LogoSticker | null>>();

/** A sponsor's sticker (`/media/<key>.png`, or a data URL while Admin edits), read once; null if it can't be read. */
export function logoSticker(path: string): Promise<LogoSticker | null> {
  let job = read.get(path);
  if (!job) {
    job = load(path).catch(() => null);
    read.set(path, job);
  }
  return job;
}

/** Every sponsor's sticker, in order (null for a sponsor without a logo, or one that can't be read). */
export function logoStickers(paths: readonly (string | null)[]): Promise<(LogoSticker | null)[]> {
  return Promise.all(paths.map((p) => (p ? logoSticker(p) : Promise.resolve(null))));
}

async function load(path: string): Promise<LogoSticker | null> {
  const { jxl, src } = imageSources(path);
  const img = new Image();
  img.decoding = 'async';
  if (jxl) {
    // The same choice the screens' <picture> makes: the JPEG XL where the browser reads it, else the PNG.
    const picture = document.createElement('picture');
    const source = document.createElement('source');
    source.type = 'image/jxl';
    source.srcset = jxl;
    picture.append(source, img);
  }
  img.src = src;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img;
  if (!width || !height) return null;
  return { src: img.currentSrc || src, width, height, image: img };
}

const hulls = new WeakMap<LogoSticker, Point[]>();

/**
 * The sticker's outline as a convex hull in its box, 0–1, from its alpha (the collage packs by it), computed once and
 * only when asked: read at most 256 px across (a hull needs no more); the whole box if the image can't be read.
 */
export function stickerHull(sticker: LogoSticker): Point[] {
  const known = hulls.get(sticker);
  if (known) return known;
  const hull = hullOf(sticker.image, sticker.width, sticker.height);
  hulls.set(sticker, hull);
  return hull;
}

function hullOf(img: HTMLImageElement, width: number, height: number): Point[] {
  const box: Point[] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  try {
    const scale = Math.min(1, 256 / Math.max(width, height));
    const pixels = pixelsOf(img, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    if (!pixels) return box;
    const hull = alphaHull(pixels, { alphaFloor: HULL_ALPHA });
    return hull.length >= 3 ? hull : box;
  } catch {
    // A canvas that can't be read (another origin): the box is a safe outline, only looser.
    return box;
  }
}

const scales = new WeakMap<LogoSticker, number | null>();

/**
 * The scale these files are at, the way Admin infers the plan's (sticker-sizing.ts planScale over the files that are
 * stickers): 1 for the prepared files, f when the upload shrank them all by f; 1 when none can be read. Each file's own
 * scale is read once, from its decoded pixels at its natural size.
 */
export function uploadScale(stickers: readonly (LogoSticker | null)[]): number {
  const known: number[] = [];
  for (const sticker of stickers) {
    if (!sticker) continue;
    let scale = scales.get(sticker);
    if (scale === undefined) {
      scale = scaleOf(sticker);
      scales.set(sticker, scale);
    }
    if (scale !== null) known.push(scale);
  }
  return medianScale(known);
}

function scaleOf(sticker: LogoSticker): number | null {
  try {
    const pixels = pixelsOf(sticker.image, sticker.width, sticker.height);
    return pixels && isSticker(pixels) ? stickerScale(pixels) : null;
  } catch {
    // A canvas that can't be read (another origin): this file says nothing about the scale.
    return null;
  }
}

/** The decoded image's pixels at `width` × `height`, or null without a 2D canvas. */
function pixelsOf(img: HTMLImageElement, width: number, height: number): RgbaPixels | null {
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) return null;
  context.drawImage(img, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}
