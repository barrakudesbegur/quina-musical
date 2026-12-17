// Paying on Redsys (Banc Sabadell) and with Bizum from the player's own page (P6; apps/player/ordering/UX.md § 7.5),
// headless against tools/comandes-mock on the shared stack (stack.ts, its bank's times short): Bizum accepted, rejected
// then the card, no Bizum on that number, sent again too soon or too many times, not accepted in time, answered with Redsys's page; the
// bank's page paid, cancelled and confirmed late; the bank that can't take it (Stripe on this page, the same order); and
// Stripe never loaded while the bank takes the payments, and a Stripe event as before.   npm run test:e2e:ordering -- r-redsys
import { expect, test, type Page } from '@playwright/test';
import { useFakeStripe } from './g-fake-stripe.ts';
import { MOCK, PLAYER, comandesHint } from './stack.ts';

test.describe.configure({ mode: 'serial' });

interface WireOrder {
  readonly id: string;
  readonly status: string;
  readonly payments: readonly { readonly status: string; readonly provider?: string; readonly bizumRequest?: boolean }[];
}
const json = async <T>(response: Response): Promise<T> => (await response.json()) as T;
const orders = async (): Promise<WireOrder[]> => (await json<{ orders: WireOrder[] }>(await fetch(`${MOCK}/_mock/orders`))).orders;
const onlyOrder = async (): Promise<WireOrder> => {
  const all = await orders();
  expect(all, 'never a second order').toHaveLength(1);
  const [order] = all;
  if (order === undefined) throw new Error('no order');
  return order;
};
const control = (route: string, body: unknown = {}): Promise<Response> =>
  fetch(`${MOCK}/_mock/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Obviously fake numbers; the mock answers by the last digit. */
const PHONE = { approved: '700 000 000', rejected: '600 00 00 01', unanswered: '600 00 00 02', bankPage: '600 00 00 03', none: '600 00 00 09' } as const;

interface Seed {
  /** Bizum from our page (`redsys.bizumRequest`). */
  readonly bizum: boolean;
  readonly beers?: number;
  readonly table?: string | null;
  /** The event pays with Stripe instead (no `redsys`). */
  readonly stripe?: boolean;
}

/** A phone with beers in the cart on a Redsys event's Cistella; the review link's hints gone from its address, as a player's. */
async function openCistella(page: Page, seed: Seed): Promise<void> {
  await control('reset');
  await control('payment-provider', seed.stripe === true ? { provider: 'stripe' } : { provider: 'redsys', bizumRequest: seed.bizum });
  const info = await json<{ eventId: string; clientKey: string }>(await fetch(`${MOCK}/_mock`));
  const menu = await json<{ entries: { id: string; name: string; variants: { id: string; priceCents: number }[] }[] }>(
    await fetch(`${MOCK}/v1/events/${info.eventId}/menu`, { headers: { 'Comandes-Client': info.clientKey } }),
  );
  const beer = menu.entries.find((entry) => entry.name === 'Birra');
  const variant = beer?.variants[0];
  if (beer === undefined || variant === undefined) throw new Error("no Birra on the mock's menu");
  const cart = [{ id: 'line-0', menuEntryId: beer.id, variantId: variant.id, optionIds: [], quantity: seed.beers ?? 2, note: null, seenUnitCents: variant.priceCents }];
  const ordering = { v: 1, checkout: { handover: 'delivery', name: '', payment: 'payNow' }, events: { [info.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } } };
  const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: seed.table === undefined ? 'k7m2q' : seed.table, place: null };
  await page.addInitScript(
    ({ ordering, player }) => {
      Object.assign(window, { __fakeStripe: { wallets: [], walletCard: '4242424242424242', threeDs: 'pass', connection: 'ok', confirms: [], walletFailures: 0, groups: [] } });
      if (sessionStorage.getItem('r-seeded') !== null) return;
      localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
      localStorage.setItem('quina.player.v1', JSON.stringify(player));
      sessionStorage.setItem('r-seeded', '1');
    },
    { ordering, player },
  );
  await useFakeStripe(page, MOCK);
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await page.evaluate((href) => {
    history.replaceState(null, '', href);
  }, `${PLAYER}?${comandesHint()}`);
}

const primary = (page: Page) => page.getByTestId('order-button');
const card = (page: Page) => page.getByTestId('bank-card-button');
const phone = (page: Page) => page.getByTestId('bizum-phone');
const message = (page: Page) => page.getByTestId('bizum-message');
const stamp = (page: Page) => page.locator('.order-page__paid');
const bankButton = (page: Page, name: string) => page.getByRole('button', { name });
/** The order's page on a payment that came through: its chip, its number, and the address clean. */
async function expectPaid(page: Page): Promise<void> {
  await expect(page.getByTestId('order-page')).toHaveAttribute('data-status', 'placed');
  await expect(page.locator('.order-page__chip')).toContainText('Pagada');
  await expect(page.locator('.sheet__title').last()).toContainText('Comanda 1');
  expect((await onlyOrder()).status).toBe('placed');
}

test('Bizum accepted: the order waits for the bank’s app counting down, then the paid moment; the number is kept for the next round', async ({ page }) => {
  const stripe: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('js.stripe.com')) stripe.push(request.url());
  });
  await openCistella(page, { bizum: true });
  await expect(primary(page)).toContainText('amb Bizum');
  await expect(card(page)).toContainText('Pagar amb targeta');
  await expect(page.getByTestId('pay-line')).toHaveText('A la pàgina segura del Banc Sabadell.');
  await phone(page).fill('700000000');
  await phone(page).blur();
  await expect(phone(page)).toHaveValue('700 00 00 00');
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await expect(page.getByTestId('bizum-clock')).toHaveText(/^Tens 0:0\d$/u);
  await expect(page.getByTestId('bizum-sent-to')).toHaveText('Enviat al 700 00 00 00');
  await expect(page.locator('.order-page__chip')).toContainText('Pagant');
  await expect(stamp(page)).toBeVisible();
  await expectPaid(page);
  expect(stripe, 'Stripe.js never loads while the bank takes the payments').toEqual([]);
  const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('quina.ordering.v1') ?? '{}') as { bizumPhone?: { phone: string } }).bizumPhone?.phone);
  expect(kept).toBe('+34700000000');
});

test('Bizum rejected: the order still waits; the card on the bank’s page pays that same order', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.rejected);
  await primary(page).click();
  await expect(page.getByTestId('bank-failed')).toContainText('No s’ha pogut pagar.');
  await expect(page.locator('.order-page__chip')).toContainText('Per pagar');
  await expect(primary(page)).toContainText('Tornar-ho a provar');
  await expect(primary(page)).toContainText('amb Bizum');
  await card(page).click();
  await bankButton(page, 'Paga').first().click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await expectPaid(page);
  expect(page.url(), 'the return goes from the address').not.toMatch(/payment=|orderId=/u);
});

test('a number that can’t be a mobile sends nothing; one without Bizum keeps the order, said in place; another number pays it', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill('600 00');
  await primary(page).click();
  await expect(message(page)).toContainText('Revisa el número');
  await expect(phone(page)).toBeFocused();
  await expect(phone(page)).toHaveAttribute('aria-invalid', 'true');
  expect(await orders()).toEqual([]);
  await phone(page).fill(PHONE.none);
  await expect(message(page), 'typing clears it').toHaveCount(0);
  // The phone keyboard's send key is the Bizum button.
  await phone(page).press('Enter');
  await expect(message(page)).toContainText('Aquest número no té Bizum.');
  await expect(phone(page)).toBeFocused();
  await expect(page.getByText('Deixa-ho estar')).toBeVisible();
  await phone(page).fill(PHONE.approved);
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await expectPaid(page);
});

test('«No m’arriba»: sent again too soon, «Espera uns segons»; not accepted in time, the ways to pay again', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.unanswered);
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await page.getByTestId('bizum-missing').click();
  await expect(page.getByTestId('bizum-missing')).toHaveAttribute('aria-expanded', 'true');
  await expect(primary(page)).toContainText('Tornar a enviar');
  await primary(page).click();
  await expect(message(page)).toHaveText('Espera uns segons i torna-ho a provar.');
  await expect(page.getByTestId('bank-lapsed')).toContainText('No s’ha acceptat a temps.');
  await expect(page.getByTestId('bizum-wait')).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  // comandes fails the try a little later: the page says it by itself.
  await expect(page.getByTestId('bank-failed')).toBeVisible();
  await onlyOrder();
});

test('three requests for an order are the most: then «Massa intents», the focus on the card', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.rejected);
  await primary(page).click();
  for (let tries = 2; tries <= 3; tries += 1) {
    await expect(page.getByTestId('bank-failed')).toBeVisible();
    await primary(page).click();
    await expect(page.getByTestId('bizum-wait')).toBeVisible();
  }
  await expect(page.getByTestId('bank-failed')).toBeVisible();
  await primary(page).click();
  await expect(message(page)).toHaveText('Massa intents. Paga amb targeta.');
  await expect(card(page)).toBeFocused();
  expect((await onlyOrder()).payments.filter((payment) => payment.bizumRequest === true)).toHaveLength(3);
});

test('the Cistella opened while a request waits shows its order, never a second request by mistake', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.unanswered);
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await expect(page.getByTestId('cart-screen')).toHaveCount(0);
});

test('Bizum answers with Redsys’s page on Bizum: the veil, the page, and back paid', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.bankPage);
  await page.route('**/bank/pay/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await primary(page).click({ noWaitAfter: true });
  await bankButton(page, 'Paga').first().waitFor();
  await bankButton(page, 'Paga').first().click();
  await expectPaid(page);
});

test('without Bizum from our page: one button to the bank’s page; cancelled there, the order waits; paid later, it’s confirmed by itself', async ({ page }) => {
  await openCistella(page, { bizum: false });
  await expect(page.getByTestId('bizum-panel')).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('pay-line')).toHaveText('Targeta o Bizum, a la pàgina segura del Banc Sabadell.');
  await primary(page).click();
  await bankButton(page, 'Cancel').click();
  await expect(page.getByTestId('bank-failed')).toBeVisible();
  await expect(primary(page)).toContainText('Paga ·');
  await primary(page).click();
  await bankButton(page, 'Paga més tard').click();
  await expect(page.getByTestId('bank-confirming')).toContainText('Confirmant el pagament…');
  await expect(page.getByTestId('order-pay'), 'nothing to pay again meanwhile').toHaveCount(0);
  await expect(stamp(page)).toBeVisible();
  await expectPaid(page);
});

test('back from the bank with no news: after a minute, «no tornis a pagar» and the reference; a reload keeps it; the pill says «Pagant»', async ({ page }) => {
  await openCistella(page, { bizum: false });
  await primary(page).click();
  await bankButton(page, 'Paga més tard').waitFor();
  const { id } = await onlyOrder();
  await page.goto(`${PLAYER}?${comandesHint()}&payment=ok&orderId=${id}`);
  await expect(page.getByTestId('bank-confirming')).toBeVisible();
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('quina.ordering.v1') ?? '{}') as { events: Record<string, { bankReturns?: Record<string, { atMs: number }> }> };
    for (const event of Object.values(data.events)) for (const back of Object.values(event.bankReturns ?? {})) back.atMs -= 61_000;
    localStorage.setItem('quina.ordering.v1', JSON.stringify(data));
  });
  await page.goto(`${PLAYER}?${comandesHint()}&order=${id}`);
  await expect(page.getByTestId('bank-late')).toContainText('no tornis a pagar');
  await expect(page.getByTestId('bank-late')).toContainText(/Ref\. \S+/u);
  await page.locator('.sheet__close').last().click();
  await expect(page.locator('.order-pill').first()).toContainText('Pagant');
});

test('the bank can’t take it: Stripe’s ways on this page with a note, on the order placed already or a new one', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.none);
  await primary(page).click();
  await expect(message(page)).toBeVisible();
  // The bank goes as the next request leaves; the phone learns it from the answer, not from the event's stream.
  let switched = false;
  await page.route('**/bizum-request', async (route) => {
    if (!switched) await control('payment-provider', { provider: 'stripe' });
    switched = true;
    await route.continue();
  });
  await phone(page).fill(PHONE.approved);
  await primary(page).click();
  await expect(page.getByTestId('bank-fallback')).toContainText('El banc no respon ara. Paga aquí mateix.');
  await page.getByTestId('card-form').locator('input[name="number"]').fill('4242424242424242');
  await primary(page).click();
  await expectPaid(page);
});

test('nowhere saved: both buttons refuse and show where to say it', async ({ page }) => {
  await openCistella(page, { bizum: true, table: null });
  await expect(card(page)).toHaveAttribute('aria-disabled', 'true');
  // `aria-disabled` still answers a tap; Playwright waits for it to be enabled, hence `force`.
  await card(page).click({ force: true });
  await expect(page.getByTestId('destination-line')).toBeFocused();
  await primary(page).click({ force: true });
  await expect(page.getByTestId('destination-line')).toBeFocused();
  expect(await orders()).toEqual([]);
});

test('the Bizum button reads on one line at 360 px, three figures included, over the card’s as tall', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openCistella(page, { bizum: true, beers: 45 });
  await expect(primary(page)).toContainText(/Pagar 1\d\d,\d\d/u);
  const lines = await primary(page).locator('.button__label').evaluate((el) => el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
  expect(Math.round(lines)).toBe(1);
  const [first, second] = [await primary(page).boundingBox(), await card(page).boundingBox()];
  expect(Math.abs((first?.height ?? 0) - (second?.height ?? 1))).toBeLessThanOrEqual(2);
});

test('on an iPhone, the tick’s invisible switch lies inside the buttons: a tap on it still opens the bank’s page', async ({ page }) => {
  // Chrome stands in for Safari: `switch` on inputs is all haptics.ts asks of an iPhone, besides a finger.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, writable: true, configurable: true });
  });
  await openCistella(page, { bizum: true });
  for (const button of [primary(page), card(page)]) await expect(button.locator(':scope > .haptic-tick')).toHaveCount(1);
  await expect(page.locator('.haptic-tick:not(button *, label *)'), 'never over a box around the control').toHaveCount(0);
  await card(page).tap({ force: true });
  await bankButton(page, 'Cancel').waitFor();
  await onlyOrder();
});

test('a Stripe event is as before: no bank, no Bizum, the order names no provider and no return address', async ({ page }) => {
  const placed: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/orders')) placed.push(request.postDataJSON() as Record<string, unknown>);
  });
  await openCistella(page, { bizum: true, stripe: true });
  await expect(page.getByTestId('pay-methods')).toBeVisible();
  for (const id of ['pay-when', 'bizum-panel', 'bank-card-button', 'pay-line', 'bank-fallback']) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(primary(page).locator('.button__icon'), 'no lock').toHaveCount(0);
  await page.getByTestId('card-form').locator('input[name="number"]').fill('4242424242424242');
  await primary(page).click();
  await expectPaid(page);
  expect(placed).toHaveLength(1);
  expect(Object.keys(placed[0] ?? {}).filter((key) => ['paymentProvider', 'returnUrl'].includes(key))).toEqual([]);
  expect((await onlyOrder()).payments.map((payment) => payment.provider ?? 'stripe')).toEqual(['stripe']);
});

test('reduced motion: the phone doesn’t ring, and everything still shows', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.unanswered);
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  expect(await page.locator('.bizum-wait__phone').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});
