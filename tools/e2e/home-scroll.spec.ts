// The phone's home: Historial gets back exactly the scroll it was left at after a visit to the shorter Cartrons
// (ANIMATIONS.md `home-swipe`; 7 Dec: 330 px came back as 180, 600 as 180, clamped to Cartrons' height). The demo feed
// on the relay's build, at 390 × 844 and 360 × 780 with touch: Historial scrolled to 330 and to 600 (below «open», where
// the list scrolls freely), then to Cartrons and back by a tap on the switch and by a swipe.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { REPO, startRelay, type Relay } from './support/relay.ts';

const built = fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html'));
test.skip(!built, 'needs the UI build (npm run build in apps/show)');

let relay: Relay;

test.beforeAll(async () => {
  relay = await startRelay();
});

test.afterAll(async () => {
  await relay?.stop();
});

const scrollOf = (page: Page) => page.evaluate(() => Math.round(document.querySelector('.player__scroll')?.scrollTop ?? -1));
const viewOf = (page: Page) => page.locator('.ara').getAttribute('data-view');

/** A tap on the switch's tab, as the switch's own tap (below «open» the switch has scrolled away under the strip, and
 *  Playwright's click would scroll it back into view first). */
async function tap(page: Page, view: 'historial' | 'cartrons'): Promise<void> {
  await page.evaluate((v) => document.getElementById(`ara-view-${v}`)?.click(), view);
}

/** A sideways drag: from Historial on its list mid-screen, from the short Cartrons on the switch. */
async function swipe(page: Page, to: 'historial' | 'cartrons'): Promise<void> {
  const size = page.viewportSize();
  const switchBox = await page.locator('.ara__switch').boundingBox();
  if (!size || !switchBox) throw new Error('no viewport or switch');
  const y = to === 'cartrons' ? Math.round(size.height * 0.6) : switchBox.y + switchBox.height / 2;
  const [from, end] = to === 'cartrons' ? [size.width - 40, 40] : [40, size.width - 40];
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(from + ((end - from) * i) / 12, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

for (const [width, height] of [
  [390, 844],
  [360, 780],
] as const) {
  for (const how of ['tap', 'swipe'] as const) {
    test(`${width} × ${height}, by a ${how}: Historial comes back from Cartrons at 330 and at 600`, async ({ browser }) => {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      for (const left of [330, 600]) {
        await page.goto(`${relay.url}/player/?demo=play&view=historial`);
        await expect(page.locator('.ara[data-drum]')).toBeVisible();
        await page.evaluate((top) => document.querySelector('.player__scroll')?.scrollTo({ top, behavior: 'instant' }), left);
        await expect.poll(() => scrollOf(page)).toBe(left);
        await (how === 'tap' ? tap(page, 'cartrons') : swipe(page, 'cartrons'));
        await expect.poll(() => viewOf(page)).toBe('cartrons');
        await expect(page.locator('.ara[data-swiping]')).toHaveCount(0);
        await (how === 'tap' ? tap(page, 'historial') : swipe(page, 'historial'));
        await expect.poll(() => viewOf(page)).toBe('historial');
        await expect(page.locator('.ara[data-swiping]')).toHaveCount(0);
        // Settled: the browser's snap would have moved a wrong rest by now.
        await page.waitForTimeout(400);
        expect(await scrollOf(page)).toBe(left);
      }
      await context.close();
    });
  }
}
