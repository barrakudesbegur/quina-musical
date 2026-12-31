// Agent F's flows on the player's bar drawer (apps/player/ordering/UX.md § 3.1 to the Cistella, § 3.2 up to
// «Afegeix», § 3.3 «Repeteix», § 3.11 a card «Durant la quina»), the menu changing live (a price, a sell-out, a pause
// and its end), and the Menú's states (loading, error, empty, offline, closed), against tools/comandes-mock and the
// player's Vite dev server on the shared stack (stack.ts). Headless Chrome at 390×844 and 360×780.
//   npm run test:e2e:ordering -- f-menu
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { useFakeStripe } from './g-fake-stripe.ts';
import { API, MOCK, PLAYER, REAL_STRIPE, SHOTS, comandesHint } from './stack.ts';

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;

interface WireEntry {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly { readonly id: string; readonly name: string }[];
}

const base = PLAYER;
let entries: readonly WireEntry[] = [];

const EURO = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });
/** An amount as the app writes it (with its no-break space). */
const euro = (cents: number): string => EURO.format(cents / 100);
/** The cart bar's name. */
const barName = (count: number, cents: number): string => `Cistella: ${String(count)} coses, ${euro(cents)}. Obre-la`;

const api = (): string => `${API}/events/${SEED.eventId}`;
const hint = comandesHint;

function entry(name: string): WireEntry {
  const found = entries.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no entry ${name}`);
  return found;
}

async function control(route: string, body: unknown = {}): Promise<void> {
  const response = await fetch(`${MOCK}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  expect(response.ok, `/_mock/${route}`).toBe(true);
}

async function shot(page: Page, name: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: path.join(SHOTS, `f-${String(width)}-${name}.png`) });
}

/** The bar drawer on Menú, the menu read. */
async function openMenu(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.locator('[data-testid="corner-bar"]').click({ timeout: 20_000 });
  await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible();
  // The drawer grows out of the corner (drawer-open): the shots wait for it to settle.
  await page.waitForTimeout(700);
}

const row = (page: Page, name: string) => page.locator(`[data-testid="product-row"][data-entry="${entry(name).id}"]`);
const cartBar = (page: Page) => page.locator('[data-testid="cart-bar"] button');

test.describe('the bar drawer: menu, product page, cart bar (agent F)', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test.beforeAll(async () => {
    fs.mkdirSync(SHOTS, { recursive: true });
    const menu: unknown = await (await fetch(`${api()}/menu`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY } })).json();
    if (typeof menu !== 'object' || menu === null || !('entries' in menu) || !Array.isArray(menu.entries)) throw new Error('no menu');
    entries = menu.entries as WireEntry[];
  });

  test.beforeEach(async ({ page }) => {
    await control('reset');
    // Stripe.js loads once the cart has something: the stand-in, as the mock's fake payments have no real key.
    if (!REAL_STRIPE) await useFakeStripe(page, MOCK);
  });

  for (const size of SIZES) {
    test.describe(`${String(size.width)}×${String(size.height)}`, () => {
      test.use({ viewport: size });

      test('3.1: a table link opens Menú; «+» flies the beer into the cart bar; the bar opens the Cistella', async ({ page }) => {
        await page.goto(`${base}?demo=play&${hint()}#/26/t/k7m2q`);
        const menu = page.locator('.drawer--bar[open] [data-testid="menu"]');
        await expect(menu).toBeVisible({ timeout: 20_000 });
        // No table chip on the menu (5 Dec, the user: "it is already in the checkout"); i-verify checks the table saved.
        await expect(page.getByTestId('table-chip')).toHaveCount(0);
        // The menu's own order (D495): Begudes, Menjar, Cartrons; no category chips (4 Dec, the user).
        await expect(page.locator('.menu__category')).toHaveText(['Begudes', 'Menjar', 'Cartrons']);
        await expect(page.locator('.choice-chips')).toHaveCount(0);
        // The «18» mark (the user, 4 Dec: "No One Under Eighteen circle icon") before the note, and beside each alcohol row.
        await expect(page.getByTestId('menu-adults')).toHaveText('No venem alcohol a menors.');
        await expect(page.getByTestId('menu-adults').locator('.adults-mark img[alt=""]')).toHaveCount(1);
        await expect(row(page, 'Clara').getByRole('img', { name: 'Només per a majors d’edat' })).toBeVisible();
        await expect(row(page, 'Aigua').locator('.adults-mark')).toHaveCount(0);
        await shot(page, 'a1-menu-table');
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(1);
        await shot(page, 'a2-add-fly');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 250));
        await expect(row(page, 'Clara').locator('output')).toContainText('1 a la cistella');
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(0);
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 500));
        await page.waitForTimeout(700);
        await shot(page, 'a3-cart-bar');
        await row(page, 'Clara').getByRole('button', { name: 'Treure Clara' }).click();
        await row(page, 'Clara').getByRole('button', { name: 'Treure Clara' }).click();
        await expect(page.getByTestId('cart-bar')).toHaveCount(0);
        await row(page, 'Crispetes').getByRole('button', { name: 'Afegir Crispetes' }).click();
        await cartBar(page).click();
        await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Cistella');
      });

      test('3.2: «Tria» opens the product; «Afegeix» waits for the pick, the sticker follows it, adding goes back with the bar', async ({ page }) => {
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await row(page, 'Refresc').getByRole('button', { name: /Tria Refresc/u }).click();
        const product = page.locator('[data-testid="product"]');
        await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Refresc');
        await page.waitForTimeout(450);
        await expect(product.getByRole('radio', { checked: true })).toHaveCount(0);
        const add = page.getByTestId('product-add');
        await expect(add).toBeDisabled();
        await expect(add).toHaveAccessibleName(`Afegeix · ${euro(200)}`);
        // aria-disabled (still tappable): Playwright waits for an enabled control unless forced; the phone's tap lands.
        await add.click({ force: true });
        await expect(product.getByRole('radio').first()).toBeFocused();
        await expect(product.getByRole('status').filter({ hasText: 'Tria’n un primer' })).toBeVisible();
        await shot(page, 'b1-product-missing');
        // The sticker once it's settled (sticker-swap: during the crossfade the old one leaves under the new one).
        const sticker = product.locator('.product__sticker img[data-phase="shown"]');
        await expect(sticker).toHaveAttribute('src', /product-refresc/u);
        await product.getByRole('radio', { name: /Fanta Taronja/u }).click();
        await expect(sticker).toHaveAttribute('src', /variant-refresc-fanta-taronja/u);
        await expect(add).toBeEnabled();
        await product.getByRole('button', { name: 'Afegir Refresc' }).click();
        await expect(add).toHaveAccessibleName(`Afegeix · ${euro(400)}`);
        await page.waitForTimeout(400);
        await shot(page, 'b2-product-picked');
        await add.click();
        await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Barra');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        await expect(row(page, 'Refresc')).toContainText('2');
        await page.waitForTimeout(700);
        await shot(page, 'b3-back-with-bar');
        // The combinat: two required groups, Red Bull +1 €, the gin tonic's own sticker, a note (the real menu takes
        // none: the bar's manager allows one, to try it).
        await control(`entries/${entry('Combinat').id}`, { allowNotes: true });
        await row(page, 'Combinat').getByRole('button', { name: /Tria Combinat/u }).click();
        // One group at a time (the user's (e), 4 Dec): «Amb què?» waits until the alcohol is picked.
        await expect(product.getByTestId('group-waiting')).toHaveText('Primer tria l’alcohol');
        await product.getByRole('radio', { name: 'Ginebra' }).click();
        // The alcohol folds into its line («Ginebra · Canvia»), the mixers open.
        await expect(product.getByRole('button', { name: 'Alcohol: Ginebra. Canvia-ho' })).toBeVisible();
        await product.getByRole('radio', { name: /Tònica/u }).click();
        await expect(sticker).toHaveAttribute('src', /combination-combinat-gin-tonica/u);
        // Both picked, both folded; «Canvia» on the mixer opens it again.
        await product.getByRole('button', { name: 'Amb què?: Tònica. Canvia-ho' }).click();
        await product.getByRole('radio', { name: /Red Bull/u }).click();
        await expect(add).toHaveAccessibleName(`Afegeix · ${euro(600)}`);
        await product.getByLabel('Nota per a la barra').fill('Poc gel');
        // Every roll settled (total-tick: 260 ms per digit, 30 ms apart), then the two amounts up close.
        await page.waitForTimeout(1200);
        await shot(page, 'b4-combinat');
        await product.locator('.product__price').screenshot({ path: path.join(SHOTS, `f-${String(size.width)}-b4z-price.png`) });
        await add.screenshot({ path: path.join(SHOTS, `f-${String(size.width)}-b4z-add.png`) });
        await add.click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(3, 1000));
      });

      test('a row’s sticker and name open its product page, for a product with no choice too (its note, its extras)', async ({ page }) => {
        await openMenu(page, `${base}?demo=play&${hint()}`);
        const open = row(page, 'Aigua').getByRole('button', { name: 'Obre Aigua' });
        await expect(open).toHaveAccessibleDescription(new RegExp(euro(150), 'u'));
        await page.keyboard.press('Shift');
        await open.focus();
        await shot(page, 'g1-row-focus');
        await open.click();
        await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Aigua');
        const add = page.getByTestId('product-add');
        await expect(add).toBeEnabled();
        await expect(add).toHaveAccessibleName(`Afegeix · ${euro(150)}`);
        await page.waitForTimeout(450);
        await shot(page, 'g2-no-choice-product');
        await add.click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 150));
        // One with choices: the name is a second way in, as «Tria» is.
        await row(page, 'Combinat').getByRole('button', { name: 'Obre Combinat' }).click();
        await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Combinat');
      });

      test('3.3: «Repeteix» puts the last order back in the cart, its stickers flying', async ({ page, context }) => {
        const clara = entry('Clara');
        const patates = entry('Patates xips');
        const created = await fetch(`${api()}/orders`, {
          method: 'POST',
          headers: { 'Comandes-Client': MOCK_CLIENT_KEY, 'Idempotency-Key': `"f-reorder-${String(Date.now())}"`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lines: [
              { kind: 'menuEntry', menuEntryId: clara.id, variantId: clara.variants[0]?.id, optionIds: [], quantity: 1 },
              { kind: 'menuEntry', menuEntryId: patates.id, variantId: patates.variants[0]?.id, optionIds: [], quantity: 2 },
            ],
            handover: { kind: 'pickup' },
            paymentChoice: 'atHandover',
            expectedTotalCents: 550,
          }),
        });
        const placed = (await created.json()) as { order: { id: string }; customer: { token: string; customerId: string } };
        for (const step of ['pay', 'ready', 'handed-over']) await control(`orders/${placed.order.id}/${step}`);
        const kept = { v: 1, checkout: {}, events: { [SEED.eventId]: { customer: placed.customer, cart: [], usedAtMs: 1 } } };
        await context.addInitScript((data) => {
          if (sessionStorage.getItem('seeded') === null) {
            localStorage.setItem('quina.ordering.v1', data);
            sessionStorage.setItem('seeded', '1');
          }
        }, JSON.stringify(kept));
        await openMenu(page, `${base}?${hint()}`);
        const strip = page.getByTestId('reorder-strip');
        await expect(strip).toContainText('L’última: Clara, 2 × Patates Ruedas');
        await shot(page, 'c1-reorder-strip');
        await strip.getByRole('button', { name: /Repeteix/u }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(3, 550));
        await page.waitForTimeout(900);
        await shot(page, 'c2-reordered');
      });

      test('3.11: order a card while its round is in play', async ({ page }) => {
        const card = SEED.cards.normal;
        await control(`entries/${card.entryId}`, {
          availability: { kind: 'available' },
          prices: { variants: [{ variantId: card.variantId, priceCents: 1050 }] },
          priceLabel: 'Des de la Quina 4',
        });
        await openMenu(page, `${base}?demo=play&${hint()}`);
        const section = page.locator('.menu__section').filter({ has: row(page, 'Cartró normal') });
        await expect(row(page, 'Cartró normal')).toContainText('Des de la Quina 4');
        await section.getByRole('button', { name: 'Afegir Cartró normal' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 1050));
        await section.scrollIntoViewIfNeeded();
        await page.waitForTimeout(700);
        await shot(page, 'active-card-full');
        await section.screenshot({ path: path.join(SHOTS, `f-${String(size.width)}-active-card.png`), animations: 'disabled' });
        await row(page, 'Cartró normal').locator('.product-row__open').click();
        const detail = page.getByTestId('product');
        await expect(detail).toBeVisible();
        await page.waitForTimeout(700);
        await shot(page, 'active-card-detail');
        await expect(detail.getByTestId('price-label')).toContainText('Des de la Quina 4');
      });

      test('3.11 and live changes: a card «Durant la quina» refuses with its reason, then comes back at the new price; a price and a sell-out reach the rows and the bar', async ({ page }) => {
        const card = SEED.cards.normal;
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        await page.waitForTimeout(700);

        // Still respect a previous cloud version's players-only block (D496).
        await control(`entries/${card.entryId}`, { availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' } });
        const cardRow = page.locator(`[data-testid="product-row"][data-entry="${card.entryId}"]`);
        await expect(cardRow).toContainText('Durant la quina');
        await expect(cardRow).not.toContainText('Esgotat');
        await expect(cardRow).toHaveAttribute('data-faded', 'true');
        // aria-disabled: Playwright waits for an enabled control unless forced; the phone's tap lands all the same.
        await cardRow.getByRole('button', { name: 'Afegir Cartró normal' }).click({ force: true });
        await expect(cardRow.getByRole('status')).toHaveText('Es torna a vendre quan s’acabi la quina.');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        await shot(page, 'd1-card-during-round');
        await control(`entries/${card.entryId}`, { availability: { kind: 'available' }, prices: { variants: [{ variantId: card.variantId, priceCents: 1000 }] } });
        await expect(cardRow).not.toContainText('Durant la quina');
        await expect(cardRow).toContainText(euro(1000));
        await expect(cardRow).not.toHaveAttribute('data-faded');

        // A price change in the cart: the row and the bar's total follow.
        const clara = entry('Clara');
        await control(`entries/${clara.id}`, { prices: { variants: [{ variantId: clara.variants[0]?.id, priceCents: 300 }] } });
        await expect(row(page, 'Clara')).toContainText(euro(300));
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 450));
        // A sell-out: «Esgotat», its + refuses, and the bar's total leaves it out.
        await control(`entries/${entry('Aigua').id}`, { availability: { kind: 'soldOut' } });
        await expect(row(page, 'Aigua')).toContainText('Esgotat');
        await expect(row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' })).toHaveAttribute('aria-disabled', 'true');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 300));
        await page.waitForTimeout(500);
        await shot(page, 'd2-live-changes');

        // Paused, then resumed: the notice turns green for 3 s and goes; closed.
        await control('event', { paused: true });
        await expect(page.getByTestId('menu-notice')).toHaveText('La barra està plena. Torna-ho a provar d’aquí a uns minuts.');
        await shot(page, 'd3-paused');
        await control('event', { paused: false });
        await expect(page.getByTestId('menu-notice')).toHaveText('Ja pots demanar!');
        await shot(page, 'd4-resumed');
        await expect(page.getByTestId('menu-notice')).toHaveCount(0, { timeout: 6000 });
        await control('event', { open: false });
        await expect(page.getByTestId('menu-notice')).toHaveText('La barra ha tancat. Gràcies!');
        await expect(row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' })).toHaveAttribute('aria-disabled', 'true');
        await shot(page, 'd5-closed');
      });

      test('reduced motion: no flight, the bar counts at once', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 150));
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(0);
        await shot(page, 'f1-reduced-menu');
      });

      test('states: loading, error then retry, empty, offline', async ({ page, context }) => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        let fail = true;
        await page.route(/\/v1\/events\/[^/]+\/menu$/u, async (route) => {
          await held;
          if (fail) await route.fulfill({ status: 503, contentType: 'application/problem+json', body: '{}' });
          else await route.continue();
        });
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await expect(page.getByTestId('menu-skeleton')).toBeVisible();
        await shot(page, 'e1-loading');
        release();
        await expect(page.getByTestId('menu-error')).toBeVisible();
        await shot(page, 'e2-error');
        fail = false;
        await page.getByTestId('menu-error').getByRole('button', { name: 'Torna-ho a provar' }).click();
        await expect(row(page, 'Aigua')).toBeVisible();

        await context.setOffline(true);
        await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 150));
        await page.waitForTimeout(800);
        await shot(page, 'e3-offline');
        await context.setOffline(false);

        await page.unroute(/\/v1\/events\/[^/]+\/menu$/u);
        await page.route(/\/v1\/events\/[^/]+\/menu$/u, async (route) => {
          const response = await route.fetch();
          const menu = (await response.json()) as Record<string, unknown>;
          await route.fulfill({ response, json: { ...menu, entries: [] } });
        });
        await page.reload();
        await page.locator('[data-testid="corner-bar"]').click({ timeout: 20_000 });
        await expect(page.getByTestId('menu-empty')).toHaveText('Ara no hi ha res a la venda.');
        await page.waitForTimeout(700);
        await shot(page, 'e4-empty');
      });
    });
  }
});
