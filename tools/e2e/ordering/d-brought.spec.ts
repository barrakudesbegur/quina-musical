// comandes 18b3e12 on the player (D495–D499), against the comandes mock, on a 360 px-wide phone: the Menú's categories
// in comandes's order (Begudes, Menjar, Cartrons); a card off sale to the players «Durant la quina» (the mock refuses a
// customer's order for it) beside one no longer sold, «Ja no es ven»; the Cistella's location line under «A la barra»
// («Si no vens, te la portem a la taula B3»), sent as the pickup's destination; and a pickup a member brings
// (`/_mock/orders/<id>/bring`): «Te la portem a la taula B3» straight away, «No t'hem vist: …» after it waited ready a
// minute, on the Order page, «Ara»'s card, the pill's alert and the banner. Screenshots `d1-*.png` in the run's shots
// folder (ORDERING_E2E_SHOTS). `npm run test:e2e:ordering -- d-brought`.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { Bar, openBar, openPlayer, phone, realErrors, type Placed } from './h-support.ts';
import { API, MOCK, PLAYER, REAL_STRIPE, SHOTS, comandesHint } from './stack.ts';

test.describe.configure({ mode: 'serial' });
test.skip(REAL_STRIPE, 'fake payments: nothing here pays');

const bar = new Bar();
const VIEWPORT = { width: 360, height: 780 };
/** The mock's B3. */
const B3 = 'k7m2q';
const PICKUP_AT_B3 = { kind: 'pickup', destination: { kind: 'table', tableId: B3 } };

test.beforeEach(async () => {
  await bar.reset();
});

async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, `d1-${name}.png`) });
}

/** A manager's change of an entry (`POST /_mock/entries/<id>`), as the cloud's PATCH would make it. */
async function entryChange(entryId: string, change: unknown): Promise<void> {
  const response = await fetch(`${MOCK}/_mock/entries/${entryId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
  if (!response.ok) throw new Error(`entry ${entryId}: ${String(response.status)} ${await response.text()}`);
}

const headline = (page: Page) => page.getByTestId('order-headline');
const sub = (page: Page) => page.getByTestId('order-sub');
const status = (page: Page) => page.getByTestId('order-status');

test('the Menú: Begudes, Menjar, Cartrons; a card «Durant la quina» to the players only, one «Ja no es ven»', async ({ browser }) => {
  await entryChange(SEED.cards.normal.entryId, { priceLabel: 'Des de la Quina 2', availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' } });
  await entryChange(SEED.cards.special.entryId, { availability: { kind: 'unavailable', reason: 'Ja no es ven' } });
  // The mock refuses a customer's order for the card off sale to customers, with its reason.
  const normal = await bar.entry(SEED.cards.normal.entryId);
  await expect(bar.place([{ entry: normal, quantity: 1 }], { token: null })).rejects.toThrow(/unavailable.*Durant la quina/u);

  const { context, page, errors } = await phone(browser, VIEWPORT, null);
  await openPlayer(page);
  await openBar(page);
  await expect(page.locator('.menu__heading')).toHaveText(['Begudes', 'Menjar', 'Cartrons']);
  await expect(page.locator('.menu__categories')).toContainText(/Begudes.*Menjar.*Cartrons/u);
  const row = (entryId: string) => page.locator(`[data-testid="product-row"][data-entry="${entryId}"]`);
  await expect(row(SEED.cards.normal.entryId)).toContainText('Durant la quina');
  await expect(row(SEED.cards.special.entryId)).toContainText('Ja no es ven');
  await expect(row(SEED.cards.special.entryId)).not.toContainText('Esgotat');
  await page.locator('#' + (await page.locator('.menu__section').last().getAttribute('id') ?? '')).scrollIntoViewIfNeeded();
  // A tap on the card off sale for the round says when it comes back; the one no longer sold says nothing more.
  // aria-disabled: Playwright waits for an enabled control unless forced; the phone's tap lands all the same.
  await row(SEED.cards.normal.entryId).getByRole('button', { name: /Afegir Cartró normal/u }).click({ force: true });
  await expect(row(SEED.cards.normal.entryId).locator('.product-row__note')).toHaveText('Es torna a vendre quan s’acabi la quina.');
  await row(SEED.cards.special.entryId).getByRole('button', { name: /Afegir Cartró especial/u }).click({ force: true });
  await expect(row(SEED.cards.special.entryId).locator('.product-row__note')).toHaveCount(0);
  await shot(page, 'menu-cards');
  await page.locator('.menu__heading').first().scrollIntoViewIfNeeded();
  await shot(page, 'menu-begudes-first');
  expect(realErrors(errors)).toEqual([]);
  await context.close();
});

test('the Cistella, «A la barra»: the location line moves under it, «Si no vens, te la portem a la taula B3», and goes as the pickup’s destination', async ({ page }) => {
  const birra = await bar.entry('Birra');
  const cart = [{ id: 'line-0', menuEntryId: birra.id, variantId: birra.variants[0]?.id, optionIds: [], quantity: 1, note: null, seenUnitCents: birra.variants[0]?.priceCents }];
  const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: B3, place: null };
  const ordering = { v: 1, checkout: { handover: 'delivery', name: '', payment: 'atHandover' }, events: { [SEED.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } } };
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(
    ({ player, ordering }) => {
      if (sessionStorage.getItem('d-seeded') !== null) return;
      localStorage.setItem('quina.player.v1', JSON.stringify(player));
      localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
      sessionStorage.setItem('d-seeded', '1');
    },
    { player, ordering },
  );
  await useFakeStripe(page, MOCK);
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible({ timeout: 20_000 });
  const line = page.getByTestId('destination-line');
  await expect(line).toContainText('A la taula B3');
  await page.locator('.radio-card').filter({ has: page.getByText('A la barra', { exact: true }) }).tap();
  await expect(line).toHaveCount(1);
  // Drawn as a quiet «Si no vens, te la portem» over «A la taula B3»; named with the whole sentence.
  await expect(line).toContainText('Si no vens, te la portem');
  await expect(line).toContainText('A la taula B3');
  await expect(line).toHaveAccessibleName('Si no vens, te la portem a la taula B3');
  await expect(page.getByTestId('order-button')).toHaveText(/Demana · 2,50/u);
  await line.scrollIntoViewIfNeeded();
  await shot(page, 'cistella-a-la-barra');
  // The kicker breaks after the comma, never «portem» alone; at 390 and 412 too.
  const kicker = line.locator('.destination__kicker');
  const lines = () => kicker.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(await lines()).toBeLessThanOrEqual(2);
  for (const width of [390, 412]) {
    await page.setViewportSize({ width, height: VIEWPORT.height });
    await line.scrollIntoViewIfNeeded();
    await shot(page, `cistella-a-la-barra-${String(width)}`);
  }
  await page.setViewportSize(VIEWPORT);
  await page.getByTestId('order-button').tap();
  await expect(page.locator('dialog[open] .sheet__title').last()).toHaveText(/^Comanda \d+$/u, { timeout: 20_000 });
  const orders = ((await (await fetch(`${MOCK}/_mock/orders`)).json()) as { orders: { handover: unknown }[] }).orders;
  expect(orders.map((o) => o.handover)).toEqual([{ kind: 'pickup', destination: { kind: 'table', tableId: B3, tableLabel: 'B3' } }]);
});

/** A pickup of a beer and a bikini, said to be at B3, placed by a new customer, with a phone following it. */
async function pickupAtB3(browser: Parameters<typeof phone>[0]): Promise<{ placed: Placed; page: Page; errors: string[]; close: () => Promise<void> }> {
  const beer = await bar.entry('Birra');
  const bikini = await bar.entry('Bikini');
  const placed = await bar.place([{ entry: beer, quantity: 1 }, { entry: bikini, quantity: 1 }], { token: null, handover: PICKUP_AT_B3 });
  const { context, page, errors } = await phone(browser, VIEWPORT, placed.customer ?? null);
  await openPlayer(page);
  return { placed, page, errors, close: () => context.close() };
}

test('a pickup a member brings straight away: «Te la portem a la taula B3» on the pill, the Order page and «Ara»', async ({ browser }) => {
  const { placed, page, errors, close } = await pickupAtB3(browser);
  const pill = page.getByTestId('order-pill');
  await expect(pill).toHaveAttribute('data-moment', 'making');
  await bar.step(placed.order.id, 'bring', {});
  // The pill's info alert says it in the push's words.
  await expect(pill).toContainText('Te la portem');
  await expect(pill).toContainText('A la taula B3');
  await shot(page, 'pill-brought');
  await openBar(page);
  const card = page.getByTestId('order-card');
  await expect(card).toContainText('Te la portem a la taula B3.');
  await card.click();
  await page.getByTestId('order-page').last().waitFor();
  await expect(status(page)).toHaveText('Te la portem a la taula B3.');
  await expect(page.locator('.order-page .status-steps__step')).toHaveText([/Rebuda/u, /Llesta/u, /De camí/u, /Lliurada/u]);
  await shot(page, 'order-brought');
  // A part ready since, then taken: the delivery's own steps, still in comandes's words.
  await bar.step(placed.order.id, 'ready', { lineIds: [(placed as unknown as { order: { lines: { id: string }[] } }).order.lines[0]?.id] });
  await bar.step(placed.order.id, 'taken');
  await expect(headline(page)).toHaveText('De camí: Estrella');
  await expect(sub(page)).toHaveText('Te la portem a la taula B3. Es prepara: Bikini de pernil.');
  await shot(page, 'order-brought-part-on-its-way');
  expect(realErrors(errors)).toEqual([]);
  await close();
});

test('a pickup brought after it waited ready a minute: «No t’hem vist: te la portem a la taula B3», and the banner', async ({ browser }) => {
  test.setTimeout(180_000);
  const { placed, page, errors, close } = await pickupAtB3(browser);
  await bar.step(placed.order.id, 'ready');
  const pill = page.getByTestId('order-pill');
  await expect(pill).toHaveAttribute('data-moment', 'readyPickup');
  // On Menú (not looking at the order): «Passa a la barra» keeps ringing until the bring ends it by itself.
  await openBar(page);
  await page.getByRole('tab', { name: 'Menú' }).click();
  await page.waitForTimeout(61_000);
  await bar.step(placed.order.id, 'bring', { take: true });
  const banner = page.getByTestId('order-banner');
  await expect(banner).toContainText('No t’hem vist: te la portem a la taula B3');
  await shot(page, 'banner-brought-missed');
  await page.keyboard.press('Escape');
  await expect(pill).toContainText('Te la portem');
  await expect(pill).toContainText('No t’hem vist: a la taula B3');
  await shot(page, 'pill-brought-missed');
  await openBar(page);
  await page.getByTestId('order-card').click();
  await page.getByTestId('order-page').last().waitFor();
  await expect(status(page)).toHaveText('No t’hem vist: te la portem a la taula B3.');
  await shot(page, 'order-brought-missed');
  await bar.step(placed.order.id, 'handed-over');
  await expect(status(page)).toHaveText('Lliurada.');
  expect(realErrors(errors)).toEqual([]);
  await close();
});

test('a brought pickup reads, to its customer, as a delivery from the pickup', async () => {
  const beer = await bar.entry('Birra');
  const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null, handover: PICKUP_AT_B3 });
  await bar.step(placed.order.id, 'ready');
  await bar.step(placed.order.id, 'bring', {});
  const read = await fetch(`${API}/events/${SEED.eventId}/orders/${placed.order.id}`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY, Authorization: `Bearer ${placed.customer?.token ?? ''}` } });
  const order = (await read.json()) as { handover: { kind: string; fromPickup?: unknown } };
  expect(order.handover.kind).toBe('delivery');
  expect(order.handover.fromPickup).toBeDefined();
});
