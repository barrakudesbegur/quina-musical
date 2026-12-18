// Orders that come in parts (comandes ADR 0010; apps/player/ordering/UX.md § 4.7.1, § 5), against the comandes mock
// moved line by line (`bar.step(id, step, { lineIds })`), on a 360 px-wide phone: a delivery whose beer is ready,
// taken and handed over while the bikini is still made, then the bikini; a pickup whose part is collected before the
// rest; a card handed over early («Afegeix el cartró», a link on its line); three parts at three stages; the cancel gone once a
// part is the player's, and refused in a race with the same words; the late part; the home's live order pill and «Ara»
// card in parts; reduced motion. The page is screenshotted at each mix of UX.md § 4.7.1's tables (`ORDERING_E2E_PART_SHOTS`,
// else the run's shots folder, `p-` names). `npm run test:e2e:ordering -- p-parts`.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { SEED } from '../../comandes-mock/seed.ts';
import { Bar, openBar, openPlayer, phone, realErrors, type Placed, theNumber } from './h-support.ts';
import { SHOTS } from './stack.ts';

test.describe.configure({ mode: 'serial' });

const bar = new Bar();
/** 360 px wide, tall enough that the Order page's state, its sections and the cancel show in one shot. */
const VIEWPORT = { width: 360, height: 1100 };
const PART_SHOTS = process.env['ORDERING_E2E_PART_SHOTS'] ?? SHOTS;
const TABLE = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } };

test.beforeEach(async () => {
  await bar.reset();
});

type Lines = Placed & { readonly order: { readonly lines: readonly { readonly id: string; readonly productName?: string }[] } };

/** The id of the order's line for `name`. */
function lineId(placed: Placed, name: string): string {
  const found = (placed as Lines).order.lines.find((line) => line.productName === name);
  if (!found) throw new Error(`no ${name} line`);
  return found.id;
}

async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(PART_SHOTS, { recursive: true });
  // The moves and the ✓ settle first (`part-move` 320 ms, `part-check` at +280 ms for 240 ms).
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(PART_SHOTS, `p-${name}.png`) });
}

const headline = (page: Page) => page.getByTestId('order-headline');
const sub = (page: Page) => page.getByTestId('order-sub');
const status = (page: Page) => page.getByTestId('order-status');
/** A section's header (its name carries the count: «Ja ho tens: 2»). */
const section = (page: Page, stage: string) => page.getByTestId(`order-section-${stage}`).getByRole('heading');

/** The drawer on the order's page (from «Ara»'s card). */
async function openOrder(page: Page): Promise<void> {
  await openBar(page);
  await page.getByTestId('order-card').click();
  await page.getByTestId('order-page').last().waitFor();
  await page.waitForTimeout(500);
}

async function closeBar(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
}

test('a delivery in parts: the beer ready, taken and handed over while the bikini is made, then the bikini', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 2 }, { entry: bikini, quantity: 1 }], { token: null, handover: TABLE });
  const n = String(placed.order.number);
  const [beerId, bikiniId] = [lineId(placed, 'Birra'), lineId(placed, 'Bikini')];
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await openPlayer(page);

  // On the home: the beer alone ready. The pill's alert names it and what comes after; the corner shows only the cart.
  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  const pill = page.getByTestId('order-pill');
  await expect(pill).toHaveAttribute('data-moment', 'readyDelivery');
  await expect(pill).toContainText('Llest: Estrelles');
  await expect(pill.locator('.order-pill__sub')).toHaveText('T’ho portaran · Bikini de pernil, després');
  await expect(pill).toHaveAccessibleName(`Comanda ${n}. Llest: Estrelles. En preparació: Bikini de pernil. T’ho portaran. Obre-la.`);
  await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra');
  await shot(page, 'home-pill-delivery-part-ready');

  // «Ara»: its row says the moment in the pill's word and the part as its line, with its lines' stickers (5 Dec).
  await openBar(page);
  const card = page.getByTestId('order-card');
  await expect(card.getByTestId('order-row-state')).toHaveText('A punt');
  await expect(card.getByTestId('order-row-hint')).toHaveText('Llest: Estrelles');
  await expect(card.getByTestId('order-row-stickers').locator('.order-row__sticker')).toHaveCount(2);
  await shot(page, 'ara-card-part-ready');
  await card.click();
  await page.getByTestId('order-page').last().waitFor();
  await page.waitForTimeout(600);
  // From here the Order page stays open: nothing may push it around (no banner for the order on screen).
  await page.evaluate(() => {
    const shifts: { value: number; sources: string[] }[] = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; sources?: { node?: Node | null }[] }[]) {
        shifts.push({ value: entry.value, sources: (entry.sources ?? []).map((source) => (source.node instanceof Element ? source.node.className : String(source.node?.nodeName))) });
      }
    }).observe({ type: 'layout-shift' });
    Object.assign(window, { e2eShifts: shifts });
  });
  await expect(headline(page)).toHaveText('Llest: Estrelles');
  await expect(sub(page)).toHaveText('T’ho portaran. En preparació: Bikini de pernil.');
  await expect(section(page, 'ready')).toHaveAccessibleName('Llest: 2');
  await expect(section(page, 'making')).toHaveAccessibleName('En preparació: 1');
  await expect(page.getByTestId('order-rest')).toHaveCount(0);
  await expect(page.getByTestId('cancel-order')).toBeVisible();
  // A delivery to pay when it's brought: «Com pagues?»'s cards until it's paid or handed over (18 Dec).
  await expect(page.getByTestId('order-pay')).toBeVisible();
  await shot(page, 'order-delivery-1-part-ready');

  await bar.step(placed.order.id, 'taken');
  await expect(headline(page)).toHaveText('De camí: Estrelles');
  await expect(sub(page)).toHaveText('Arriba a la taula B3. En preparació: Bikini de pernil.');
  await shot(page, 'order-delivery-2-part-on-its-way');

  await bar.step(placed.order.id, 'handed-over', { lineIds: [beerId] });
  await expect(headline(page)).toHaveText('Ja tens: Estrelles');
  await expect(sub(page)).toHaveText('En preparació: Bikini de pernil. T’ho portaran després.');
  await expect(page.getByTestId('order-rest')).toContainText('La resta');
  // What's still missing, not what the player has (the user, 3 Dec): the bikini, one unit.
  await expect(page.getByTestId('order-rest')).toContainText('Falta 1 Bikini de pernil');
  await expect(section(page, 'withYou')).toHaveAccessibleName('Ja ho tens: 2');
  await expect(page.locator('.order-page__line[data-stage="withYou"] .order-page__check')).toHaveCount(1);
  await expect(page.locator('.order-page__line[data-stage="withYou"] .order-page__line-at')).toHaveText(/^\d{1,2}:\d{2} [ap]m$/);
  // Every line shows its product's sticker (the illustration it was ordered with), the player's ones faded under the ✓.
  await expect(page.locator('.order-page__line:not(.order-page__line--total) .order-page__sticker img')).toHaveCount(2);
  await expect(page.locator('.order-page__line[data-stage="withYou"] .order-page__sticker .order-page__check')).toHaveCount(1);
  // The beer's line, muted in «Ja ho tens», keeps the menu's «18» mark beside its name; the bikini's has none.
  await expect(page.locator('.order-page__line[data-stage="withYou"] .adults-mark')).toHaveCount(1);
  await expect(page.locator('.order-page__line[data-stage="making"] .adults-mark')).toHaveCount(0);
  // The steps follow the rest: still «Rebuda» for the bikini, under «La resta».
  await expect(page.locator('.order-page .status-steps__step[aria-current="step"]')).toContainText('Rebuda');
  await expect(page.getByTestId('cancel-order')).toHaveCount(0);
  await expect(page.getByTestId('cancel-gone')).toHaveText('Ja tens una part: ja no es pot cancel·lar. Si no vols la resta, digues-ho a un membre.');
  await shot(page, 'order-delivery-3-part-with-you');

  await bar.step(placed.order.id, 'ready', { lineIds: [bikiniId] });
  await expect(headline(page)).toHaveText('Llest: Bikini de pernil');
  await expect(sub(page)).toHaveText('T’ho portaran. La resta ja la tens.');
  await shot(page, 'order-delivery-4-rest-ready');

  await bar.step(placed.order.id, 'taken');
  await expect(headline(page)).toHaveText('De camí: Bikini de pernil');
  await expect(sub(page)).toHaveText('Arriba a la taula B3. La resta ja la tens.');
  await shot(page, 'order-delivery-5-rest-on-its-way');

  // The shifts so far: the last step's (the cards leaving, «Lliurada.») is the order's end, meant.
  const before = await page.evaluate(() => (window as unknown as { e2eShifts: unknown[] }).e2eShifts.length);
  await bar.step(placed.order.id, 'handed-over');
  await expect(status(page)).toHaveText('Lliurada.');
  await expect(page.getByTestId('order-headline')).toHaveCount(0);
  await expect(section(page, 'withYou')).toHaveAccessibleName('Ja ho tens: 3');
  await expect(page.getByTestId('cancel-gone')).toHaveCount(0);
  await shot(page, 'order-delivery-6-all-with-you');
  await expect(page.getByTestId('order-pay')).toHaveCount(0);
  const all = await page.evaluate(() => (window as unknown as { e2eShifts: { value: number; sources: string[] }[] }).e2eShifts);
  console.log(`layout shifts on the open Order page: ${JSON.stringify(all)}`);
  // «Com pagues?»'s cards leaving once it's handed over let what's below move up, as on comandes's page: meant.
  const shifts = all.filter((shift) => !shift.sources.some((source) => source.includes('order-page__pay')));
  expect(page.locator('.drawer--bar .sheet__banner [data-testid="order-banner"]')).toHaveCount(0);
  // The banner's push was 0.105 at each step; what's left is the sections changing (the lines glide) and the last step's
  // headline becoming «Lliurada.».
  expect(Math.max(0, ...shifts.map((shift) => shift.value)), 'no banner pushes the page down at a ready or taken step').toBeLessThan(0.05);
  expect(all.slice(0, before).reduce((sum, shift) => sum + shift.value, 0), 'the steps before the end move the open page little').toBeLessThan(0.1);
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('a pickup in parts: a part to collect, collected, the rest ready, collected', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null });
  const n = String(placed.order.number);
  const [beerId, bikiniId] = [lineId(placed, 'Birra'), lineId(placed, 'Bikini')];
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await openPlayer(page);
  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  const pill = page.getByTestId('order-pill');
  await expect(pill).toHaveAttribute('data-moment', 'readyPickup');
  await expect(pill).toContainText('Llest: Estrella');
  await expect(pill).toContainText(`Passa a la barra i digues ${theNumber(Number(n))}`);
  await shot(page, 'home-pill-pickup-part-ready');
  await pill.click();
  await expect(headline(page)).toHaveText('Passa a recollir: Estrella');
  await expect(sub(page)).toHaveText(`A la barra, digues ${theNumber(Number(n))}. En preparació: Bikini de pernil.`);
  // The drawer covers the pill (the user, 4 Dec): it stays on the home, never drawn in the drawer.
  await expect(page.locator('dialog[open] [data-testid="order-pill"]')).toHaveCount(0);
  await shot(page, 'order-pickup-1-part-ready');

  await bar.step(placed.order.id, 'handed-over', { lineIds: [beerId] });
  await expect(headline(page)).toHaveText('Ja tens: Estrella');
  await expect(sub(page)).toHaveText('En preparació: Bikini de pernil. T’avisarem.');
  await expect(page.getByTestId('order-rest')).toContainText('Falta 1 Bikini de pernil');
  await shot(page, 'order-pickup-2-part-collected');

  // Closed, the rest made ready: the pill again for the bikini (the beer is the player's: still a part).
  await closeBar(page);
  await expect(pill).toHaveAttribute('data-moment', 'making');
  await bar.step(placed.order.id, 'ready', { lineIds: [bikiniId] });
  await expect(pill).toContainText('Llest: Bikini de pernil');
  await expect(pill).toHaveAttribute('data-moment', 'readyPickup');
  await pill.click();
  await expect(headline(page)).toHaveText('Passa a recollir: Bikini de pernil');
  await expect(sub(page)).toHaveText(`A la barra, digues ${theNumber(Number(n))}. La resta ja la tens.`);
  await shot(page, 'order-pickup-3-rest-ready');

  await bar.step(placed.order.id, 'handed-over');
  await expect(status(page)).toHaveText('Recollida.');
  await shot(page, 'order-pickup-4-all-collected');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('a card handed over early: «Afegeix el cartró» on its line while the bikini is made; three parts at three stages', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const cardEntry = await bar.entry(SEED.cards.normal.entryId);
  const placed = await bar.place(
    [
      { entry: beer, quantity: 1 },
      { entry: bikini, quantity: 1 },
      { entry: cardEntry, quantity: 1 },
    ],
    { token: null, handover: TABLE },
  );
  const cardId = lineId(placed, 'Cartró normal');
  const beerId = lineId(placed, 'Birra');
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await openPlayer(page);
  await openOrder(page);
  // The card is ready from the start (its station prepares nothing): the order still reads as one block.
  await expect(status(page)).toHaveText('La barra ja la prepara.');
  await expect(page.getByTestId('order-lines')).not.toHaveAttribute('data-parts');
  // The card's line keeps its element as the page groups the lines (`part-move` glides it; it's never redrawn).
  const cardLine = await page.locator('.order-page__line', { hasText: 'Cartró normal' }).elementHandle();

  await bar.step(placed.order.id, 'handed-over', { lineIds: [cardId] });
  await expect(headline(page)).toHaveText('Ja tens: Cartró normal');
  expect(await cardLine?.evaluate((el) => el.isConnected && el.getAttribute('data-stage'))).toBe('withYou');
  // A link on the card's line, its words alone (no «Escaneja'l…» under them), opening the add-card drawer.
  const add = page.locator('.order-page__line[data-stage="withYou"] [data-testid="add-card"]');
  await expect(add).toBeVisible();
  await expect(add).toHaveClass(/text-link/u);
  await expect(add).toHaveAccessibleName('Afegeix el cartró');
  await expect(add).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(page.getByTestId('add-card')).toHaveCount(1);
  await expect(page.getByTestId('order-page').last()).not.toContainText('Escaneja');
  await shot(page, 'order-card-handed-over-early');

  await bar.step(placed.order.id, 'ready', { lineIds: [beerId] });
  await bar.step(placed.order.id, 'taken');
  await expect(headline(page)).toHaveText('De camí: Estrella');
  await expect(sub(page)).toHaveText('Arriba a la taula B3. En preparació: Bikini de pernil.');
  await expect(page.getByTestId('order-rest')).toContainText('Falten 2 productes');
  await shot(page, 'order-delivery-three-stages');
  await add.click();
  await expect(page.locator('.drawer--pad[open]')).toBeVisible();
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('a cancel refused in a race: a part handed over while the Dialog was open', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null, handover: TABLE });
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await openPlayer(page);
  await openOrder(page);
  await page.getByTestId('cancel-order').click();
  await expect(page.getByTestId('cancel-dialog')).toBeVisible();
  await bar.step(placed.order.id, 'handed-over', { lineIds: [lineId(placed, 'Birra')] });
  await page.waitForTimeout(500);
  await page.getByTestId('cancel-yes').click();
  const refusal = page.locator('.order-page__refusal');
  await expect(refusal).toContainText('Ja tens una part: ja no es pot cancel·lar. Si no vols la resta, digues-ho a un membre.');
  await expect(page.getByTestId('cancel-gone')).toHaveCount(0);
  await expect(headline(page)).toHaveText('Ja tens: Estrella');
  await shot(page, 'order-cancel-refused-part');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('the rest late: 8 min after a part came, «Si triga massa, digues-ho a un membre.»', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null, handover: TABLE });
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await page.clock.install();
  await openPlayer(page);
  await openOrder(page);
  await bar.step(placed.order.id, 'handed-over', { lineIds: [lineId(placed, 'Birra')] });
  await expect(sub(page)).toHaveText('En preparació: Bikini de pernil. T’ho portaran després.');
  await page.clock.fastForward('08:30');
  await expect(sub(page)).toHaveText('Encara en preparació: Bikini de pernil. Si triga massa, digues-ho a un membre.');
  await shot(page, 'order-delivery-rest-late');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('reduced motion: a part moves at once, its ✓ shows, nothing is left hidden', async ({ browser }) => {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null, handover: TABLE });
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPlayer(page);
  await expect(page.locator('.player')).toHaveAttribute('data-motion', 'reduced');
  await openOrder(page);
  await bar.step(placed.order.id, 'handed-over', { lineIds: [lineId(placed, 'Birra')] });
  await expect(headline(page)).toHaveText('Ja tens: Estrella');
  const check = page.locator('.order-page__line[data-stage="withYou"] .order-page__check path');
  await expect(check).toHaveCount(1);
  await page.waitForTimeout(300);
  // Nothing moved: the line sits in its section, the ✓ fully drawn and opaque.
  const look = await check.evaluate((el) => ({ offset: getComputedStyle(el).strokeDashoffset, opacity: getComputedStyle(el).opacity, moving: el.closest('li')?.getAnimations().length ?? 0 }));
  expect(look).toEqual({ offset: '0px', opacity: '1', moving: 0 });
  await shot(page, 'order-reduced-motion-part-with-you');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});
