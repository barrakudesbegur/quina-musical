// The live site's build files: every hashed /assets/ file its pages reference, followed through each script's static and
// dynamic imports and each stylesheet's url()s. Shared by the deploy's carry (scripts/carry-live.ts: a new deploy keeps
// the files of the version it replaces) and the live check (scripts/verify-live.ts). Pure but for the `fetch` it's given,
// so test/node/live-assets.test.ts runs it against a local fake site.
//
// Why (3 Dec, version ec1c5af1, rolled back): right after a deploy, Cloudflare's edge still answered /26/1 with the old
// page for a while (cf-cache-status HIT), and phones keep a page open for hours (or in the service worker). That page
// loads /assets/player-B-FZgBzW.js; the new version only had its own hashed files, so the load failed and the phone
// stayed blank. A deploy that also carries the old version's files serves both pages whole.

/** Vite's emitted names: `name-HASH.ext`, an 8-character hash (`player-B-FZgBzW.js`, `jxl_enc_mt_simd-dX2xfs-R.wasm`). */
export const HASHED_NAME = /-[A-Za-z0-9_-]{8}\.[a-z0-9]{1,12}$/;

/** The folder of the UI build's hashed files. */
export const ASSETS_PREFIX = '/assets/';

/** Each build's own list of its /assets/ files (scripts/assets.ts writes it), so the next deploy carries console- and Admin-only chunks too. */
export const BUILD_FILES = '/build-files.json';

/** The cache-busting query parameter of the live fetches (never a name the app reads). */
export const BUST_PARAM = 'quina-live-check';

const EXTENSIONS = 'js|mjs|css|wasm|woff2?|ttf|otf|eot|mp3|ogg|oga|wav|m4a|aac|flac|webm|mp4|svg|png|jpe?g|gif|webp|avif|jxl|ico|json|webmanifest|txt';
/**
 * A reference to a build file, as Vite writes them: `./chunk-HASH.js` (a script's import or import()), `assets/x-HASH.js`
 * (the preload helper's list, relative to the site's root), `/assets/x-HASH.svg` (new URL(…, import.meta.url), a page's
 * src/href, a stylesheet's url()). Only with one of those prefixes: a bare name is a string, not a file the page loads.
 */
const REFERENCE = new RegExp(`(?<=["'\`(=\\s,])((?:\\.{1,2}/|/|assets/)[\\w@~./-]*?-[A-Za-z0-9_-]{8}\\.(?:${EXTENSIONS}))(?=["'\`)\\s?#,>])`, 'g');

/** The /assets/ paths a page, script or stylesheet at `fileUrl` references (resolved, hashed names only, each once). */
export function referencesIn(text: string, fileUrl: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(REFERENCE)) {
    const ref = match[1] as string;
    let url: URL;
    try {
      url = ref.startsWith('assets/') ? new URL(`/${ref}`, fileUrl) : new URL(ref, fileUrl);
    } catch {
      continue;
    }
    if (url.origin !== new URL(fileUrl).origin) continue;
    const name = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
    if (url.pathname.startsWith(ASSETS_PREFIX) && HASHED_NAME.test(name)) found.add(url.pathname);
  }
  return [...found].sort();
}

/** A build file whose text can reference others. */
const crawlable = (path: string): boolean => /\.(m?js|css)$/.test(path);

/** What a build file's Content-Type must be: a script's JavaScript, a stylesheet's CSS, and never the HTML of a page. */
export function wrongType(path: string, contentType: string | null): string | null {
  const type = (contentType ?? '').toLowerCase();
  if (type.includes('text/html')) return `HTML (${contentType}) instead of the file`;
  if (/\.m?js$/.test(path) && !type.includes('javascript')) return `not JavaScript (${contentType ?? 'no content-type'})`;
  if (path.endsWith('.css') && !type.includes('text/css')) return `not CSS (${contentType ?? 'no content-type'})`;
  return null;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface CrawlOptions {
  /** The live site, e.g. https://quina.barrakudesbegur.org. */
  origin: string;
  /**
   * Its pages and other roots: each fetched cache-busted (`?quina-live-check=…`, past Cloudflare's edge cache) and, when
   * `plain`, also as phones ask for them (the edge's copy, which may be an older version's page). A path ending in .js
   * (the player's service worker, which lists the files it keeps) is read as a script.
   */
  pages: readonly string[];
  /** Also fetch each page without the cache-busting query. */
  plain?: boolean;
  /** Also read the live build's own file list (BUILD_FILES), when it has one. */
  buildFiles?: boolean;
  timeoutMs?: number;
  /** At most this many fetches at once. */
  parallel?: number;
  fetchImpl?: FetchLike;
  /** The cache-busting value (tests fix it). */
  bust?: string;
}

export interface PageResult {
  /** The URL fetched (with the cache-busting query when busted). */
  url: string;
  status: number | null;
  /** Why it wasn't read: an Access login redirect, an error, not HTML… (null: read). */
  skipped: string | null;
  /** The build files it references itself (its entry script, preloads, stylesheets). */
  references: string[];
}

export interface CrawledFile {
  path: string;
  status: number;
  contentType: string | null;
  bytes: Uint8Array;
  /** The pages or files that reference it (the first few). */
  from: string[];
}

export interface CrawlResult {
  /** The live site didn't answer at all (network error, timeout, DNS): nothing else here is meaningful. */
  unreachable: string | null;
  pages: PageResult[];
  /** Every referenced build file that loaded right, by path. */
  files: Map<string, CrawledFile>;
  /** A referenced file that didn't: its path, what was wrong and who referenced it. */
  failures: string[];
  /** The live build's own list (BUILD_FILES), or null if it has none. */
  buildFiles: string[] | null;
}

class Unreachable extends Error {}

/** Crawl the live site's build files: every file its pages reference, transitively. */
export async function crawlLive(options: CrawlOptions): Promise<CrawlResult> {
  const origin = new URL(options.origin).origin;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const parallel = options.parallel ?? 8;
  const bust = options.bust ?? Date.now().toString(36);
  const result: CrawlResult = { unreachable: null, pages: [], files: new Map(), failures: [], buildFiles: null };

  const get = async (url: string): Promise<Response> => {
    try {
      return await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-cache' } });
    } catch (error) {
      throw new Unreachable(`${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const referencedBy = new Map<string, string[]>();
  const queue: string[] = [];
  const refer = (path: string, from: string) => {
    const by = referencedBy.get(path);
    if (by) {
      if (by.length < 3 && !by.includes(from)) by.push(from);
      return;
    }
    referencedBy.set(path, [from]);
    queue.push(path);
  };

  // ---- the pages -------------------------------------------------------------------------------------------------
  const pageUrls: string[] = [];
  for (const page of options.pages) {
    const busted = new URL(page, origin);
    busted.searchParams.set(BUST_PARAM, bust);
    pageUrls.push(busted.href);
    if (options.plain) pageUrls.push(new URL(page, origin).href);
  }
  for (const url of pageUrls) {
    let response: Response;
    try {
      response = await get(url);
    } catch (error) {
      // The first page is the site itself: if it doesn't answer, there is no live version to read.
      if (result.pages.length === 0) {
        result.unreachable = (error as Error).message;
        return result;
      }
      result.pages.push({ url, status: null, skipped: (error as Error).message, references: [] });
      continue;
    }
    const type = response.headers.get('content-type') ?? '';
    const asScript = new URL(url).pathname.endsWith('.js');
    let skipped: string | null = null;
    if (response.status >= 300 && response.status < 400) skipped = `redirected (${response.status}) to ${response.headers.get('location')?.replace(/\?.*$/, '') ?? '?'}: behind Cloudflare Access?`;
    else if (response.status !== 200) skipped = `answered ${response.status}`;
    else if (!asScript && !type.includes('text/html')) skipped = `not a page (${type})`;
    else if (asScript && !type.includes('javascript')) skipped = `not a script (${type})`;
    if (skipped) {
      await response.body?.cancel();
      result.pages.push({ url, status: response.status, skipped, references: [] });
      continue;
    }
    const references = referencesIn(await response.text(), url);
    const name = new URL(url).pathname;
    for (const path of references) refer(path, name);
    result.pages.push({ url, status: response.status, skipped: null, references });
  }
  if (result.pages.every((p) => p.skipped)) {
    result.unreachable = `no page answered: ${result.pages.map((p) => `${p.url} ${p.skipped}`).join('; ')}`;
    return result;
  }

  // ---- the live build's own list -------------------------------------------------------------------------------
  if (options.buildFiles) {
    const url = new URL(BUILD_FILES, origin);
    url.searchParams.set(BUST_PARAM, bust);
    try {
      const response = await get(url.href);
      const type = response.headers.get('content-type') ?? '';
      if (response.status === 200 && type.includes('json')) {
        const list = ((await response.json()) as { files?: unknown }).files;
        if (Array.isArray(list)) {
          result.buildFiles = list.filter((f): f is string => typeof f === 'string' && f.startsWith(ASSETS_PREFIX) && HASHED_NAME.test(f));
          for (const path of result.buildFiles) refer(path, BUILD_FILES);
        }
      } else {
        await response.body?.cancel();
      }
    } catch {
      // Older versions have none: the pages' references are what there is.
    }
  }

  // ---- the build files, transitively ------------------------------------------------------------------------------
  const one = async (path: string): Promise<void> => {
    const from = referencedBy.get(path) ?? [];
    const where = `${path} (referenced by ${from.join(', ')})`;
    let response: Response;
    try {
      response = await get(new URL(path, origin).href);
    } catch (error) {
      result.failures.push(`${where}: ${(error as Error).message}`);
      return;
    }
    const contentType = response.headers.get('content-type');
    if (response.status !== 200) {
      await response.body?.cancel();
      result.failures.push(`${where}: answered ${response.status}${contentType ? ` ${contentType}` : ''}`);
      return;
    }
    const wrong = wrongType(path, contentType);
    if (wrong) {
      await response.body?.cancel();
      result.failures.push(`${where}: ${wrong}`);
      return;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    result.files.set(path, { path, status: response.status, contentType, bytes, from });
    if (crawlable(path)) for (const next of referencesIn(new TextDecoder().decode(bytes), new URL(path, origin).href)) refer(next, path);
  };
  const running = new Set<Promise<void>>();
  while (queue.length > 0 || running.size > 0) {
    while (queue.length > 0 && running.size < parallel) {
      const task = one(queue.shift() as string).finally(() => running.delete(task));
      running.add(task);
    }
    if (running.size > 0) await Promise.race(running);
  }
  result.failures.sort();
  return result;
}
