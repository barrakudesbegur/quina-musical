// The player's page when one of its build files won't load (3 Dec: a page of one deploy asked for an /assets/ file only
// another deploy had, and the phone stayed blank). The cloud's real build in wrangler dev (support/cloud.ts's assembly);
// Playwright makes the entry script fail. The page reloads itself once into what the server has (apps/player/index.html),
// and when the file still fails it says so instead of a blank page, and never reloads again.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { startDevServer, type DevServer } from '../../apps/cloud/loadtest/dev-server.ts';
import { assembleAssets } from './support/cloud.ts';
import { REPO } from './support/relay.ts';

const built = fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html'));
test.skip(!built, 'needs the UI build (npm run build in apps/show)');

let server: DevServer;
let assets: string;

test.beforeAll(async () => {
  assets = assembleAssets();
  server = await startDevServer({ assets });
});

test.afterAll(async () => {
  await server?.stop();
  if (assets) fs.rmSync(assets, { recursive: true, force: true });
});

/** The entry script's answers: 404 for the first `fails` requests (as a deploy that dropped it), then the real file. */
async function failEntry(page: Page, fails: number): Promise<{ entryLoads: () => number; pageLoads: () => number }> {
  let entry = 0;
  let pages = 0;
  await page.route(/\/assets\/player-[^/]+\.js$/, async (route) => {
    entry += 1;
    if (entry <= fails) await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    else await route.continue();
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) pages += 1;
  });
  return { entryLoads: () => entry, pageLoads: () => pages };
}

test('an entry script that fails once: the page reloads itself once and opens, its address clean', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  const counts = await failEntry(page, 1);
  await page.goto(`${server.http}/26/1`, { waitUntil: 'load' });
  // The app mounted: #app holds more than the <noscript>.
  await expect(page.locator('#app > :not(noscript)').first()).toBeAttached();
  expect(counts.entryLoads()).toBe(2);
  expect(new URL(page.url()).searchParams.has('quina-reload')).toBe(false);
  await context.close();
});

test('an entry script that keeps failing: one reload, then the message, never a loop', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  const counts = await failEntry(page, Number.POSITIVE_INFINITY);
  await page.goto(`${server.http}/26/1`, { waitUntil: 'load' });
  await expect(page.locator('#app')).toHaveText('No s’ha pogut obrir la Quina Musical. Torna-ho a provar.');
  await page.waitForTimeout(3000);
  expect(counts.entryLoads()).toBe(2);
  expect(counts.pageLoads()).toBeLessThanOrEqual(3); // the first load, the reload, and the address cleaned (no load)
  await context.close();
});
