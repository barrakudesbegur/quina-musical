// The phone's page at rest works out next to nothing (ANIMATIONS.md › Principles 9): 300 phones keep it open for four hours.
// What moves then runs on the compositor (`transform`, `opacity`), so the page's style is worked out only as its clock
// changes something, a few times a second, and no script asks for frames. A loop of anything else (a dash offset, a
// colour, a transition that starts again at every tick) shows here as some sixty a second. Counts, not times: they hold
// on a busy computer.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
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

/** The scenes a phone stays in for minutes. */
const SCENES = {
  'the round, on the cards, very hot': 'demo=heatFire&view=cartrons&bpm=124',
  'the round, on Historial': 'demo=play&view=historial&bpm=112',
  'your song, «LÍNIA!»': 'demo=lineDone&view=cartrons&bpm=112',
  'your song, on a whole card': 'demo=lineDone&view=cartrons&bpm=112&cards=57',
  'your song, on a card under the fold (the hint to it)': 'demo=heatFire&view=cartrons&bpm=124&cards=100,107,114,121,128,135,142,149,156,163,170,177',
  'the Break': 'demo=break',
  'before the night': 'demo=beforeStart',
  'Info over the round': 'demo=lineDone&view=cartrons&bpm=112&open=info',
};
const SECONDS = 4;
/** The clock ticks four times a second, and each tick may change something (the Break's ring). */
const MOST_A_SECOND = 8;

for (const [name, query] of Object.entries(SCENES)) {
  test(`at rest: ${name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const counted = window as Window & { asked?: number };
      counted.asked = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (run) => {
        counted.asked = (counted.asked ?? 0) + 1;
        return ask(run);
      };
    });
    await page.goto(`${relay.url}/player/?${query}`);
    await expect(page.locator('.player[data-state="live"]')).toBeVisible();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const counts = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      const of = (metric: string) => metrics.find((m) => m.name === metric)?.value ?? 0;
      return { styles: of('RecalcStyleCount'), layouts: of('LayoutCount'), frames: await page.evaluate(() => (window as Window & { asked?: number }).asked ?? 0) };
    };
    // What the scene opens with (the stickers, the blocks rising in) comes first: rest is when it is over.
    await expect(async () => {
      const from = await counts();
      await page.waitForTimeout(SECONDS * 1000);
      const to = await counts();
      const most = MOST_A_SECOND * SECONDS;
      expect(to.styles - from.styles, 'styles worked out').toBeLessThanOrEqual(most);
      expect(to.layouts - from.layouts, 'layouts').toBeLessThanOrEqual(most);
      expect(to.frames - from.frames, 'frames a script asked for').toBeLessThanOrEqual(most);
    }).toPass({ timeout: 30_000 });
    await context.close();
  });
}

test('Android Auto Dark Theme leaves printed cards, marks and name fields intact', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  // Auto Dark changes painted pixels even when computed colours are identical. Compare on the same page
  // so the random tilt of the marks stays the same. The name field sets its own scheme.
  for (const [query, selector] of [
    ['view=cartrons&cards=57,58', '.cards__item[data-card-id="58"]'],
    ['open=pad', '.number-pad__name'],
  ]) {
    await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: false });
    await page.goto(relay.url + '/player/?demo=play&' + query);
    const sample = page.locator(selector);
    await expect(sample).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const printed = await sample.screenshot({ animations: 'disabled' });
    await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: true });
    expect((await sample.screenshot({ animations: 'disabled' })).equals(printed), selector).toBe(true);
  }
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'only light');
  await context.close();
});
