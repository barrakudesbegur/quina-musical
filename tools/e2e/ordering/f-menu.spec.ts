// Agent F's flows on the player's bar drawer (apps/player/ordering/UX.md § 3.1 to the Cistella, § 3.2 up to
// «Afegeix», § 3.3 «Repeteix», § 3.11 a card «Durant la quina»), the menu changing live (a price, a sell-out, a pause
// and its end), and the Menú's states (loading, error, empty, offline, closed), against tools/comandes-mock and the
// show's Vite dev server, both started here. Headless Chrome at 390×844 and 360×780; screenshots go to $F_SHOTS
// (default tools/e2e/results/ordering-f). Alone: `npx playwright test tools/e2e/ordering/f-menu.spec.ts`.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { defaultDesignDir } from '../../comandes-mock/design.ts';
import { MOCK_CLIENT_KEY, SEED } from '../../comandes-mock/seed.ts';
import { startMock, type MockServer } from '../../comandes-mock/server.ts';

const REPO = path.resolve(import.meta.dirname, '../../..');
const SHOTS = process.env['F_SHOTS'] ?? path.join(REPO, 'tools/e2e/results/ordering-f');
const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;

interface WireEntry {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly { readonly id: string; readonly name: string }[];
}

let mock: MockServer;
let vite: ViteDevServer;
let base = '';
let entries: readonly WireEntry[] = [];

const EURO = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });
/** An amount as the app writes it (with its no-break space). */
const euro = (cents: number): string => EURO.format(cents / 100);
/** The cart bar's name. */
const barName = (count: number, cents: number): string => `Cistella: ${String(count)} coses, ${euro(cents)}. Obre-la`;

const api = (): string => `${mock.origin}/v1/events/${SEED.eventId}`;
const hint = (): string => `comandes=${encodeURIComponent(`${mock.origin}/v1`)}`;

function entry(name: string): WireEntry {
  const found = entries.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no entry ${name}`);
  return found;
}

async function control(route: string, body: unknown = {}): Promise<void> {
  const response = await fetch(`${mock.origin}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  expect(response.ok, `/_mock/${route}`).toBe(true);
}

async function shot(page: Page, name: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: path.join(SHOTS, `${String(width)}-${name}.png`) });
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

test.use({ channel: 'chrome', headless: true, hasTouch: true, isMobile: true, deviceScaleFactor: 2, launchOptions: { args: ['--disable-audio-output'] } });

test.describe('the bar drawer: menu, product page, cart bar (agent F)', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test.beforeAll(async () => {
    fs.mkdirSync(SHOTS, { recursive: true });
    mock = await startMock({ port: 0, designDir: defaultDesignDir(), payments: 'fake' });
    // The fonts come from the workspace's install, wherever it really lives (an agent's worktree links to another).
    const fonts = path.dirname(fs.realpathSync(path.join(REPO, 'node_modules/@fontsource')));
    vite = await createServer({
      configFile: path.join(REPO, 'apps/show/vite.config.ts'),
      server: { port: 0, host: 'localhost', fs: { allow: [REPO, fonts] } },
      logLevel: 'warn',
    });
    await vite.listen();
    const address = vite.httpServer?.address();
    if (address === null || address === undefined || typeof address === 'string') throw new Error('no dev server port');
    base = `http://localhost:${String(address.port)}/player/`;
    const menu: unknown = await (await fetch(`${api()}/menu`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY } })).json();
    if (typeof menu !== 'object' || menu === null || !('entries' in menu) || !Array.isArray(menu.entries)) throw new Error('no menu');
    entries = menu.entries as WireEntry[];
  });

  test.afterAll(async () => {
    await vite.close();
    await mock.close();
  });

  test.beforeEach(async () => {
    await control('reset');
  });

  for (const size of SIZES) {
    test.describe(`${String(size.width)}×${String(size.height)}`, () => {
      test.use({ viewport: size });

      test('3.1: a table link opens Menú with the table; «+» flies the beer into the cart bar; the bar opens the Cistella', async ({ page }) => {
        await page.goto(`${base}?demo=play&${hint()}#/26/t/k7m2q`);
        const menu = page.locator('.drawer--bar[open] [data-testid="menu"]');
        await expect(menu).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId('table-chip')).toHaveText(/Ets a la taula 🌵/u);
        await expect(page.locator('.menu__categories [role="radio"]').first()).toHaveText('Cartrons');
        await expect(page.getByTestId('menu-adults')).toHaveText('+18 · No venem alcohol a menors.');
        await shot(page, 'a1-menu-table');
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(1);
        await shot(page, 'a2-add-fly');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 200));
        await expect(row(page, 'Clara').locator('output')).toContainText('1 a la cistella');
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(0);
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        await page.waitForTimeout(700);
        await shot(page, 'a3-cart-bar');
        await row(page, 'Clara').getByRole('button', { name: 'Treure Clara' }).click();
        await row(page, 'Clara').getByRole('button', { name: 'Treure Clara' }).click();
        await expect(page.getByTestId('cart-bar')).toHaveCount(0);
        await row(page, 'Patates xips').getByRole('button', { name: 'Afegir Patates xips' }).click();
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
        await page.locator('.product-add__catch').click();
        await expect(product.getByRole('status').filter({ hasText: 'Tria’n un primer' })).toBeVisible();
        await shot(page, 'b1-product-missing');
        // The sticker that stays (the one spinning away is inert while it goes: sticker-swap).
        const sticker = product.locator('.product__sticker img:not([inert])');
        await expect(sticker).toHaveAttribute('src', /product-refresc/u);
        await product.getByRole('radio', { name: /Fanta taronja/u }).click();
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
        // The combinat: two required groups, Red Bull +1 €, the gin tonic's own sticker, a note.
        await row(page, 'Combinat').getByRole('button', { name: /Tria Combinat/u }).click();
        await product.getByRole('radio', { name: 'Gin' }).click();
        await product.getByRole('radio', { name: /Tònica/u }).click();
        await expect(sticker).toHaveAttribute('src', /combination-combinat-gin-tonica/u);
        await product.getByRole('radio', { name: /Red Bull/u }).click();
        await expect(add).toHaveAccessibleName(`Afegeix · ${euro(600)}`);
        await product.getByLabel('Nota per a la barra').fill('Poc gel');
        // Every roll settled (total-tick: 260 ms per digit, 30 ms apart), then the two amounts up close.
        await page.waitForTimeout(1200);
        await shot(page, 'b4-combinat');
        await product.locator('.product__price').screenshot({ path: path.join(SHOTS, `${String(size.width)}-b4z-price.png`) });
        await add.screenshot({ path: path.join(SHOTS, `${String(size.width)}-b4z-add.png`) });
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
            expectedTotalCents: 500,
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
        await expect(strip).toContainText('L’última: Clara, 2 × Patates xips');
        await shot(page, 'c1-reorder-strip');
        await strip.getByRole('button', { name: /Repeteix/u }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(3, 500));
        await page.waitForTimeout(900);
        await shot(page, 'c2-reordered');
      });

      test('3.11 and live changes: a card «Durant la quina» refuses with its reason, then comes back at the new price; a price and a sell-out reach the rows and the bar', async ({ page }) => {
        const card = SEED.cards.normal;
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await row(page, 'Clara').getByRole('button', { name: 'Afegir Clara' }).click();
        await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 350));
        await page.waitForTimeout(700);

        await control(`entries/${card.entryId}`, { availability: { kind: 'unavailable', reason: 'Durant la quina' } });
        const cardRow = page.locator(`[data-testid="product-row"][data-entry="${card.entryId}"]`);
        await expect(cardRow).toContainText('Durant la quina');
        await expect(cardRow).not.toContainText('Esgotat');
        await expect(cardRow).toHaveAttribute('data-faded', 'true');
        // aria-disabled: Playwright waits for an enabled control unless forced; the phone's tap lands all the same.
        await cardRow.getByRole('button', { name: 'Afegir Cartró normal' }).click({ force: true });
        await expect(cardRow.getByRole('status')).toHaveText('Es torna a vendre quan s’acabi la quina.');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 350));
        await shot(page, 'd1-card-during-round');
        await control(`entries/${card.entryId}`, { availability: { kind: 'available' }, prices: { variants: [{ variantId: card.variantId, priceCents: 1000 }] } });
        await expect(cardRow).not.toContainText('Durant la quina');
        await expect(cardRow).toContainText(euro(1000));
        await expect(cardRow).not.toHaveAttribute('data-faded');

        // A price change in the cart: the row and the bar's total follow.
        const clara = entry('Clara');
        await control(`entries/${clara.id}`, { prices: { variants: [{ variantId: clara.variants[0]?.id, priceCents: 250 }] } });
        await expect(row(page, 'Clara')).toContainText(euro(250));
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        // A sell-out: «Esgotat», its + refuses, and the bar's total leaves it out.
        await control(`entries/${entry('Aigua').id}`, { availability: { kind: 'soldOut' } });
        await expect(row(page, 'Aigua')).toContainText('Esgotat');
        await expect(row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' })).toHaveAttribute('aria-disabled', 'true');
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 250));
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

      test('reduced motion: no flight, the bar counts at once; the chips still scroll to their section', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openMenu(page, `${base}?demo=play&${hint()}`);
        await row(page, 'Aigua').getByRole('button', { name: 'Afegir Aigua' }).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 150));
        await expect(page.locator('dialog[open] .fly-layer')).toHaveCount(0);
        await page.locator('.menu__categories').getByRole('radio', { name: 'Menjar' }).click();
        await expect(page.locator('.menu__categories').getByRole('radio', { name: 'Menjar' })).toHaveAttribute('aria-checked', 'true');
        await expect(row(page, 'Patates xips')).toBeInViewport();
        await page.waitForTimeout(300);
        await shot(page, 'f1-reduced-menjar');
        // Scrolling back to the top hands the chip back to the first section (menu-scrollspy).
        await page.locator('.drawer--bar .sheet__body').evaluate((el) => {
          el.scrollTo({ top: 0 });
        });
        await expect(page.locator('.menu__categories').getByRole('radio', { name: 'Cartrons' })).toHaveAttribute('aria-checked', 'true');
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
