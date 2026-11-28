// The sponsors' stickers for an edition's plan (D309, D328): the prepared sticker files (tools/logos/prepare.py →
// temp/logos-<year>/sticker/<id>.png) uploaded to the cloud's image store (POST /api/media, stored by content hash, so
// an upload twice is stored once), each with its JPEG XL beside it (PUT /api/media/<key>.jxl, as Admin does), and their
// /media/ paths put in the plan's sponsors. Every sticker file is at one common scale and the screens draw them all at
// one zoom, so the files are never shrunk one by one: all of them are shrunk by ONE common factor, the largest (at most
// 1, so usually none) at which every file fits the cloud's limit (CLOUD.media.maxBytes per file; the cloud has no
// pixel limit). At factor 1 each file goes up byte for byte. PNG stays PNG (a sticker needs its alpha) and JPEG stays
// JPEG; a file without an extension is recognised by its bytes. Resizing is sips (macOS), the JPEG XL is cjxl
// (Homebrew's libjxl); without cjxl the stickers go up without one and the cloud serves the PNG at the .jxl path.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The cloud's limit for an uploaded image, the fallback and its JPEG XL alike (CLOUD.media.maxBytes). */
export const MAX_LOGO_BYTES = 300 * 1024;
/** The smallest common factor tried: below it the stickers would be too small to read, so a set that needs less fails. */
const MIN_FACTOR = 1 / 16;
/** The common factor is found to within this (a sticker 1000 px wide: within 5 px). */
const FACTOR_STEP = 0.005;
/** cjxl's settings: lossless first (flat colour and text compress well), then visually lossless if that's too big. */
const JXL_TRIES: readonly (readonly string[])[] = [
  ['-d', '0', '-e', '7'],
  ['-d', '1', '-e', '7'],
];

export type ImageType = 'image/png' | 'image/jpeg';

/** PNG or JPEG by the file's first bytes (some logos come without an extension), or null for anything else. */
export function imageType(bytes: Uint8Array): ImageType | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

/** A file's size at a common factor: each side rounded, never under 1 px. */
export function scaledSize(width: number, height: number, factor: number): { width: number; height: number } {
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) };
}

/**
 * The largest common factor in [MIN_FACTOR, cap] at which `fits` says every file fits, to within FACTOR_STEP: `cap` (1
 * by default) when the set already fits there, else halving until it fits, then bisecting. Null when even MIN_FACTOR
 * doesn't fit. `fits` is assumed monotone (a smaller factor never makes a file bigger), and the factor returned is
 * always one it said yes to.
 */
export function commonFactor(fits: (factor: number) => boolean, cap = 1): number | null {
  if (fits(cap)) return cap;
  let hi = cap;
  let lo = cap / 2;
  while (!fits(lo)) {
    hi = lo;
    lo /= 2;
    if (lo < MIN_FACTOR) return null;
  }
  while (hi - lo > FACTOR_STEP) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** A sponsor's file as read: its type and pixel size. */
export interface SourceLogo {
  sponsorId: string;
  file: string;
  type: ImageType;
  width: number;
  height: number;
  bytes: Uint8Array;
}

/** The file's width and height in px (sips reads PNG and JPEG alike). */
function pixelSize(file: string): { width: number; height: number } | null {
  try {
    const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
    const width = Number(/pixelWidth:\s*(\d+)/.exec(out)?.[1]);
    const height = Number(/pixelHeight:\s*(\d+)/.exec(out)?.[1]);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

/** The file at `size` in its own format: its own bytes at its own size, else resized by sips. */
function encodeAt(logo: SourceLogo, size: { width: number; height: number }, dir: string): Uint8Array {
  if (size.width === logo.width && size.height === logo.height) return logo.bytes;
  const png = logo.type === 'image/png';
  const out = path.join(dir, `${logo.sponsorId}-${size.width}x${size.height}.${png ? 'png' : 'jpg'}`);
  if (!fs.existsSync(out)) {
    const options = png ? [] : ['-s', 'formatOptions', '82'];
    // -z height width: the exact size; sips reads the type from the bytes, so a name without an extension is fine.
    execFileSync('sips', ['-z', String(size.height), String(size.width), '-s', 'format', png ? 'png' : 'jpeg', ...options, logo.file, '--out', out], { stdio: 'ignore' });
  }
  return new Uint8Array(fs.readFileSync(out));
}

/** Whether cjxl is on this machine. */
function hasCjxl(): boolean {
  try {
    execFileSync('cjxl', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** The image's JPEG XL within MAX_LOGO_BYTES (lossless, else visually lossless), or null. */
function encodeJxl(bytes: Uint8Array, type: ImageType, dir: string, name: string): Uint8Array | null {
  const input = path.join(dir, `${name}.jxl-in.${type === 'image/png' ? 'png' : 'jpg'}`);
  const output = path.join(dir, `${name}.jxl`);
  fs.writeFileSync(input, bytes);
  // A JPEG is recompressed losslessly by default (its own bytes, smaller); a PNG takes the settings in turn.
  for (const options of type === 'image/jpeg' ? [[]] : JXL_TRIES) {
    try {
      execFileSync('cjxl', [input, output, ...options, '--quiet'], { stdio: 'ignore' });
    } catch {
      return null;
    }
    const jxl = new Uint8Array(fs.readFileSync(output));
    if (jxl.length <= MAX_LOGO_BYTES) return jxl;
  }
  return null;
}

/**
 * Each plan sponsor's file from tools/logos' list (`{ sponsors: [{ id, logoFile }] }`): `logoFile` is relative to `dir`,
 * by default the list's own folder (prepare.py writes `sticker/<id>.png` beside upload.json). `without`: the plan's
 * sponsors the list gives no file.
 */
export function logoFiles(sponsors: readonly { id: string }[], list: unknown, listFile: string, dir?: string): { files: Map<string, string>; without: string[] } {
  const entries = (list as { sponsors?: { id?: unknown; logoFile?: unknown }[] } | null)?.sponsors ?? [];
  const named = new Map(entries.filter((s) => typeof s.id === 'string' && typeof s.logoFile === 'string').map((s) => [s.id as string, s.logoFile as string]));
  const base = dir ?? path.dirname(listFile);
  const files = new Map<string, string>();
  for (const sponsor of sponsors) {
    const name = named.get(sponsor.id);
    if (name) files.set(sponsor.id, path.resolve(base, name));
  }
  return { files, without: sponsors.filter((s) => !files.has(s.id)).map((s) => s.id) };
}

export interface LogoUpload {
  sponsorId: string;
  file: string;
  /** The /media/ path the plan names, once uploaded. */
  path: string | null;
  /** The fallback's bytes as uploaded (0 with a problem). */
  bytes: number;
  /** Its JPEG XL's bytes, or null when there's none (no cjxl, or too big). */
  jxlBytes: number | null;
  type: ImageType | null;
  /** The common factor every file was shrunk by, and this one's size after it. */
  factor: number;
  width: number;
  height: number;
  problem: string | null;
}

export interface UploadOptions {
  yes: boolean;
  /** Sends one fallback image and answers its /media/ path (`/media/<key>.png|.jpg`). */
  post: (bytes: Uint8Array, type: ImageType, name: string) => Promise<string>;
  /** Sends an uploaded image's JPEG XL (PUT /api/media/<key>.jxl). Without it no JPEG XL goes up. */
  putJxl?: (key: string, bytes: Uint8Array) => Promise<void>;
  /** `--factor`: the common factor is at most this (0 < f ≤ 1, default 1), so the phones download less; still one
   * factor for every file, the smaller of this and the largest that fits the cloud's limit. */
  maxFactor?: number;
  log?: (line: string) => void;
}

/**
 * Upload each sponsor's sticker (`files`: sponsor id → file), all shrunk by one common factor, with their JPEG XL, and
 * return the paths. Without `yes`, only prepares them and says what would go up.
 */
export async function uploadLogos(files: ReadonlyMap<string, string>, o: UploadOptions): Promise<LogoUpload[]> {
  const log = o.log ?? console.log;
  const failed = (sponsorId: string, file: string, problem: string): LogoUpload => ({ sponsorId, file, path: null, bytes: 0, jxlBytes: null, type: null, factor: 0, width: 0, height: 0, problem });
  const out = new Map<string, LogoUpload>();
  const sources: SourceLogo[] = [];
  for (const [sponsorId, file] of files) {
    if (!fs.existsSync(file)) {
      out.set(sponsorId, failed(sponsorId, file, 'no such file'));
      continue;
    }
    const bytes = new Uint8Array(fs.readFileSync(file));
    const type = imageType(bytes);
    const size = type ? pixelSize(file) : null;
    if (!type || !size) {
      out.set(sponsorId, failed(sponsorId, file, 'not a PNG or JPEG'));
      continue;
    }
    sources.push({ sponsorId, file, type, bytes, ...size });
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-logo-'));
  try {
    // The biggest files first: they decide whether a factor fits, so a no comes sooner.
    const biggestFirst = [...sources].sort((a, b) => b.bytes.length - a.bytes.length);
    const fits = (factor: number) => biggestFirst.every((s) => encodeAt(s, scaledSize(s.width, s.height, factor), dir).length <= MAX_LOGO_BYTES);
    const cap = o.maxFactor ?? 1;
    if (!(cap > 0 && cap <= 1)) throw new Error(`the factor cap must be over 0 and at most 1, not ${cap}`);
    const factor = sources.length ? commonFactor(fits, cap) : cap;
    if (factor === null) {
      for (const s of sources) out.set(s.sponsorId, failed(s.sponsorId, s.file, `still over ${MAX_LOGO_BYTES / 1024} KB with every sticker at ${MIN_FACTOR} of its size`));
    } else {
      const why = factor === cap ? (cap === 1 ? 'every sticker fits as it is' : `capped by --factor ${cap}`) : `limited by the cloud's ${MAX_LOGO_BYTES / 1024} KB a file${cap < 1 ? ` (under the cap ${cap})` : ''}`;
      if (sources.length) log(`common factor ${factor === 1 ? '1' : factor.toFixed(3)} for ${sources.length} sticker(s): ${why}`);
      const jxlOk = hasCjxl();
      if (!jxlOk && sources.length) log('no cjxl on this machine: the stickers go up without a JPEG XL (the cloud serves the PNG at the .jxl path)');
      for (const s of sources) {
        const size = scaledSize(s.width, s.height, factor);
        const bytes = encodeAt(s, size, dir);
        const jxl = jxlOk ? encodeJxl(bytes, s.type, dir, s.sponsorId) : null;
        let at: string | null = null;
        if (o.yes) {
          at = await o.post(bytes, s.type, s.sponsorId);
          const key = /^\/media\/([^/.]+)\.[a-z]+$/.exec(at)?.[1];
          if (jxl && key && o.putJxl) await o.putJxl(key, jxl);
        }
        out.set(s.sponsorId, { sponsorId: s.sponsorId, file: s.file, path: at, bytes: bytes.length, jxlBytes: jxl?.length ?? null, type: s.type, factor, ...size, problem: null });
        const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
        log(`${o.yes ? 'uploaded' : 'would upload'} ${s.sponsorId}: ${path.basename(s.file)} ${size.width}×${size.height} → ${kb(bytes.length)} ${s.type}${jxl ? ` + ${kb(jxl.length)} JXL` : ', no JXL'}${at ? ` at ${at}` : ''}`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return [...files.keys()].map((id) => out.get(id)!);
}
