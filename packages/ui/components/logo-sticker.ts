// G4 · a sponsor's sticker as the screens show it (D309, D328): the plan's `logo` IS the sticker, a file made by
// tools/logos (or by Admin for a logo added later, sticker-sizing.ts), white die-cut backing included, every file at
// one common scale. Nothing is cut or resized here: the screens draw the file as it is, at its natural size × the one
// zoom of the collage, strip or list it is in, so the sponsors stay exactly in proportion (D336).
//
// One fetch per sticker: the file is read the way the screens show it, a <picture> offering its JPEG XL first and the
// PNG as the fallback (packages/ui/data/media.ts), and `src` is the one the browser chose (`currentSrc`), so the
// screens' <img src> is served from the cache instead of fetching the other format too. Two depths of reading: a file
// is *read* once it has loaded (`logoFile`: its natural size is known, nothing decoded yet), and *decoded* once its
// pixels are ready to draw (`logoSticker`). The phone's lists lay a sticker out as soon as it is read and fade it in when
// its own <img> has decoded (SponsorSticker, ANIMATIONS.md › logo-reveal): decoding 77 JPEG XL stickers takes about
// 0.8 s of one decoder thread on a laptop, more on a phone, so waiting for all of them showed nothing until the last.
// The projector's wall and credits pack every sticker at once, so they wait for every file decoded. What is read: its
// natural size; (only for the collage, `stickerHull`) its outline's convex hull from the decoded image's own alpha
// (die-cut.ts `alphaHull`); and (only for the phone's fixed zoom, `uploadScale`) the scale the files are at, as Admin
// infers the plan's (sticker-sizing.ts planScale): the upload may shrink every file by one common factor (tools/edition
// logos.ts), so a screen whose zoom is a fixed number works in the prepared files' units, natural size ÷ that scale,
// read from a few files once per page. /media/ paths are same-origin on the cloud and on the relay, so a canvas may read
// them. Each file once per page (memoised by its path).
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
/** The files read so far, as their promises settled. */
const settled = new Map<string, LogoSticker | null>();
const decoded = new Map<string, Promise<LogoSticker | null>>();

/**
 * A sponsor's sticker file (`/media/<key>.png`, or a data URL while Admin edits), read once: it resolves as soon as the
 * file has loaded and its natural size is known, before it is decoded; null if it can't be read.
 */
export function logoFile(path: string): Promise<LogoSticker | null> {
  let job = read.get(path);
  if (!job) {
    job = load(path).catch(() => null);
    void job.then((sticker) => settled.set(path, sticker));
    read.set(path, job);
  }
  return job;
}

/** A sponsor's sticker read and decoded, ready to draw at once (the projector's wall and credits); null if it can't be read. */
export function logoSticker(path: string): Promise<LogoSticker | null> {
  let job = decoded.get(path);
  if (!job) {
    job = logoFile(path).then((sticker) => (sticker ? sticker.image.decode().then(() => sticker, () => sticker) : null));
    decoded.set(path, job);
  }
  return job;
}

/**
 * A sticker file already read, at once: the file, null if it couldn't be read, undefined while it hasn't been. A list
 * that mounts again (the Premis drawer's every step, the Break page after Premis) lays out the files it already read in
 * its first frame, instead of waiting a frame for promises it already holds.
 */
export function readSticker(path: string): LogoSticker | null | undefined {
  return settled.get(path);
}

/** Every sponsor's sticker file read, in order (null for a sponsor without a logo, or one that can't be read). */
export function logoFiles(paths: readonly (string | null)[]): Promise<(LogoSticker | null)[]> {
  return Promise.all(paths.map((p) => (p ? logoFile(p) : Promise.resolve(null))));
}

/** Every sponsor's sticker read and decoded, in order (null for a sponsor without a logo, or one that can't be read). */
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
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`can't read ${path}`));
    img.src = src;
  });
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

/**
 * How many sticker files the page reads the upload's scale from. The upload shrinks every file by one common factor, so
 * a few files say it; reading each one's pixels at its natural size costs about 50 ms of a phone's main thread, and a
 * locked round's page shows every sponsor (77 in 2026: about 4 s frozen at 4× CPU throttling, the user's freeze of
 * 4 Dec 2026).
 */
export const SCALE_SAMPLE = 3;
/** At most this many files are read for it, stickers or not (a plan of plain logos never makes a sample). */
const SCALE_READS = 8;

/** The files read so far for the page's upload scale, and the scales of those that are stickers. */
const scaleReads = new WeakSet<LogoSticker>();
let readCount = 0;
const sampled: number[] = [];

/**
 * The scale these files are at, the way Admin infers the plan's (sticker-sizing.ts planScale): 1 for the prepared
 * files, f when the upload shrank them all by f; 1 when none can be read. One scale for the page: the median of the
 * first SCALE_SAMPLE sticker files read (at most SCALE_READS files read), from their decoded pixels at natural size;
 * later calls read no pixels.
 */
export function uploadScale(stickers: readonly (LogoSticker | null)[]): number {
  for (const sticker of stickers) {
    if (sampled.length >= SCALE_SAMPLE || readCount >= SCALE_READS) break;
    if (!sticker || scaleReads.has(sticker)) continue;
    scaleReads.add(sticker);
    readCount++;
    const scale = scaleOf(sticker);
    if (scale !== null) sampled.push(scale);
  }
  return medianScale(sampled);
}

/**
 * The page's scale (uploadScale) once more files can no longer change it: its sample is complete, its reads are spent,
 * or every file of `files` has been read (undefined: not yet); null until then. A list that lays its stickers out as
 * they arrive waits for it, so no sticker changes size once it shows.
 */
export function finalUploadScale(files: readonly (LogoSticker | null | undefined)[]): number | null {
  const scale = uploadScale(files.flatMap((f) => (f === undefined ? [] : [f])));
  const done = sampled.length >= SCALE_SAMPLE || readCount >= SCALE_READS || files.every((f) => f !== undefined);
  return done ? scale : null;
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
