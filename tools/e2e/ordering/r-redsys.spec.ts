// Paying on Redsys (Banc Sabadell) and with Bizum from the player's own page (P6; apps/player/ordering/UX.md § 7.5),
// headless against tools/comandes-mock on the shared stack (stack.ts, its bank's times short): Bizum accepted, rejected
// then the card, no Bizum on that number, sent again too soon or too many times, not accepted in time, answered with Redsys's page; the
// bank's page paid, cancelled and confirmed late; left unpaid, the order sent to the bar to pay at the handover (from the
// Cistella, its page or «No m'arriba»), paid from its page after that, and held until it's paid; the bank that can't take it (Stripe on this page, the same order); and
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
  readonly savedCards?: boolean;
  /** The card typed on our page (`redsys.cardForm`); `notListed`: the bank refuses its frame here. */
  readonly cardForm?: true | 'notListed';
  readonly beers?: number;
  readonly table?: string | null;
  /** The event pays with Stripe instead (no `redsys`). */
  readonly stripe?: boolean;
}

/** A phone with beers in the cart on a Redsys event's Cistella; the review link's hints gone from its address, as a player's. */
async function openCistella(page: Page, seed: Seed): Promise<void> {
  await control('reset');
  await control('payment-provider', seed.stripe === true ? { provider: 'stripe' } : { provider: 'redsys', bizumRequest: seed.bizum, savedCards: seed.savedCards, cardForm: seed.cardForm });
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
/** «Com pagues?»'s picture cards (18 Dec, comandes's final design): Bizum and the card now, cash and the terminal later. */
type Way = 'bizum' | 'card' | 'cash' | 'terminal';
const way = (page: Page, id: Way) => page.getByTestId('pay-choices').locator(`[data-option="${id}"]`).first();
/** Paying when it's brought: «Efectiu». */
const later = (page: Page) => way(page, 'cash');
/** The Order page's current step. */
const currentStep = (page: Page) => page.locator('.order-page .status-steps__step[aria-current="step"]');
/** A card as a radio (its `aria-checked`, its focus). */
const wayInput = way;
/** The card on the bank's page: its way picked, then the one button. */
async function payByCard(page: Page): Promise<void> {
  await way(page, 'card').click();
  await primary(page).click();
}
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
  await expect(primary(page)).toContainText('Demanar i pagar');
  await expect(primary(page)).toContainText(/5,00.€ amb Bizum/u);
  await expect(wayInput(page, 'bizum'), 'Bizum always picked first').toBeChecked();
  await expect(page.getByTestId('pay-choices').locator('.option-tabs__label')).toHaveText(['Bizum', 'Targeta', 'Efectiu', 'Datàfon']);
  await expect(page.getByTestId('pay-line'), 'Bizum’s field says it').toHaveCount(0);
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
  await payByCard(page);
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
  await expect(way(page, 'card')).toBeVisible();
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
  await expect(wayInput(page, 'card'), 'the focus on «Targeta»').toBeFocused();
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

for (const outcome of ['paid', 'confirm'] as const) {
  test(`save a card by choice, then pay the next order with it (${outcome})`, async ({ page }) => {
    await openCistella(page, { bizum: true, savedCards: true });
    await way(page, 'card').click();
    const remember = page.getByRole('switch', { name: 'Recorda-la per a la propera' });
    await expect(remember).not.toBeChecked();
    await remember.click();
    await expect(remember).toBeChecked();
    await primary(page).click();
    await expect(page.getByText('El banc recordarà aquesta targeta per a la propera.')).toBeVisible();
    await page.getByRole('button', { name: 'Paga', exact: true }).click();
    await expectPaid(page);

    // Reopen the menu on the same phone so the player has to read the saved card back from Comandes.
    expect((await control('saved-card-outcome', { outcome })).ok).toBe(true);
    await page.goto(`${PLAYER}?${comandesHint()}&open=bar`);
    await page.getByRole('button', { name: 'Afegir Aigua', exact: true }).click();
    await page.getByTestId('cart-bar').getByRole('button').click();
    await way(page, 'card').click();
    await expect(page.getByTestId('kept-card-use')).toBeChecked();
    await expect(remember).toHaveCount(0);
    await expect(primary(page)).toHaveAccessibleName(/amb la targeta acabada en 1234/u);
    const savedPayment = page.waitForResponse('**/saved-card-payment');
    await primary(page).click();
    expect(await (await savedPayment).json()).toMatchObject({ outcome });
    if (outcome === 'confirm') {
      await expect(page.getByText('Confirma el pagament amb la targeta desada (3-D Secure).')).toBeVisible();
      await page.getByRole('button', { name: 'Paga', exact: true }).click();
    }
    await expect(page.locator('.order-page__chip')).toContainText('Pagada');
    await expect(page.locator('.sheet__title').last()).toContainText('Comanda 2');
    expect((await orders()).map((order) => order.status)).toEqual(['placed', 'placed']);
  });
}

// ---- the card typed on our page, in Redsys's frame (comandes ADR 0021) --------------------------------------------
const typedCard = (page: Page) => page.getByTestId('typed-card');
/** A card in the frame, by its last digit (the mock's: 1 refused, 4 the bank's check, else paid). */
async function typeCard(page: Page, number = '4548 8100 0000 0003'): Promise<void> {
  await expect(typedCard(page)).toHaveAttribute('data-phase', 'ready');
  const frame = page.frameLocator('iframe[title="Dades de la targeta"]');
  await frame.getByLabel('Número de la targeta').fill(number);
  await frame.getByLabel('Caducitat').fill('12/49');
  await frame.getByLabel('CVV').fill('123');
}

test('a card typed on our page pays without leaving it; a wrong one is said first, and places nothing', async ({ page }) => {
  await openCistella(page, { bizum: true, savedCards: true, cardForm: true });
  const visited: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) visited.push(frame.url());
  });
  await way(page, 'card').click();
  await expect(page.getByTestId('pay-line'), 'nothing about the bank’s page').toHaveCount(0);
  await typeCard(page, '4548');
  await expect(typedCard(page).locator('.typed-card__box'), 'the ring round the box').toHaveAttribute('data-inside', 'true');
  await primary(page).click();
  await expect(page.getByTestId('typed-card-error')).toHaveText('Repassa el número de la targeta.');
  expect(await orders()).toHaveLength(0);
  await typeCard(page);
  await expect(page.getByTestId('typed-card-error')).toHaveCount(0);
  await expect(primary(page)).toContainText(/5,00.€ amb targeta/u);
  await primary(page).click();
  await expectPaid(page);
  expect(visited.filter((url) => url.includes('/bank/')), 'never the bank’s page').toEqual([]);
});

test('a typed card refused: said, the box empty again, and another pays that same order', async ({ page }) => {
  await openCistella(page, { bizum: true, cardForm: true });
  await way(page, 'card').click();
  await typeCard(page, '4548 8100 0000 0001');
  await primary(page).click();
  await expect(page.getByText('La targeta no ha passat. Prova’n una altra.')).toBeVisible();
  await expect(page.frameLocator('iframe[title="Dades de la targeta"]').getByLabel('Número de la targeta')).toHaveValue('');
  await typeCard(page);
  await primary(page).click();
  await expectPaid(page);
});

test('a charge nobody hears of: confirming, with no other way to pay, even after a reload; it fails by itself, and another card pays', async ({ page }) => {
  await openCistella(page, { bizum: true, cardForm: true });
  await way(page, 'card').click();
  await typeCard(page, '4548 8100 0000 0005');
  await primary(page).click();
  await expect(page.getByTestId('bank-confirming')).toBeVisible();
  await expect(page.getByTestId('pay-order')).toHaveCount(0);
  await expect(page.getByTestId('bank-failed')).toBeVisible();
  await way(page, 'card').click();
  await typeCard(page);
  await primary(page).click();
  await expectPaid(page);
});

test('a charge nobody could tell about is let go: the order can be paid again, here and after a reload', async ({ page }) => {
  await openCistella(page, { bizum: true, cardForm: true });
  await way(page, 'card').click();
  await typeCard(page, '4548 8100 0000 0006');
  await primary(page).click();
  await expect(page.getByTestId('bank-confirming')).toBeVisible();
  await expect(page.getByTestId('pay-order')).toBeVisible();
  await expect(page.getByTestId('bank-late')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'La teva comanda: per pagar. Obre-la.' }).click();
  await expect(page.getByTestId('pay-order')).toBeVisible();
  await expect(page.getByTestId('bank-late')).toHaveCount(0);
});

test('a typed card to keep: the bank’s check, back paid, and the next order offers it over typing another', async ({ page }) => {
  await openCistella(page, { bizum: true, savedCards: true, cardForm: true });
  await way(page, 'card').click();
  await page.getByRole('switch', { name: 'Recorda-la per a la propera' }).click();
  await typeCard(page);
  await primary(page).click();
  await expect(page.getByText('Confirma el pagament amb la targeta que has escrit (3-D Secure).')).toBeVisible();
  await page.getByRole('button', { name: 'Paga', exact: true }).click();
  await expectPaid(page);
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar`);
  await page.getByRole('button', { name: 'Afegir Aigua', exact: true }).click();
  await page.getByTestId('cart-bar').getByRole('button').click();
  await way(page, 'card').click();
  await expect(page.getByTestId('kept-card-use')).toBeChecked();
  await expect(typedCard(page)).toHaveCount(0);
  await page.getByTestId('kept-card-other').click();
  await expect(page.getByText('Escriu-la aquí mateix')).toBeVisible();
  await typeCard(page);
  await primary(page).click();
  await expect(page.locator('.order-page__chip')).toContainText('Pagada');
  await expect(page.locator('.sheet__title').last()).toContainText('Comanda 2');
});

test('a bank that doesn’t list this site: the box goes by itself, and the bank’s page takes the card, as before', async ({ page }) => {
  await openCistella(page, { bizum: true, cardForm: 'notListed' });
  await way(page, 'card').click();
  await expect(typedCard(page)).toHaveCount(0);
  await expect(page.getByTestId('pay-line')).toHaveText('A la pàgina segura del banc.');
  await primary(page).click();
  await page.getByRole('button', { name: 'Paga', exact: true }).click();
  await expectPaid(page);
});

test('without Bizum from our page: one button to the bank’s page; cancelled there, the order waits; paid later, it’s confirmed by itself', async ({ page }) => {
  await openCistella(page, { bizum: false });
  await expect(page.getByTestId('bizum-panel')).toHaveCount(0);
  await expect(way(page, 'bizum')).toHaveCount(0);
  await expect(way(page, 'card')).toHaveAccessibleName('Targeta');
  await expect(page.getByTestId('kept-card')).toHaveCount(0);
  await expect(page.getByTestId('pay-line')).toHaveText('Targeta o Bizum, a la pàgina segura del banc.');
  await primary(page).click();
  await bankButton(page, 'Cancel').click();
  await expect(page.getByTestId('bank-failed')).toBeVisible();
  await expect(later(page), 'every way again, paying later included').toBeVisible();
  await expect(primary(page)).toContainText(/Pagar 5,00/u);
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

test('nowhere saved: the button refuses and shows where to say it, whatever the way', async ({ page }) => {
  await openCistella(page, { bizum: true, table: null });
  await way(page, 'card').click();
  await expect(primary(page)).toHaveAttribute('aria-disabled', 'true');
  // `aria-disabled` still answers a tap; Playwright waits for it to be enabled, hence `force`.
  await primary(page).click({ force: true });
  await expect(page.getByTestId('destination-line')).toBeFocused();
  await way(page, 'bizum').click();
  await primary(page).click({ force: true });
  await expect(page.getByTestId('destination-line')).toBeFocused();
  expect(await orders()).toEqual([]);
});

test('the button’s words fit a 320 px phone, three figures included: «Demanar i pagar» on one line, how much and how under it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openCistella(page, { bizum: true, beers: 45 });
  for (const method of ['bizum', 'card', 'cash', 'terminal'] as const) {
    await way(page, method).click();
    await expect(primary(page)).toContainText(/1\d\d,\d\d.€/u);
    for (const part of ['.button__label', '.button__sub']) {
      const lines = await primary(page).locator(part).evaluate((el) => el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
      expect(Math.round(lines), `${method} ${part}`).toBe(1);
    }
  }
});

interface Placed extends WireOrder {
  readonly number?: number;
  readonly paymentChoice: string;
  readonly paymentState: string;
  readonly hold?: unknown;
  readonly releasedAt?: string;
}
const placedOrder = async (): Promise<Placed> => (await onlyOrder()) as Placed;

for (const bizum of [true, false]) {
  test(`the bank's page left without paying (${bizum ? 'Bizum from our page' : 'the bank’s page only'}): paying later from the order's page sends it to the bar; then paid from there`, async ({ page }) => {
    await openCistella(page, { bizum });
    if (bizum) await payByCard(page);
    else await primary(page).click();
    await bankButton(page, 'Cancel').waitFor();
    const { id } = await onlyOrder();
    await page.goto(`${PLAYER}?${comandesHint()}&order=${id}`);
    await expect(page.getByTestId('order-status')).toContainText('Falta pagar-la');
    await expect(wayInput(page, 'card'), 'the way last used').toBeChecked();
    await expect(way(page, 'terminal')).toHaveAccessibleName('Datàfon');
    await later(page).click();
    await expect(page.getByTestId('cash-picker')).toBeVisible();
    await expect(page.getByTestId('bizum-panel')).toHaveCount(0);
    await expect(primary(page)).toContainText('Pagar quan me la portin');
    await expect(primary(page)).toContainText(/5,00.€/u);
    await primary(page).click();
    await expect(page.locator('.sheet__title').last()).toContainText('Comanda 1');
    await expect(page.getByTestId('order-status')).toHaveText('La barra ja la prepara.');
    await expect(page.locator('.order-page__chip')).toContainText('Per pagar');
    await expect(stamp(page)).toHaveCount(0);
    const placed = await placedOrder();
    expect([placed.status, placed.paymentChoice, placed.paymentState]).toEqual(['placed', 'atHandover', 'unpaid']);
    expect(Reflect.get(placed, 'handoverPayment')).toEqual({ method: 'cash' });
    // Its page: the same cards, «Efectiu» picked, changeable until it's paid; no button for it (it's saved).
    await expect(wayInput(page, 'cash')).toBeChecked();
    await expect(primary(page)).toHaveCount(0);
    // The other way round: pay it now after all.
    if (bizum) {
      await way(page, 'bizum').click();
      await phone(page).fill(PHONE.approved);
      await primary(page).click();
      await expect(page.getByTestId('bizum-wait')).toBeVisible();
      await expect(page.getByTestId('order-status')).toContainText('La barra ja la prepara.');
    } else {
      await way(page, 'card').click();
      await expect(page.getByTestId('pay-line')).toHaveText('Targeta o Bizum, a la pàgina segura del banc.');
      await primary(page).click();
      await bankButton(page, 'Paga').first().click();
    }
    await expectPaid(page);
    expect((await placedOrder()).number, 'the same number').toBe(placed.number);
  });
}

test('paying later from the Cistella: its order to the bar, the Cistella gives way to its page and is empty after', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.none);
  await primary(page).click();
  await expect(message(page)).toBeVisible();
  await later(page).click();
  await primary(page).click();
  await expect(page.locator('.sheet__title').last()).toContainText('Comanda 1');
  await expect(page.getByTestId('order-status')).toHaveText('La barra ja la prepara.');
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByText('La cistella és buida')).toBeVisible();
  expect((await placedOrder()).paymentChoice).toBe('atHandover');
});

test('a Bizum request waiting: paying later sits under «No m’arriba»; the order goes to the bar', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await phone(page).fill(PHONE.unanswered);
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toBeVisible();
  await page.getByTestId('bizum-missing').click();
  await later(page).click();
  await primary(page).click();
  await expect(page.getByTestId('bizum-wait')).toHaveCount(0);
  await expect(page.getByTestId('order-status')).toHaveText('La barra ja la prepara.');
  await expect(wayInput(page, 'cash'), 'its page: the same cards, «Efectiu» picked').toBeChecked();
  await expect(page.getByTestId('bank-failed')).toHaveCount(0);
});

test('the switch with no connection, then too late: it says so, the order waits, and an expired one says it expired', async ({ page }) => {
  await openCistella(page, { bizum: false });
  await primary(page).click();
  await bankButton(page, 'Cancel').waitFor();
  const { id } = await onlyOrder();
  await page.goto(`${PLAYER}?${comandesHint()}&order=${id}`);
  await later(page).click();
  await page.route('**/pay-at-handover', (route) => route.abort());
  await primary(page).click();
  await expect(page.getByTestId('pay-trouble')).toHaveText('No s’ha pogut enviar. Torna-ho a provar.', { timeout: 20_000 });
  await expect(primary(page)).toContainText('Pagar quan me la portin');
  await page.unroute('**/pay-at-handover');
  // Its time runs out on the bar's side; the phone, off the stream, taps before it knows.
  await page.route('**/customers/me/stream', (route) => route.abort());
  await page.goto(`${PLAYER}?${comandesHint()}&order=${id}`);
  await expect(primary(page)).toBeVisible();
  await later(page).click();
  await control(`orders/${id}/expire`);
  await primary(page).click();
  await expect(page.getByTestId('order-status')).toContainText('Caducada.');
  expect((await onlyOrder()).status).toBe('expired');
});

test('collected before it’s prepared: the Cistella says it before ordering, its page says what happens, and paying it now lets it through', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await control('event', { payFirst: { mode: 'above', aboveCents: 300 } });
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await later(page).click();
  await expect(page.getByTestId('pay-first-note')).toHaveText('És una comanda gran: passem a cobrar\u2011te i la preparem.');
  await expect(primary(page)).toContainText(/5,00.€ en rebre-la/u);
  await primary(page).click();
  await expect(page.getByTestId('order-status')).toContainText('Ara passem a cobrar-te');
  await expect(page.getByTestId('order-status-sub')).toHaveText('Quan estigui pagada, la preparem.');
  await expect(currentStep(page), '«Pagada» next, a step of its own').toContainText('Rebuda');
  await expect(page.locator('.order-page .status-steps__step')).toHaveCount(5);
  expect((await placedOrder()).hold).toBeDefined();
  // Held: the cards high on the page, «Efectiu» picked; paying now from there lets it through.
  await expect(wayInput(page, 'cash')).toBeChecked();
  await way(page, 'bizum').click();
  await phone(page).fill(PHONE.approved);
  await primary(page).click();
  await expectPaid(page);
  await expect(page.getByTestId('order-status')).toContainText('Pagada');
  await expect(page.getByTestId('order-status-sub')).toHaveText('La barra ja la prepara.');
  await expect(currentStep(page)).toContainText('Pagada');
  expect((await placedOrder()).hold).toBeUndefined();
});

test('held, then a member collects it: the paid moment, «Pagada» the step it’s on', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await control('event', { payFirst: { mode: 'always', aboveCents: 3000 } });
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await later(page).click();
  await primary(page).click();
  await expect(page.getByTestId('order-status')).toContainText('Ara passem a cobrar-te');
  const { id } = await placedOrder();
  await control(`orders/${id}/pay`);
  await expect(page.locator('.order-page__chip')).toContainText('Pagada', { timeout: 15_000 });
  await expect(page.getByTestId('order-status')).toContainText('Pagada');
  await expect(currentStep(page)).toContainText('Pagada');
  expect((await placedOrder()).releasedAt).toBeDefined();
});

test('the bank’s page that never opens: the veil goes by itself, and the order can be paid another way', async ({ page }) => {
  await openCistella(page, { bizum: false });
  // The bank's page never comes: a 204 leaves the browser where it was (an aborted one is Chrome's error page instead,
  // and one left pending blocks the test's own reads).
  await page.route('**/bank/pay/**', (route) => route.fulfill({ status: 204 }));
  await primary(page).click();
  await expect(page.getByTestId('bank-leaving')).toBeVisible();
  await expect(page.getByTestId('bank-leaving')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('pay-trouble')).toHaveText('No s’ha pogut obrir el banc. Torna-ho a provar.');
  await expect(later(page)).toBeVisible();
  await expect(primary(page)).toContainText('Tornar-ho a provar');
});

test('«Efectiu» with «Amb què pagaràs?»: the tiles add up before ordering, only the total goes, and the order page saves a change after a pause', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await later(page).click();
  const picker = page.getByTestId('cash-picker');
  await expect(picker).toContainText('Amb què pagaràs?');
  await expect(page.getByTestId('cash-line'), 'nothing picked first').toHaveText('Així et portem el canvi.');
  const tile = (piece: number) => picker.locator(`[data-piece="${String(piece)}"] .money-token__add`);
  await tile(200).click();
  await expect(page.getByTestId('cash-line')).toHaveText('Falten 3,00 €');
  await tile(1000).click();
  await expect(page.getByTestId('cash-line')).toHaveText('Portes 12 €: et tornem 7,00 €');
  await picker.locator('[data-piece="200"] .money-token__remove').click();
  await expect(page.getByTestId('cash-line')).toHaveText('Portes 10 €: et tornem 5,00 €');
  await primary(page).click();
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'cash', cashCents: 1000 });
  // The order's page: the same notes and coins, as picked; a change saves after a short pause.
  const onPage = page.getByTestId('order-pay').getByTestId('cash-picker');
  await expect(onPage.locator('[data-piece="1000"] .money-token__add')).toHaveAccessibleName(/10\s*€, 1\. Afegir-ne un/u);
  await onPage.locator('[data-piece="2000"] .money-token__add').click();
  await expect(page.getByTestId('order-pay').getByTestId('cash-line')).toHaveText('Portes 30 €: et tornem 25,00 €');
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'cash', cashCents: 3000 });
  await page.getByTestId('order-pay').getByTestId('cash-exact').click();
  await expect(page.getByTestId('order-pay').getByTestId('cash-line')).toHaveText('Just, sense canvi');
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'cash', cashCents: 500 });
});

test('askCashAmount (comandes 21f4993): `afterOrdering` hides the notes and coins before ordering only; switched live to `never`, they go from the order’s page too', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await control('event', { askCashAmount: 'afterOrdering' });
  await later(page).click();
  await expect(wayInput(page, 'cash')).toBeChecked();
  await expect(page.getByTestId('pay-panel')).toHaveAttribute('data-card', 'cash');
  await expect(page.getByTestId('cash-picker'), 'not before ordering').toHaveCount(0);
  await primary(page).click();
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'cash' });
  await expect(page.getByTestId('order-pay').getByTestId('cash-picker'), 'on the order’s page').toBeVisible();
  await control('event', { askCashAmount: 'never' });
  await expect(page.getByTestId('order-pay').getByTestId('cash-picker'), 'never: gone, live').toHaveCount(0);
  await expect(wayInput(page, 'cash'), '«Efectiu» still said').toBeChecked();
});

test('«Datàfon»: placed with the card on the terminal; its page has it picked, and it can change to cash', async ({ page }) => {
  await openCistella(page, { bizum: true });
  await way(page, 'terminal').click();
  await expect(page.getByTestId('pay-line')).toHaveText('Et portem el datàfon.');
  await expect(primary(page)).toContainText(/5,00.€ en rebre-la/u);
  await primary(page).click();
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'card' });
  // Its page: «Datàfon» picked; «Efectiu» saves at once, the notes and coins under it.
  await expect(wayInput(page, 'terminal')).toBeChecked();
  await later(page).click();
  await expect(page.getByTestId('order-pay').getByTestId('cash-picker')).toBeVisible();
  await expect.poll(async () => Reflect.get(await placedOrder(), 'handoverPayment')).toEqual({ method: 'cash' });
});

test('on an iPhone, the tick’s invisible switch lies inside the controls: a tap on them still picks the card and opens the bank’s page', async ({ page }) => {
  // Chrome stands in for Safari: `switch` on inputs is all haptics.ts asks of an iPhone, besides a finger.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, writable: true, configurable: true });
  });
  await openCistella(page, { bizum: true });
  await expect(primary(page).locator(':scope > .haptic-tick')).toHaveCount(1);
  await expect(page.locator('.haptic-tick:not(button *, label *)'), 'never over a box around the control').toHaveCount(0);
  await way(page, 'card').tap({ force: true });
  await primary(page).tap({ force: true });
  await bankButton(page, 'Cancel').waitFor();
  await onlyOrder();
});

test('a Stripe event is as before: no bank, no Bizum, the order names no provider and no return address', async ({ page }) => {
  const placed: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/orders')) placed.push(request.postDataJSON() as Record<string, unknown>);
  });
  await openCistella(page, { bizum: true, stripe: true });
  await expect(page.getByTestId('pay-choices')).toBeVisible();
  await expect(way(page, 'bizum')).toHaveCount(0);
  for (const id of ['bizum-panel', 'bank-fallback']) await expect(page.getByTestId(id), id).toHaveCount(0);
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
