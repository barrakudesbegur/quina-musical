// Agent W's flows (comandes d31d68b, the real Quina menu on the mock): the Combinat's quick picks («Gintònic» fills
// both groups in one tap), the shared stock items on the product page's chips («Queden 2», «Esgotat») and the quantity
// they allow across entries (the Nestea cans are a Refresc's and a Combinat's), and a refusal that points at its line
// when the menu doesn't say how many are left (above 5). Headless Chrome at 390×844 and 360×780.
//   npm run test:e2e:ordering -- w-stock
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
  readonly variants: readonly { readonly id: string; readonly name: string; readonly priceCents: number }[];
  readonly optionGroups: readonly { readonly options: readonly { readonly id: string; readonly name: string }[] }[];
}

const EURO = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });
const euro = (cents: number): string => EURO.format(cents / 100);
const barName = (count: number, cents: number): string => `Cistella: ${String(count)} coses, ${euro(cents)}. Obre-la`;

async function control(route: string, body: unknown = {}): Promise<void> {
  const response = await fetch(`${MOCK}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  expect(response.ok, `/_mock/${route}`).toBe(true);
}

async function menuEntry(name: string): Promise<WireEntry> {
  const menu = (await (await fetch(`${API}/events/${SEED.eventId}/menu`, { headers: { 'Comandes-Client': MOCK_CLIENT_KEY } })).json()) as { entries: WireEntry[] };
  const found = menu.entries.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `w-${String(page.viewportSize()?.width ?? 0)}-${name}.png`) });
}

const row = (page: Page, id: string) => page.locator(`[data-testid="product-row"][data-entry="${id}"]`);
const cartBar = (page: Page) => page.locator('[data-testid="cart-bar"] button');
const product = (page: Page) => page.getByTestId('product');
const add = (page: Page) => page.getByTestId('product-add');
const sticker = (page: Page) => product(page).locator('.product__sticker img[data-phase="shown"]');

async function openMenu(page: Page): Promise<void> {
  if (!REAL_STRIPE) await useFakeStripe(page, MOCK);
  await page.goto(`${PLAYER}?demo=play&${comandesHint()}`);
  await page.locator('[data-testid="corner-bar"]').click({ timeout: 20_000 });
  await expect(page.locator('.drawer--bar[open] [data-testid="menu"]')).toBeVisible();
  await page.waitForTimeout(700);
}

async function openProduct(page: Page, name: string): Promise<void> {
  const entry = await menuEntry(name);
  await row(page, entry.id).getByRole('button', { name: `Obre ${name}` }).click();
  await expect(page.locator('.drawer--bar .sheet__title')).toHaveText(name);
  await page.waitForTimeout(450);
}

test.describe('shared stock and quick picks (agent W)', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test.beforeAll(() => {
    fs.mkdirSync(SHOTS, { recursive: true });
  });

  test.beforeEach(async () => {
    await control('reset');
  });

  for (const size of SIZES) {
    test.describe(`${String(size.width)}×${String(size.height)}`, () => {
      test.use({ viewport: size });

      test('quick picks: «Roncola» fills both groups and swaps the sticker; a pick by hand leaves it; «Gintònic» goes in', async ({ page }) => {
        await openMenu(page);
        await openProduct(page, 'Combinat');
        const quick = page.getByTestId('product-quick');
        await expect(quick.getByRole('radio')).toHaveText(['Gintònic', 'Roncola', 'Vodka llimona', 'Whisky-cola']);
        await expect(quick.getByRole('radio', { checked: true })).toHaveCount(0);
        await expect(add(page)).toBeDisabled();
        await shot(page, 'a1-quick-picks');
        await quick.getByRole('radio', { name: 'Roncola' }).click();
        // Both groups picked and folded into their lines (the user's (e), 4 Dec).
        await expect(product(page).getByRole('button', { name: 'Alcohol: Rom. Canvia-ho' })).toBeVisible();
        await expect(product(page).getByRole('button', { name: 'Amb què?: Coca-Cola. Canvia-ho' })).toBeVisible();
        await expect(quick.getByRole('radio', { name: 'Roncola' })).toBeChecked();
        await expect(sticker(page)).toHaveAttribute('src', /combination-combinat-rom-coca-cola/u);
        await expect(add(page)).toBeEnabled();
        await expect(add(page)).toHaveAccessibleName(`Afegeix · ${euro(500)}`);
        await page.waitForTimeout(600);
        await shot(page, 'a2-roncola');
        await product(page).getByRole('button', { name: 'Amb què?: Coca-Cola. Canvia-ho' }).click();
        await expect(product(page).getByRole('radio', { name: 'Coca-Cola', exact: true })).toBeChecked();
        await product(page).getByRole('radio', { name: /Tònica/u }).click();
        await expect(quick.getByRole('radio', { checked: true })).toHaveCount(0);
        await expect(sticker(page)).toHaveAttribute('src', /option-combinat-rom|option-combinat-tonica/u);
        await quick.getByRole('radio', { name: 'Gintònic' }).click();
        await expect(product(page).getByRole('button', { name: 'Alcohol: Ginebra. Canvia-ho' })).toBeVisible();
        await expect(sticker(page)).toHaveAttribute('src', /combination-combinat-gin-tonica/u);
        await add(page).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(1, 500));
        await cartBar(page).click();
        // The line reads by its line name (comandes ADR 0011): the combination says the picks, so nothing follows it.
        await expect(page.getByTestId('cart-line').first().locator('.cart-line__name')).toHaveText('Gintònic');
      });

      test('stock on the chips: «Queden 2» Nestea, «Esgotat» Red Bull, on both entries; the cans in the cart count for both', async ({ page }) => {
        await control(`stock/${SEED.stock.nestea}`, { remaining: 2 });
        await control(`stock/${SEED.stock.redBull}`, { remaining: 0 });
        await openMenu(page);
        await openProduct(page, 'Refresc');
        const nestea = product(page).getByRole('radio', { name: /Nestea/u });
        await expect(nestea).toContainText('Queden 2');
        const redBull = product(page).getByRole('radio', { name: /Red Bull/u });
        await expect(redBull).toContainText('Esgotat');
        await expect(redBull).toHaveAttribute('aria-disabled', 'true');
        await nestea.click();
        await product(page).getByRole('button', { name: 'Afegir Refresc' }).click();
        await expect(add(page)).toHaveAccessibleName(`Afegeix · ${euro(400)}`);
        await expect(product(page).getByRole('button', { name: 'Afegir Refresc' })).toHaveAttribute('aria-disabled', 'true');
        await page.waitForTimeout(400);
        await shot(page, 'b1-refresc-stock');
        await add(page).click();
        await expect(cartBar(page)).toHaveAttribute('aria-label', barName(2, 400));
        await openProduct(page, 'Combinat');
        // One group at a time: the mixers open once the alcohol is picked.
        await product(page).getByRole('radio', { name: 'Vodka', exact: true }).click();
        const mixer = product(page).getByRole('radio', { name: /Nestea/u });
        await expect(mixer).toContainText('Queden 2');
        await expect(product(page).getByRole('radio', { name: /Red Bull/u })).toContainText('Esgotat');
        await mixer.click();
        await expect(add(page)).toBeDisabled();
        // The card keeps the bar's «Queden 2»; a tap on «Afegeix» says why it can't add.
        // aria-disabled (still tappable): Playwright waits for an enabled control unless forced; the phone's tap lands.
        // Forced, it doesn't wait for the groups' fold (a view transition, whose overlay takes the taps meanwhile).
        await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition'));
        await add(page).click({ force: true });
        await expect(page.getByTestId('product-add-why')).toHaveText('Ja els tens tots a la cistella');
        await product(page).getByRole('button', { name: 'Amb què?: Nestea. Canvia-ho' }).click();
        await expect(mixer).toContainText('Queden 2');
        await page.waitForTimeout(400);
        await shot(page, 'b2-combinat-none-left');
      });

      test('a refusal above what the menu shows: «Nestea: en queden 7» on its line, «Deixa’n 7», then it goes', async ({ page }) => {
        await control(`stock/${SEED.stock.nestea}`, { remaining: 7 });
        const refresc = await menuEntry('Refresc');
        const variant = refresc.variants.find((candidate) => candidate.name === 'Nestea');
        if (variant === undefined) throw new Error('no Nestea');
        const cart = [{ id: 'line-0', menuEntryId: refresc.id, variantId: variant.id, optionIds: [], quantity: 9, note: null, seenUnitCents: 200 }];
        const ordering = {
          v: 1,
          checkout: { handover: 'pickup', name: '' },
          events: { [SEED.eventId]: { customer: null, cart, attempt: null, awaiting: null, usedAtMs: 1 } },
        };
        // At B3: every order says where the player is, pickups too (D499).
        const player = { v: 1, edition: '26', cards: [], sounds: null, araView: null, tilesTaught: null, gameId: null, table: 'k7m2q', place: null };
        await page.addInitScript(
          ({ ordering, player }) => {
            if (sessionStorage.getItem('w-seeded') !== null) return;
            localStorage.setItem('quina.ordering.v1', JSON.stringify(ordering));
            localStorage.setItem('quina.player.v1', JSON.stringify(player));
            sessionStorage.setItem('w-seeded', '1');
          },
          { ordering, player },
        );
        if (!REAL_STRIPE) await useFakeStripe(page, MOCK);
        await page.goto(`${PLAYER}?${comandesHint()}&open=bar&tab=cistella`);
        await expect(page.getByTestId('cart-screen')).toBeVisible();
        await page.getByTestId('pay-choices').locator('[data-option="cash"]').click();
        const button = page.getByTestId('order-button');
        await expect(button).toHaveText(/Demanar i pagar\s*18,00.€ en recollir-la/u);
        await button.click();
        await expect(page.getByTestId('cart-notice')).toHaveText('Nestea: en queden 7');
        const line = page.locator('.cart-line[data-problem]');
        await expect(line).toContainText('Nestea: en queden 7');
        await page.waitForTimeout(500);
        await shot(page, 'c1-refused-line');
        await line.getByRole('button', { name: 'Deixa’n 7' }).click();
        await expect(page.locator('.cart-line[data-problem]')).toHaveCount(0);
        await expect(button).toHaveText(/Demanar i pagar\s*14,00.€ en recollir-la/u);
        await button.click();
        await expect(page.locator('.sheet__title').last()).toHaveText(/Comanda \d+/u, { timeout: 20_000 });
      });
    });
  }
});
