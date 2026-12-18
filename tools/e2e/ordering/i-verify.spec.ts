// The combined verify of ordering (agent I; D401, D403, D406; apps/player/ordering/UX.md § 2–§ 5, § 9, § 12): the
// screens of agents E, F, G and H working together as one player app, on the shared stack (stack.ts), at 390×844 and
// 360×780 with touch: the arrival (the two corners, Info's Premis | Horari), the table link and Ajustos, focus rings
// only for the keyboard, titles on one line, the whole first order from the menu to handed over (the number rolling
// in, the live order pill following), the second order's refusals, the ready moment waiting for a landing, the
// table link opened offline, and no console error or warning on any of them.
//   npm run test:e2e:ordering -- i-verify
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type BrowserContext, type ConsoleMessage, type Page } from '@playwright/test';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { Bar, type Placed } from './h-support.ts';
import { API, CLOUD, MOCK, PLAYER, REAL_STRIPE, SHOTS, comandesHint } from './stack.ts';

/** «Com pagues?»'s «Efectiu»: paying in cash when it's handed over. */
const cash = (page: Page) => page.getByTestId('pay-choices').getByRole('radio', { name: 'Efectiu' });

const PHONES = [
  { name: '390', viewport: { width: 390, height: 844 } },
  { name: '360', viewport: { width: 360, height: 780 } },
] as const;

test.describe.configure({ mode: 'serial' });

const bar = new Bar();

/**
 * Console errors and warnings, page errors and failed loads (by address) worth failing on: all of them but the
 * development page's own gaps, which no phone sees (no relay for the game feed's socket, no printed cards: the cloud
 * serves /cards/), and a browser's "Failed to load resource" line, which says nothing the address doesn't.
 */
function watch(page: Page): string[] {
  const seen: string[] = [];
  const devGap = /WebSocket|ws:\/\/|\/ws\/feed|\/cards\/(cards|card-types)\.json/u;
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    const text = message.text();
    if (devGap.test(text) || text.startsWith('Failed to load resource:')) return;
    seen.push(`${message.type()}: ${text}`);
  });
  page.on('pageerror', (error) => seen.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    if (response.status() >= 400 && !devGap.test(response.url())) seen.push(`${String(response.status())}: ${response.url()}`);
  });
  return seen;
}

/** A phone at this size, Stripe.js the stand-in (fake payments), its console watched. */
async function phoneAt(context: BrowserContext, customer: Placed['customer'] | null = null, table: string | null = null): Promise<{ page: Page; logs: string[] }> {
  const page = await context.newPage();
  const logs = watch(page);
  if (!REAL_STRIPE) await useFakeStripe(page, MOCK);
  // A phone at a table (`table`, the mock's id): every order says where the player is, pickups too (D499).
  if (table !== null) {
    await page.addInitScript((at) => {
      if (localStorage.getItem('quina.player.v1') !== null) return;
      localStorage.setItem('quina.player.v1', JSON.stringify({ v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: at, place: null }));
    }, table);
  }
  if (customer) {
    const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer, cart: [], usedAtMs: 1 } } };
    await page.addInitScript((data) => {
      if (sessionStorage.getItem('i-seeded') === null) {
        localStorage.setItem('quina.ordering.v1', data);
        sessionStorage.setItem('i-seeded', '1');
      }
    }, JSON.stringify(kept));
  }
  return { page, logs };
}

async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `i-${String(page.viewportSize()?.width ?? 0)}-${name}.png`) });
}

const corner = (page: Page) => page.getByTestId('corner-bar');
const sheetTitle = (page: Page) => page.locator('dialog[open] .sheet__title').last();
const status = (page: Page) => page.getByTestId('order-status');

/** What has the focus, and whether it draws a ring (`:focus-visible` with a visible outline or box-shadow). */
function focusRing(page: Page): Promise<{ what: string; visible: boolean; ring: boolean }> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return { what: 'none', visible: false, ring: false };
    const style = getComputedStyle(el);
    const visible = el.matches(':focus-visible');
    const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    const what = el.getAttribute('aria-label') ?? el.dataset['page'] ?? el.className.split(' ')[0] ?? el.tagName;
    return { what, visible, ring: visible && outline };
  });
}

/** How many lines the open sheet's title takes. */
const titleLines = (page: Page): Promise<number> =>
  sheetTitle(page).evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight === 'normal' ? getComputedStyle(el).fontSize : getComputedStyle(el).lineHeight)));

test.beforeEach(async () => {
  await bar.reset();
});

for (const { name, viewport } of PHONES) {
  test.describe(`at ${name}`, () => {
    test.use({ viewport });
    test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');

    test('arrival: the home with «Info» and «Barra»; Info is Horari | Premis, on Horari, and a round in Horari opens its prizes', async ({ context }) => {
      const { page, logs } = await phoneAt(context);
      await page.goto(`${PLAYER}?demo=play&${comandesHint()}`);
      await expect(corner(page)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('corner-info')).toBeVisible();
      await expect(page.getByTestId('corner-info')).toContainText('Info');
      await expect(corner(page)).toContainText('Barra');
      await page.waitForTimeout(800);
      await shot(page, '01-home');
      // The user, 4 Dec: "the info corner button should show the tabs in this order: Horari and then Premis. Horari
      // should be the default one".
      await page.getByTestId('corner-info').tap();
      await expect(page.locator('.drawer--info[open]')).toBeVisible();
      await expect(page.locator('.drawer--info [role="tab"]')).toHaveText([/Horari/u, /Premis/u]);
      await expect(page.locator('#info-tab-horari')).toHaveAttribute('aria-selected', 'true');
      await page.waitForTimeout(500);
      await shot(page, '02-info-horari');
      await page.locator('#info-tab-premis').tap();
      await expect(page.locator('#info-tab-premis')).toHaveAttribute('aria-selected', 'true');
      await page.waitForTimeout(400);
      await shot(page, '03-info-premis');
      await page.locator('#info-tab-horari').tap();
      await expect(page.locator('#info-tab-horari')).toHaveAttribute('aria-selected', 'true');
      const round = page.locator('.schedule__round-button').nth(1);
      const label = (await round.getAttribute('aria-label')) ?? '';
      await round.tap();
      await expect(page.locator('#info-tab-premis')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.drawer--info[open]')).toContainText(label.replace('Premis de la ', ''), { ignoreCase: true });
      await page.waitForTimeout(400);
      await shot(page, '04-info-round-from-horari');
      expect(logs).toEqual([]);
    });

    test('the table link /26/t/k7m2q: the bar opens on Menú and saves the table, Ajustos shows it and its picker; an unknown table', async ({ context }) => {
      const { page, logs } = await phoneAt(context);
      await page.goto(`${PLAYER}?${comandesHint()}#/26/t/k7m2q`);
      await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible({ timeout: 20_000 });
      // No table chip on the menu (5 Dec, the user): Ajustos and the Cistella say the table.
      await expect(page.getByTestId('table-chip')).toHaveCount(0);
      // Opened by a link, nobody's keyboard: no ring on ✕ (or anywhere).
      expect((await focusRing(page)).ring).toBe(false);
      await page.waitForTimeout(600);
      await shot(page, '05-table-link-menu');
      await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string }).table)).toBe('k7m2q');
      await page.locator('.drawer--bar .sheet__close').tap();
      await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
      // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
      await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
      await page.getByRole('button', { name: 'Ajustos' }).tap();
      const row = page.getByTestId('table-row');
      await expect(row).toContainText('La teva taula');
      await expect(row).toContainText('B3');
      await page.waitForTimeout(400);
      await shot(page, '06-ajustos-table');
      await row.tap();
      await expect(page.locator('.drawer--taula[open]')).toBeVisible();
      // The map: B3 (k7m2q) is the gold one; a tap on D4 picks it, saves it, and the drawer closes by itself.
      const piece = (label: string) => page.locator('.drawer--taula .map-picker__piece').filter({ has: page.getByRole('radio', { name: `Taula ${label}`, exact: true }) });
      await expect(piece('B3')).toHaveAttribute('data-picked');
      await expect(page.locator('.drawer--taula .map-picker__piece[data-picked]')).toHaveCount(1);
      await page.waitForTimeout(500);
      await shot(page, '07-table-picker');
      await piece('D4').tap();
      await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string }).table)).toBe('3hx9d');
      await expect(page.locator('.drawer--taula[open]')).toHaveCount(0);
      await expect(page.getByTestId('table-row-value')).toHaveText('D4');
      // An unknown table: the bar says so on the menu.
      // A table's QR printed for another event, say (a new page load: a hash change alone isn't a link opened).
      await page.goto('about:blank');
      await page.goto(`${PLAYER}?${comandesHint()}#/26/t/zzzzz`);
      await expect(page.getByTestId('table-unknown')).toHaveText('No trobem aquesta taula.', { timeout: 20_000 });
      await page.waitForTimeout(500);
      await shot(page, '08-table-unknown');
      expect(logs).toEqual([]);
    });

    test('focus rings: none for a link or a tap, a page’s own focus never, the keyboard’s always', async ({ context }) => {
      const { page, logs } = await phoneAt(context);
      // A link that opens the bar on the Cistella as the page loads (the review hint, as a push's link would).
      await page.goto(`${PLAYER}?demo=play&${comandesHint()}&open=bar`);
      await expect(page.locator('.drawer--bar[open]')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500);
      expect(await focusRing(page)).toMatchObject({ ring: false });
      await shot(page, '09-focus-link-open');
      // Taps: a product's page pushed, its ‹ and the page draw nothing.
      await page.locator('[data-testid="product-row"]').filter({ hasText: 'Combinat' }).getByRole('button', { name: /Tria Combinat/u }).tap();
      await expect(sheetTitle(page)).toHaveText('Combinat');
      await page.waitForTimeout(600);
      expect(await focusRing(page)).toMatchObject({ ring: false });
      await shot(page, '10-focus-tap-push');
      await page.locator('.drawer--bar .sheet__back').tap();
      await expect(sheetTitle(page)).toHaveText('Barra');
      await page.waitForTimeout(500);
      expect(await focusRing(page)).toMatchObject({ ring: false });
      await page.locator('.drawer--bar .sheet__close').tap();
      await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
      // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
      await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');

      // The keyboard: Tab to «Barra», Enter: ✕ rings; Enter on «Tria» pushes the page: its region takes the focus with no
      // ring; Esc goes back, and the focus is on «Tria» again, ringed.
      await page.keyboard.press('Shift');
      await corner(page).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.drawer--bar[open]')).toBeVisible();
      await page.waitForTimeout(500);
      expect(await focusRing(page)).toMatchObject({ visible: true, ring: true });
      await shot(page, '11-focus-keyboard-open');
      const tria = page.locator('[data-testid="product-row"]').filter({ hasText: 'Combinat' }).getByRole('button', { name: /Tria Combinat/u });
      await tria.focus();
      await page.keyboard.press('Enter');
      await expect(sheetTitle(page)).toHaveText('Combinat');
      await page.waitForTimeout(700);
      const pushed = await focusRing(page);
      expect(pushed.ring).toBe(false);
      await shot(page, '12-focus-keyboard-push');
      await page.keyboard.press('Escape');
      await expect(sheetTitle(page)).toHaveText('Barra');
      await page.waitForTimeout(700);
      expect(await focusRing(page)).toMatchObject({ what: 'Tria Combinat', ring: true });
      expect(logs).toEqual([]);
    });

    test('titles stay on one line, stepping down the type scale: «La teva comanda», a product, «Cistella»', async ({ context }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null, payNow: true });
      const { page, logs } = await phoneAt(context, placed.customer ?? null);
      await page.goto(`${PLAYER}?${comandesHint()}`);
      await corner(page).tap();
      await page.getByTestId('order-card').tap();
      await expect(sheetTitle(page)).toHaveText('La teva comanda');
      await page.waitForTimeout(600);
      expect(await titleLines(page)).toBe(1);
      // The pay area is the page's: its button whole, the next section after it.
      const pay = page.getByTestId('pay-order');
      await expect(pay.locator('.pay-area__button .button')).toBeVisible();
      const cut = await pay.evaluate((el) => {
        const area = el.querySelector('.pay-area');
        return area === null ? null : { maxHeight: getComputedStyle(area).maxHeight, overflow: getComputedStyle(area).overflowY };
      });
      expect(cut).toEqual({ maxHeight: 'none', overflow: 'visible' });
      await pay.scrollIntoViewIfNeeded();
      await shot(page, '13-order-awaiting-payment');
      await page.locator('.drawer--bar .sheet__back').tap();
      await page.locator('#bar-tab-menu').tap();
      await page.locator('[data-testid="product-row"]').filter({ hasText: 'Cartró especial' }).getByRole('button', { name: /Obre Cartró especial/u }).tap();
      await expect(sheetTitle(page)).toHaveText('Cartró especial');
      await page.waitForTimeout(600);
      expect(await titleLines(page)).toBe(1);
      await shot(page, '14-title-product');
      expect(logs).toEqual([]);
    });
  });
}


// ---- the orders, through the app ----------------------------------------------------------------------------------

const EURO = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });
const euro = (cents: number): string => EURO.format(cents / 100);
const row = (page: Page, name: string) => page.locator('[data-testid="product-row"]').filter({ has: page.getByText(name, { exact: true }) });
const cartBar = (page: Page) => page.locator('[data-testid="cart-bar"] button');
const orderButton = (page: Page) => page.getByTestId('order-button');

interface MockOrder {
  readonly id: string;
  readonly number?: number;
  readonly status: string;
  readonly paymentState: string;
  readonly paymentChoice?: string;
  readonly refunded: boolean;
  readonly lines: readonly { readonly kind: string; readonly note?: string; readonly options?: readonly { readonly name: string }[] }[];
  readonly handover: { readonly kind: string; readonly destination?: { readonly kind: string; readonly tableId?: string } };
}
const mockOrders = async (): Promise<MockOrder[]> => ((await (await fetch(`${MOCK}/_mock/orders`)).json()) as { orders: MockOrder[] }).orders;
async function control(route: string, body: unknown = {}): Promise<void> {
  const response = await fetch(`${MOCK}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`/_mock/${route}: ${String(response.status)} ${await response.text()}`);
}
async function entryId(name: string): Promise<{ id: string; variantId: string }> {
  const menu = (await (await fetch(`${API}/events/${SEED.eventId}/menu`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY } })).json()) as { entries: { id: string; name: string; variants: { id: string }[] }[] };
  const found = menu.entries.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`no ${name}`);
  return { id: found.id, variantId: found.variants[0]?.id ?? '' };
}

const RUNS = [
  { name: '390', viewport: PHONES[0].viewport, motion: 'full' },
  { name: '360', viewport: PHONES[1].viewport, motion: 'full' },
  { name: '390', viewport: PHONES[0].viewport, motion: 'reduced' },
] as const;

for (const { name, viewport, motion } of RUNS) {
  test.describe(`at ${name}, motion ${motion}`, () => {
    test.use({ viewport });
    test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');

    test('the first order: menu → a Combinat with Red Bull and a note → the cart bar → the Cistella → paid now; the number rolls in; ready, on its way, handed over; «Afegeix el cartró»', async ({ context }) => {
      const { page, logs } = await phoneAt(context);
      if (motion === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
      const tag = motion === 'reduced' ? 'rm-' : '';
      // The real menu takes no note; the bar's manager allows one on the Combinat, to try it.
      await control(`entries/${(await entryId('Combinat')).id}`, { allowNotes: true });
      await page.goto(`${PLAYER}?${comandesHint()}#/26/t/k7m2q`);
      await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible({ timeout: 20_000 });
      // Stripe.js comes only with the cart's first item (UX.md § 7.3), never on the home or an empty menu.
      let stripeLoads = 0;
      page.on('request', (request) => {
        if (request.url().startsWith('https://js.stripe.com/')) stripeLoads += 1;
      });
      await page.waitForTimeout(500);
      expect(stripeLoads).toBe(0);
      await row(page, 'Cartró normal').getByRole('button', { name: 'Afegir Cartró normal' }).tap();
      await expect(cartBar(page)).toHaveAttribute('aria-label', `Cistella: 1 coses, ${euro(1500)}. Obre-la`);
      await expect.poll(() => stripeLoads).toBe(1);
      await row(page, 'Combinat').getByRole('button', { name: /Tria Combinat/u }).tap();
      const product = page.getByTestId('product');
      await expect(sheetTitle(page)).toHaveText('Combinat');
      await product.getByRole('radio', { name: 'Ginebra' }).tap();
      await product.getByRole('radio', { name: /Red Bull/u }).tap();
      await product.getByLabel('Nota per a la barra').fill('Poc gel');
      const add = page.getByTestId('product-add');
      await expect(add).toHaveAccessibleName(`Afegeix · ${euro(600)}`);
      await page.waitForTimeout(motion === 'reduced' ? 300 : 1200);
      await shot(page, `${tag}20-product-combinat`);
      await add.tap();
      await expect(sheetTitle(page)).toHaveText('Barra');
      await expect(cartBar(page)).toHaveAttribute('aria-label', `Cistella: 2 coses, ${euro(2100)}. Obre-la`);
      await page.waitForTimeout(700);
      await shot(page, `${tag}21-cart-bar`);
      await cartBar(page).tap();
      await expect(sheetTitle(page)).toHaveText('Cistella');
      await expect(page.getByTestId('cart-screen')).toContainText('A la taula B3');
      // A first order: «Com pagues?» starts with nothing picked (D632); «Targeta» brings the card form.
      await expect(orderButton(page)).toContainText('Tria com pagues');
      await page.getByTestId('pay-choices').locator('[data-option="card"]').tap();
      await page.getByTestId('card-form').locator('input[name="number"]').fill('4242424242424242');
      await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*21,00/u);
      await page.waitForTimeout(400);
      await shot(page, `${tag}22-cistella-pay-now`);
      await orderButton(page).tap();
      // `order-sent`: the Order page takes the Cistella's place; «Pagada ✓», the number on its way, then rolling in.
      await expect(sheetTitle(page)).toHaveText(/^(Comanda \d+|La teva comanda)$/u, { timeout: 20_000 });
      await shot(page, `${tag}23-order-sent`);
      await expect(sheetTitle(page)).toHaveText(/^Comanda \d+$/u);
      const [placed] = await mockOrders();
      if (placed?.number === undefined) throw new Error('no order placed');
      expect([placed.status, placed.paymentState, placed.paymentChoice, placed.handover.destination?.tableId]).toEqual(['placed', 'paid', 'payNow', 'k7m2q']);
      expect(placed.lines.some((line) => line.note === 'Poc gel' && line.options?.some((option) => option.name === 'Red Bull') === true)).toBe(true);
      const n = String(placed.number);
      await expect(page.locator('.order-page__number')).toContainText(n);
      await expect(page.locator('.order-page__chip')).toHaveText('Pagada');
      await expect(status(page)).toHaveText('La barra ja la prepara.');
      await expect(corner(page)).toHaveAttribute('aria-label', 'Barra');
      await page.waitForTimeout(motion === 'reduced' ? 300 : 1500);
      await shot(page, `${tag}24-order-placed`);

      await bar.step(placed.id, 'ready');
      await expect(status(page)).toHaveText('Llesta! Te la portaran.');
      await expect(corner(page)).toHaveAttribute('aria-label', 'Barra');
      await page.waitForTimeout(600);
      await shot(page, `${tag}25-order-ready`);
      await page.locator('.drawer--bar .sheet__close').tap();
      await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
      // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
      await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
      await bar.step(placed.id, 'taken');
      const pill = page.getByTestId('order-pill');
      await expect(pill).toHaveAttribute('data-moment', 'onItsWay');
      await expect(pill).toContainText('De camí');
      await expect(pill).toContainText('Arriba a la taula B3');
      await expect(corner(page)).toHaveAttribute('aria-label', 'Barra');
      await page.waitForTimeout(900);
      await shot(page, `${tag}26-home-on-its-way`);
      await pill.tap();
      await expect(status(page)).toHaveText('De camí: arriba a la taula B3.');
      await bar.step(placed.id, 'handed-over');
      await expect(status(page)).toHaveText('Lliurada.');
      await expect(corner(page)).toHaveAttribute('aria-label', 'Barra');
      const addCard = page.getByTestId('add-card');
      await expect(addCard).toBeVisible();
      await addCard.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await shot(page, `${tag}27-handed-over-add-card`);
      await addCard.tap();
      await expect(page.locator('.drawer--pad[open]')).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, `${tag}28-add-card-pad`);
      expect(logs).toEqual([]);
    });
  });
}

for (const { name, viewport } of PHONES) {
  test.describe(`at ${name}: the second order`, () => {
    test.use({ viewport });
    test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');

    test('«Repeteix», paid at handover, as many times as they want; a card under 0,50 €; a price changing with the Cistella open; paused, resumed, closed', async ({ context }) => {
      const water = await bar.entry('Aigua');
      const first = await bar.place([{ entry: water, quantity: 2 }], { token: null });
      for (const step of ['pay', 'ready', 'handed-over']) await bar.step(first.order.id, step);
      const { page, logs } = await phoneAt(context, first.customer ?? null, 'k7m2q');
      await page.goto(`${PLAYER}?${comandesHint()}`);
      await corner(page).tap();
      await page.locator('#bar-tab-orders').tap();
      await page.getByTestId('past-order').first().getByRole('button', { name: 'Repeteix' }).tap();
      await expect(sheetTitle(page)).toHaveText('Cistella');
      await cash(page).tap();
      await page.getByText('A la barra', { exact: true }).tap();
      await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*3,00.€ en recollir-la/u);
      await shot(page, '30-repeat-pay-later');
      await orderButton(page).tap();
      await expect(sheetTitle(page)).toHaveText(/^Comanda \d+$/u);
      await expect(page.locator('.order-page__chip')).toHaveText('Per pagar · 3,00 €');
      await page.waitForTimeout(600);
      await shot(page, '31-placed-unpaid');

      // One order already to pay at the bar: the next can wait for its payment too.
      await page.locator('.drawer--bar .sheet__back').tap();
      await page.locator('#bar-tab-menu').tap();
      await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).tap();
      await cartBar(page).tap();
      // The way last used is picked again (D500; the user, 18 Dec).
      await expect(cash(page)).toBeChecked();
      await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*1,50.€ en recollir-la/u);
      await page.waitForTimeout(900);
      await shot(page, '32-second-unpaid');

      // A card patched to 0,40 €: under Stripe's minimum, «Targeta» can't, paying later can.
      const special = await entryId('Cartró especial');
      await control(`entries/${special.id}`, { prices: { variants: [{ variantId: special.variantId, priceCents: 40 }] } });
      await page.locator('.drawer--bar .sheet__back').tap();
      await row(page, 'Aigua').getByRole('button', { name: 'Treure Aigua' }).tap();
      await row(page, 'Cartró especial').getByRole('button', { name: 'Afegir Cartró especial' }).tap();
      await cartBar(page).tap();
      await expect(page.getByTestId('cart-screen')).toContainText('Amb el mòbil, mínim 0,50 €. Tria efectiu o datàfon.');
      await cash(page).scrollIntoViewIfNeeded();
      await expect(cash(page)).toBeChecked();
      await expect(orderButton(page)).toHaveText(/Demanar i pagar\s*0,40.€ en recollir-la/u);
      await page.waitForTimeout(900);
      await shot(page, '33-amount-too-low');

      // The price changes while the Cistella is open: the line and the total follow, with the notice.
      await control(`entries/${special.id}`, { prices: { variants: [{ variantId: special.variantId, priceCents: 500 }] } });
      await expect(page.getByTestId('cart-notice')).toBeVisible();
      await expect(orderButton(page)).toHaveText(/5,00/u);
      await page.waitForTimeout(900);
      await shot(page, '34-price-changed');

      // Paused, resumed, closed.
      await control('event', { paused: true });
      await expect(orderButton(page)).toHaveText(/Ara no es pot demanar/u);
      await page.waitForTimeout(900);
      await shot(page, '35-paused');
      await control('event', { paused: false });
      await expect(page.getByTestId('cart-notice')).toHaveText('Ja pots demanar!');
      await control('event', { open: false });
      await expect(page.getByTestId('cart-notice')).toContainText('tancat');
      await page.waitForTimeout(400);
      await shot(page, '36-closed');
      expect(logs).toEqual([]);
    });
  });
}

test('the ready moment waits for a landing’s quiet window (the live demo lands a song every 10 s)', async ({ context }) => {
  test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');
  // A demo keeps its customer in memory: the order is placed from this phone, at the bar, paid there.
  const { page, logs } = await phoneAt(context);
  await page.goto(`${PLAYER}?demo=live&${comandesHint()}`);
  await corner(page).tap();
  await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).tap();
  await cartBar(page).tap();
  await cash(page).tap();
  await page.getByText('A la barra', { exact: true }).tap();
  // A demo keeps its own data, so where the player is is picked here: B3 on the map (D499: a pickup says it too).
  await page.getByTestId('destination-line').tap();
  await page.locator('.drawer--taula[open] .map-picker__piece').filter({ has: page.getByRole('radio', { name: /^Taula B3$/u }) }).tap();
  await expect(page.locator('.drawer--taula[open]')).toHaveCount(0);
  await orderButton(page).tap();
  await expect(sheetTitle(page)).toHaveText(/^Comanda \d+$/u);
  await page.locator('.drawer--bar .sheet__close').tap();
  await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
  // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
  const [placed] = await mockOrders();
  if (placed === undefined) throw new Error('no order');
  // A landing: the latest song changes. The next one is 10 s later (a 6 s spin after 4 s): make the order ready 0.8 s
  // before it, inside its window (1.5 s either side), and see when the pill's alert opens.
  const now = page.getByTestId('now');
  const before = await now.getAttribute('data-song-id');
  await expect.poll(() => now.getAttribute('data-song-id'), { timeout: 20_000, intervals: [50] }).not.toBe(before);
  const landedAt = Date.now();
  await page.waitForTimeout(10_000 - 800 - (Date.now() - landedAt));
  const readyAt = Date.now();
  await bar.step(placed.id, 'ready');
  const pill = page.getByTestId('order-pill');
  await expect(pill).toHaveAttribute('data-expanded', 'true', { timeout: 10_000 });
  const shownAfterMs = Date.now() - readyAt;
  // Never inside the window: it waited at least until 1.5 s after the landing (0.8 + 1.5 s from the ready).
  expect(shownAfterMs).toBeGreaterThanOrEqual(2000);
  expect(shownAfterMs).toBeLessThan(4800);
  await page.waitForTimeout(500);
  await shot(page, '40-ready-after-landing');
  console.log(`ready ${String(readyAt - landedAt)} ms after a landing; the pill's alert opened ${String(shownAfterMs)} ms later`);
  expect(logs).toEqual([]);
});

test('the table link opened offline: the cloud’s player from the service worker’s cache, the table saved', async ({ context }) => {
  test.skip(REAL_STRIPE, 'fake payments (the sandbox run is the last test)');
  const { page, logs } = await phoneAt(context);
  await page.goto(`${CLOUD}/26/`);
  await expect(page.getByTestId('corner-bar')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // A second load is the worker's (network first): the page is kept for offline.
  await page.reload();
  await expect(page.getByTestId('corner-bar')).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  const opened = await page.goto(`${CLOUD}/26/t/k7m2q`);
  expect(opened?.fromServiceWorker()).toBe(true);
  await expect(page.getByTestId('corner-info')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string }).table)).toBe('k7m2q');
  await page.waitForTimeout(800);
  await shot(page, '41-table-link-offline');
  await context.setOffline(false);
  expect(logs.filter((line) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError|net::/u.test(line))).toEqual([]);
});

test('Stripe’s own fields, in the sandbox: the card form in Nunito, 4242 pays, and a cancel refunds it', async ({ context }) => {
  test.skip(!REAL_STRIPE, 'the sandbox only: ORDERING_E2E_STRIPE=real');
  const { page, logs } = await phoneAt(context, null, 'k7m2q');
  page.on('console', (message) => {
    if (/font|stripe/iu.test(message.text())) console.log(`console ${message.type()}: ${message.text()}`);
  });
  // The cloud's player: its fonts are served to Stripe's iframes with CORS (apps/cloud/static/_headers).
  await page.goto(`${CLOUD}/26/`);
  await corner(page).tap();
  await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).tap();
  await cartBar(page).tap();
  await page.getByText('A la barra', { exact: true }).tap();
  await page.getByText('Ara', { exact: true }).tap();
  const frame = page.getByTestId('card-form').frameLocator('iframe').first();
  const number = frame.locator('input[name="number"]');
  await number.waitFor({ timeout: 30_000 });
  const font = await number.evaluate((el) => ({ family: getComputedStyle(el).fontFamily, nunito: Array.from(document.fonts as unknown as Iterable<FontFace>).filter((face) => face.family.includes('Nunito')).map((face) => `${face.weight}:${face.status}`) }));
  console.log(`Stripe's card number field: ${font.family}; Nunito faces ${font.nunito.join(', ') || 'none'}`);
  expect(font.family).toMatch(/Nunito/u);
  // Stripe takes font files from https: (or data:) only, so a plain-http development host shows the fallback face;
  // the deployed player is https. The Payment Element offers the card only (comandes's payment method configuration).
  if (CLOUD.startsWith('https:')) expect(font.nunito).toContain('700:loaded');
  await expect(page.getByTestId('card-form').frameLocator('iframe').first().getByRole('tab')).toHaveCount(0);
  await number.fill('4242424242424242');
  await frame.locator('input[name="expiry"]').fill('12 / 34');
  await frame.locator('input[name="cvc"]').fill('123');
  await page.waitForTimeout(500);
  await shot(page, '50-stripe-card-form-nunito');
  await orderButton(page).tap();
  await expect(sheetTitle(page)).toHaveText(/^Comanda \d+$/u, { timeout: 40_000 });
  await expect.poll(async () => (await mockOrders()).map((o) => [o.status, o.paymentState]), { timeout: 30_000 }).toEqual([['placed', 'paid']]);
  await page.waitForTimeout(800);
  await shot(page, '51-stripe-paid');
  await page.getByTestId('cancel-order').tap();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, cancel·la-la' }).tap();
  await expect(status(page)).toHaveText('Cancel·lada. L’has cancel·lada tu.');
  await expect.poll(async () => (await mockOrders()).map((o) => [o.status, o.refunded]), { timeout: 40_000 }).toEqual([['cancelled', true]]);
  await expect(page.locator('.order-page__chip')).toHaveText('Retornada', { timeout: 20_000 });
  await shot(page, '52-stripe-refunded');
  // Stripe.js says its own things on a plain-http development page; nothing else may.
  expect(logs.filter((line) => !/\[Stripe\.js\]|Stripe\.js integration over HTTP|stripe\.com|Origin trial controlled feature/u.test(line))).toEqual([]);
});
