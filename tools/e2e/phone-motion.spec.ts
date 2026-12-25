// Ajustos › «Animacions» on the built phone page (ANIMATIONS.md › Principles 8), in Chrome and in WebKit: «Poques» leaves
// the garland on the beat and stops every other loop, «Cap» stops them all, «Totes» brings them back, each at once and
// with the drawer open; and a phone that asks for less motion has no choice to make, only why.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, expect, test, webkit, type Page } from '@playwright/test';
import { REPO, startRelay, type Relay } from './support/relay.ts';

const built = fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html'));
test.skip(!built, 'needs the UI build (npm run build in apps/show)');
test.skip(!fs.existsSync(webkit.executablePath()), 'needs Playwright\'s WebKit (npx playwright install webkit)');

let relay: Relay;
test.beforeAll(async () => {
  relay = await startRelay();
});
test.afterAll(async () => {
  await relay?.stop();
});

/** The loops running on the page, by their keyframes. */
const loops = (page: Page) =>
  page.evaluate(() => [
    ...new Set(
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
        .map((a) => (a as CSSAnimation).animationName),
    ),
  ]);
const garland = (name: string) => name.startsWith('player-garland-');
const setting = (page: Page) => page.getByTestId('motion-setting');

for (const [name, engine] of [['Chrome', chromium], ['WebKit', webkit]] as const) {
  test(`${name}: how much moves follows the setting at once`, async ({}, info) => {
    const browser = await engine.launch(name === 'Chrome' ? { channel: info.project.use.channel } : { channel: '', args: [] });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${relay.url}/player/?demo=heatHot&bpm=120&view=cartrons`);
    await expect.poll(async () => (await loops(page)).filter((loop) => !garland(loop))).toContain('player-mark-bob');

    await page.locator('.app-header__menu').click();
    await setting(page).getByText('Poques', { exact: true }).click();
    await expect.poll(async () => (await loops(page)).filter((loop) => !garland(loop))).toEqual([]);
    expect(await loops(page)).toContain('player-garland-beat');

    await setting(page).getByText('Cap', { exact: true }).click();
    await expect.poll(() => loops(page)).toEqual([]);
    await setting(page).getByText('Totes', { exact: true }).click();
    await expect.poll(() => loops(page)).toContain('player-garland-beat');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(setting(page)).toContainText('El mòbil demana menys moviment');
    await expect(setting(page).getByRole('radio')).toHaveCount(0);
    expect(await loops(page)).toEqual([]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(setting(page).getByRole('radio', { name: 'Totes' })).toBeChecked();
    expect(errors).toEqual([]);
    await browser.close();
  });
}
