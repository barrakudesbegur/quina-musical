// The hotfix drill (the user, 5 Dec 2026: "if we make a hotfix during the event ALL phones must get the update as soon
// as possible, even if the players dont refresh the screen"): the cloud's real Worker in wrangler dev, restarted on the
// same port and state with another build, as a deploy does (wrangler.jsonc: the GameRoom restarts at once and drops every
// socket). A phone opened on build A, with its service worker, then with no touch:
//   1. the deploy of build B (a changed JS module, and a cover prepared again under the same song) reaches it over its
//      feed within a minute: it runs B's code and shows the new cover;
//   2. a deploy while a number is half typed on the pad waits, and goes through once the pad closes;
//   3. with the feed down, a deploy reaches it within 5 seconds of the page showing again (its /version.json look);
//   4. a rollback (`npx wrangler rollback`: an older deploy back) reaches it once it is still served half a minute later;
//   5. an edge that keeps serving the old page (/version.json names a build the page never gets) makes one reload, then
//      waits its turn: never a loop.
// Needs the UI build (npm run build in apps/show); build B is a second real build with one module changed. Its video and
// screenshots go to QUINA_DRILL_SHOTS when set.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { readSiteVersion, type SiteVersion } from '@quina/protocol';
import { build, type Plugin } from 'vite';
import { freePort, startDevServer, type DevServer } from '../../apps/cloud/loadtest/dev-server.ts';
import { REPO } from './support/relay.ts';

const UI_A = path.join(REPO, 'apps/show/dist');
const built = fs.existsSync(path.join(UI_A, 'player/index.html'));
test.skip(!built, 'needs the UI build (npm run build in apps/show)');
test.describe.configure({ mode: 'serial', timeout: 15 * 60_000 });

const SHOTS = process.env.QUINA_DRILL_SHOTS ?? null;
const PHONE = { width: 390, height: 844 };

/** Build B: the same sources, with one module changed (the player's entry marks the page). */
const markB = (): Plugin => ({
  name: 'quina-drill-b',
  apply: 'build',
  transform(code, id) {
    return id.endsWith('/apps/player/main.ts') ? { code: `${code}\ndocument.documentElement.dataset.drill = 'B';\n`, map: null } : null;
  },
});

/** The cloud's static files for one deploy, as scripts/assets.ts assembles them (a new deploy time each). */
function assemble(ui: string, repertoire: string, out: string): SiteVersion {
  execFileSync(process.execPath, ['scripts/assets.ts', '--repertoire', repertoire, '--ui', ui, '--out', out], { cwd: path.join(REPO, 'apps/cloud'), stdio: 'ignore' });
  const version = readSiteVersion(JSON.parse(fs.readFileSync(path.join(out, 'version.json'), 'utf8')));
  if (!version?.pages.player) throw new Error(`${out}: no player build`);
  return version;
}

let tmp: string;
let state: string;
let port: number;
let server: DevServer | null = null;
type DeployName = 'A' | 'B' | 'A2' | 'B2';
const deploys = new Map<DeployName, { dir: string; version: SiteVersion }>();
const deployed = (name: DeployName) => {
  const found = deploys.get(name);
  if (!found) throw new Error(`drill: no deploy ${name}`);
  return found;
};
/** Card 1's first song, whose cover build B prepares again (another song's picture). */
let song: number;

/** A deploy: the old Worker stops, the new one starts on the same address and state. */
async function deploy(name: DeployName): Promise<number> {
  await server?.stop();
  server = await startDevServer({ port, persistTo: state, assets: deployed(name).dir });
  return Date.now();
}

const playerId = (name: DeployName): string => deployed(name).version.pages.player ?? '';
const pageBuild = (page: Page) => page.evaluate(() => document.querySelector('meta[name="quina-build"]')?.getAttribute('content') ?? null);
const coverSrc = (page: Page, id: number) => page.evaluate((id) => document.querySelector<HTMLImageElement>(`img[src*="/assets/covers/${String(id)}."]`)?.getAttribute('src') ?? null, id);
const keyIn = (dir: string, id: number): string | undefined => {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  return new RegExp(`"${String(id)}":"([0-9a-f]{12})"`).exec(html)?.[1];
};

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `drill-${name}.png`) });
}

/** Make the page hidden or visible, as the phone's screen going off and on does (the listeners run as they would). */
async function setVisible(page: Page, visible: boolean): Promise<void> {
  await page.evaluate((visible) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !visible });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible);
}

test.beforeAll(async () => {
  test.setTimeout(15 * 60_000);
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-drill-'));
  state = path.join(tmp, 'state');
  fs.mkdirSync(state);
  port = Number(process.env.QUINA_DRILL_PORT) || (await freePort());
  // Build B for real: every name that changes gets a new hash, as in a deploy.
  const uiB = path.join(tmp, 'ui-b');
  await build({ configFile: path.join(REPO, 'apps/show/vite.config.ts'), logLevel: 'warn', plugins: [markB()], build: { outDir: uiB, emptyOutDir: true } });
  // B's repertoire: the default one's, with card 1's first song's cover prepared again (another song's picture).
  const cards: unknown = JSON.parse(fs.readFileSync(path.join(REPO, 'apps/cards/dist/cards.json'), 'utf8'));
  const first = Array.isArray(cards) ? cards.find((c: { id?: number }) => c.id === 1) : null;
  song = Number(first?.sides?.[0]?.lines?.[0]?.[0]?.id);
  const coversA = path.join(REPO, 'data/media/covers');
  const coversB = path.join(tmp, 'covers-b');
  // A worktree may link the prepared covers. Copy the files themselves so
  // changing B can never follow a link back into the original repertoire.
  fs.cpSync(coversA, coversB, { recursive: true, dereference: true, preserveTimestamps: true });
  const other = fs.readdirSync(coversA).find((f) => f.endsWith('.jpg') && Number(f.split('.')[0]) !== song);
  if (!other || !Number.isInteger(song)) throw new Error('drill: no cover to change');
  fs.copyFileSync(path.join(coversA, other), path.join(coversB, `${String(song)}.jpg`));
  const manifest = path.join(tmp, 'drill-repertoire.json');
  const base = JSON.parse(fs.readFileSync(path.join(REPO, 'data/repertoires/default.json'), 'utf8')) as Record<string, string>;
  const absolute = (p: string | undefined) => (p ? path.resolve(REPO, p) : undefined);
  fs.writeFileSync(manifest, JSON.stringify({ name: 'default', songsJson: absolute(base.songsJson), audioDir: absolute(base.audioDir), cardsJson: absolute(base.cardsJson), coversDir: coversB }));
  for (const [name, ui, repertoire] of [['A', UI_A, 'default'], ['B', uiB, manifest], ['A2', UI_A, 'default'], ['B2', uiB, manifest]] as const) {
    const dir = path.join(tmp, `deploy-${name}`);
    deploys.set(name, { dir, version: assemble(ui, repertoire, dir) });
    await new Promise((resolve) => setTimeout(resolve, 5)); // each deploy a later time
  }
});

test.afterAll(async () => {
  await server?.stop();
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

test('a phone left open moves to every deploy by itself, never mid-typing, never in a loop', async ({ browser }) => {
  expect(playerId('A')).not.toBe(playerId('B'));
  expect(keyIn(deployed('A').dir, song)).not.toBe(keyIn(deployed('B').dir, song));
  const context = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    ...(SHOTS ? { recordVideo: { dir: path.join(SHOTS, 'drill-video'), size: PHONE } } : {}),
  });
  const page = await context.newPage();
  const loads: number[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) loads.push(Date.now());
  });
  const builds: string[] = [];
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => {
    const id = /"build":\{"id":"([0-9a-f]{12})"/.exec(String(payload))?.[1];
    if (id) builds.push(id);
  }));

  // ---- build A, with its service worker in control -------------------------------------------------------------
  await deploy('A');
  await page.goto(`http://127.0.0.1:${String(port)}/26/1`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  expect(await pageBuild(page)).toBe(playerId('A'));
  await expect.poll(() => coverSrc(page, song), { timeout: 20_000 }).toContain(`.${keyIn(deployed('A').dir, song) ?? ''}.`);
  await shot(page, '1-build-a');

  // ---- 1. build B over the feed: B's code and B's cover within a minute -------------------------------------------
  const deployedB = await deploy('B');
  await page.waitForFunction(() => document.documentElement.dataset.drill === 'B', null, { timeout: 60_000 });
  const tookB = Date.now() - deployedB;
  expect(await pageBuild(page)).toBe(playerId('B'));
  await expect.poll(() => coverSrc(page, song), { timeout: 20_000 }).toContain(`.${keyIn(deployed('B').dir, song) ?? ''}.`);
  expect(builds).toContain(playerId('B'));
  await shot(page, '2-build-b');
  console.log(`drill: build B ran ${String(tookB)} ms after its deploy answered (feed)`);
  expect(tookB).toBeLessThanOrEqual(60_000);

  // ---- 2. a number half typed on the pad holds the next deploy; closing the pad lets it through -------------------
  await page.getByRole('button', { name: 'Afegir un cartró' }).first().click();
  await page.getByRole('button', { name: '4', exact: true }).click();
  await shot(page, '3-pad-typing');
  const loadsBefore = loads.length;
  await deploy('A2');
  await expect.poll(() => builds.includes(playerId('A2')), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(12_000);
  expect(loads.length, 'no reload while the number is typed').toBe(loadsBefore);
  expect(await page.evaluate(() => document.documentElement.dataset.drill)).toBe('B');
  // Closing the pad with a number typed asks first («Descartar el #4?»): the app's own guard; the update waits it out too.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Descartar' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.drill === undefined, null, { timeout: 30_000 });
  expect(await pageBuild(page)).toBe(playerId('A2'));
  await shot(page, '4-after-pad');

  // ---- 3. the feed down: showing again finds the deploy on /version.json within 5 s --------------------------------
  await page.routeWebSocket(/\/feed/, (socket) => socket.close());
  await page.reload(); // the page now has no feed
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForTimeout(11_000); // past the page's own look at load (one per 10 s at most)
  await setVisible(page, false);
  await deploy('B2');
  await page.waitForTimeout(3_000);
  const shown = Date.now();
  await setVisible(page, true);
  await page.waitForFunction(() => document.documentElement.dataset.drill === 'B', null, { timeout: 30_000 });
  const tookVisible = Date.now() - shown;
  expect(await pageBuild(page)).toBe(playerId('B2'));
  console.log(`drill: build B2 ran ${String(tookVisible)} ms after the page showed again (feed down)`);
  expect(tookVisible).toBeLessThanOrEqual(5_000);
  await shot(page, '5-visible-again');

  // ---- 4. a rollback: the first deploy's files come back, with their older time ---------------------------------------
  await page.waitForTimeout(11_000);
  const rolledBack = await deploy('A');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction((id) => document.querySelector('meta[name="quina-build"]')?.getAttribute('content') === id, playerId('A'), { timeout: 120_000 });
  const tookRollback = Date.now() - rolledBack;
  expect(await page.evaluate(() => document.documentElement.dataset.drill)).toBeUndefined();
  console.log(`drill: the rollback to build A ran ${String(tookRollback)} ms after it answered (feed down)`);
  expect(tookRollback).toBeLessThanOrEqual(90_000);
  await shot(page, '6-rollback');

  // ---- 5. an edge that keeps the old page: one reload, then it waits its turn -------------------------------------
  const ghost: SiteVersion = { deployedAtMs: Date.now(), pages: { player: 'ffffffffffff' } };
  await page.route(/\/version\.json$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-cache' }, body: JSON.stringify(ghost) }));
  await page.waitForTimeout(11_000);
  const before = loads.length;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => loads.length, { timeout: 20_000 }).toBe(before + 1);
  await page.waitForTimeout(25_000);
  expect(loads.length, 'one try, then a wait: never a loop').toBe(before + 1);
  expect(await pageBuild(page)).toBe(playerId('A'));
  const tries = await page.evaluate(() => sessionStorage.getItem('quina.update.tries'));
  expect(JSON.parse(tries ?? '{}')).toMatchObject({ target: 'ffffffffffff', count: 1 });
  console.log(`drill: an edge stuck on the old page: ${String(loads.length - before)} reload in 25 s, then its turn waits (${tries ?? ''})`);
  await shot(page, '7-no-loop');
  await context.close();
});
