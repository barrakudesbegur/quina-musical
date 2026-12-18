// The Cistella and paying (agent G; apps/player/ordering/UX.md § 3.1–§ 3.6, § 3.9, § 4.5, § 7), headless against
// tools/comandes-mock on the shared stack (stack.ts), on phone viewports, with a stand-in for Stripe.js
// (g-fake-stripe.ts) that pays, declines and passes 3-D Secure as Stripe's test cards do. With ORDERING_E2E_STRIPE=real
// the mock runs in `--stripe` mode through the logged-in Stripe CLI and the cards are typed into Stripe's own iframes
// (test mode only).   npm run test:e2e:ordering -- g-checkout
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MOCK_PAYMENT_METHOD_CONFIGURATION } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { MOCK, PLAYER, REAL_STRIPE as REAL, SHOTS, comandesHint } from './stack.ts';

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;

const CARDS = { ok: '4242424242424242', declined: '4000000000000002', threeDs: '4000002760003184' } as const;

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

// ---- the mock ----------------------------------------------------------------------------------------------------
interface MockInfo {
  readonly eventId: string;
  readonly clientKey: string;
  readonly secretKey: string;
  readonly seed: { readonly cards: { readonly normal: { readonly entryId: string; readonly variantId: string } } };
}
interface WireEntry {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly { readonly id: string; readonly priceCents: number }[];
}
interface WireOrder {
  readonly id: string;
  readonly status: string;
  readonly number?: number;
  readonly paymentChoice?: string;
  readonly paymentState: string;
  readonly refunded: boolean;
  readonly customerName?: string;
  readonly version: number;
}

const json = async <T>(response: Response): Promise<T> => (await response.json()) as T;
const info = (): Promise<MockInfo> => fetch(`${MOCK}/_mock`).then((r) => json<MockInfo>(r));
const orders = async (): Promise<WireOrder[]> => (await json<{ orders: WireOrder[] }>(await fetch(`${MOCK}/_mock/orders`))).orders;
const control = (route: string, body: unknown = {}): Promise<Response> =>
  fetch(`${MOCK}/_mock/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function entries(): Promise<WireEntry[]> {
  const mockInfo = await info();
  const menu = await json<{ entries: WireEntry[] }>(await fetch(`${MOCK}/v1/events/${mockInfo.eventId}/menu`, { headers: { 'Comandes-Client': mockInfo.clientKey } }));
  return menu.entries;
}

/** A card entry's price changed, as quina's cloud does at a round change (the secret key's PATCH). */
async function setCardPrice(priceCents: number): Promise<void> {
  const mockInfo = await info();
  const { entryId, variantId } = mockInfo.seed.cards.normal;
  const answer = await fetch(`${MOCK}/v1/events/${mockInfo.eventId}/menu/entries/${entryId}`, {
    method: 'PATCH',
    headers: { 'Comandes-Client': mockInfo.clientKey, Authorization: `Bearer ${mockInfo.secretKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prices: { variants: [{ variantId, priceCents }] } }),
  });
  expect(answer.ok).toBe(true);
}

// ---- the page ----------------------------------------------------------------------------------------------------
interface Seed {
  readonly lines: readonly { readonly name: string; readonly quantity: number }[];
  readonly payment?: 'payNow' | 'atHandover';
  /** «Te la portem» (to the saved table B3) or «A la barra» (UX.md Q12's (a)). */
  readonly handover?: 'delivery' | 'pickup';
  readonly name?: string;
  /** The wallets this phone has (the stand-in's elements report them): none by default. */
  readonly wallets?: readonly ('applePay' | 'googlePay')[];
  /** The phone's saved table: B3 (k7m2q) by default; null: nowhere saved («Digues on ets»). */
  readonly table?: string | null;
}

/** A phone with this cart, the table B3 (k7m2q) saved (or `table`) and its last choices, on the Cistella (`&open=bar&tab=cistella`). */
async function openCistella(page: Page, seed: Seed): Promise<void> {
  await control('reset');
  const mockInfo = await info();
  const all = await entries();
  const cart = seed.lines.map((wanted, i) => {
    const entry = all.find((candidate) => candidate.name === wanted.name);
    if (entry === undefined) throw new Error(`no ${wanted.name} on the mock's menu`);
    const variant = entry.variants[0];
    if (variant === undefined) throw new Error(`${wanted.name} has no variant`);
    return { id: `line-${String(i)}`, menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity: wanted.quantity, note: null, seenUnitCents: variant.priceCents };
  });
  // A phone that has paid with Apple Pay before (D632: a first order starts on «Com pagues?»'s first step, r-redsys's
  // test): the Cistella opens on its first wallet that works here, else «Targeta».
  const ordering = {
    v: 1,
    checkout: { handover: seed.handover ?? 'delivery', name: seed.name ?? '' },
    payChoice: 'applePay',
    events: { [mockInfo.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } },
  };
  const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: seed.table === undefined ? 'k7m2q' : seed.table, place: null };
  await page.addInitScript(
    ({ ordering, player, wallets }) => {
      Object.assign(window, { __fakeStripe: { wallets, walletCard: '4242424242424242', threeDs: 'pass', connection: 'ok', confirms: [], walletFailures: 0, groups: [] } });
      if (sessionStorage.getItem('g-seeded') !== null) return;
      localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
      localStorage.setItem('quina.player.v1', JSON.stringify(player));
      sessionStorage.setItem('g-seeded', '1');
    },
    { ordering, player, wallets: seed.wallets ?? [] },
  );
  if (!REAL) await useFakeStripe(page, MOCK);
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  // How they pay isn't kept on the phone (18 Dec): paying at the handover is «Efectiu» picked here.
  if (seed.payment === 'atHandover') await pickLater(page);
}

/** «Efectiu»: paying in cash when it's handed over (the pick lasts until a reload). */
async function pickLater(page: Page): Promise<void> {
  await page.getByTestId('pay-choices').locator('[data-option="cash"]').click();
}

const orderButton = (page: Page) => page.getByTestId('order-button');
const notice = (page: Page) => page.getByTestId('cart-notice');
const sheetTitle = (page: Page) => page.locator('.sheet__title').last();

/** Type a card into the card form: the stand-in's field, or Stripe's own iframe. */
async function typeCard(page: Page, number: string): Promise<void> {
  const form = page.getByTestId('card-form');
  await expect(form).toBeVisible();
  if (!REAL) {
    await form.locator('input[name="number"]').fill(number);
    return;
  }
  const frame = form.frameLocator('iframe').first();
  await frame.locator('input[name="number"]').fill(number);
  await frame.locator('input[name="expiry"]').fill('12 / 34');
  await frame.locator('input[name="cvc"]').fill('123');
}

/** Stripe's 3-D Secure test page (3DS2, in frames inside a dialog): «Complete» or «Fail» (real mode only; the stand-in decides by itself). */
async function answerThreeDs(page: Page, complete: boolean): Promise<void> {
  if (!REAL) return;
  const name = complete ? 'Complete' : 'Fail';
  const button = async () => {
    for (const frame of page.frames()) {
      const found = frame.getByRole('button', { name, exact: true });
      if ((await found.count()) > 0) return found;
    }
    return null;
  };
  // The test page draws its buttons before it listens to them: tap until it goes (Stripe's own dialog, over the sheet,
  // where Playwright's hit test can't see past the frames, hence `force`).
  await expect
    .poll(
      async () => {
        const found = await button();
        if (found === null) return 'waiting';
        await found.click({ force: true }).catch(() => undefined);
        await page.waitForTimeout(1500);
        return (await button()) === null ? 'answered' : 'again';
      },
      { timeout: 45_000, intervals: [500] },
    )
    .toBe('answered');
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `${name}-${String(page.viewportSize()?.width ?? 0)}.png`) });
}

/** The same state at the other phone size too. */
async function shotBoth(page: Page, name: string): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    await shot(page, name);
  }
  await page.setViewportSize(SIZES[0]);
}

const fakeStripe = (page: Page) =>
  page.evaluate(
    () =>
      Reflect.get(window, '__fakeStripe') as {
        confirms: { captureMethod: string; paymentMethodConfiguration: string; amount: number; returnUrl: string }[];
        walletFailures: number;
        lastSheet?: unknown;
        mounts: Record<string, number>;
      },
  );

/** «Com pagues?»'s options in order (their labels), and the one picked. */
const WALLET_NAMES = ['Apple Pay', 'Google Pay'];
/** A card of «Com pagues?» (comandes 142fbdc), or on Stripe a wallet's chip in «Targeta»'s panel. */
const methodCard = (page: Page, label: string) =>
  WALLET_NAMES.includes(label)
    ? page.getByTestId('pay-panel').locator('.choice-chips').getByRole('radio', { name: label, exact: true })
    : page.getByTestId('pay-choices').locator('.choice-cards').getByRole('radio', { name: label, exact: true });
/** On Stripe, «Targeta»'s panel: the card form's chip beside the wallets'. */
const cardChip = (page: Page) => page.getByTestId('pay-panel').locator('.choice-chips').getByRole('radio', { name: 'Targeta', exact: true });
/** «Com pagues?»'s cards as their names (a brand's mark's card is named by its label; the others by their words). */
const payOptionsShown = (page: Page) =>
  page
    .getByTestId('cart-screen')
    .getByTestId('pay-choices')
    .locator('.choice-cards')
    .getByRole('radio')
    .evaluateAll((radios) => radios.map((radio) => radio.getAttribute('aria-label') ?? radio.textContent.trim()));
/** Tap an option of «Com pagues?» (its card: the radio itself lies invisible under it). */
async function pick(page: Page, label: string): Promise<void> {
  if (WALLET_NAMES.includes(label)) await methodCard(page, 'Targeta').click();
  await methodCard(page, label).click();
  if (label === 'Targeta' && (await cardChip(page).count()) > 0) await cardChip(page).click();
}
const walletButton = (page: Page, wallet: 'applePay' | 'googlePay') => page.getByTestId(`wallet-${wallet}`).locator('[data-fake-wallet]');

// ---- the four card cases -----------------------------------------------------------------------------------------
test('4242: the order placed paying now, paid, and the Order page takes the Cistella’s place', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }], name: 'Laia' });
  await shotBoth(page, 'g-cistella');
  await typeCard(page, CARDS.ok);
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*5,00/u);
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+|La teva comanda/u, { timeout: 30_000 });
  await shot(page, 'g-paid-order-page');
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.paymentState, o.paymentChoice, o.customerName])).toEqual([['placed', 'paid', 'payNow', 'Laia']]);
  if (!REAL) {
    const fake = await fakeStripe(page);
    expect(fake.confirms).toHaveLength(1);
    expect(fake.confirms[0]?.captureMethod).toBe('automatic_async');
    expect(fake.confirms[0]?.paymentMethodConfiguration).toBe(MOCK_PAYMENT_METHOD_CONFIGURATION);
    expect(fake.confirms[0]?.amount).toBe(500);
    expect(fake.confirms[0]?.returnUrl).toMatch(/[?&]order=ord_/u);
  }
});

test('a declined card: the order waits, «Torna-ho a provar» pays that same order with another card', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }] });
  await typeCard(page, CARDS.declined);
  await orderButton(page).click();
  await expect(page.getByText('La targeta no ha passat. Prova’n una altra.')).toBeVisible({ timeout: 30_000 });
  await expect(orderButton(page)).toHaveText(/Tornar-ho a provar/u);
  await expect(page.getByText('Deixa-ho estar')).toBeVisible();
  await shotBoth(page, 'g-declined');
  expect((await orders()).map((o) => o.status)).toEqual(['awaitingPayment']);
  await typeCard(page, CARDS.ok);
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+|La teva comanda/u, { timeout: 30_000 });
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
});

test('3-D Secure: completed, paid; abandoned, «No s’ha completat el pagament» and «Deixa-ho estar» cancels it', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Clara', quantity: 1 }] });
  await page.evaluate(() => {
    Reflect.set(Reflect.get(window, '__fakeStripe') as object, 'threeDs', 'fail');
  });
  await typeCard(page, CARDS.threeDs);
  await orderButton(page).click();
  await answerThreeDs(page, false);
  await expect(page.getByText('No s’ha completat el pagament.')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'g-3ds-failed');
  await page.getByText('Deixa-ho estar').click();
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*2,50/u);
  await expect.poll(async () => (await orders()).map((o) => o.status)).toEqual(['cancelled']);
  await page.evaluate(() => {
    Reflect.set(Reflect.get(window, '__fakeStripe') as object, 'threeDs', 'pass');
  });
  await typeCard(page, CARDS.threeDs);
  await orderButton(page).click();
  await answerThreeDs(page, true);
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+|La teva comanda/u, { timeout: 30_000 });
  await expect.poll(async () => (await orders()).filter((o) => o.status === 'placed').length).toBe(1);
});

test('a cancel after paying refunds it', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }] });
  await typeCard(page, CARDS.ok);
  await orderButton(page).click();
  await expect.poll(async () => (await orders())[0]?.status, { timeout: 30_000 }).toBe('placed');
  // The customer's cancel is the Order page's (agent H); here, the customer's own API call with this phone's token.
  const mockInfo = await info();
  const token = await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('quina.ordering.v1') ?? '{}') as { events?: Record<string, { customer?: { token?: string } }> };
    return Object.values(kept.events ?? {})[0]?.customer?.token ?? '';
  });
  const [placed] = await orders();
  if (placed === undefined) throw new Error('no order');
  const cancel = await fetch(`${MOCK}/v1/events/${mockInfo.eventId}/orders/${placed.id}/cancel`, {
    method: 'POST',
    headers: { 'Comandes-Client': mockInfo.clientKey, Authorization: `Bearer ${token}`, 'If-Match': `"${String(placed.version)}"` },
  });
  expect(cancel.ok).toBe(true);
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.refunded])).toEqual([['cancelled', true]]);
});

// ---- the wallet and paying at handover ---------------------------------------------------------------------------
// On Stripe one «Targeta» card (comandes 142fbdc), its panel picking the wallets that work here and the card form, the
// first wallet first (Apple Pay before Google Pay), else the card; then «Efectiu» and «Datàfon».
const PHONES = [
  { wallets: ['applePay'], listed: ['Targeta', 'Efectiu', 'Datàfon'], picked: 'Apple Pay', shot: 'y-apple-pay' },
  { wallets: ['googlePay'], listed: ['Targeta', 'Efectiu', 'Datàfon'], picked: 'Google Pay', shot: 'y-google-pay' },
  { wallets: ['applePay', 'googlePay'], listed: ['Targeta', 'Efectiu', 'Datàfon'], picked: 'Apple Pay', shot: 'y-both-wallets' },
  { wallets: [], listed: ['Targeta', 'Efectiu', 'Datàfon'], picked: 'Targeta', shot: 'y-no-wallet' },
] as const;
for (const phone of PHONES) {
  test(`the default with ${phone.wallets.length === 0 ? 'no wallet' : phone.wallets.join(' and ')}: ${phone.picked}, listed ${phone.listed.join(', ')}`, async ({ page }) => {
    test.skip(REAL, 'the stand-in decides the wallets');
    await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }], wallets: phone.wallets });
    await expect(methodCard(page, phone.picked)).toBeChecked();
    expect(await payOptionsShown(page)).toEqual(phone.listed);
    if (phone.picked === 'Targeta') {
      await expect(page.getByTestId('card-form')).toBeVisible();
      await expect(orderButton(page)).toBeVisible();
      await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*5,00/u);
    } else {
      await expect(walletButton(page, phone.picked === 'Apple Pay' ? 'applePay' : 'googlePay')).toBeVisible();
      await expect(orderButton(page)).toBeHidden();
      await expect(page.getByTestId('card-form')).toHaveCount(0);
    }
    await page.getByTestId('pay-choices').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shotBoth(page, phone.shot);
  });
}

test('switching methods: the bottom button and the card form follow the pick, and no wallet element is made again', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], wallets: ['applePay', 'googlePay'] });
  await expect(walletButton(page, 'applePay')).toBeVisible();
  await pick(page, 'Targeta');
  await expect(page.getByTestId('card-form')).toBeVisible();
  await expect(orderButton(page)).toBeVisible();
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*2,50/u);
  await expect(walletButton(page, 'applePay')).toBeHidden();
  await page.getByTestId('pay-choices').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shotBoth(page, 'y-card-picked');
  await expect(methodCard(page, 'Google Pay'), 'both wallets in «Targeta»’s panel').toBeVisible();
  await pick(page, 'Efectiu');
  await expect(orderButton(page)).toBeVisible();
  await expect(orderButton(page)).toContainText('en rebre-la');
  await expect(page.getByTestId('card-form')).toHaveCount(0);
  await pick(page, 'Targeta');
  await expect(page.getByTestId('card-form')).toBeVisible();
  await pick(page, 'Apple Pay');
  await expect(walletButton(page, 'applePay')).toBeVisible();
  // The pick lasts the visit: back to the menu and in again, Apple Pay is still the one.
  await page.locator('.drawer--bar .sheet__back').click();
  await page.locator('[data-testid="cart-bar"] button').click();
  await expect(methodCard(page, 'Apple Pay')).toBeChecked();
  const fake = await fakeStripe(page);
  expect(fake.mounts).toEqual({ applePay: 2, googlePay: 2 });
  expect(await orders()).toEqual([]);
});

test('the way used last starts the next order (comandes d857012); only looking at one doesn’t count', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], wallets: ['applePay'] });
  await expect(methodCard(page, 'Apple Pay')).toBeChecked();
  await pick(page, 'Targeta');
  await expect(page.getByTestId('card-form')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await expect(methodCard(page, 'Apple Pay'), 'a look isn’t a use').toBeChecked();
  // «Datàfon» ordered with: the next Cistella starts on it.
  await pick(page, 'Datàfon');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => Reflect.get(o, 'handoverPayment'))).toEqual([{ method: 'card' }]);
  const kept = await page.evaluate(() => (JSON.parse(localStorage.getItem('quina.ordering.v1') ?? '{}') as { payChoice?: unknown }).payChoice);
  expect(kept, 'kept on the phone for the next order').toBe('terminal');
});

test('Apple Pay here: its worded button (D501)', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], wallets: ['applePay'] });
  await expect(methodCard(page, 'Apple Pay')).toBeChecked();
  await expect(walletButton(page, 'applePay')).toBeVisible();
  await expect(walletButton(page, 'applePay')).toHaveAttribute('data-button-type', 'check-out');
  await shotBoth(page, 'd2-wallet-button');
});

test('a wallet (Apple Pay here): its button is the action, the sheet gets the lines, and it pays', async ({ page }) => {
  test.skip(REAL, 'no wallet in headless Chrome');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }, { name: 'Patates xips', quantity: 1 }], wallets: ['applePay'] });
  await expect(methodCard(page, 'Apple Pay')).toBeChecked();
  await walletButton(page, 'applePay').click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  const fake = await fakeStripe(page);
  expect(fake.lastSheet).toEqual({ lineItems: [{ name: '2 Estrelles', amount: 500 }, { name: 'Patates Ruedas', amount: 150 }] });
  expect((await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
});

test('«Targeta» picked next to Google Pay pays by card, never through the wallet', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], wallets: ['googlePay'] });
  await pick(page, 'Targeta');
  await typeCard(page, CARDS.ok);
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+|La teva comanda/u, { timeout: 30_000 });
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
  expect((await fakeStripe(page)).lastSheet).toBeUndefined();
});

test('Google Pay picked: its own button pays through its sheet', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], wallets: ['googlePay'] });
  await expect(methodCard(page, 'Google Pay')).toBeChecked();
  await walletButton(page, 'googlePay').click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
});

test('paying at handover: «Demanar i pagar · 5,00 € en recollir-la», placed with its number and «Efectiu», no payment', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }], payment: 'atHandover', handover: 'pickup' });
  await expect(orderButton(page)).toContainText('en recollir-la');
  await page.getByTestId('pay-choices').scrollIntoViewIfNeeded();
  await shotBoth(page, 'g-later');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => [o.status, o.paymentChoice, o.paymentState])).toEqual([['placed', 'atHandover', 'unpaid']]);
  expect((await orders()).map((o) => Reflect.get(o, 'handoverPayment'))).toEqual([{ method: 'cash' }]);
});

// «Te la portem» with nowhere saved («Digues on ets», the destination line, the table map over the Cistella, a typed
// place) is t-table-map.spec.ts's; here, the tap on the blocked button from the top of a long Cistella.

test('a tap on «Pagar» with something wrong scrolls to it (the user: "it should scroll to the wrong inputs"): the place, then a line sold out', async ({ page }) => {
  const lines = ['Aigua', 'Birra', 'Clara', 'Crispetes', 'Palitos, fuet i formatge'].map((name) => ({ name, quantity: 1 }));
  await openCistella(page, { lines, payment: 'atHandover', handover: 'delivery', table: null });
  const button = orderButton(page);
  const where = page.getByTestId('destination-line');
  await expect(button).toHaveText(/Digues on ets/u);
  // Still tappable: aria-disabled, never disabled (a disabled button gets no tap and nothing scrolls).
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).not.toHaveAttribute('disabled');
  // From the top of the Cistella («Efectiu» was just picked further down).
  await page.getByTestId('cart-line').first().scrollIntoViewIfNeeded();
  await expect(where).not.toBeInViewport({ ratio: 1 });
  await button.tap({ force: true });
  await expect(where).toBeFocused();
  await expect(where).toHaveAttribute('data-ring', 'red');
  await expect(where).toBeInViewport({ ratio: 1 });
  await shotBoth(page, 'g-missing-place');
  await expect(where).not.toHaveAttribute('data-ring', { timeout: 3000 });
  expect(await orders()).toEqual([]);

  // A line that can't be ordered (Crispetes sold out) wins over the place: the tap brings it in and focuses its fix.
  const crispetes = (await entries()).find((entry) => entry.name === 'Crispetes');
  if (crispetes === undefined) throw new Error('no Crispetes');
  await control(`entries/${crispetes.id}`, { availability: { kind: 'soldOut' } });
  await expect(button).toHaveText(/Ajusta la cistella/u);
  await page.getByTestId('pay-choices').scrollIntoViewIfNeeded();
  const soldOut = page.getByTestId('cart-line').filter({ hasText: 'Crispetes' });
  await expect(soldOut).not.toBeInViewport();
  await button.tap({ force: true });
  await expect(soldOut.getByTestId('cart-line-fix')).toBeFocused();
  await expect(soldOut).toHaveAttribute('data-ring', 'red');
  await expect(soldOut).toBeInViewport();
  await shot(page, 'g-missing-line');
  expect(await orders()).toEqual([]);
});

// ---- refusals ----------------------------------------------------------------------------------------------------
test('priceChanged: the price changes while the Cistella is open (the phone hears it, or comandes refuses), and the next tap orders at the new price', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cartró normal', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  // Heard live: the line shows the old price struck, the notice, the new total.
  await setCardPrice(1700);
  await expect(notice(page)).toHaveText('El preu del cartró ha canviat.');
  await expect(page.locator('.cart-line__was')).toHaveText(/15,00/u);
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*17,00.€ en recollir-la/u);
  await shotBoth(page, 'g-price-changed');
  // Not heard (the stream is down): comandes refuses with the new total; the menu is read again.
  await page.route('**/events/*/stream', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await pickLater(page);
  await setCardPrice(1900);
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('Han canviat els preus. Revisa-ho.');
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*19,00.€ en recollir-la/u);
  await shot(page, 'g-price-refused');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => o.status)).toEqual(['placed']);
});

test('unpaidLimitReached, comandes’s ceiling: one plain sentence, and paying now chosen', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await control('event', { unpaidOrderLimits: { maxOpenOrders: 20, maxTotalCents: 100 } });
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('Tens massa comandes per pagar. Paga aquesta ara.');
  await expect(methodCard(page, 'Targeta')).toBeChecked();
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*2,50/u);
  await shotBoth(page, 'g-unpaid-limit');
  expect(await orders()).toEqual([]);
});

test('a declined card, then paying later: the same order goes to the bar, its number lands, and it can be paid from its page', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 2 }] });
  await typeCard(page, CARDS.declined);
  await orderButton(page).click();
  await expect(page.getByText('La targeta no ha passat. Prova’n una altra.')).toBeVisible({ timeout: 30_000 });
  await pick(page, 'Efectiu');
  await expect(page.getByTestId('pay-trouble'), 'the card’s trouble is not this way’s').toHaveCount(0);
  await expect(page.getByTestId('card-form')).toHaveCount(0);
  await expect(orderButton(page), 'the Cistella’s words, the order left unpaid there').toHaveText(/Demanar i pagar\s*5,00.€ en rebre-la/u);
  await shotBoth(page, 'g-switch-to-handover');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  await expect(page.locator('.order-page__chip')).toHaveText(/Per pagar · 5,00/u);
  expect((await orders()).map((o) => [o.status, o.paymentChoice, o.paymentState])).toEqual([['placed', 'atHandover', 'unpaid']]);
  // …and back to paying now, on the card: its page has the same cards, «Efectiu» picked.
  await expect(methodCard(page, 'Efectiu')).toBeChecked();
  await pick(page, 'Targeta');
  await typeCard(page, CARDS.ok);
  await page.getByTestId('order-pay').getByTestId('order-button').click();
  await expect(page.locator('.order-page__chip')).toContainText('Pagada', { timeout: 30_000 });
  await expect(page.getByTestId('order-pay')).toHaveCount(0);
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
});

test('paused mid-checkout: the button says why, the cart stays, and it lights up again on «Ja pots demanar!»', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await control('event', { paused: true });
  await expect(orderButton(page)).toHaveText(/Ara no es pot demanar/u);
  await expect(notice(page)).toHaveText('La barra està plena. Torna-ho a provar d’aquí a uns minuts.');
  await shotBoth(page, 'g-paused');
  await control('event', { paused: false });
  await expect(notice(page)).toHaveText('Ja pots demanar!');
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*2,50.€ en recollir-la/u);
  await shot(page, 'g-resumed');
  // Paused while the phone wasn't listening: comandes refuses it, and the button says so.
  await page.route('**/events/*/stream', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await pickLater(page);
  await control('event', { paused: true });
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('La barra està plena. Torna-ho a provar d’aquí a uns minuts.');
  await expect(orderButton(page)).toHaveText(/Ara no es pot demanar/u);
  expect(await orders()).toEqual([]);
  await control('event', { paused: false });
});

test('offline mid-checkout: «Sense connexió» before the tap; a lost request is sent again with the same key, one order', async ({ page, context }) => {
  await openCistella(page, { lines: [{ name: 'Birra', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await context.setOffline(true);
  await expect(orderButton(page)).toHaveText(/Sense connexió/u);
  await expect(orderButton(page)).toBeDisabled();
  await shotBoth(page, 'g-offline');
  await context.setOffline(false);
  await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*2,50.€ en recollir-la/u);
  // The first POST is lost on the way back: «Reconnectant», then the same key places it once.
  const keys: string[] = [];
  let lost = false;
  await page.route('**/events/*/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    keys.push(route.request().headers()['idempotency-key'] ?? '');
    if (!lost) {
      lost = true;
      await route.fetch();
      return route.abort('internetdisconnected');
    }
    return route.fallback();
  });
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u, { timeout: 30_000 });
  expect(keys.length).toBeGreaterThanOrEqual(2);
  expect(new Set(keys).size).toBe(1);
  expect((await orders()).length).toBe(1);
});
