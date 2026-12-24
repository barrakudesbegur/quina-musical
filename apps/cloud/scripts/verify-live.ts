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
//      answered with HTML, or a body without what the moment shows once the page settles
//      (the card's first song on the side in play; the cards' heading in a Break or a round its type rests in; the thanks
//      after the night: a false alarm then could roll a good deploy back, 17 Dec). Console errors are listed.
// After the runs, whether the released Mac app draws the console and the projector as the deployed sources do
// (scripts/mac-behind.ts); it never fails the check.
// --repeat N --every S runs it N times S seconds apart, to catch the edge's lag after a deploy.
import { readSiteVersion, SITE_VERSION_PATH } from '@quina/protocol';
import { COVER_INDEX_ID, readCoverIndex } from '../../../packages/ui/data/cover-index.ts';
import { BUST_PARAM, crawlLive, type CrawlResult } from './live-assets.ts';
import { LIVE_ORIGIN, LIVE_ORIGIN_ENV } from './carry-live.ts';
import { laptopNote } from './mac-behind.ts';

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
/** How long the feed has to say where the night is. */
const FEED_WAIT_MS = 5_000;
/** The heading over the phone's cards: what a card page shows where the card's songs don't (a Break, a round its card
 * rests in). */
const CARDS_HEADING = 'Els teus cartrons';
/** After the night every card page is the sponsors' thanks (D583). */
const THANKS = 'Gràcies als col·laboradors';

/** The card checked: its type and each printed side's first song. */
interface Card {
  type: string | null;
  songs: ReadonlyMap<number, string>;
}
/** Where the night is, from the feed: the scene, and what the round plays. */
interface Live {
  scene: string;
  cardType: string | null;
  side: number | null;
}

/** What /26/<card> must show now, any of them: the first song of the side in play while the card's type plays, else what
 * that moment shows. Without the feed's state (null) the first side's: a phone opens on its card. */
function expected(live: Live | null, card: Card | null): string[] {
  if (live?.scene === 'after') return [THANKS];
  if (live?.scene === 'interval') return [CARDS_HEADING];
  const song = card?.songs.get(live?.side ?? 1) ?? `#${cardId}`;
  const rests = live !== null && live.cardType !== null && card !== null && live.cardType !== card.type;
  return rests || live?.scene === 'roundStart' ? [song, CARDS_HEADING] : [song];
}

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

async function checkData(run: Run): Promise<Card | null> {
  const cards = await getJson('/cards/cards.json');
  let firstSong: { id: number; title: string } | null = null;
  let found: Card | null = null;
  if (cards.error || !Array.isArray(cards.json)) run.problems.push(`/cards/cards.json: ${cards.error ?? 'not a list'}`);
  else {
    const card = (cards.json as { id?: number; type?: string; sides?: { side?: number; lines?: { id: number; title: string }[][] }[] }[]).find((c) => c.id === cardId);
    firstSong = card?.sides?.[0]?.lines?.[0]?.[0] ?? null;
    if (card) found = { type: card.type ?? null, songs: new Map((card.sides ?? []).flatMap((s, i) => (s.lines?.[0]?.[0] ? [[s.side ?? i + 1, s.lines[0][0].title] as const] : []))) };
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
  if (index) {
    if (!index.sheet) run.problems.push("the covers index has no sheet (the covers' tiny pictures)");
    for (const ext of index.sheet ? ['jpg', 'jxl'] : []) {
      const file = `${index.base}sheet.${index.sheet?.key ?? ''}.${ext}`;
      const sheet = await head(file);
      if (sheet.error || sheet.status !== 200 || !(sheet.type ?? '').startsWith('image/')) run.problems.push(`${file}: ${sheet.error ?? `${String(sheet.status)} ${sheet.type ?? ''}`}`);
    }
  }
  const health = await getJson('/api/health');
  if (health.error || (health.json as { ok?: unknown } | null)?.ok !== true) run.problems.push(`/api/health: ${health.error ?? JSON.stringify(health.json)}`);
  else run.notes.push(`/api/health: ${JSON.stringify(health.json)}`);
  const ordering = await getJson('/ordering.json');
  if (ordering.error || typeof (ordering.json as { enabled?: unknown } | null)?.enabled !== 'boolean') run.problems.push(`/ordering.json: ${ordering.error ?? JSON.stringify(ordering.json).slice(0, 80)}`);
  else run.notes.push(`/ordering.json: enabled ${(ordering.json as { enabled: boolean }).enabled}`);
  return found;
}

/** The page's text, run in the browser (this file's tsconfig has no DOM types). Self-contained: Playwright sends its source (so does the wait above). */
function bodyText(): string {
  return (globalThis as unknown as { document: { body: { innerText: string } } }).document.body.innerText;
}

async function checkPhone(card: Card | null, run: Run): Promise<void> {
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
    // Where the night is, as the feed says (its first public.state): it decides what the page shows (expected()).
    let live: Live | null = null;
    page.on('websocket', (socket) => {
      socket.on('framereceived', (frame) => {
        if (live !== null) return;
        try {
          const message: unknown = JSON.parse(String(frame.payload));
          const state = typeof message === 'object' && message !== null && Reflect.get(message, 'type') === 'public.state' ? Reflect.get(message, 'state') : null;
          const value = typeof state === 'object' && state !== null ? Reflect.get(state, 'scene') : null;
          // PublicState carries the night's rounds. The last is current, including
          // when normal cards have turned over and side 1 is no longer visible.
          const rounds: unknown = typeof state === 'object' && state !== null ? Reflect.get(state, 'rounds') : null;
          const round: unknown = Array.isArray(rounds) ? rounds.at(-1) : null;
          const of = (key: string): unknown => (typeof round === 'object' && round !== null ? Reflect.get(round, key) : null);
          const [type, side] = [of('cardType'), of('side')];
          if (typeof value === 'string') live = { scene: value, cardType: typeof type === 'string' ? type : null, side: typeof side === 'number' ? side : null };
        } catch {
          // not JSON: not the state
        }
      });
    });
    const response = await page.goto(`${origin}/26/${cardId}`, { waitUntil: 'load', timeout: 30_000 });
    run.notes.push(`phone: /26/${cardId} ${response?.status()} ${response?.headers()['cf-cache-status'] ? `(edge ${response.headers()['cf-cache-status']})` : ''}`.trim());
    for (let waited = 0; live === null && waited < FEED_WAIT_MS; waited += 250) await page.waitForTimeout(250);
    const now = live as Live | null;
    const wants = expected(now, card);
    const found = await page
      // The headings are capitals by CSS, so innerText has them in capitals.
      .waitForFunction((texts) => texts.find((text) => (globalThis as unknown as { document: { body: { innerText: string } } }).document.body.innerText.toLowerCase().includes(text.toLowerCase())) ?? null, wants, { timeout: PAGE_SETTLE_MS })
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    const text = (await page.evaluate(bodyText)).replace(/\s+/g, ' ').trim();
    if (found === null) run.problems.push(`phone: the page never showed ${wants.map((want) => `«${want}»`).join(' or ')} in ${PAGE_SETTLE_MS / 1000} s (it shows: «${text.slice(0, 120) || 'nothing'}»)`);
    else run.notes.push(`phone: shows «${found}»${now ? ` (scene ${now.scene})` : ''} (${text.length} characters of text)`);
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
    const card = await checkData(run);
    if (browser) await checkPhone(card, run).catch((error: unknown) => run.problems.push(`phone: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`));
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
console.log(await laptopNote(origin, TIMEOUT_MS));
process.exit(ok ? 0 : 1);
