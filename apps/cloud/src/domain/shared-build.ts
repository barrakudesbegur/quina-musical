// The build files every deploy shares (R2, the bucket's `build/`), so a page always finds its files whatever version
// answers. Pure: the Worker (worker.ts notStatic) and the deploy (scripts/share-build.ts) use the same names.
//
// Why (17 Dec 2026, during the rehearsal): for up to nine minutes after a deploy about one edge server in five still runs
// the version before. A phone got the new page from one server and asked another for its files: 404, a blank page. The
// deploy's carry (scripts/carry-live.ts) covers the old page on a new server; this covers the new page on an old one. So
// the deploy puts its new files here first, and a version that misses a hashed file answers it from here.

/** The bucket's folder: `build/assets/player-B7zfEp5P.js`. Beside the media sync's `blobs/` and `manifests/`, never under them. */
const FOLDER = 'build';

/** Where the deploy lists what it has put there, so the next one uploads only what is new. */
export const SHARED_INDEX_KEY = `${FOLDER}/index.json`;

/** The types of the files a build makes. Any other name isn't shared: it answers 404, as before. */
const TYPES: Readonly<Record<string, string>> = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jxl: 'image/jxl',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
  mp3: 'audio/mpeg',
  webm: 'audio/webm',
  json: 'application/json; charset=utf-8',
};

/** A file of the UI build (`/assets/player-B7zfEp5P.js`) or a cover under its content's hash (`/assets/covers/12.3f9a1c0b7d22.jxl`), or
 * the covers' sheet under its own (`/assets/covers/sheet.…`):
 * the only names shared, each new when its content is. */
const SHARED = /^\/assets\/(?:[\w@~.-]+-[A-Za-z0-9_-]{8}|covers\/(?:\d{1,4}|sheet)\.[0-9a-f]{12})\.([a-z0-9]{2,5})$/;

export interface SharedFile {
  key: string;
  contentType: string;
}

/** The shared file at this address, or null when it isn't one. */
export function sharedFile(pathname: string): SharedFile | null {
  const contentType = TYPES[SHARED.exec(pathname)?.[1] ?? ''];
  return contentType === undefined ? null : { key: `${FOLDER}${pathname}`, contentType };
}

/** As static/_headers gives them: a hashed name is kept a year, and Stripe's card fields load the fonts from another origin. */
export function sharedHeaders(file: SharedFile): Record<string, string> {
  return {
    'content-type': file.contentType,
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
    ...(file.contentType === TYPES.woff2 ? { 'access-control-allow-origin': '*' } : {}),
  };
}
