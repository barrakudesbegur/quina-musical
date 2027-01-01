// The phone's home: Historial gets back exactly the scroll it was left at after a visit to the shorter Cartrons
// (ANIMATIONS.md `home-swipe`; 7 Dec: 330 px came back as 180, 600 as 180, clamped to Cartrons' height). The demo feed
// on the relay's build, at 390 × 844 and 360 × 780 with touch: Historial scrolled to 330 and to 600 (below «open», where
// the list scrolls freely), then to Cartrons and back by a tap on the switch and by a swipe.
// And the home with nothing to scroll doesn't scroll (the user, 18 Dec, D627: "when quina hasnt started theres a small
// scroll"): before the night and at the first round's Intro with no cards, and Cartrons with none in a round, at the
// iPhone 13/15/15 Pro Max's and common Androids' sizes and pixel ratios, the home's box has no overflow (an empty state filled the room
// down to the box's content end and .player__main's bottom padding ran 32 px past it). The iPhone SE's 375 × 667 and
// 320 px phones are left out: there the welcome, the switch and «Afegir cartrons» are taller than the screen.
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

// The phones' own pixel ratios, fractional ones included (a measured room rounded half a pixel over still scrolled the
// box by 1 px there: the user, 18 Dec, "tiny, almost gone but still there").
for (const [width, height, ratio] of [
  [390, 844, 3],
  [393, 852, 3],
  [430, 932, 3],
  [412, 915, 2.625],
  [384, 854, 2.8125],
] as const) {
  test(`${width} × ${height} @${ratio}: the home with no cards doesn't scroll before the night, at the first Intro, nor on an empty Cartrons`, async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    for (const demo of ['before', 'introFirst&cards=none', 'play&cards=none&view=cartrons']) {
      await page.goto(`${relay.url}/player/?demo=${demo}`);
      await expect(page.locator('.empty-cards').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // The room is measured after layout settles (a frame or two): poll until it has.
      await expect
        .poll(() => page.evaluate(() => {
          const box = document.querySelector('.player__scroll');
          const doc = document.scrollingElement;
          return [box ? box.scrollHeight - box.clientHeight : -1, doc ? doc.scrollHeight - doc.clientHeight : -1];
        }), { message: demo })
        .toEqual([0, 0]);
    }
    await context.close();
  });
}

test('Horari aligns its live status with the times, markers and names', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(relay.url + '/player/?demo=scheduleLive&open=horari');
    const status = page.locator('.schedule__live');
    await expect(status.locator('.schedule__live-label')).toHaveText('En directe');
    await expect(status).toContainText('Les hores es van ajustant');
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => status.evaluate(row => {
      const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const centre = (box: DOMRect) => box.x + box.width / 2;
      const dot = centre(bounds('.schedule__live-dot'));
      return Math.max(
        Math.abs(bounds('.schedule__live-label').right - bounds('.schedule__round-time').right),
        Math.abs(bounds('.schedule__live > :last-child').left - bounds('.schedule__round-name').left),
        ...Array.from(document.querySelectorAll('.schedule__dot'), el => Math.abs(centre(el.getBoundingClientRect()) - dot)),
        Math.abs(row.clientHeight - parseFloat(getComputedStyle(row).lineHeight)),
      );
    })).toBeLessThan(1);
  }
  await page.close();
});

test('intro and break sponsors extend through the bottom fade to the screen edge', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  for (const demo of ['roundStart&cards=none', 'roundStart', 'breakNoCards', 'break']) {
    await page.goto(relay.url + '/player/?demo=' + demo);
    const sponsors = page.locator('.break__sponsors .sponsor-loop');
    await expect(sponsors).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => sponsors.evaluate(loop => {
      // A check against the scroll box's content edge missed a 128px gap below the logos.
      return Math.abs(innerHeight - loop.getBoundingClientRect().bottom);
    }), { message: demo }).toBeLessThan(1);
    // The blocks slide in from a few pixels below, which scrolls for that moment. Check the page once it has settled.
    await expect.poll(() => page.locator('.player__scroll').evaluate(box => box.scrollHeight - box.clientHeight), { message: demo }).toBe(0);
  }
  await page.close();
});

test('Descans uses the round heading and leaves room for sponsors with no cards', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 720 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=breakNoCards');
  await expect(page.locator('.app-header__round')).toHaveText('Descans');
  await expect(page.locator('.break__nino')).toHaveCount(0);
  const sponsors = page.locator('.break__sponsors .sponsor-loop');
  await expect(sponsors).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await sponsors.evaluate(el => innerHeight - el.getBoundingClientRect().top)).toBeGreaterThan(150);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.break__sponsors .sponsor-list')).toBeVisible();
  await expect(sponsors).toHaveCount(0);
  await page.close();
});

test('a tap back to scrolled cards keeps the strip covered through the last animation frame', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 720 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const cards = Array.from({ length: 30 }, (_, i) => i + 1);
  await page.goto(relay.url + '/player/?demo=play&view=cartrons&cards=' + cards.join(','));
  await expect(page.locator('.tiles .card-tile')).toHaveCount(cards.length);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.player__scroll').evaluate(el => { el.scrollTop = 750; });
  await expect.poll(() => scrollOf(page)).toBe(750);
  await tap(page, 'historial');
  await expect.poll(() => viewOf(page)).toBe('historial');
  const frames = await page.evaluate(async () => {
    const home = document.querySelector('.ara')!;
    const strip = home.querySelector('.ara__top')!;
    const tabs = home.querySelector('.ara__switch')!;
    const list = home.querySelector('.ara__view[data-view="cartrons"]')!;
    const samples = [];
    let settled = 0;
    document.getElementById('ara-view-cartrons')!.click();
    for (let i = 0; i < 100 && settled < 4; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const edge = parseFloat(getComputedStyle(list).getPropertyValue('--ara-fade'));
      const gap = list.getBoundingClientRect().top + edge - tabs.getBoundingClientRect().bottom;
      if (home.getAttribute('data-view') === 'cartrons') settled++;
      samples.push({ opacity: Number(getComputedStyle(strip, '::before').opacity), gap: Number.isFinite(gap) ? gap : null, settled });
    }
    return samples;
  });
  const dragging = frames.filter(f => f.gap !== null);
  expect(dragging.length).toBeGreaterThan(0);
  expect(dragging.every(f => Math.abs(f.gap!) < 1)).toBe(true);
  expect(frames.filter(f => f.settled).map(f => f.opacity)).toEqual([1, 1, 1, 1]);
  expect(await scrollOf(page)).toBe(750);
  await page.close();
});

test('a held partial reversal releases by distance and keeps the fading title clear of the artwork', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=play&view=historial&cards=1,2,3,4');
  await expect(page.locator('.drum__window')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const gap = await page.evaluate(async () => {
    const area = document.querySelector('.ara__swipe')!;
    const send = (type: string, clientX: number) => area.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerType: 'touch', pointerId: 1, isPrimary: true, clientX, clientY: 481,
    }));
    send('pointerdown', 344);
    send('pointermove', 324);
    send('pointermove', 196);
    await new Promise(resolve => requestAnimationFrame(resolve));
    const title = document.querySelector('.reel__words[data-look="full"] .reel__title')!.getBoundingClientRect();
    const cover = document.querySelector('.drum__window')!.getBoundingClientRect();
    await new Promise(resolve => setTimeout(resolve, 100));
    send('pointermove', 42);
    await new Promise(resolve => setTimeout(resolve, 20));
    send('pointermove', 114); // still 210 px across, past halfway
    await new Promise(resolve => setTimeout(resolve, 180)); // release after the 80 ms flick window
    send('pointerup', 114);
    return title.top - cover.bottom;
  });
  await expect(page.locator('.ara[data-swiping]')).toHaveCount(0);
  expect(await viewOf(page)).toBe('cartrons');
  expect(gap).toBeGreaterThan(0);
  await page.close();
});

test('a scrolled Historial keeps its compact drum and bottom row through both ends of a slide', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=play&view=historial&cards=1');
  await expect(page.locator('.drum__window')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.player__scroll').evaluate(el => { el.scrollTop = 600; });
  await expect.poll(() => scrollOf(page)).toBe(600);
  await expect.poll(() => page.locator('.drum__window').evaluate(el => Math.round(el.getBoundingClientRect().height))).toBe(68);
  const frames = await page.evaluate(async () => {
    const home = document.querySelector('.ara')!;
    const drum = home.querySelector('.drum__window')!;
    const row = Array.from(home.querySelectorAll('.song-list__item')).find(el => {
      const gap = innerHeight - el.getBoundingClientRect().top;
      return gap > 0 && gap < 100;
    })!;
    const sample = () => ({
      height: Math.round(drum.getBoundingClientRect().height),
      width: row.getBoundingClientRect().width,
      opacity: Number(getComputedStyle(row).opacity),
    });
    const samples = [sample()];
    for (const to of ['cartrons', 'historial']) {
      document.getElementById('ara-view-' + to)!.click();
      let settled = 0;
      for (let i = 0; i < 100 && settled < 3; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (home.getAttribute('data-view') === to) settled++;
        if (row.getBoundingClientRect().right > 0) samples.push(sample());
      }
    }
    return samples;
  });
  expect(frames[0].opacity).toBeLessThan(1);
  expect.soft([...new Set(frames.map(f => f.height))]).toEqual([68]);
  expect(Math.max(...frames.map(f => Math.abs(f.width - frames[0].width)))).toBeLessThan(0.1);
  expect(Math.max(...frames.map(f => Math.abs(f.opacity - frames[0].opacity)))).toBeLessThan(0.01);
  expect(await scrollOf(page)).toBe(600);
  await page.close();
});

test('a second tap reverses a moving tab slide from its current position', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=play&view=historial&cards=1,2,3,4');
  await expect(page.locator('.ara[data-drum]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const turn = await page.evaluate(async () => {
    const track = document.querySelector('.ara__track')!;
    const left = () => track.getBoundingClientRect().left;
    const start = left();
    document.getElementById('ara-view-cartrons')!.click();
    for (let i = 0; i < 30 && left() > start - 60; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    const before = left();
    if (before > start - 60 || before <= start - innerWidth) throw new Error('Missed the moving slide');
    document.getElementById('ara-view-historial')!.click();
    return { before, after: left() };
  });
  expect(Math.abs(turn.after - turn.before)).toBeLessThan(1);
  await expect(page.locator('.ara[data-swiping]')).toHaveCount(0);
  expect(await viewOf(page)).toBe('historial');
  await expect(page.locator('#ara-view-historial')).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

// 25 Dec 2026: the home came up empty in 4 of 10 loads, when the page opened with the song on a card already playing.
test('a phone opened while its song plays always shows its cards', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 720 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await Promise.all(Array.from({ length: 10 }, async () => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(relay.url + '/player/?demo=play&bpm=120&view=cartrons&cards=1,2,3,4,5,6,7,8,9,10');
    await expect(page.locator('.tiles .card-tile')).toHaveCount(10);
    expect(errors).toEqual([]);
  }));
  await context.close();
});

test('many cards keep their marks on scroll and fold back into the tapped tile', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 720 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const cards = Array.from({ length: 30 }, (_, i) => i + 1);
  await page.goto(relay.url + '/player/?demo=play&bpm=120&view=cartrons&cards=' + cards.join(','));
  const tiles = page.locator('.tiles .card-tile');
  await expect(tiles).toHaveCount(cards.length);
  const scroller = page.locator('.player__scroll');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.tiles .card-tile__cell[data-marked]').first()).toBeAttached();
  const height = await scroller.evaluate(el => el.scrollHeight);
  // Check in the same frame as the jump. Waiting for the observer to refill the
  // grid would miss the blank rows seen when flicking to the bottom.
  await expect.poll(() => page.evaluate(() => document.getAnimations().some(a =>
    a instanceof CSSAnimation && a.animationName === 'player-mark-bob' &&
    (a.effect as KeyframeEffect).target?.matches('.card-tile__bob')))).toBe(true);
  const stayedOnBeat = await scroller.evaluate(async el => {
    const animation = document.getAnimations().find(a =>
      a instanceof CSSAnimation && a.animationName === 'player-mark-bob' &&
      (a.effect as KeyframeEffect).target?.matches('.card-tile__bob'));
    el.scrollTop = 34;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return animation?.playState === 'running';
  });
  expect(stayedOnBeat).toBe(true);
  expect(await scroller.evaluate(el => {
    for (const position of [el.scrollHeight, el.scrollHeight / 2, 0]) {
      el.scrollTop = position;
      if (el.querySelector('.tiles [data-marked]:not(:has(.card-tile__mark svg use))')) return false;
    }
    return true;
  })).toBe(true);
  for (const tile of [tiles.last(), tiles.first()]) {
    await tile.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => tile.locator('[data-marked]:not(:has(.card-tile__mark))').count()).toBe(0);
    await tile.tap();
    await expect(page.locator('.card-pop[open]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.card-pop')).toHaveCount(0);
    expect(await scroller.evaluate(el => el.scrollHeight)).toBe(height);
  }
  expect(await page.evaluate(() => document.getAnimations().some(a => a instanceof CSSAnimation && a.animationName === 'history-edge'))).toBe(false);
  await page.close();
});

test('a tile keeps its slots, marks and label as the song detail appears and disappears', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=play&view=cartrons');
  await expect(page.locator('.tiles .card-tile').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const index of [0, 1]) {
    const tile = page.locator('.tiles .card-tile').nth(index);
    for (const closing of [false, true]) {
      const frames = await tile.evaluate(async (source, close) => {
        if (close) document.querySelector<HTMLElement>('.card-pop__close')!.click();
        else (source as HTMLButtonElement).click();
        await new Promise(resolve => requestAnimationFrame(resolve));
        const dialog = document.querySelector('.card-pop')!;
        const motion = dialog.getAnimations({ subtree: true }).filter(a => a.constructor === Animation);
        const slots = source.querySelectorAll('.card-tile__cell');
        const art = Array.from(dialog.querySelectorAll('.card-cell__art'));
        const number = dialog.querySelector('.player-card__number')!;
        const sample = (position: number) => {
          for (const anim of motion) {
            anim.pause();
            anim.currentTime = Number(anim.effect!.getComputedTiming().duration) * position;
          }
          const errors = art.map((el, i) => {
            const a = el.getBoundingClientRect();
            const b = slots[i].getBoundingClientRect();
            return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
          });
          const panel = dialog.querySelector<HTMLElement>('.player-card')!;
          const edge = getComputedStyle(panel);
          const scale = panel.getBoundingClientRect().width / panel.offsetWidth;
          return {
            face: Number(getComputedStyle(dialog.querySelector('.card-pop__card')!).opacity),
            radius: parseFloat(edge.borderTopLeftRadius) * scale,
            tileRadius: parseFloat(getComputedStyle(source.querySelector('.card-tile__piece')!).borderTopLeftRadius),
            offset: Math.max(...errors),
            title: Number(getComputedStyle(dialog.querySelector('.card-cell__title')!).opacity),
            number: Number(getComputedStyle(number).opacity),
            numberWidth: number.getBoundingClientRect().width,
            marks: dialog.querySelectorAll('.card-grid__kernel').length,
          };
        };
        const small = sample(close ? 1 : 0);
        const handoff = sample(close ? 0.9 : 0.06);
        const full = sample(close ? 0 : 1);
        const between = sample(close ? 0.1 : 0.4);
        for (const anim of motion) anim.finish();
        return { small, handoff, full, between, marks: source.querySelectorAll('.card-tile__mark').length };
      }, closing);
      // Hand over to the actual tile while the two faces still align, including the playing
      // tile's stripes and ring. No hard cut or two sets of marks sliding past one another.
      expect(frames.small.face).toBe(0);
      expect(frames.handoff.face).toBeGreaterThan(0);
      expect(frames.handoff.face).toBeLessThan(1);
      expect(frames.handoff.offset).toBeLessThan(1);
      expect(frames.between.face).toBe(1);
      expect(Math.abs(frames.small.radius - frames.small.tileRadius)).toBeLessThan(0.5);
      expect(frames.between.radius).toBeGreaterThanOrEqual(frames.small.radius - 0.5);
      expect(frames.small.offset).toBeLessThan(1);
      expect(frames.small.title).toBe(0);
      expect(frames.between.title).toBeGreaterThan(0);
      expect(frames.between.title).toBeLessThan(frames.full.title);
      expect(frames.small.number).toBe(index === 0 ? 0 : 1);
      if (index === 1) expect(frames.small.numberWidth).toBeLessThan(frames.full.numberWidth);
      expect(frames.full.number).toBe(1);
      expect(frames.small.marks).toBe(frames.marks);
      await expect(page.locator('.card-pop')).toHaveCount(closing ? 0 : 1);
    }
  }
  await page.close();
});

test('stopping an automatic preview leaves the open card in place', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await page.goto(relay.url + '/player/?demo=play&view=cartrons&teach=peek');
  const card = page.locator('.card-pop__card');
  const countdown = page.locator('.card-pop__countdown');
  await expect(countdown).toHaveCSS('opacity', '1');
  const top = (await card.boundingBox())!.y;
  await card.tap();
  await expect(countdown).toBeHidden();
  expect(Math.abs((await card.boundingBox())!.y - top)).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await page.close();
});

test('closing a card releases its dialog even with production JPEG XL sources', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 720 }, serviceWorkers: 'block' });
  // An isolated hostname enables production cover selection. The laptop URL alone
  // only exercises JPEGs. All traffic stays on this test's local relay.
  await page.route('https://quina.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.jxl')) {
      await route.fulfill({ contentType: 'image/jxl', body: Buffer.from('/woAELASCAAQACwASxiLFcJJQU5/+gM=', 'base64') });
      return;
    }
    await route.fulfill({ response: await route.fetch({ url: relay.url + url.pathname + url.search }) });
  });
  await page.goto('https://quina.test/player/?demo=play&view=cartrons&cards=1,2,3,4,5,6');
  const tile = page.locator('.tiles .card-tile').first();
  const dialog = page.locator('.card-pop[open]');
  const refs = await page.evaluateHandle(() => new Array<WeakRef<Element>>());
  for (let i = 0; i < 4; i++) {
    await tile.click();
    await expect(dialog.locator('source[type="image/jxl"]')).toHaveCount(12);
    await expect.poll(() => dialog.locator('img.cover__img').evaluateAll(imgs =>
      imgs.filter(img => img instanceof HTMLImageElement && img.naturalWidth > 0).length)).toBe(12);
    await page.evaluate(list => { list.push(new WeakRef(document.querySelector('.card-pop[open]')!)); }, refs);
    await page.keyboard.press('Escape');
    await expect(page.locator('.card-pop')).toHaveCount(0);
  }
  // Focus, the last input event or a finishing animation can keep the latest
  // dialog around briefly. Older dialogs should be collectable.
  await expect.poll(async () => {
    await page.requestGC();
    return refs.evaluate(list => list.filter(ref => ref.deref()).length);
  }).toBeLessThanOrEqual(1);
  await page.close();
});
