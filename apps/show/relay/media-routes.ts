// The relay's media routes: which file each URL the pages and the engine load at run time reads (relay/server.ts
// serves them over HTTP; the show process's engine reads them in-process through the same table,
// engine/src/hosts/node/media-fetch.ts, so the two never disagree). The pages themselves come from Vite or dist/.
// <cache> and <data> are the repertoire's cacheDir and dataDir (relay/repertoire.ts):
//   /audio/<id>.flac → <cache>/<id>/mix.flac, /stems/<id>/<stem>.<startSample>.flac → <cache>/<id>/stems/,
//   /signatures/<id>/<sigId>.flac → <cache>/<id>/signatures/, /snippets/<id>.flac → <cache>/<id>/snippet.flac,
//   /stretch/<id>/<render>/<part>.flac → <cache>/stretch/, /analysis/* → <data>/analysis/, /data/* → <data>/,
//   /covers/<id>.jpg → its coversDir, /cards/* → the folder of its cardsJson.
// Not part of a repertoire: /fx/ and /stingers/ (data/media), /holdaudio/ and /holdcovers/ (data/cache/hold) and
// /data/hold/, /intervalaudio/<set>/ and /intervalcovers/<set>/ (data/cache/interval) and /data/interval/, /voiceaudio/
// (data/cache/voice: «Anunci»'s chime),
// /media/<key>.<ext> (the cloud link's copy of Admin's images), /cloud/* (data/link).
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { CACHE, LINK, MEDIA, OUT, type Repertoire } from './repertoire.ts';

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.jxl': 'image/jxl',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
};

/** The content type of a file, by its extension. */
export const mimeOf = (file: string): string => MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';

const LONG_CACHE = 'public, max-age=86400';
/** Repertoire files: the browser asks again every time and gets a 304 while the file (ETag) is the same. */
const REVALIDATE = 'no-cache';

/** A file to serve and its cache-control. */
export interface StaticTarget {
  file: string;
  cache: string;
}

/** A route of the repertoire with nothing behind it (no cards): always 404. */
export const MISSING: StaticTarget = { file: '', cache: 'no-store' };

export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** A file under `dir`, or null if the path would leave it. */
export function insideDir(dir: string, relUrl: string, cache: string): StaticTarget | null {
  let rel = safeDecode(relUrl);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(dir, rel);
  if (!file.startsWith(dir + path.sep) && file !== dir) return null;
  return { file, cache };
}

/**
 * Admin's uploaded images (sponsor logos, prize pictures) as the cloud link keeps them (data/link/media/, fetched
 * for the plan's /media/ paths), so the projector shows them with no internet. Like the cloud, a .jxl with no
 * JPEG XL answers with the fallback's bytes, so a <picture> never breaks.
 */
function mediaTarget(key: string, ext: string): StaticTarget {
  const dir = path.join(LINK, 'media');
  const file = path.join(dir, `${key}.${ext}`);
  if (ext !== 'jxl' || fs.existsSync(file)) return { file, cache: 'public, max-age=31536000, immutable' };
  const fallback = ['png', 'jpg', 'webp'].map((e) => path.join(dir, `${key}.${e}`)).find((f) => fs.existsSync(f));
  return { file: fallback ?? file, cache: 'public, max-age=300' };
}

/** The route table for one repertoire: a URL path → the file behind it, or null when no route matches. */
export type MediaRoutes = (urlPath: string) => StaticTarget | null;

export function mediaRoutes(repertoire: Repertoire): MediaRoutes {
  const analysisDir = path.join(repertoire.dataDir, 'analysis');
  /** Media and data loaded at run time by prefix, longest prefix first. */
  const mounts: [prefix: string, dir: string | null, cache: string][] = [
    ['/covers/', repertoire.coversDir, REVALIDATE],
    ['/fx/', path.join(MEDIA, 'fx'), 'public, max-age=3600'],
    ['/stingers/', path.join(MEDIA, 'stingers'), 'public, max-age=3600'],
    ['/analysis/', analysisDir, 'no-store'],
    ['/data/hold/', path.join(OUT, 'hold'), 'no-store'],
    ['/data/interval/', path.join(OUT, 'interval'), 'no-store'],
    ['/data/', repertoire.dataDir, 'no-store'],
    // The whole apps/cards output folder, as before; a repertoire without cards serves none (the engine falls back).
    ['/cards/', repertoire.cardsJson && path.dirname(repertoire.cardsJson), 'no-store'],
    // The laptop's cloud link folder, read-only (data/link/): the Game plan from Admin (plan.json), the journal
    // copy (current, journal/<gameId>.jsonl) and Admin's manual resume (resume.json). The show's boot check
    // and the LAN screens read it; only the link writes it.
    ['/cloud/', LINK, 'no-store'],
  ];
  const cache = repertoire.cacheDir;
  return (urlPath) => {
    const audio = urlPath.match(/^\/audio\/(\d+)\.flac$/);
    if (audio) return { file: path.join(cache, audio[1] ?? '', 'mix.flac'), cache: REVALIDATE };
    const stem = urlPath.match(/^\/stems\/(\d+)\/(drums|bass|vocals)\.(\d+)\.flac$/);
    if (stem) return { file: path.join(cache, stem[1] ?? '', 'stems', `${stem[2]}.${stem[3]}.flac`), cache: REVALIDATE };
    const signature = urlPath.match(/^\/signatures\/(\d+)\/(\d+-[a-z]+-\d+)\.flac$/);
    if (signature) return { file: path.join(cache, signature[1] ?? '', 'signatures', `${signature[2]}.flac`), cache: REVALIDATE };
    const snippet = urlPath.match(/^\/snippets\/(\d+)\.flac$/);
    if (snippet) return { file: path.join(cache, snippet[1] ?? '', 'snippet.flac'), cache: REVALIDATE };
    const stretched = safeDecode(urlPath).match(/^\/stretch\/(\d+)\/(\d+-[a-z]+-\d+@[0-9.]+)\/(drums|bass|vocals|other|mix)\.flac$/);
    if (stretched) return { file: path.join(cache, 'stretch', stretched[1] ?? '', stretched[2] ?? '', `${stretched[3]}.flac`), cache: REVALIDATE };
    const hold = urlPath.match(/^\/holdaudio\/([A-Za-z0-9._-]+)\.flac$/);
    if (hold) return { file: path.join(CACHE, 'hold', `${hold[1]}.flac`), cache: LONG_CACHE };
    // The music's covers (F23, tools/prep/steps/cover_art.py), beside their audio; revalidated, as a cover may come later.
    const holdCover = urlPath.match(/^\/holdcovers\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\.jpg$/);
    if (holdCover) return { file: path.join(CACHE, 'hold', `${holdCover[1]}.jpg`), cache: REVALIDATE };
    const voice = urlPath.match(/^\/voiceaudio\/([a-z][a-z0-9-]*)\.flac$/);
    if (voice) return { file: path.join(CACHE, 'voice', `${voice[1]}.flac`), cache: REVALIDATE };
    const interval = urlPath.match(/^\/intervalaudio\/([a-z][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)\.flac$/);
    if (interval) return { file: path.join(CACHE, 'interval', interval[1] ?? '', `${interval[2]}.flac`), cache: REVALIDATE };
    const intervalCover = urlPath.match(/^\/intervalcovers\/([a-z][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)\.jpg$/);
    if (intervalCover) return { file: path.join(CACHE, 'interval', intervalCover[1] ?? '', `${intervalCover[2]}.jpg`), cache: REVALIDATE };
    if (urlPath === '/data/hold-report.md') return { file: path.join(OUT, 'hold-report.md'), cache: 'no-store' };
    const media = urlPath.match(/^\/media\/([0-9a-f]{32})\.(png|jpg|webp|jxl)$/);
    if (media) return mediaTarget(media[1] as string, media[2] as string);
    for (const [prefix, dir, cacheControl] of mounts) {
      if (!urlPath.startsWith(prefix)) continue;
      return dir ? insideDir(dir, urlPath.slice(prefix.length), cacheControl) : MISSING;
    }
    return null;
  };
}

/** Serve a file with range support. Resolves false when it does not exist. */
export async function serveFile(req: http.IncomingMessage, res: http.ServerResponse, { file, cache }: StaticTarget): Promise<boolean> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(file);
    if (stat.isDirectory()) return serveFile(req, res, { file: path.join(file, 'index.html'), cache });
  } catch {
    return false;
  }
  // Weak validator: which file (repertoires share URLs), its size and its mtime.
  const etag = `"${crypto.createHash('sha1').update(file).digest('hex').slice(0, 12)}-${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
  const headers = {
    'content-type': mimeOf(file),
    'cache-control': cache,
    'accept-ranges': 'bytes',
    etag,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { 'cache-control': cache, etag }).end();
    return true;
  }
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    const start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
    return true;
  }
  res.writeHead(200, { ...headers, 'content-length': stat.size });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
  return true;
}
