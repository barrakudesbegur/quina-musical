// The Cistella and paying (agent G; apps/player/ordering/UX.md § 3.1–§ 3.6, § 3.9, § 4.5, § 7), headless against
// tools/comandes-mock, on phone viewports. Runnable alone: `npx playwright test tools/e2e/ordering/g-checkout.spec.ts`.
// It starts the mock (fake payments) and a Vite dev server of the pages itself, on G_MOCK_PORT (8794) and G_PAGE_PORT
// (8795), and serves a stand-in for Stripe.js (g-fake-stripe.ts) that pays, declines and passes 3-D Secure as Stripe's
// test cards do. With G_STRIPE=real and G_STRIPE_KEY_FILE (a file with the sandbox's pk_test_…) the mock runs in
// `--stripe` mode through the logged-in Stripe CLI and the cards are typed into Stripe's own iframes (test mode only).
// Screenshots go to G_SHOTS (default: the folder beside the repo, g-shots/).
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { useFakeStripe } from './g-fake-stripe.ts';

const REPO = path.resolve(import.meta.dirname, '../../..');
const MOCK_PORT = Number(process.env['G_MOCK_PORT'] ?? 8794);
const PAGE_PORT = Number(process.env['G_PAGE_PORT'] ?? 8795);
const MOCK = `http://localhost:${String(MOCK_PORT)}`;
const REAL = process.env['G_STRIPE'] === 'real';
const SHOTS = process.env['G_SHOTS'] ?? path.join(REPO, '..', 'g-shots');
const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;

const CARDS = { ok: '4242424242424242', declined: '4000000000000002', threeDs: '4000002760003184' } as const;

test.describe.configure({ mode: 'serial' });
test.use({
  channel: 'chrome',
  headless: true,
  viewport: SIZES[0],
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  launchOptions: { args: ['--disable-audio-output'] },
});
test.setTimeout(90_000);

let mock: ChildProcess | null = null;
let vite: ViteDevServer | null = null;

async function until(url: string): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${url} never answered`);
}

test.beforeAll(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const stripe = REAL ? ['--stripe', '--stripe-publishable-key-file', process.env['G_STRIPE_KEY_FILE'] ?? ''] : [];
  mock = spawn(process.execPath, ['tools/comandes-mock/main.ts', '--port', String(MOCK_PORT), ...stripe], { cwd: REPO, stdio: 'ignore' });
  await until(`${MOCK}/_mock`);
  vite = await createServer({
    configFile: path.join(REPO, 'apps/show/vite.config.ts'),
    logLevel: 'warn',
    server: { port: PAGE_PORT, strictPort: true, host: 'localhost', fs: { strict: false } },
  });
  await vite.listen();
});

test.afterAll(async () => {
  await vite?.close();
  mock?.kill();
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
  readonly handover?: 'table' | 'pickup' | 'place';
  readonly name?: string;
  readonly wallet?: 'applePay' | 'googlePay' | null;
}

/** A phone with this cart, the table 🌵 and its last choices, on the Cistella (`&open=bar&tab=cistella`). */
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
  const ordering = {
    v: 1,
    checkout: { handover: seed.handover ?? 'table', place: '', name: seed.name ?? '', payment: seed.payment ?? 'payNow' },
    events: { [mockInfo.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } },
  };
  const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: 'k7m2q' };
  await page.addInitScript(
    ({ ordering, player, wallet }) => {
      Object.assign(window, { __fakeStripe: { wallet, walletCard: '4242424242424242', threeDs: 'pass', connection: 'ok', confirms: [], walletFailures: 0, groups: [] } });
      if (sessionStorage.getItem('g-seeded') !== null) return;
      localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
      localStorage.setItem('quina.player.v1', JSON.stringify(player));
      sessionStorage.setItem('g-seeded', '1');
    },
    { ordering, player, wallet: seed.wallet ?? null },
  );
  if (!REAL) await useFakeStripe(page, MOCK);
  await page.goto(`http://localhost:${String(PAGE_PORT)}/player/?comandes=${MOCK}/v1&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible();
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

/** Stripe's 3-D Secure test page: complete or fail it (real mode only; the stand-in decides by itself). */
async function answerThreeDs(page: Page, complete: boolean): Promise<void> {
  if (!REAL) return;
  const id = complete ? '#test-source-authorize-3ds' : '#test-source-fail-3ds';
  await expect.poll(async () => {
    for (const frame of page.frames()) if ((await frame.locator(id).count()) > 0) return true;
    return false;
  }).toBe(true);
  for (const frame of page.frames()) {
    const button = frame.locator(id);
    if ((await button.count()) > 0) {
      await button.click();
      return;
    }
  }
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

const fakeStripe = (page: Page) => page.evaluate(() => Reflect.get(window, '__fakeStripe') as { confirms: { captureMethod: string; amount: number; returnUrl: string }[]; walletFailures: number; lastSheet?: unknown });

// ---- the four card cases -----------------------------------------------------------------------------------------
test('4242: the order placed paying now, paid, and the Order page takes the Cistella’s place', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 2 }], name: 'Laia' });
  await shotBoth(page, 'g-cistella');
  await typeCard(page, CARDS.ok);
  await expect(orderButton(page)).toHaveText(/Demana i paga 5,00/u);
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+|La teva comanda/u, { timeout: 30_000 });
  await shot(page, 'g-paid-order-page');
  await expect.poll(async () => (await orders()).map((o) => [o.status, o.paymentState, o.paymentChoice, o.customerName])).toEqual([['placed', 'paid', 'payNow', 'Laia']]);
  if (!REAL) {
    const fake = await fakeStripe(page);
    expect(fake.confirms).toHaveLength(1);
    expect(fake.confirms[0]?.captureMethod).toBe('automatic_async');
    expect(fake.confirms[0]?.amount).toBe(500);
    expect(fake.confirms[0]?.returnUrl).toMatch(/[?&]order=ord_/u);
  }
});

test('a declined card: the order waits, «Torna-ho a provar» pays that same order with another card', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 2 }] });
  await typeCard(page, CARDS.declined);
  await orderButton(page).click();
  await expect(page.getByText('La targeta no ha passat. Prova’n una altra.')).toBeVisible({ timeout: 30_000 });
  await expect(orderButton(page)).toHaveText(/Torna-ho a provar/u);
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
  await expect(orderButton(page)).toHaveText(/Demana i paga 2,00/u);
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
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }] });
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
test('a wallet (Apple Pay here): its button is the action, the sheet gets the lines, and it pays', async ({ page }) => {
  test.skip(REAL, 'no wallet in headless Chrome');
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 2 }, { name: 'Patates xips', quantity: 1 }], wallet: 'applePay' });
  await expect(page.getByText('Apple Pay o targeta')).toBeVisible();
  await expect(page.getByText('Paga amb targeta')).toBeVisible();
  await expect(orderButton(page)).toHaveCount(0);
  await shotBoth(page, 'g-wallet');
  await page.locator('[data-fake-wallet]').click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  const fake = await fakeStripe(page);
  expect(fake.lastSheet).toEqual({ lineItems: [{ name: '2 × Cervesa', amount: 500 }, { name: 'Patates xips', amount: 150 }] });
  expect((await orders()).map((o) => [o.status, o.paymentState])).toEqual([['placed', 'paid']]);
});

test('no wallet here: the card form is the way («Amb targeta»), and «Paga amb targeta» opens it next to a wallet', async ({ page }) => {
  test.skip(REAL, 'the stand-in decides the wallets');
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }], wallet: 'googlePay' });
  await expect(page.getByTestId('card-form')).toHaveCount(0);
  await page.getByText('Paga amb targeta').click();
  await expect(page.getByTestId('card-form')).toBeVisible();
  await expect(orderButton(page)).toHaveText(/Demana i paga 2,50/u);
});

test('paying at handover: «Demana · 5,00 €», placed with its number, no payment', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 2 }], payment: 'atHandover', handover: 'pickup' });
  await expect(orderButton(page)).toContainText('Pagues en rebre-ho');
  await shotBoth(page, 'g-later');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => [o.status, o.paymentChoice, o.paymentState])).toEqual([['placed', 'atHandover', 'unpaid']]);
});

test('«En un altre lloc» needs a place: «Digues on ets» until it’s typed', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }], payment: 'atHandover', handover: 'place' });
  await expect(orderButton(page)).toHaveText(/Digues on ets/u);
  await expect(orderButton(page)).toBeDisabled();
  await page.getByLabel('On ets?').fill('Al costat de l’escenari');
  await expect(orderButton(page)).toHaveText(/Demana · 2,50/u);
});

// ---- refusals ----------------------------------------------------------------------------------------------------
test('priceChanged: the price changes while the Cistella is open (the phone hears it, or comandes refuses), and the next tap orders at the new price', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cartró normal', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  // Heard live: the line shows the old price struck, the notice, the new total.
  await setCardPrice(1700);
  await expect(notice(page)).toHaveText('El preu del cartró ha canviat.');
  await expect(page.locator('.cart-line__was')).toHaveText(/15,00/u);
  await expect(orderButton(page)).toHaveText(/Demana · 17,00/u);
  await shotBoth(page, 'g-price-changed');
  // Not heard (the stream is down): comandes refuses with the new total; the menu is read again.
  await page.route('**/events/*/stream', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await setCardPrice(1900);
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('Han canviat els preus. Revisa-ho.');
  await expect(orderButton(page)).toHaveText(/Demana · 19,00/u);
  await shot(page, 'g-price-refused');
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  expect((await orders()).map((o) => o.status)).toEqual(['placed']);
});

test('unpaidLimitReached: «En rebre-ho» disabled with its reason, «Ara» chosen', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await orderButton(page).click();
  await expect(sheetTitle(page)).toHaveText(/Comanda \d+/u);
  // The phone knows its unpaid order: prevention before the tap.
  await page.goto(`http://localhost:${String(PAGE_PORT)}/player/?comandes=${MOCK}/v1&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await expect(page.getByText('La cistella és buida')).toBeVisible();
  await shot(page, 'g-empty');
  const mockInfo = await info();
  const beer = (await entries()).find((entry) => entry.name === 'Cervesa');
  await page.evaluate(
    ({ eventId, entryId, variantId }) => {
      const kept = JSON.parse(localStorage.getItem('quina.ordering.v1') ?? '{}') as { events: Record<string, { cart: unknown[] }> };
      const event = kept.events[eventId];
      if (event !== undefined) event.cart = [{ id: 'again', menuEntryId: entryId, variantId, optionIds: [], quantity: 1, note: null, seenUnitCents: 250 }];
      localStorage.setItem('quina.ordering.v1', JSON.stringify(kept));
    },
    { eventId: mockInfo.eventId, entryId: beer?.id ?? '', variantId: beer?.variants[0]?.id ?? '' },
  );
  // Not known (the orders aren't read): comandes refuses, and the Cistella turns to «Ara».
  await page.route('**/customers/me/stream', (route) => route.abort());
  await page.route('**/events/*/orders?*', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await page.getByText('En rebre-ho', { exact: true }).click();
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('Ja tens una comanda per pagar. Paga aquesta ara.');
  await expect(page.getByText('Ja en tens una per pagar')).toBeVisible();
  await expect(orderButton(page)).toHaveText(/Demana i paga 2,50/u);
  await shotBoth(page, 'g-unpaid-limit');
});

test('paused mid-checkout: the button says why, the cart stays, and it lights up again on «Ja pots demanar!»', async ({ page }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await control('event', { paused: true });
  await expect(orderButton(page)).toHaveText(/Ara no es pot demanar/u);
  await expect(notice(page)).toHaveText('La barra està plena. Torna-ho a provar d’aquí a uns minuts.');
  await shotBoth(page, 'g-paused');
  await control('event', { paused: false });
  await expect(notice(page)).toHaveText('Ja pots demanar!');
  await expect(orderButton(page)).toHaveText(/Demana · 2,50/u);
  await shot(page, 'g-resumed');
  // Paused while the phone wasn't listening: comandes refuses it, and the button says so.
  await page.route('**/events/*/stream', (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId('cart-screen')).toBeVisible();
  await control('event', { paused: true });
  await orderButton(page).click();
  await expect(notice(page)).toHaveText('La barra està plena. Torna-ho a provar d’aquí a uns minuts.');
  await expect(orderButton(page)).toHaveText(/Ara no es pot demanar/u);
  expect(await orders()).toEqual([]);
  await control('event', { paused: false });
});

test('offline mid-checkout: «Sense connexió» before the tap; a lost request is sent again with the same key, one order', async ({ page, context }) => {
  await openCistella(page, { lines: [{ name: 'Cervesa', quantity: 1 }], payment: 'atHandover', handover: 'pickup' });
  await context.setOffline(true);
  await expect(orderButton(page)).toHaveText(/Sense connexió/u);
  await expect(orderButton(page)).toBeDisabled();
  await shotBoth(page, 'g-offline');
  await context.setOffline(false);
  await expect(orderButton(page)).toHaveText(/Demana · 2,50/u);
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
