// The home's live order pill and the drawers' banner (apps/player/ordering/UX.md § 5.2; the user, 3 Dec: "think of
// this as apple does with the dynamic island and live activities"), on the cloud's player with a Game at its doors and
// two cards, at 360 × 780 (and the pill at 412): «+ Cartró» with no order, the Info corner's clock; the pill taking its
// slot, compact for being made, a pickup part ready, a delivery part on its way; a pickup part ready's alert growing
// above the corners and staying open until it's tapped (the user, 3 Dec), a station's «not yet» opening for 3 s and
// folding back (a slowed frame sequence of each); two orders and «+1»; the ✓ when handed over, then «+ Cartró» back;
// a tap on it opening that order out of the bottom's centre, the drawer covering the pill, which is where it was on the
// close (the user, 4 Dec: "i want the drawer to cover (so it becomes hidden) the order pill"); the bar drawer's flat
// banner with «Veure ›» (looking at the order ends its alert); the corner's badge with only the
// cart's count. No layout shift: a
// PerformanceObserver ('layout-shift') watches the whole visit, and no shift may come from the pill, «+ Cartró» or the
// card hint. Screenshots: `ORDERING_E2E_PILL_SHOTS` (else the run's shots folder), `b2-` names.
// `npm run test:e2e:ordering -- b2-pill`.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { Bar, realErrors, type Placed, theNumber } from './h-support.ts';
import { CLOUD, MOCK, SHOTS } from './stack.ts';

test.describe.configure({ mode: 'serial' });

const bar = new Bar();
const PILL_SHOTS = process.env['ORDERING_E2E_PILL_SHOTS'] ?? SHOTS;
const TABLE = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } };
const PHONE = { width: 360, height: 780 };

test.beforeEach(async () => {
  await bar.reset();
});

type Lines = Placed & { readonly order: { readonly lines: readonly { readonly id: string; readonly productName?: string }[] } };

function lineId(placed: Placed, name: string): string {
  const found = (placed as Lines).order.lines.find((line) => line.productName === name);
  if (!found) throw new Error(`no ${name} line`);
  return found.id;
}

async function shot(page: Page, name: string, settleMs = 500): Promise<void> {
  fs.mkdirSync(PILL_SHOTS, { recursive: true });
  if (settleMs > 0) await page.waitForTimeout(settleMs);
  await page.screenshot({ path: path.join(PILL_SHOTS, `b2-${name}.png`) });
}

interface Shift {
  readonly value: number;
  readonly sources: readonly string[];
}

/** A phone of the cloud's player: Stripe's stand-in, the customer's token (if any), every layout shift recorded. */
async function phoneAt(context: BrowserContext, customer: Placed['customer'] | null): Promise<{ page: Page; errors: string[] }> {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await useFakeStripe(page, MOCK);
  await page.addInitScript(
    ({ data }) => {
      if (data !== null && sessionStorage.getItem('b2-seeded') === null) {
        localStorage.setItem('quina.ordering.v1', data);
        sessionStorage.setItem('b2-seeded', '1');
      }
      const shifts: { value: number; sources: string[] }[] = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { value: number; startTime: number; sources?: { node?: Node | null }[] }[]) {
          // The test's own viewport change (360 → 412) moves the whole page, the pill with it: not a shift the pill makes
          // (the pill now shows on the home the moment the drawer has left, so it's there when the viewport changes).
          const resizedAt = (window as unknown as { b2ResizedAt?: number }).b2ResizedAt;
          if (resizedAt !== undefined && entry.startTime >= resizedAt && entry.startTime < resizedAt + 1000) continue;
          shifts.push({
            value: entry.value,
            sources: (entry.sources ?? []).map((source) => {
              const node = source.node;
              if (!(node instanceof Element)) return String(node?.nodeName);
              const owner = node.closest('.order-pill__piece, .order-pill__more, .ara__add, .home-hint');
              return owner === null ? node.className.toString() : `PILL-SLOT ${owner.className.toString()}`;
            }),
          });
        }
      }).observe({ type: 'layout-shift', buffered: true });
      Object.assign(window, { b2Shifts: shifts });
    },
    { data: customer === null ? null : JSON.stringify({ v: 1, checkout: {}, events: { [SEED.eventId]: { customer, cart: [], usedAtMs: 1 } } }) },
  );
  return { page, errors };
}

/** Two of the night's cards on this phone (their links), then the home. */
async function openHome(page: Page): Promise<void> {
  await page.goto(`${CLOUD}/26/101`);
  await expect(page.getByTestId('corner-bar')).toBeVisible({ timeout: 30_000 });
  await page.goto(`${CLOUD}/26/57`);
  await expect(page.getByTestId('corner-bar')).toBeVisible({ timeout: 30_000 });
  // The card just added shows over the home a moment (`card-pop`), then closes by itself.
  await page
    .locator('.card-pop')
    .waitFor({ state: 'visible', timeout: 5000 })
    .catch(() => undefined);
  await expect(page.locator('.card-pop')).toBeHidden({ timeout: 15_000 });
  await page.waitForTimeout(600);
}

const pill = (page: Page) => page.getByTestId('order-pill');
const addCard = (page: Page) => page.locator('.ara__add[data-shown]');

/**
 * The pill at rest: its box the same in two reads 400 ms apart (its fold, 80 ms and then 260 ms, and a beat's pop are
 * shorter), so a box read now is where it stays. An info alert that opened as the drawer left folds after 3 s, and its
 * fold starts the moment `data-expanded` goes: a box read then is still the alert's (the flake of 5 Dec: the expanded
 * box, 328 × 84, kept as «where the pill was»). The box, not the element's animations: this test's own slow-motion frames
 * (DevTools' Animation.setPlaybackRate) can leave an animation that was starting then scheduled long after (seen: a
 * shake set to start 74 s ahead of the page's timeline), which never moves the box meanwhile.
 */
async function pillAtRest(page: Page): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const box = JSON.stringify(await pill(page).boundingBox());
        const still = box === last;
        last = box;
        return still;
      },
      { message: 'the pill at rest', intervals: [400] },
    )
    .toBe(true);
}

/** The shifts so far, and the ones the pill's slot caused. */
async function shifts(page: Page): Promise<{ all: Shift[]; slot: Shift[] }> {
  const all = await page.evaluate(() => (window as unknown as { b2Shifts: Shift[] }).b2Shifts);
  return { all, slot: all.filter((shift) => shift.sources.some((source) => source.startsWith('PILL-SLOT'))) };
}

/** Animations run at `rate` (CDP: CSS transitions and animations, and WAAPI), for frame-by-frame shots. */
async function playbackRate(page: Page, rate: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
}

/** Shots of a 10× slowed transition: each at about `animMs` of its own time (the shot itself takes some). */
async function frames(page: Page, name: string, animMs: readonly number[]): Promise<void> {
  const start = Date.now();
  for (const ms of animMs) {
    const wait = ms * 10 - (Date.now() - start);
    if (wait > 0) await page.waitForTimeout(wait);
    await shot(page, `${name}-${String(ms).padStart(3, '0')}ms`, 0);
  }
}

test('the pill between the corners: «+ Cartró» with no order, then each moment, the alert, «+1», the ✓, the banner, the badge', async ({ browser }) => {
  // ---- no order: «+ Cartró» in its slot, the corner with no badge ----------------------------------------------
  {
    const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const { page, errors } = await phoneAt(context, null);
    await openHome(page);
    await expect(addCard(page)).toBeVisible();
    await expect(pill(page)).toHaveCount(0);
    await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra');
    await shot(page, '01-home-no-order');
    const { all } = await shifts(page);
    const sources = [...new Set(all.flatMap((shift) => shift.sources))];
    console.log(`layout shifts on the home with no order (none of them the pill's): ${String(all.length)} from ${JSON.stringify(sources)}`);
    expect(realErrors(errors)).toEqual([]);
    await context.close();
  }

  // ---- a pickup: being made, a part ready (the alert), collected, then the rest: the ✓ and «+ Cartró» back ----
  const birra = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: birra, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null });
  const n = String(placed.order.number);
  const [beerId, bikiniId] = [lineId(placed, 'Birra'), lineId(placed, 'Bikini')];
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const { page, errors } = await phoneAt(context, placed.customer ?? null);
  await openHome(page);

  await expect(pill(page)).toHaveAttribute('data-moment', 'making');
  await expect(pill(page)).toHaveAccessibleName(`Comanda ${n}. En preparació: Estrella i Bikini de pernil. Obre-la.`);
  await expect(page.locator('.ara__add')).not.toHaveAttribute('data-shown', /.*/u);
  await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra', { timeout: 5000 });
  await shot(page, '02-compact-being-made');

  // The beer ready: the alert grows (slowed 10×: frames), says it, and stays open until the player looks: it asks for
  // them («Passa a la barra»), its ring pulsing while its sound repeats.
  await playbackRate(page, 0.1);
  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  await expect(pill(page)).toHaveAttribute('data-expanded', 'true');
  await frames(page, 'alert-grow', [0, 60, 120, 190, 260, 380]);
  await playbackRate(page, 1);
  await expect(pill(page)).toContainText('Llest: Estrella');
  await expect(pill(page)).toContainText(`Passa a la barra i digues ${theNumber(Number(n))}`);
  await expect(page.getByTestId('order-news')).toHaveText(`Comanda ${n}. Llest: Estrella. Passa a la barra i digues ${theNumber(Number(n))}.`);
  await expect(pill(page)).toHaveAttribute('data-sticky', 'true');
  await expect(pill(page)).toHaveAttribute('data-ringing', 'true');
  await expect(pill(page)).toHaveAccessibleName(`Comanda ${n}. Llest: Estrella. Passa a la barra i digues ${theNumber(Number(n))}. Toca per veure-la.`);
  await page.waitForTimeout(5000);
  await expect(pill(page), 'no auto close for what asks for the player').toHaveAttribute('data-expanded', 'true');
  await shot(page, '05-alert-pickup-part-ready', 0);

  // A station undoes it: the alert ends by itself (nothing waits at the bar) and «not yet» is news: 3 s, then it folds
  // (slowed 10×: frames).
  await bar.step(placed.order.id, 'unready', { lineIds: [beerId] });
  await expect(pill(page)).toHaveAttribute('data-moment', 'making');
  await expect(pill(page)).not.toHaveAttribute('data-sticky', /.*/u);
  await expect(pill(page)).toContainText('De nou en preparació: Estrella');
  await expect(page.getByTestId('order-news')).toHaveText(`Comanda ${n}. De nou en preparació: Estrella. T’avisarem.`);
  await playbackRate(page, 0.1);
  await expect(pill(page)).not.toHaveAttribute('data-expanded', /.*/u, { timeout: 5000 });
  await frames(page, 'alert-fold', [0, 60, 130, 200, 260]);
  await playbackRate(page, 1);
  await shot(page, '03-compact-being-made-again', 300);

  // Ready again: the compact look under the open alert, then the alert, tapped.
  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  await expect(pill(page)).toHaveAttribute('data-sticky', 'true');
  await expect(pill(page)).toHaveAttribute('data-moment', 'readyPickup');
  // A tap opens the order out of the pill (it's seen: the alert ends). The drawer covers the pill: it stays on the home,
  // under the drawer's modal sheet, as it was (no hide, no motion of its own).
  await pill(page).click();
  await expect(page.locator('.drawer--bar .sheet__title')).toHaveText(`Comanda ${n}`);
  await expect(page.locator('.drawer--bar[data-origin="center"]'), 'the drawer grows out of the pill, not the corner').toHaveCount(1);
  await expect(pill(page)).toHaveCount(1);
  expect(await pill(page).evaluate((el) => el.closest('dialog') === null), 'the pill is the home’s, never drawn in the drawer').toBe(true);
  await bar.step(placed.order.id, 'handed-over', { lineIds: [beerId] });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
  await expect(pill(page)).toHaveAttribute('data-moment', 'making');
  await expect(pill(page)).not.toHaveAttribute('data-expanded', /.*/u, { timeout: 5000 });

  // The bar drawer on Menú: the bikini ready shows as the drawer's flat banner, with «Veure ›»; the pill under the
  // drawer keeps the look it had when the drawer opened, and its place (read once it has stopped moving: the beer's
  // «Ja tens» may have opened on the home as the drawer left, and folded).
  await pillAtRest(page);
  const placeBefore = await pill(page).boundingBox();
  await page.getByTestId('corner-bar').click();
  await page.locator('#bar-tab-menu').click();
  await bar.step(placed.order.id, 'ready', { lineIds: [bikiniId] });
  const banner = page.locator('.drawer--bar .sheet__banner [data-testid="order-banner"]');
  await expect(banner).toBeVisible();
  // The banner (5 Dec): the number on its disc, what to do first and big, what's ready under it.
  await expect(banner.locator('.number-disc')).toContainText(n);
  await expect(banner.locator('.ds-notice__text')).toHaveText(`Passa a la barra i digues ${theNumber(Number(n))}`);
  await expect(banner.locator('.ds-notice__sub')).toHaveText('Llest: Bikini de pernil');
  await expect(banner.getByRole('button')).toHaveAccessibleName(`Veure la comanda ${n}`);
  await expect(banner.getByRole('button')).toHaveCount(1);
  await expect(pill(page), 'under the drawer, the pill waits with its look').toHaveAttribute('data-moment', 'making');
  await shot(page, '06-drawer-banner', 700);
  await banner.getByRole('button').click();
  await expect(page.locator('.drawer--bar .sheet__title')).toHaveText(`Comanda ${n}`);
  await expect(page.locator('.drawer--bar .sheet__banner')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
  // Its page seen: no alert waits on the home; the pill is where it was, its new moment on it.
  await expect(pill(page)).toHaveAttribute('data-moment', 'readyPickup');
  // (Its new moment's beat, a pop, plays as the home shows again: the box settles back to where it was.)
  await expect.poll(() => pill(page).boundingBox(), { message: 'the pill hasn’t moved under the drawer' }).toEqual(placeBefore);
  await expect(pill(page)).not.toHaveAttribute('data-expanded', /.*/u);
  await expect(pill(page)).toHaveAccessibleName(`Comanda ${n}. Llest: Bikini de pernil. Ja tens: Estrella. Passa a la barra i digues ${theNumber(Number(n))}. Obre-la.`);
  await shot(page, '04-compact-part-ready-pickup', 400);

  // All of it collected: the ✓ for 3 s, then the pill shrinks away and «+ Cartró» comes back.
  await bar.step(placed.order.id, 'handed-over');
  await expect(pill(page)).toHaveAttribute('data-moment', 'handedOver');
  await expect(pill(page)).toHaveAccessibleName(`Comanda ${n}: ja ho tens tot. Obre-la.`);
  await shot(page, '07-handed-over-check', 400);
  await expect(pill(page)).toHaveCount(0, { timeout: 5000 });
  await expect(addCard(page)).toBeVisible();
  await shot(page, '08-gone-add-card-back', 400);

  // ---- the corner's badge: the cart's count only ---------------------------------------------------------------
  await page.getByTestId('corner-bar').click();
  await page.locator('#bar-tab-menu').click();
  await page.locator('[data-testid="product-row"]', { hasText: 'Aigua' }).getByRole('button', { name: 'Afegir Aigua' }).click();
  await expect(page.getByTestId('cart-bar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
  await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra: 1 a la cistella');
  await shot(page, '09-corner-cart-badge');

  const { all, slot } = await shifts(page);
  console.log(`layout shifts on the home: ${String(all.length)} from ${JSON.stringify([...new Set(all.flatMap((shift) => shift.sources))])}, ${String(slot.length)} from the pill's slot`);
  expect(slot, 'the pill, «+ Cartró» and the hint never shift the layout').toEqual([]);
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('a delivery and a pickup: «+1», a part on its way (the alert), and the alert and the pill at 412 px', async ({ browser }) => {
  const birra = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  // The first paid at the bar (the event allows one unpaid order at a time).
  const first = await bar.place([{ entry: birra, quantity: 1 }], { token: null, payNow: true });
  await bar.step(first.order.id, 'pay');
  const token = first.customer?.token ?? null;
  const placed = await bar.place([{ entry: birra, quantity: 2 }, { entry: bikini, quantity: 1 }], { token, handover: TABLE });
  const n = String(placed.order.number);
  const beerId = lineId(placed, 'Birra');
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const { page, errors } = await phoneAt(context, first.customer ?? null);
  await openHome(page);

  // Two orders being made: the newest on the pill, «+1» for the other; «+1» opens Comandes.
  await expect(pill(page)).toHaveAttribute('data-moment', 'making');
  await expect(page.getByTestId('order-pill-more')).toHaveText('+1');
  await expect(page.getByTestId('order-pill-more')).toHaveAccessibleName('Una comanda més. Obre Comandes.');
  await shot(page, '10-two-orders-more');

  // The delivery's beer taken while the bikini is made: the alert, then the compact › with the segments.
  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  await expect(pill(page)).toHaveAttribute('data-moment', 'readyDelivery');
  await expect(pill(page)).toHaveAttribute('data-expanded', 'true');
  await expect(pill(page)).toContainText('T’ho portaran · Bikini de pernil, després');
  await shot(page, '11-alert-delivery-part-ready', 900);
  await bar.step(placed.order.id, 'taken');
  await expect(pill(page)).toHaveAttribute('data-moment', 'onItsWay');
  await expect(pill(page)).toContainText('De camí: Estrelles');
  await expect(pill(page)).toContainText('Arriba a la taula B3 · Bikini de pernil, després');
  await shot(page, '12-alert-delivery-on-its-way', 900);
  await expect(pill(page)).not.toHaveAttribute('data-expanded', /.*/u, { timeout: 6000 });
  await expect(pill(page)).toHaveAccessibleName(`Comanda ${n}. De camí: Estrelles. En preparació: Bikini de pernil. Arriba a la taula B3. Obre-la.`);
  await shot(page, '13-compact-part-on-its-way', 600);

  await page.getByTestId('order-pill-more').click();
  await expect(page.locator('#bar-tab-orders')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');

  // 412 px: the alert takes the column's width.
  await page.evaluate(() => Object.assign(window, { b2ResizedAt: performance.now() }));
  await page.setViewportSize({ width: 412, height: 860 });
  await bar.step(placed.order.id, 'handed-over', { lineIds: [beerId] });
  await bar.step(placed.order.id, 'ready');
  await expect(pill(page)).toHaveAttribute('data-expanded', 'true');
  await shot(page, '14-412-alert-delivery-ready', 900);
  // News: it folds after 3 s, to the compact pill as wide as 412's room allows.
  await expect(pill(page)).not.toHaveAttribute('data-expanded', /.*/u, { timeout: 5000 });
  await shot(page, '15-412-compact-delivery-ready', 600);

  const { all, slot } = await shifts(page);
  console.log(`layout shifts on the home: ${String(all.length)} from ${JSON.stringify([...new Set(all.flatMap((shift) => shift.sources))])}, ${String(slot.length)} from the pill's slot`);
  expect(slot, 'the pill, «+1», «+ Cartró» and the hint never shift the layout').toEqual([]);
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});
