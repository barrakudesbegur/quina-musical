// The phone's drum in Safari's engine (24 Dec, an iPhone at the live site: on Cartrons the drum was drawn at its full
// size over the Historial | Cartrons switch). The collapse (`--reel-collapse`, ANIMATIONS.md `drum-collapse`) used to
// reach the drum by `inherit` through a property registered as not inherited, and WebKit doesn't pass a change on that
// way: a phone opened on Historial kept the full drum for the whole visit. Chrome does, so no other spec could see it.
// Whatever way Cartrons comes in, the drum is the strip and ends above the switch; back on Historial it is full again.
// It needs Playwright's WebKit (npx playwright install webkit). Its screenshots don't draw the drum's 3D: boxes only.
import fs from 'node:fs';
import path from 'node:path';
import { devices, expect, test, webkit, type Browser, type Page } from '@playwright/test';
import { REPO, startRelay, type Relay } from './support/relay.ts';

const built = fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html'));
test.skip(!built, 'needs the UI build (npm run build in apps/show)');
test.skip(!fs.existsSync(webkit.executablePath()), 'needs Playwright\'s WebKit (npx playwright install webkit)');

let relay: Relay;
let safari: Browser;

test.beforeAll(async () => {
  relay = await startRelay();
  // The config's channel and flags are Chrome's.
  safari = await webkit.launch({ channel: '', args: [] });
});

test.afterAll(async () => {
  await safari?.close();
  await relay?.stop();
});

type View = 'historial' | 'cartrons';

/** The drum's gold window (its height: 132 px full, 68 px in the strip) and how far it ends above the switch. */
const drumOf = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const window = box('.drum__window');
    return {
      view: document.querySelector('.ara')!.getAttribute('data-view'),
      window: Math.round(window.height),
      strip: Number(getComputedStyle(document.querySelector(`.reel__words[data-look='strip']`)!).opacity),
      clear: window.bottom <= box('.ara__switch').top,
    };
  });

const STRIP = { view: 'cartrons', window: 68, strip: 1, clear: true };
const FULL = { view: 'historial', window: 132, strip: 0, clear: true };

async function open(query: string, options: Parameters<Browser['newContext']>[0] = devices['iPhone 14']): Promise<Page> {
  const context = await safari.newContext({ ...options, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${relay.url}/player/?${query}`);
  await expect(page.locator('.ara[data-drum] .drum__window')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const tap = (page: Page, view: View) => page.evaluate((v) => document.getElementById(`ara-view-${v}`)!.click(), view);

/** A sideways drag on the switch, left to go at its end by the caller. */
async function drag(page: Page, to: View, share = 1): Promise<void> {
  const box = (await page.locator('.ara__switch').boundingBox())!;
  const y = box.y + box.height / 2;
  const [from, end] = to === 'cartrons' ? [box.x + box.width - 10, box.x + 10] : [box.x + 10, box.x + box.width - 10];
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from + ((end - from) * share * i) / 10, y);
    await page.waitForTimeout(16);
  }
}

for (const name of ['iPhone 14', 'iPhone 15 Pro'] as const) {
  test(`${name}: a phone opened on Historial shows the strip on Cartrons and the full drum back on Historial, by taps and swipes`, async () => {
    const page = await open('demo=play&view=historial', devices[name]);
    await expect.poll(() => drumOf(page)).toEqual(FULL);
    for (const go of [tap, async (p: Page, v: View) => { await drag(p, v); await p.mouse.up(); }]) {
      await go(page, 'cartrons');
      await expect.poll(() => drumOf(page)).toEqual(STRIP);
      await go(page, 'historial');
      await expect.poll(() => drumOf(page)).toEqual(FULL);
    }
    await page.context().close();
  });
}

test('the drum follows the finger half-way through a swipe, and goes back when it is let go there', async () => {
  const page = await open('demo=play&view=historial');
  await drag(page, 'cartrons', 0.4);
  await expect.poll(async () => { const { window } = await drumOf(page); return window > 75 && window < 125; }).toBe(true);
  await page.waitForTimeout(200); // at rest: no fling
  await drag(page, 'cartrons', 0); // (the finger comes back)
  await page.mouse.up();
  await expect.poll(() => drumOf(page)).toEqual(FULL);
  await page.context().close();
});

test('Historial scrolled down collapses the drum, and Cartrons and back keep it', async () => {
  const page = await open('demo=play&view=historial');
  const scroll = (top: number) => page.evaluate((y) => document.querySelector('.player__scroll')!.scrollTo({ top: y, behavior: 'instant' }), top);
  const size = async () => (await drumOf(page)).window;
  await scroll(600);
  await expect.poll(size).toBe(68);
  await tap(page, 'cartrons');
  await expect.poll(() => drumOf(page)).toEqual(STRIP);
  await tap(page, 'historial');
  await expect(page.locator(`.ara[data-view='historial']:not([data-swiping])`)).toBeVisible();
  await expect.poll(size).toBe(68);
  await scroll(0);
  await expect.poll(() => drumOf(page)).toEqual(FULL);
  await page.context().close();
});

test('during a Spin, after a turn of the phone, and with reduced motion', async () => {
  const live = await open('demo=live&view=historial');
  await expect(live.locator(`.reel[data-phase='spinning']`)).toBeVisible();
  await tap(live, 'cartrons');
  await expect.poll(() => drumOf(live)).toEqual(STRIP);
  await expect(live.locator(`.reel[data-phase='landed']`)).toBeVisible();
  expect(await drumOf(live)).toEqual(STRIP);
  await live.setViewportSize({ width: 844, height: 390 });
  await tap(live, 'historial');
  await expect.poll(async () => (await drumOf(live)).window).toBe(132);
  await live.setViewportSize({ width: 390, height: 844 });
  await tap(live, 'cartrons');
  await expect.poll(() => drumOf(live)).toEqual(STRIP);
  await live.context().close();

  const still = await open('demo=play&view=historial', { ...devices['iPhone 14'], reducedMotion: 'reduce' });
  await tap(still, 'cartrons');
  await expect.poll(() => drumOf(still)).toEqual(STRIP);
  await tap(still, 'historial');
  await expect.poll(() => drumOf(still)).toEqual(FULL);
  await still.context().close();
});
