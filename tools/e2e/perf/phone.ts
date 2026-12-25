// How smooth the player app is, and what it costs a phone's battery: the built page in Chrome with a phone's screen and a
// slowed processor, one scene after another. What the numbers mean and the budget: apps/player/README.md › Smooth on any phone.
//   npm run build && node tools/e2e/perf/phone.ts [--cpu 4] [--only rest,spin] [--phone android|iphone] [--motion all|few|none] [--json FILE] [--shots DIR]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type CDPSession, type Page } from '@playwright/test';
import { startRelay } from '../support/relay.ts';
import { summarize, type TraceEvent } from './trace.ts';

const { values: args } = parseArgs({
  options: {
    cpu: { type: 'string', default: '4' },
    only: { type: 'string' },
    phone: { type: 'string', default: 'android' },
    motion: { type: 'string', default: 'all' },
    seconds: { type: 'string', default: '6' },
    url: { type: 'string' },
    json: { type: 'string' },
    shots: { type: 'string' },
    /** Styles to try on top of the page's own. */
    css: { type: 'string' },
    names: { type: 'boolean', default: false },
  },
});

const PHONES = {
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625 },
  iphone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
} as const;

/** A scene: the review link that shows it, and what happens while it is measured (nothing: the page at rest). */
interface Scene {
  query: string;
  /** Before measuring. */
  before?: (page: Page) => Promise<void>;
  /** While measuring; it is measured until this ends, or for `--seconds`. */
  during?: (page: Page, cdp: CDPSession) => Promise<unknown>;
}
const cards = (n: number) => Array.from({ length: n }, (_, i) => 100 + i * 7).join(',');
const phase = (page: Page, name: string) => page.locator(`[data-phase="${name}"]`).first().waitFor({ state: 'attached', timeout: 30_000 });
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Flicks by a finger, through the browser's own gestures (the compositor scrolls, as on a phone). */
const flicks = (n: number) => async (page: Page, cdp: CDPSession) => {
  const { width, height } = page.viewportSize()!;
  for (let i = 0; i < n; i++) {
    await cdp.send('Input.synthesizeScrollGesture', { x: width / 2, y: height * 0.7, yDistance: i < n / 2 ? -700 : 700, speed: 1800, gestureSourceType: 'touch' });
  }
};

const SCENES: Record<string, Scene> = {
  rest: { query: 'demo=play&view=cartrons&bpm=112' },
  rest1: { query: `demo=play&view=cartrons&bpm=112&cards=57` },
  rest12: { query: `demo=play&view=cartrons&bpm=112&cards=${cards(12)}` },
  rest30: { query: `demo=play&view=cartrons&bpm=112&cards=${cards(30)}` },
  restHistorial: { query: 'demo=play&view=historial&bpm=112' },
  playing: { query: 'demo=lineDone&view=cartrons&bpm=112' },
  playing12: { query: `demo=lineDone&view=cartrons&bpm=112&cards=57,${cards(11)}` },
  hot: { query: 'demo=heatHot&view=cartrons&bpm=124' },
  fire: { query: 'demo=heatFire&view=cartrons&bpm=124' },
  fire12: { query: `demo=heatFire&view=cartrons&bpm=124&cards=${cards(12)}` },
  spin: { query: 'demo=yourSong&view=historial', during: async (page) => { await phase(page, 'spinning'); await wait(5000); } },
  landing: { query: 'demo=yourSong&view=cartrons', before: (page) => phase(page, 'spinning').then(() => wait(4500)), during: () => wait(5000) },
  yourSong: { query: 'demo=lineDone&view=cartrons&bpm=112' },
  line: { query: 'demo=nearBingo&view=cartrons&bpm=112' },
  cardOpen: {
    query: 'demo=play&view=cartrons&bpm=112',
    before: async (page) => { await page.locator('.card-tile').first().click(); await wait(900); },
  },
  opening: {
    query: 'demo=play&view=cartrons&bpm=112',
    during: async (page) => { for (let i = 0; i < 2; i++) { await page.locator('.card-tile').first().click(); await wait(900); await page.keyboard.press('Escape'); await wait(900); } },
  },
  scroll: { query: 'demo=heatFire&view=historial&bpm=124', during: flicks(8) },
  scroll30: { query: `demo=play&view=cartrons&bpm=112&cards=${cards(30)}`, during: flicks(8) },
  drawer: { query: 'demo=play&view=cartrons&bpm=112&open=info' },
  drawers: {
    query: 'demo=play&view=cartrons&bpm=112',
    during: async (page) => { for (let i = 0; i < 2; i++) { await page.locator('.app-header__menu').click(); await wait(1100); await page.keyboard.press('Escape'); await wait(900); } },
  },
  check: { query: 'demo=check&view=cartrons&bpm=112' },
  break: { query: 'demo=break' },
  prizes: { query: 'demo=prizes&open=premis' },
  end: { query: 'demo=after' },
  welcome: { query: 'demo=before' },
  welcomeCards: { query: 'demo=beforeCards' },
};

async function trace(cdp: CDPSession, run: () => Promise<unknown>): Promise<TraceEvent[]> {
  const events: TraceEvent[] = [];
  const collect = (e: { value: unknown[] }) => { for (const v of e.value) events.push(v as TraceEvent); };
  cdp.on('Tracing.dataCollected', collect);
  await cdp.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'cc', 'benchmark', '__metadata'], excludedCategories: ['*'] },
  });
  await run();
  const done = new Promise<void>((resolve) => cdp.once('Tracing.tracingComplete', () => resolve()));
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', collect);
  return events;
}

const relay = args.url ? null : await startRelay();
const url = args.url ?? relay!.url;
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSERS === 'bundled' ? undefined : 'chrome' });
const rows: Record<string, unknown>[] = [];
try {
  for (const name of args.only?.split(',') ?? Object.keys(SCENES)) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`no scene ${name}: ${Object.keys(SCENES).join(', ')}`);
    const phone = PHONES[args.phone as keyof typeof PHONES];
    const context = await browser.newContext({ ...phone, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(`${url}/player/?${scene.query}`);
    await page.evaluate(() => document.fonts.ready);
    if (args.css) await page.addStyleTag({ content: args.css });
    if (args.motion !== 'all') {
      await page.locator('.app-header__menu').click();
      await page.getByTestId('motion-setting').getByText(args.motion === 'few' ? 'Poques' : 'Cap', { exact: true }).click();
      await page.keyboard.press('Escape');
    }
    const live = scene.query.includes('yourSong');
    if (!live) await wait(3500);
    await scene.before?.(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(args.cpu) });
    await wait(live ? 100 : 1500);
    const events = await trace(cdp, () => (scene.during ? scene.during(page, cdp) : wait(Number(args.seconds) * 1000)));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    let layers = 0;
    let layerMb = 0;
    cdp.on('LayerTree.layerTreeDidChange', (e) => {
      if (!e.layers) return;
      const drawn = e.layers.filter((l) => l.drawsContent);
      layers = drawn.length;
      layerMb = drawn.reduce((mb, l) => mb + (l.width * l.height * phone.deviceScaleFactor ** 2 * 4) / 1e6, 0);
    });
    await cdp.send('LayerTree.enable');
    await wait(400);
    const loops = await page.evaluate(() => {
      const count: Record<string, number> = {};
      for (const a of document.getAnimations()) {
        if (a.playState !== 'running' || a.effect?.getComputedTiming().iterations !== Infinity) continue;
        const loop = a instanceof CSSAnimation ? a.animationName : 'script';
        count[loop] = (count[loop] ?? 0) + 1;
      }
      return count;
    });
    if (args.shots) {
      fs.mkdirSync(args.shots, { recursive: true });
      await page.screenshot({ path: path.join(args.shots, `${name}.png`) });
    }
    const row = { scene: name, ...summarize(events), layers, layerMb: Math.round(layerMb), loops: Object.values(loops).reduce((a, b) => a + b, 0) };
    rows.push({ ...row, names: loops });
    console.log(Object.entries(row).map(([k, v]) => `${k} ${v}`).join('  '));
    if (args.names) console.log('   ', JSON.stringify(loops));
    await context.close();
  }
} finally {
  await browser.close();
  await relay?.stop();
}
console.table(Object.fromEntries(rows.map(({ scene, names: _names, ...row }) => [scene, row])));
if (args.json) fs.writeFileSync(args.json, JSON.stringify(rows, null, 1));
