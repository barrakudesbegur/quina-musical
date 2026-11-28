// G4 · a sponsor's sticker as the screens show it (D309, D328): the plan's `logo` IS the sticker, a file made by
// tools/logos (or by Admin for a logo added later, sticker-sizing.ts), white die-cut backing included, every file at
// one common scale. Nothing is cut or resized here: the screens draw the file as it is, at its natural size × the one
// zoom of the collage, strip or list it is in, so the sponsors stay exactly in proportion (D336). What this reads from
// the file: its natural size, and its outline's convex hull from its own alpha (die-cut.ts `alphaHull`), which the
// collage packs by. The fallback image (PNG or JPEG) is read, never the JPEG XL, which not every canvas decodes; the
// screens still show the JPEG XL where the browser reads it (`imageSources`). /media/ paths are same-origin on the cloud
// and on the relay, so the canvas may read them. Each file once per page (memoised by its path).
import { imageSources } from '../data/media.ts';
import { alphaHull, type Point } from './die-cut.ts';

export interface LogoSticker {
  /** The file to show (`<img src>`) and its JPEG XL to offer first, or null (packages/ui/data/media.ts). */
  src: string;
  jxl: string | null;
  /** Its natural size, px: what one zoom multiplies. */
  width: number;
  height: number;
  /** Its outline's convex hull in its box, 0–1, from its alpha (the collage packs by it). */
  hull: Point[];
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
  const img = new Image();
  img.decoding = 'async';
  img.src = path;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img;
  if (!width || !height) return null;
  const { jxl, src } = imageSources(path);
  return { src, jxl, width, height, hull: hullOf(img, width, height) };
}

/** The hull from the image's alpha, read at most 256 px across (a hull needs no more); the whole box if unreadable. */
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
