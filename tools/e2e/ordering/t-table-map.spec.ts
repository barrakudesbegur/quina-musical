// The table map (D406; apps/player/ordering/UX.md § 4.9, § 4.5 Q12's (a)), on the shared stack (stack.ts) with the
// mock's venue map (tools/comandes-mock: 25 tables A1–E5, columns A–E left to right, rows 1–5 from the top; B3 is
// k7m2q, D4 3hx9d): Ajustos's «La teva taula» (a tap on the map picks, saves and closes; the arrows only move the focus,
// ↓ from the bottom row into «Un altre lloc», Enter or Space pick), «Un altre lloc» (the gold goes at once, saved 300 ms
// after the last key or when the field is left, Enter closes, a long place cut in the row), «Treu la taula» (nothing
// moves); the Cistella's «Te la portem» and its destination line («Digues on ets» ringing the line red, the map as «On
// t'ho portem?», a table or a typed place saved and ordered there, «A la barra» a pickup with the line under it, D499); and the venue map changing
// live (`venue_map.updated`: an open picker redraws in place, a saved table removed becomes none). The picker's own
// tests at 390×844 and 360×780; the Cistella's at 390×844. No console error or warning on any of them.
//   npm run test:e2e:ordering -- t-table-map
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { PHONES } from './h-support.ts';
import { API, MOCK, PLAYER, REAL_STRIPE, SHOTS, comandesHint } from './stack.ts';

test.describe.configure({ mode: 'serial' });
test.skip(REAL_STRIPE, 'fake payments: the map needs no Stripe');

// ---- the mock ----------------------------------------------------------------------------------------------------
interface MockOrder {
  readonly id: string;
  readonly status: string;
  readonly paymentChoice?: string;
  readonly handover: unknown;
}

async function control(route: string, body: unknown = {}): Promise<void> {
  const response = await fetch(`${MOCK}/_mock/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`/_mock/${route}: ${String(response.status)} ${await response.text()}`);
}

/** A manager's change of the venue map: its version goes up, and the public stream sends `venue_map.updated`. */
const changeMap = (change: { remove?: readonly string[]; rename?: Readonly<Record<string, string>> }): Promise<void> => control('venue-map', change);

const mockOrders = async (): Promise<MockOrder[]> => ((await (await fetch(`${MOCK}/_mock/orders`)).json()) as { orders: MockOrder[] }).orders;

async function beer(): Promise<{ id: string; variantId: string; priceCents: number }> {
  const menu = (await (await fetch(`${API}/events/${SEED.eventId}/menu`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY } })).json()) as {
    entries: { id: string; name: string; variants: { id: string; priceCents: number }[] }[];
  };
  const found = menu.entries.find((entry) => entry.name === 'Birra');
  const variant = found?.variants[0];
  if (found === undefined || variant === undefined) throw new Error('no Birra on the mock’s menu');
  return { id: found.id, variantId: variant.id, priceCents: variant.priceCents };
}

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(async () => {
  await control('reset');
});

// ---- the phone ---------------------------------------------------------------------------------------------------
/** Where the player is, as the player's data keeps it (`quina.player.v1`): a table id, a typed place, or neither. */
interface Spot {
  readonly table?: string | null;
  readonly place?: string | null;
}

/**
 * Console errors and warnings, page errors and failed loads worth failing on (as i-verify's): all of them but the
 * development page's own gaps (no relay for the game feed's socket, no printed cards).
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

/** The phone's data before the app starts (once: a reload keeps what the app saved since); Stripe.js the stand-in. */
async function seed(page: Page, spot: Spot, ordering: unknown = null): Promise<void> {
  const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: spot.table ?? null, place: spot.place ?? null };
  await page.addInitScript(
    ({ player, ordering }) => {
      if (sessionStorage.getItem('t-seeded') !== null) return;
      localStorage.setItem('quina.player.v1', JSON.stringify(player));
      if (ordering !== null) localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
      sessionStorage.setItem('t-seeded', '1');
    },
    { player, ordering },
  );
  await useFakeStripe(page, MOCK);
}

/** What the phone keeps now: its table and its place (never both). */
const kept = (page: Page): Promise<{ table: string | null; place: string | null }> =>
  page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string | null; place?: string | null };
    return { table: data.table ?? null, place: data.place ?? null };
  });

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `t-${String(page.viewportSize()?.width ?? 0)}-${name}.png`) });
}

const drawer = (page: Page) => page.locator('.drawer--taula[open]');
const drawerTitle = (page: Page) => page.locator('.drawer--taula .sheet__title');
const picker = (page: Page) => page.getByTestId('table-picker');
/** A table's radio, by its label on the map («Taula B3»). */
const radio = (page: Page, label: string) => page.getByRole('radio', { name: `Taula ${label}`, exact: true });
/** The table's piece on the map: the target a finger taps (its radio lies invisible over it). */
const piece = (page: Page, label: string) => page.locator('.map-picker__piece').filter({ has: radio(page, label) });
/** The gold pieces (none, or the one picked). */
const gold = (page: Page) => page.locator('.map-picker__piece[data-picked]');
const field = (page: Page) => page.getByTestId('table-place');
const check = (page: Page) => picker(page).locator('.text-field__check');
const clearLink = (page: Page) => page.getByTestId('table-clear');
const rowValue = (page: Page) => page.getByTestId('table-row-value');

/** Ajustos, from the home's corner: its «La teva taula» row (ordering is on through the mock's hint). */
async function openAjustos(page: Page): Promise<void> {
  await page.goto(`${PLAYER}?${comandesHint()}`);
  const settings = page.getByRole('button', { name: 'Ajustos' });
  await expect(settings).toBeVisible({ timeout: 20_000 });
  await settings.tap();
  await expect(page.getByTestId('table-row')).toBeVisible();
  await expect(page.getByTestId('table-row')).toContainText('La teva taula');
  await page.waitForTimeout(500);
}

/** The table map from Ajustos's row, its tables drawn and the drawer settled. */
async function openPicker(page: Page): Promise<void> {
  await page.getByTestId('table-row').tap();
  await expect(drawer(page)).toBeVisible();
  await expect(picker(page).getByRole('radio')).toHaveCount(25);
  await page.waitForTimeout(600);
}

/** The picker goes back to Ajustos (its ‹: ✕ on a stacked drawer closes Ajustos too). */
async function back(page: Page): Promise<void> {
  await page.locator('.drawer--taula .sheet__back').tap();
  await expect(drawer(page)).toHaveCount(0);
}

const LONG = 'Al costat de l’escenari, vora la porta';

// ---- Ajustos's picker, at both phone sizes -----------------------------------------------------------------------
for (const { name, viewport } of PHONES) {
  test.describe(`at ${name}`, () => {
    test.use({ viewport });

    test('a tap on the map: nothing gold at first; B3 picked turns gold, is saved, the drawer closes by itself, the row reads B3; again, B3 is the gold one', async ({ page }) => {
      const logs = watch(page);
      await seed(page, {});
      await openAjustos(page);
      await expect(rowValue(page)).toHaveText('Cap');
      await shot(page, '01-ajustos-none');
      await openPicker(page);
      await expect(drawerTitle(page)).toHaveText('La teva taula');
      await expect(picker(page)).toHaveAttribute('data-context', 'settings');
      await expect(picker(page).getByRole('radiogroup', { name: 'La teva taula' })).toBeVisible();
      await expect(gold(page)).toHaveCount(0);
      await expect(radio(page, 'B3')).not.toBeChecked();
      // «Treu la taula» is laid out but hidden: nothing to clear.
      await expect(clearLink(page)).toHaveCount(1);
      await expect(clearLink(page)).toBeHidden();
      await expect(clearLink(page)).not.toHaveAttribute('data-shown');
      await expect(field(page)).toHaveValue('');
      await shot(page, '02-picker-none');

      await piece(page, 'B3').tap();
      await expect(piece(page, 'B3')).toHaveAttribute('data-picked');
      await shot(page, '03-picked-b3');
      await expect(drawer(page)).toHaveCount(0);
      expect(await kept(page)).toEqual({ table: 'k7m2q', place: null });
      await expect(rowValue(page)).toHaveText('B3');
      await page.waitForTimeout(400);
      await shot(page, '04-ajustos-b3');

      await openPicker(page);
      await expect(piece(page, 'B3')).toHaveAttribute('data-picked');
      await expect(radio(page, 'B3')).toBeChecked();
      await expect(gold(page)).toHaveCount(1);
      await expect(clearLink(page)).toBeVisible();
      await shot(page, '05-picker-b3');
      expect(logs).toEqual([]);
    });

    test('the keyboard on the map: the arrows move the focus and never pick; ↓ from the bottom row goes into «Un altre lloc»; Enter and Space pick', async ({ page }) => {
      const logs = watch(page);
      await seed(page, { table: 'k7m2q' });
      await openAjustos(page);
      await expect(rowValue(page)).toHaveText('B3');
      await openPicker(page);
      await radio(page, 'A1').focus();
      await page.keyboard.press('ArrowRight');
      await expect(radio(page, 'B1')).toBeFocused();
      // Longer than a pick's hold before the drawer leaves: still open, B3 still the gold one, nothing saved.
      await page.waitForTimeout(500);
      await expect(drawer(page)).toBeVisible();
      await expect(gold(page)).toHaveCount(1);
      await expect(piece(page, 'B3')).toHaveAttribute('data-picked');
      await expect(radio(page, 'B1')).not.toBeChecked();
      expect(await kept(page)).toEqual({ table: 'k7m2q', place: null });
      await shot(page, '06-keyboard-b1');
      await page.keyboard.press('ArrowLeft');
      await expect(radio(page, 'A1')).toBeFocused();
      for (const label of ['A2', 'A3', 'A4', 'A5']) {
        await page.keyboard.press('ArrowDown');
        await expect(radio(page, label)).toBeFocused();
      }
      await page.keyboard.press('ArrowDown');
      await expect(field(page)).toBeFocused();
      await page.waitForTimeout(400);
      await expect(drawer(page)).toBeVisible();
      await expect(piece(page, 'B3')).toHaveAttribute('data-picked');
      expect(await kept(page)).toEqual({ table: 'k7m2q', place: null });
      await shot(page, '07-keyboard-into-field');

      // Enter on a focused table picks it, and the drawer closes by itself.
      await radio(page, 'E2').focus();
      await page.keyboard.press('Enter');
      await expect(piece(page, 'E2')).toHaveAttribute('data-picked');
      await expect(drawer(page)).toHaveCount(0);
      expect(await kept(page)).toEqual({ table: 'n5g7a', place: null });
      await expect(rowValue(page)).toHaveText('E2');
      // Space too.
      await openPicker(page);
      await radio(page, 'C3').focus();
      await page.keyboard.press('Space');
      await expect(drawer(page)).toHaveCount(0);
      expect(await kept(page)).toEqual({ table: '4nw7c', place: null });
      await expect(rowValue(page)).toHaveText('C3');
      expect(logs).toEqual([]);
    });

    test('«Un altre lloc»: typing takes the gold off at once, the place is saved 300 ms after the last key, Enter closes; a long place is cut in the row; leaving the field saves at once', async ({ page }) => {
      const logs = watch(page);
      await seed(page, { table: 'k7m2q' });
      await openAjustos(page);
      await expect(rowValue(page)).toHaveText('B3');
      await openPicker(page);
      await expect(field(page)).toHaveAttribute('placeholder', 'Per exemple: vora la porta');
      await expect(field(page)).toHaveAttribute('maxlength', '40');
      await expect(check(page)).toHaveCount(1);
      await expect(check(page)).not.toHaveAttribute('data-checked');
      await field(page).tap();
      await page.keyboard.type('vora la porta');
      // At once, before its save: B3's gold has gone and the field's check is on, while B3 is still what's kept.
      const atOnce = await page.evaluate(() => ({
        gold: document.querySelectorAll('.map-picker__piece[data-picked]').length,
        checked: document.querySelector('[data-testid="table-picker"] .text-field__check')?.hasAttribute('data-checked') ?? false,
        table: (JSON.parse(localStorage.getItem('quina.player.v1') ?? '{}') as { table?: string | null }).table ?? null,
      }));
      expect(atOnce).toEqual({ gold: 0, checked: true, table: 'k7m2q' });
      await shot(page, '08-typing');
      await page.waitForTimeout(400);
      expect(await kept(page)).toEqual({ table: null, place: 'vora la porta' });
      await expect(drawer(page)).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(drawer(page)).toHaveCount(0);
      await expect(rowValue(page)).toHaveText('vora la porta');
      await page.waitForTimeout(400);
      await shot(page, '09-ajustos-place');

      // A long place (38 characters): kept whole, cut with an ellipsis in the row.
      await openPicker(page);
      await expect(field(page)).toHaveValue('vora la porta');
      await expect(check(page)).toHaveAttribute('data-checked');
      await expect(gold(page)).toHaveCount(0);
      await expect(clearLink(page)).toBeVisible();
      await field(page).fill(LONG);
      await page.keyboard.press('Enter');
      await expect(drawer(page)).toHaveCount(0);
      expect(await kept(page)).toEqual({ table: null, place: LONG });
      await expect(rowValue(page)).toHaveText(LONG);
      const face = rowValue(page).locator('.rolling-text__face');
      await expect(face).toHaveCount(1);
      expect(await face.evaluate((el) => ({ overflow: getComputedStyle(el).textOverflow, cut: el.scrollWidth > el.clientWidth }))).toEqual({ overflow: 'ellipsis', cut: true });
      await page.waitForTimeout(400);
      await shot(page, '10-ajustos-long-place');

      // Leaving the field (a tap elsewhere in the drawer: the stage's band) saves what's typed without the 300 ms.
      await openPicker(page);
      await field(page).fill('vora la barra');
      await page.locator('.drawer--taula .map-picker__band').filter({ hasText: 'Escenari' }).tap();
      expect(await kept(page)).toEqual({ table: null, place: 'vora la barra' });
      await expect(field(page)).not.toBeFocused();
      await expect(drawer(page)).toBeVisible();
      await back(page);
      await expect(rowValue(page)).toHaveText('vora la barra');
      expect(logs).toEqual([]);
    });

    test('«Treu la taula»: shown only while something is chosen; a tap clears the table, then a typed place; the drawer stays and nothing moves', async ({ page }) => {
      const logs = watch(page);
      await seed(page, { table: 'k7m2q' });
      await openAjustos(page);
      await expect(rowValue(page)).toHaveText('B3');
      await openPicker(page);
      await expect(clearLink(page)).toBeVisible();
      await expect(clearLink(page)).toHaveAttribute('data-shown');
      await expect(clearLink(page)).toHaveText('Treu la taula');
      // Everything in view first, so no tap below scrolls the drawer.
      await clearLink(page).scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const before = await field(page).boundingBox();
      expect(before).not.toBeNull();
      await shot(page, '11-clear-shown');

      await clearLink(page).tap();
      await expect(gold(page)).toHaveCount(0);
      await expect(radio(page, 'B3')).not.toBeChecked();
      await expect(clearLink(page)).not.toHaveAttribute('data-shown');
      await expect(clearLink(page)).toBeHidden();
      await expect(clearLink(page)).toHaveCount(1);
      expect(await kept(page)).toEqual({ table: null, place: null });
      await page.waitForTimeout(500);
      await expect(drawer(page)).toBeVisible();
      expect(await field(page).boundingBox()).toEqual(before);
      await shot(page, '12-cleared-table');

      // A typed place: the link comes back, and clears it too.
      await field(page).tap();
      await page.keyboard.type('vora la porta');
      await expect(clearLink(page)).toHaveAttribute('data-shown');
      await expect(clearLink(page)).toBeVisible();
      await expect.poll(() => kept(page)).toEqual({ table: null, place: 'vora la porta' });
      expect(await field(page).boundingBox()).toEqual(before);
      await clearLink(page).tap();
      await expect(field(page)).toHaveValue('');
      await expect(check(page)).not.toHaveAttribute('data-checked');
      await expect(clearLink(page)).not.toHaveAttribute('data-shown');
      await expect(clearLink(page)).toBeHidden();
      expect(await kept(page)).toEqual({ table: null, place: null });
      await page.waitForTimeout(500);
      await expect(drawer(page)).toBeVisible();
      expect(await field(page).boundingBox()).toEqual(before);
      await shot(page, '13-cleared-place');
      await back(page);
      await expect(rowValue(page)).toHaveText('Cap');
      expect(logs).toEqual([]);
    });
  });
}

// ---- the Cistella: «Te la portem» and its destination line (Q12's (a)) -------------------------------------------
const line = (page: Page) => page.getByTestId('destination-line');
const orderButton = (page: Page) => page.getByTestId('order-button');
const sheetTitle = (page: Page) => page.locator('dialog[open] .sheet__title').last();
const handoverCard = (page: Page, label: string) => page.locator('.radio-card').filter({ has: page.getByText(label, { exact: true }) });

/** A phone with one Birra in its cart, paying at handover (no Stripe), on the Cistella (`&open=bar&tab=cistella`). */
async function openCistella(page: Page, spot: Spot, handover: 'delivery' | 'pickup' = 'delivery'): Promise<void> {
  const birra = await beer();
  const cart = [{ id: 'line-0', menuEntryId: birra.id, variantId: birra.variantId, optionIds: [], quantity: 1, note: null, seenUnitCents: birra.priceCents }];
  const ordering = {
    v: 1,
    checkout: { handover, name: '', payment: 'atHandover' },
    events: { [SEED.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } },
  };
  await seed(page, spot, ordering);
  await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
  await expect(page.getByTestId('cart-screen')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
}

/** The order placed from the Cistella: its page takes the Cistella's place, and the mock has it. */
async function placed(page: Page): Promise<MockOrder> {
  await expect(orderButton(page)).toHaveText(/Demana · 2,50/u);
  await orderButton(page).tap();
  await expect(sheetTitle(page)).toHaveText(/^Comanda \d+$/u, { timeout: 20_000 });
  const all = await mockOrders();
  expect(all).toHaveLength(1);
  const [order] = all;
  if (order === undefined) throw new Error('no order');
  expect([order.status, order.paymentChoice]).toEqual(['placed', 'atHandover']);
  return order;
}

test('the Cistella with nowhere saved: «Digues on ets» rings the line red; the line opens «On t’ho portem?»; C4 picked is saved and the order goes there', async ({ page }) => {
  const logs = watch(page);
  await openCistella(page, {});
  await expect(page.getByRole('radio', { name: 'Te la portem', exact: true })).toBeChecked();
  await expect(line(page)).toContainText('Tria on ets');
  await expect(line(page)).not.toContainText('Canvia');
  await expect(orderButton(page)).toHaveText(/Digues on ets/u);
  await expect(orderButton(page)).toBeDisabled();
  await shot(page, '20-cistella-nowhere');

  // A tap on the disabled button lands on its catch: the line rings red for 1 s.
  const box = await orderButton(page).boundingBox();
  if (box === null) throw new Error('no order button');
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  expect(await page.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset['testid'], at)).toBe('order-button-catch');
  await page.touchscreen.tap(at.x, at.y);
  await expect(line(page)).toHaveAttribute('data-ring', 'red');
  await shot(page, '21-cistella-ring');
  await expect(line(page)).not.toHaveAttribute('data-ring', { timeout: 3000 });
  expect(await mockOrders()).toEqual([]);

  // The line opens the map over the Cistella: «On t'ho portem?», no «Treu la taula».
  await line(page).tap();
  await expect(drawer(page)).toBeVisible();
  await expect(drawerTitle(page)).toHaveText('On t’ho portem?');
  await expect(picker(page)).toHaveAttribute('data-context', 'delivery');
  await expect(picker(page).getByRole('radio')).toHaveCount(25);
  await expect(clearLink(page)).toHaveCount(0);
  await expect(gold(page)).toHaveCount(0);
  await page.waitForTimeout(600);
  await shot(page, '22-delivery-picker');
  await piece(page, 'C4').tap();
  await expect(piece(page, 'C4')).toHaveAttribute('data-picked');
  await expect(drawer(page)).toHaveCount(0);
  await expect(line(page)).toContainText('A la taula C4');
  await expect(line(page)).toContainText('Canvia');
  await expect(line(page)).not.toContainText('Tria on ets');
  expect(await kept(page)).toEqual({ table: 't5y3h', place: null });
  await expect(orderButton(page)).toBeEnabled();
  await page.waitForTimeout(400);
  await shot(page, '23-cistella-c4');
  const order = await placed(page);
  expect(order.handover).toEqual({ kind: 'delivery', destination: { kind: 'table', tableId: 't5y3h', tableLabel: 'C4' } });
  expect(logs).toEqual([]);
});

test('the Cistella, a place typed: «vora la porta» on the line, saved, and the order goes there', async ({ page }) => {
  const logs = watch(page);
  await openCistella(page, {});
  await line(page).tap();
  await expect(drawer(page)).toBeVisible();
  await page.waitForTimeout(600);
  await field(page).tap();
  await page.keyboard.type('vora la porta');
  await page.keyboard.press('Enter');
  await expect(drawer(page)).toHaveCount(0);
  await expect(line(page)).toContainText('vora la porta');
  await expect(line(page)).toContainText('Canvia');
  expect(await kept(page)).toEqual({ table: null, place: 'vora la porta' });
  await page.waitForTimeout(400);
  await shot(page, '24-cistella-place');
  const order = await placed(page);
  expect(order.handover).toEqual({ kind: 'delivery', destination: { kind: 'place', place: 'vora la porta' } });
  expect(logs).toEqual([]);
});

test('the Cistella, «A la barra» (D499): the line moves under it, «Digues on ets» still asks; C4 picked there reads «Si no vens, te la portem a la taula C4»; the pickup goes with it', async ({ page }) => {
  const logs = watch(page);
  await openCistella(page, {});
  await expect(orderButton(page)).toHaveText(/Digues on ets/u);
  const atBar = handoverCard(page, 'A la barra');
  await expect(atBar).toContainText('Et cridem pel número');
  await atBar.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const lineBefore = await line(page).boundingBox();
  const barBefore = await atBar.boundingBox();
  if (lineBefore === null || barBefore === null) throw new Error('no line or card');
  // The line was above «A la barra»; once it's picked, the line is under it (one line, no dimmed copy).
  expect(lineBefore.y).toBeLessThan(barBefore.y);
  await atBar.tap();
  await expect(page.getByRole('radio', { name: 'A la barra', exact: true })).toBeChecked();
  await expect(line(page)).toHaveCount(1);
  await expect(line(page)).toContainText('Tria on ets');
  await page.waitForTimeout(400);
  const barAfter = await atBar.boundingBox();
  const lineAfter = await line(page).boundingBox();
  if (barAfter === null || lineAfter === null) throw new Error('no line or card');
  expect(lineAfter.y).toBeGreaterThan(barAfter.y);
  // Every order says where the player is: a pickup too.
  await expect(orderButton(page)).toHaveText(/Digues on ets/u);
  await shot(page, '25-cistella-at-bar');
  // The line opens the map; «A la barra» stays picked.
  await line(page).tap();
  await expect(drawer(page)).toBeVisible();
  await expect(drawerTitle(page)).toHaveText('On t’ho portem?');
  await page.waitForTimeout(600);
  await shot(page, '26-at-bar-line-opens-map');
  await piece(page, 'C4').tap();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'A la barra', exact: true })).toBeChecked();
  await expect(line(page)).toHaveAccessibleName('Si no vens, te la portem a la taula C4');
  await expect(line(page)).toContainText('A la taula C4');
  await expect(line(page)).toContainText('Canvia');
  // «Te la portem» again: the line goes back under it with the delivery's words, and back.
  await handoverCard(page, 'Te la portem').tap();
  await expect(line(page)).toContainText('A la taula C4');
  await expect(line(page)).not.toContainText('Si no vens');
  await atBar.tap();
  await expect(line(page)).toHaveAccessibleName('Si no vens, te la portem a la taula C4');
  const order = await placed(page);
  expect(order.handover).toEqual({ kind: 'pickup', destination: { kind: 'table', tableId: 't5y3h', tableLabel: 'C4' } });
  expect(await kept(page)).toEqual({ table: 't5y3h', place: null });
  expect(logs).toEqual([]);
});

// ---- the venue map changing live ---------------------------------------------------------------------------------
test('the venue map changing live: the open picker redraws in place, B3 renamed stays gold; B3 removed, nothing gold and nothing kept, the row reads «Cap»', async ({ page }) => {
  const logs = watch(page);
  await seed(page, { table: 'k7m2q' });
  await openAjustos(page);
  await expect(rowValue(page)).toHaveText('B3');
  await openPicker(page);
  await expect(piece(page, 'B3')).toHaveAttribute('data-picked');
  // The same drawer throughout: marked now, still marked after each change.
  await drawer(page).evaluate((el) => {
    el.setAttribute('data-e2e-same', '');
  });

  await changeMap({ rename: { k7m2q: 'B3 nova' } });
  await expect(radio(page, 'B3 nova')).toHaveCount(1);
  await expect(piece(page, 'B3 nova')).toHaveAttribute('data-picked');
  await expect(radio(page, 'B3')).toHaveCount(0);
  await expect(gold(page)).toHaveCount(1);
  await expect(drawer(page)).toHaveAttribute('data-e2e-same');
  expect(await kept(page)).toEqual({ table: 'k7m2q', place: null });
  await page.waitForTimeout(400);
  await shot(page, '30-live-renamed');

  await changeMap({ remove: ['k7m2q'] });
  await expect(radio(page, 'B3 nova')).toHaveCount(0);
  await expect(picker(page).getByRole('radio')).toHaveCount(24);
  await expect(gold(page)).toHaveCount(0);
  await expect.poll(() => kept(page)).toEqual({ table: null, place: null });
  await expect(drawer(page)).toHaveAttribute('data-e2e-same');
  await expect(clearLink(page)).toBeHidden();
  await page.waitForTimeout(400);
  await shot(page, '31-live-removed');
  await back(page);
  await expect(rowValue(page)).toHaveText('Cap');
  expect(logs).toEqual([]);
});

test('the venue map changing live under the Cistella: D4 saved, then removed; the line asks again', async ({ page }) => {
  const logs = watch(page);
  await openCistella(page, { table: '3hx9d' });
  await expect(line(page)).toContainText('A la taula D4');
  await expect(orderButton(page)).toHaveText(/Demana · 2,50/u);
  await changeMap({ remove: ['3hx9d'] });
  await expect(line(page)).toContainText('Tria on ets');
  await expect(line(page)).not.toContainText('D4');
  await expect(orderButton(page)).toHaveText(/Digues on ets/u);
  await expect.poll(() => kept(page)).toEqual({ table: null, place: null });
  await page.waitForTimeout(400);
  await shot(page, '32-live-cistella-removed');
  expect(logs).toEqual([]);
});
