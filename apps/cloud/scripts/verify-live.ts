// The live site, checked as a phone gets it, after every deploy (docs/deploy-plan.md step 1). Read-only.
//   npm run verify-live -- [--live https://…] [--repeat 4 --every 60] [--no-browser] [--card 1]
// The live origin: --live, else QUINA_LIVE_ORIGIN, else production. Exits 1 when any run fails.
//
// Each run:
//   1. the player's page (/ and /26/1), the projector's and the player's service worker, each fetched as phones get them
//      (Cloudflare's edge copy) AND cache-busted, and every hashed build file they reference, transitively
//      (scripts/live-assets.ts), plus the build's own /build-files.json: every one must answer 200 with its own type
//      (never the page's HTML where a script or stylesheet is expected). A page the edge serves from another version
//      is named; it fails only if its files are gone. This is what the 3 Dec deploy (ec1c5af1) would have failed:
//      /26/1 from the edge loaded /assets/player-B-FZgBzW.js, answered with text/html;
//   2. /cards/cards.json parses (its count), /cards/card-types.json parses, the cover of the card's first song (.jpg and
//      .jxl) is an image, /api/health says ok, /ordering.json parses; /version.json names the player's build and the
//      player's page carries the same (scripts/stamp.ts: an edge still on the old page is named), and its covers' index
//      names the first song's cover under its content's hash, which answers as an image;
//   3. /26/<card> in headless Chrome at 360 px (Playwright, `channel: 'chrome'`; waitUntil 'load', as the page keeps a
//      WebSocket open): fails on a page error, a same-origin request that fails or answers 400+, a script or stylesheet
//      answered with HTML, or a body without the card's first song once the page settles. Console errors are listed.
// --repeat N --every S runs it N times S seconds apart, to catch the edge's lag after a deploy.
import { readSiteVersion, SITE_VERSION_PATH } from '@quina/protocol';
import { COVER_INDEX_ID, readCoverIndex } from '../../../packages/ui/data/cover-index.ts';
import { BUST_PARAM, crawlLive, type CrawlResult } from './live-assets.ts';
import { LIVE_ORIGIN, LIVE_ORIGIN_ENV } from './carry-live.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const origin = new URL(flag('--live') ?? process.env[LIVE_ORIGIN_ENV] ?? LIVE_ORIGIN).origin;
const repeat = Math.max(1, Number(flag('--repeat') ?? 1));
const everySec = Math.max(1, Number(flag('--every') ?? 60));
const browser = !args.includes('--no-browser');
const cardId = Number(flag('--card') ?? 1);
const TIMEOUT_MS = 15_000;
/** How long the phone's page has to show the card. */
const PAGE_SETTLE_MS = 20_000;
/** What a card page shows in a Break instead of the card's songs: the Break page's list of the phone's cards. */
const BREAK_CARDS = 'Els teus cartrons';

/** The public pages checked (the console and Admin are behind Access). */
const PAGES = ['/', `/26/${cardId}`, '/projector/', '/player-sw.js'] as const;

interface Run {
  problems: string[];
  notes: string[];
}

async function getJson(path: string): Promise<{ status: number; type: string | null; json: unknown; error: string | null }> {
  try {
    const url = new URL(path, origin);
    url.searchParams.set(BUST_PARAM, Date.now().toString(36));
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' });
    const type = response.headers.get('content-type');
    const text = await response.text();
    try {
      return { status: response.status, type, json: JSON.parse(text) as unknown, error: null };
    } catch {
      return { status: response.status, type, json: null, error: `not JSON (${response.status} ${type}: ${text.slice(0, 40).replace(/\s+/g, ' ')}…)` };
    }
  } catch (error) {
    return { status: 0, type: null, json: null, error: error instanceof Error ? error.message : String(error) };
  }
}

async function getText(path: string): Promise<{ text: string | null; error: string | null }> {
  try {
    const url = new URL(path, origin);
    url.searchParams.set(BUST_PARAM, Date.now().toString(36));
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? { text: await response.text(), error: null } : { text: null, error: `${String(response.status)} ${response.headers.get('content-type') ?? ''}` };
  } catch (error) {
    return { text: null, error: error instanceof Error ? error.message : String(error) };
  }
}

async function head(path: string): Promise<{ status: number; type: string | null; error: string | null }> {
  try {
    const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await response.arrayBuffer();
    return { status: response.status, type: response.headers.get('content-type'), error: null };
  } catch (error) {
    return { status: 0, type: null, error: error instanceof Error ? error.message : String(error) };
  }
}

function checkFiles(crawl: CrawlResult, run: Run): void {
  if (crawl.unreachable) {
    run.problems.push(`the site didn't answer: ${crawl.unreachable}`);
    return;
  }
  for (const page of crawl.pages) {
    const url = new URL(page.url);
    const name = `${url.pathname}${url.searchParams.has(BUST_PARAM) ? ' (cache-busted)' : ' (as phones get it)'}`;
    if (page.skipped) run.problems.push(`${name}: ${page.skipped}`);
    else if (!url.pathname.endsWith('.js')) run.notes.push(`${name}: ${page.references.find((r) => /\/(player|stage)-[^/]+\.js$/.test(r)) ?? page.references[0] ?? 'no build file'}`);
  }
  // A page the edge keeps from another version: fine while its files are there (the carry), named either way.
  for (const path of PAGES.filter((p) => !p.endsWith('.js'))) {
    const entries = crawl.pages.filter((p) => new URL(p.url).pathname === path && !p.skipped).map((p) => p.references.join(' '));
    if (entries.length === 2 && entries[0] !== entries[1]) run.notes.push(`${path}: the edge serves a different version's page than a cache-busted fetch (its files ${crawl.failures.length ? 'are NOT all there' : 'are all there'})`);
  }
  for (const failure of crawl.failures) run.problems.push(`build file: ${failure}`);
  run.notes.push(`${crawl.files.size} build files load right${crawl.buildFiles ? ` (/build-files.json lists ${crawl.buildFiles.length})` : ' (no /build-files.json: a version from before 3 Dec)'}`);
}

async function checkData(run: Run): Promise<string | null> {
  const cards = await getJson('/cards/cards.json');
  let firstSong: { id: number; title: string } | null = null;
  if (cards.error || !Array.isArray(cards.json)) run.problems.push(`/cards/cards.json: ${cards.error ?? 'not a list'}`);
  else {
    const card = (cards.json as { id?: number; sides?: { lines?: { id: number; title: string }[][] }[] }[]).find((c) => c.id === cardId);
    firstSong = card?.sides?.[0]?.lines?.[0]?.[0] ?? null;
    run.notes.push(`/cards/cards.json: ${cards.json.length} cards${firstSong ? `; card ${cardId} starts with «${firstSong.title}» (song ${firstSong.id})` : `; no card ${cardId}`}`);
    if (!firstSong) run.problems.push(`/cards/cards.json has no card ${cardId} with songs`);
  }
  const types = await getJson('/cards/card-types.json');
  if (types.error) run.problems.push(`/cards/card-types.json: ${types.error}`);
  if (firstSong) {
    for (const ext of ['jpg', 'jxl']) {
      const cover = await head(`/covers/${firstSong.id}.${ext}`);
      if (cover.error || cover.status !== 200 || !(cover.type ?? '').startsWith('image/')) run.problems.push(`/covers/${firstSong.id}.${ext}: ${cover.error ?? `${cover.status} ${cover.type}`}`);
    }
  }
  // The deploy's stamps: the player's page and /version.json agree, and the covers' index points at real files.
  const version = await getJson(SITE_VERSION_PATH);
  const site = readSiteVersion(version.json);
  const page = await getText('/');
  const stamped = /<meta name="quina-build" content="([0-9a-f]{12})"/.exec(page.text ?? '')?.[1] ?? null;
  if (version.error || !site?.pages.player) run.problems.push(`${SITE_VERSION_PATH}: ${version.error ?? 'names no player build'}`);
  else if (stamped !== site.pages.player) run.problems.push(`the player's page is build ${stamped ?? '(unstamped)'}, ${SITE_VERSION_PATH} names ${site.pages.player}`);
  else run.notes.push(`${SITE_VERSION_PATH}: ${Object.entries(site.pages).map(([name, id]) => `${name} ${id}`).join(', ')}, deployed ${new Date(site.deployedAtMs).toISOString()}`);
  const index = readCoverIndex(new RegExp(`<script type="application/json" id="${COVER_INDEX_ID}">(.*?)</script>`, 's').exec(page.text ?? '')?.[1]);
  if (!index) run.problems.push(`the player's page has no covers index (${page.error ?? 'unstamped'})`);
  else if (firstSong) {
    const key = index.keys.get(firstSong.id);
    if (!key) run.problems.push(`the covers index has no song ${String(firstSong.id)}`);
    for (const ext of key ? ['jpg', 'jxl'] : []) {
      const file = `${index.base}${String(firstSong.id)}.${key ?? ''}.${ext}`;
      const cover = await head(file);
      if (cover.error || cover.status !== 200 || !(cover.type ?? '').startsWith('image/')) run.problems.push(`${file}: ${cover.error ?? `${String(cover.status)} ${cover.type ?? ''}`}`);
    }
  }
  const health = await getJson('/api/health');
  if (health.error || (health.json as { ok?: unknown } | null)?.ok !== true) run.problems.push(`/api/health: ${health.error ?? JSON.stringify(health.json)}`);
  else run.notes.push(`/api/health: ${JSON.stringify(health.json)}`);
  const ordering = await getJson('/ordering.json');
  if (ordering.error || typeof (ordering.json as { enabled?: unknown } | null)?.enabled !== 'boolean') run.problems.push(`/ordering.json: ${ordering.error ?? JSON.stringify(ordering.json).slice(0, 80)}`);
  else run.notes.push(`/ordering.json: enabled ${(ordering.json as { enabled: boolean }).enabled}`);
  return firstSong?.title ?? null;
}

/** The page's text, run in the browser (this file's tsconfig has no DOM types). Self-contained: Playwright sends its source (so does the wait above). */
function bodyText(): string {
  return (globalThis as unknown as { document: { body: { innerText: string } } }).document.body.innerText;
}

async function checkPhone(songTitle: string | null, run: Run): Promise<void> {
  const { chromium } = await import('@playwright/test');
  const chrome = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSERS === 'bundled' ? undefined : 'chrome' });
  try {
    const context = await chrome.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ca-ES' });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
    });
    page.on('pageerror', (error) => run.problems.push(`phone: page error: ${error.message.slice(0, 200)}`));
    page.on('requestfailed', (request) => {
      if (new URL(request.url()).origin === origin && !request.url().includes('/feed')) run.problems.push(`phone: ${request.url().replace(origin, '')} failed (${request.failure()?.errorText ?? '?'})`);
    });
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin !== origin) return;
      const type = response.headers()['content-type'] ?? '';
      const kind = response.request().resourceType();
      if (response.status() >= 400) run.problems.push(`phone: ${url.pathname} answered ${response.status()}`);
      else if ((kind === 'script' || kind === 'stylesheet') && type.includes('text/html')) run.problems.push(`phone: the ${kind} ${url.pathname} answered with HTML (${type})`);
    });
    // The scene the feed says (its first public.state): in a Break the page is the Break's, which lists the phone's
    // cards («Els teus cartrons») rather than their songs.
    let scene: string | null = null;
    page.on('websocket', (socket) => {
      socket.on('framereceived', (frame) => {
        if (scene !== null) return;
        try {
          const message: unknown = JSON.parse(String(frame.payload));
          const state = typeof message === 'object' && message !== null && Reflect.get(message, 'type') === 'public.state' ? Reflect.get(message, 'state') : null;
          const value = typeof state === 'object' && state !== null ? Reflect.get(state, 'scene') : null;
          if (typeof value === 'string') scene = value;
        } catch {
          // not JSON: not the state
        }
      });
    });
    const response = await page.goto(`${origin}/26/${cardId}`, { waitUntil: 'load', timeout: 30_000 });
    run.notes.push(`phone: /26/${cardId} ${response?.status()} ${response?.headers()['cf-cache-status'] ? `(edge ${response.headers()['cf-cache-status']})` : ''}`.trim());
    const wants = [songTitle ?? `#${cardId}`, BREAK_CARDS];
    const found = await page
      .waitForFunction((texts) => texts.find((text) => (globalThis as unknown as { document: { body: { innerText: string } } }).document.body.innerText.includes(text)) ?? false, wants, { timeout: PAGE_SETTLE_MS })
      .then((handle) => handle.jsonValue())
      .catch(() => false);
    // The Break's card list counts only in a Break; anywhere else the card's own song must show.
    const want = scene === 'interval' ? BREAK_CARDS : (wants[0] ?? '');
    const shown = found === want || (scene !== 'interval' && found === wants[0]);
    const text = (await page.evaluate(bodyText)).replace(/\s+/g, ' ').trim();
    if (!shown) run.problems.push(`phone: the page never showed «${want}» in ${PAGE_SETTLE_MS / 1000} s (it shows: «${text.slice(0, 120) || 'nothing'}»)`);
    else run.notes.push(`phone: shows «${want}»${scene ? ` (scene ${scene})` : ''} (${text.length} characters of text)`);
    for (const error of consoleErrors) run.notes.push(`phone console error: ${error}`);
  } finally {
    await chrome.close();
  }
}

async function once(index: number): Promise<boolean> {
  const run: Run = { problems: [], notes: [] };
  const crawl = await crawlLive({ origin, pages: PAGES, plain: true, buildFiles: true, timeoutMs: TIMEOUT_MS });
  checkFiles(crawl, run);
  if (!crawl.unreachable) {
    const song = await checkData(run);
    if (browser) await checkPhone(song, run).catch((error: unknown) => run.problems.push(`phone: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`));
  }
  const at = new Date().toLocaleTimeString('en-GB');
  console.log(`verify-live ${origin} run ${index + 1}/${repeat} at ${at}: ${run.problems.length ? `FAIL (${run.problems.length})` : 'ok'}`);
  for (const note of run.notes) console.log(`  ${note}`);
  for (const problem of run.problems) console.log(`  FAIL ${problem}`);
  return run.problems.length === 0;
}

let ok = true;
for (let i = 0; i < repeat; i += 1) {
  if (i > 0) await new Promise((resolve) => setTimeout(resolve, everySec * 1000));
  ok = (await once(i)) && ok;
}
process.exit(ok ? 0 : 1);
