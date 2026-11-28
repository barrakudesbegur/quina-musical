// G4 · a sponsor's sticker as the screens show it (D309, D328): the plan's `logo` IS the sticker, a file made by
// tools/logos (or by Admin for a logo added later, sticker-sizing.ts), white die-cut backing included, every file at
// one common scale. Nothing is cut or resized here: the screens draw the file as it is, at its natural size × the one
// zoom of the collage, strip or list it is in, so the sponsors stay exactly in proportion (D336).
//
// One fetch per sticker: the file is read the way the screens show it, a <picture> offering its JPEG XL first and the
// PNG as the fallback (packages/ui/data/media.ts), and `src` is the one the browser chose (`currentSrc`), so the
// screens' <img src> is served from the cache instead of fetching the other format too. What is read: its natural
// size, and (only for the collage, `stickerHull`) its outline's convex hull from the decoded image's own alpha
// (die-cut.ts `alphaHull`). /media/ paths are same-origin on the cloud and on the relay, so a canvas may read them.
// Each file once per page (memoised by its path).
import { imageSources } from '../data/media.ts';
import { alphaHull, type Point } from './die-cut.ts';

export interface LogoSticker {
  /** The file to show (`<img src>`): the format the browser chose, already in its cache. */
  src: string;
  /** Its natural size, px: what one zoom multiplies. */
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
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return box;
    context.drawImage(img, 0, 0, w, h);
    const hull = alphaHull(context.getImageData(0, 0, w, h), { alphaFloor: HULL_ALPHA });
    return hull.length >= 3 ? hull : box;
  } catch {
    // A canvas that can't be read (another origin): the box is a safe outline, only looser.
    return box;
  }
}
