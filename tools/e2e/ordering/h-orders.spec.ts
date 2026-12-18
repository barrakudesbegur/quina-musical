// Agent H's flows against the comandes mock (UX.md § 3.6–§ 3.8, § 3.11, § 4.6, § 4.7, § 5), at 390×844 and 360×780:
// the Comandes tab's states (empty, the list, offline, a list that didn't load); an order made ready, taken and handed
// over by the bar, live on its Order page and on the home (the live order pill and its alert, the drawers' banner);
// cancelling, unpaid and
// paid (refunded), refused with «Demana-ho a la barra.» when the bar took a payment, rejected by the bar; an order
// left unpaid expiring (the PayOrder's Stripe elements going with it); «Repeteix»; «Afegeix el cartró»; «Activa el
// so». On the shared stack (stack.ts): `npm run test:e2e:ordering -- h-orders`.
import { expect, test } from '@playwright/test';
import { SEED } from '../../comandes-mock/seed.ts';
import { Bar, PHONES, openBar, openPlayer, phone, realErrors, shot, theNumber } from './h-support.ts';
import { MOCK } from './stack.ts';

test.describe.configure({ mode: 'serial' });

const bar = new Bar();

test.beforeEach(async () => {
  await bar.reset();
});

const status = (page: import('@playwright/test').Page) => page.getByTestId('order-status');

/** The open order's card: its page slides in (`bar-push`). */
async function openOrder(page: import('@playwright/test').Page): Promise<void> {
  await page.getByTestId('order-card').click();
  await page.getByTestId('order-page').last().waitFor();
  await page.waitForTimeout(500);
}

for (const { name, viewport } of PHONES) {
  test.describe(`at ${name}`, () => {
    test('Comandes with no orders: empty, and «Veure el menú» goes to the menu', async ({ browser }) => {
      const { context, page, errors } = await phone(browser, viewport, null);
      await openPlayer(page);
      await openBar(page);
      await page.locator('#bar-tab-orders').click();
      await expect(page.getByTestId('orders-empty')).toContainText('Encara no has demanat res.');
      await shot(page, `${name}-01-orders-empty`);
      await page.getByRole('button', { name: 'Veure el menú' }).click();
      await expect(page.locator('#bar-tab-menu')).toHaveAttribute('aria-selected', 'true');
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('a delivery made ready, taken and handed over: live on its page and on the home', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const card = await bar.entry(SEED.cards.normal.entryId);
      const placed = await bar.place([{ entry: beer, quantity: 2 }, { entry: card, quantity: 1 }], { token: null, handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } } });
      const n = String(placed.order.number);
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      // The live order pill between the corners owns the order; the corner shows only the cart (empty: no badge).
      await expect(page.getByTestId('order-pill')).toHaveAttribute('data-moment', 'making');
      await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra');
      await openBar(page);
      // An open order: the drawer opens on Comandes.
      await expect(page.locator('#bar-tab-orders')).toHaveAttribute('aria-selected', 'true');
      // Its row (5 Dec): the state in the pill's word and what's next; the products are on its page.
      await expect(page.getByTestId('order-card').getByTestId('order-row-state')).toHaveText('En marxa');
      await expect(page.getByTestId('order-card').getByTestId('order-row-hint')).toHaveText('La barra la prepara');
      await expect(page.locator('#bar-tab-orders')).toHaveAccessibleName('Comandes, 1 oberta');
      await shot(page, `${name}-02-orders-now`);

      await openOrder(page);
      await expect(page.locator('.drawer--bar .sheet__title')).toHaveText(`Comanda ${n}`);
      await expect(status(page)).toHaveText('La barra ja la prepara.');
      await expect(page.locator('.order-page .status-steps__step[aria-current="step"]')).toContainText('Rebuda');
      // The beer's line carries the menu's «18» mark beside its name; the card's doesn't.
      await expect(page.locator('.order-page__line', { hasText: 'Estrell' }).getByRole('img', { name: 'Només per a majors d’edat' })).toBeVisible();
      await expect(page.locator('.order-page__line', { hasText: 'Cartró' }).locator('.adults-mark')).toHaveCount(0);
      // Each line shows its product's sticker, as the menu does.
      await expect(page.locator('.order-page__line', { hasText: 'Estrell' }).locator('.order-page__sticker img')).toHaveCount(1);
      await expect(page.locator('.order-page__line', { hasText: 'Cartró' }).locator('.order-page__sticker img')).toHaveCount(1);
      await shot(page, `${name}-03-order-placed`);

      await bar.step(placed.order.id, 'ready');
      await expect(status(page)).toHaveText('Llesta! Te la portaran.');
      await expect(page.locator('.order-page .status-steps__step[aria-current="step"]')).toContainText('Llesta');
      // Its own page shows it: no banner over it.
      await expect(page.locator('.drawer--bar .sheet__banner [data-testid="order-banner"]')).toHaveCount(0);
      await shot(page, `${name}-04-order-ready-delivery`);

      // Closed, the bar takes it: «De camí» on the home, the pill's alert.
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.locator('.drawer--bar[open]')).toHaveCount(0);
      // The drawer has left the app's stack too (its slide is over): the pill is the home's again.
      await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
      await bar.step(placed.order.id, 'taken');
      const pill = page.getByTestId('order-pill');
      await expect(pill).toHaveAttribute('data-moment', 'onItsWay');
      await expect(pill).toHaveAttribute('data-expanded', 'true');
      await expect(pill).toContainText('De camí: Estrelles');
      await expect(pill).toContainText('Arriba a la taula B3');
      await expect(page.getByTestId('order-news')).toHaveText(`Comanda ${n}. De camí: Estrelles i Cartró normal. Arriba a la taula B3.`);
      await page.waitForTimeout(700);
      await shot(page, `${name}-05-home-on-its-way-pill`);
      await pill.click();
      await expect(status(page)).toHaveText('De camí: arriba a la taula B3.');
      // The drawer covers the pill (the user, 4 Dec): it stays on the home, never drawn in the drawer.
      await expect(page.locator('dialog[open] [data-testid="order-pill"]')).toHaveCount(0);

      await bar.step(placed.order.id, 'handed-over');
      await expect(status(page)).toHaveText('Lliurada.');
      await expect(page.locator('.order-page .status-steps__step[aria-current="step"]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Repeteix' })).toBeVisible();
      await expect(page.getByTestId('cancel-order')).toHaveCount(0);
      await page.locator('.drawer--bar .sheet__body').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
      await shot(page, `${name}-06-order-handed-over-with-card`);

      // Q8: the card bought at the bar, into the player's cards: a link on the card's line, with no sub-line.
      const addCard = page.locator('.order-page__line', { hasText: 'Cartró' }).getByTestId('add-card');
      await expect(addCard).toHaveAccessibleName('Afegeix el cartró');
      await expect(page.getByTestId('order-page').last()).not.toContainText('Escaneja');
      await addCard.click();
      await expect(page.locator('.drawer--pad[open]')).toBeVisible();
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('a pickup made ready on the home: the pill, the corner, and the pill opens the order', async ({ browser }) => {
      const water = await bar.entry('Aigua');
      const placed = await bar.place([{ entry: water, quantity: 1 }], { token: null });
      const n = String(placed.order.number);
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await bar.step(placed.order.id, 'ready');
      const pill = page.getByTestId('order-pill');
      await expect(pill).toHaveAttribute('data-moment', 'readyPickup');
      await expect(pill).toContainText('Llest: Aigua');
      await expect(pill).toContainText(`Passa a la barra i digues ${theNumber(Number(n))}`);
      // It asks for the player (the user, 3 Dec): open until they look, and its name says what a tap does.
      await expect(pill).toHaveAttribute('data-sticky', 'true');
      await expect(pill).toHaveAccessibleName(`Comanda ${n}. Llest: Aigua. Passa a la barra i digues ${theNumber(Number(n))}. Toca per veure-la.`);
      await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra');
      await page.waitForTimeout(700);
      await shot(page, `${name}-07-home-ready-pill`);

      // With another drawer open, the drawer covers the pill: the drawer's flat banner says it, «Veure ›» its one action.
      await page.getByTestId('corner-info').click();
      await expect(page.locator('.drawer--info .sheet__banner [data-testid="order-banner"]')).toBeVisible();
      // The drawer covers the pill (the user, 4 Dec): it stays on the home, never drawn in the drawer.
      await expect(page.locator('dialog[open] [data-testid="order-pill"]')).toHaveCount(0);
      await page.waitForTimeout(500);
      await shot(page, `${name}-08-info-ready-banner`);
      await page.locator('.drawer--info .sheet__banner').getByRole('button', { name: `Veure la comanda ${n}` }).click();
      await expect(status(page)).toHaveText(`Llesta! Passa a la barra i digues ${theNumber(Number(n))}.`);
      await shot(page, `${name}-09-order-ready-pickup`);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('cancelling an unpaid order: the Dialog, the stamp at once, then «Abans»', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      const n = String(placed.order.number);
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await openOrder(page);
      await page.getByTestId('cancel-order').click();
      const dialog = page.getByRole('alertdialog', { name: `Cancel·lar la comanda ${n}?` });
      await expect(dialog).toBeVisible();
      await expect(dialog).not.toContainText('Te’l retornem');
      await expect(dialog.getByRole('button', { name: 'No, la vull' })).toBeFocused();
      await page.waitForTimeout(400);
      await shot(page, `${name}-10-cancel-dialog`);
      await dialog.getByRole('button', { name: 'Sí, cancel·la-la' }).click();
      await expect(page.locator('.order-page__stamp')).toContainText('Cancel·lada');
      await expect(status(page)).toHaveText('Cancel·lada. L’has cancel·lada tu.');
      await page.waitForTimeout(400);
      await shot(page, `${name}-11-cancelled`);
      await page.locator('.drawer--bar .sheet__back').click();
      await page.waitForTimeout(500);
      const row = page.getByTestId('past-order').first();
      await expect(row.locator('.number-disc')).toContainText(String(n));
      await expect(row.getByTestId('order-row-state')).toHaveText('Cancel·lada');
      await expect(row.getByRole('button', { name: 'Torna a demanar' })).toBeVisible();
      await expect(page.getByTestId('order-card')).toHaveCount(0);
      await shot(page, `${name}-12-orders-before`);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('cancelling an order paid on the phone: «Te’l retornem a la targeta.», then «Retornada»', async ({ browser }) => {
      const combinat = await bar.entry('Clara');
      const placed = await bar.place([{ entry: combinat, quantity: 2 }], { token: null, payNow: true });
      await bar.step(placed.order.id, 'pay');
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await openOrder(page);
      await expect(page.locator('.order-page__chip')).toHaveText('Pagada');
      await page.getByTestId('cancel-order').click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toContainText('Te’l retornem a la targeta.');
      await dialog.getByRole('button', { name: 'Sí, cancel·la-la' }).click();
      await expect(status(page)).toHaveText('Cancel·lada. L’has cancel·lada tu.');
      await expect(page.locator('.order-page__chip')).toHaveText('Retornada');
      await shot(page, `${name}-13-cancelled-refunded`);
      const { orders } = (await (await fetch(`${MOCK}/_mock/orders`)).json()) as { orders: { id: string; refunded: boolean; refunds: unknown[] }[] };
      const after = orders.find((o) => o.id === placed.order.id);
      expect(after?.refunded).toBe(true);
      expect(after?.refunds.length).toBe(1);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('a cancel refused because the bar took a payment: «Demana-ho a la barra.», the stamp lifts off', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      // A member takes the money in cash at the bar.
      await bar.step(placed.order.id, 'pay');
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await openOrder(page);
      await page.getByTestId('cancel-order').click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, cancel·la-la' }).click();
      await expect(page.getByRole('alert')).toHaveText('Demana-ho a la barra.');
      await expect(page.locator('.order-page__stamp')).toHaveCount(0);
      await expect(status(page)).toHaveText('La barra ja la prepara.');
      await shot(page, `${name}-14-cancel-needs-bar`);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('rejected by the bar while its page shows: its reason, stamped', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await openOrder(page);
      await bar.step(placed.order.id, 'reject', { reason: 'Se’ns ha acabat el gel' });
      await expect(status(page)).toHaveText('Cancel·lada. La barra diu: Se’ns ha acabat el gel');
      await expect(page.locator('.order-page__stamp')).toContainText('Cancel·lada');
      await page.waitForTimeout(400);
      await shot(page, `${name}-15-rejected`);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('left unpaid: the minutes to pay, then expired, with «Torna a demanar»', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null, payNow: true });
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra');
      await openOrder(page);
      await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('La teva comanda');
      await expect(status(page)).toContainText('Falta pagar-la');
      await expect(page.getByTestId('order-status-sub')).toHaveText('Caduca d’aquí a 15 min');
      await expect(page.locator('.order-page__chip')).toHaveText('Per pagar · 2,50 €');
      // The pay area with its card form (Stripe's elements, the stand-in for the mock's `pk_test_mock`).
      await expect(page.getByTestId('pay-order')).toBeVisible();
      await shot(page, `${name}-16-awaiting-payment`);
      // Its 15 minutes run out (the mock's timer, at once): the pay area goes, Stripe's elements with it, and the
      // page finishes the update: «Torna a demanar», no «Cancel·la la comanda».
      await bar.step(placed.order.id, 'expire');
      await expect(status(page)).toHaveText('Caducada. No s’ha pagat a temps. No t’hem cobrat res.');
      await expect(page.locator('.order-page__stamp')).toContainText('Caducada');
      await expect(page.getByRole('button', { name: 'Torna a demanar' })).toBeVisible();
      await expect(page.getByTestId('cancel-order')).toHaveCount(0);
      await expect(page.getByTestId('pay-order')).toHaveCount(0);
      await page.waitForTimeout(400);
      await shot(page, `${name}-17-expired`);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('«Repeteix» refills the cart and opens the Cistella', async ({ browser }) => {
      const water = await bar.entry('Aigua');
      const placed = await bar.place([{ entry: water, quantity: 3 }], { token: null });
      await bar.step(placed.order.id, 'ready');
      await bar.step(placed.order.id, 'handed-over');
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await openBar(page);
      await page.locator('#bar-tab-orders').click();
      const row = page.getByTestId('past-order').first();
      await expect(row.locator('.number-disc')).toContainText(String(placed.order.number));
      await expect(row.getByTestId('order-row-state')).toHaveText('Recollida');
      await expect(row.getByTestId('order-row-stickers').locator('.order-row__sticker')).toHaveCount(1);
      await shot(page, `${name}-18-orders-before-handed-over`);
      await row.getByRole('button', { name: 'Repeteix' }).click();
      await expect(page.locator('.drawer--bar .sheet__title')).toHaveText('Cistella');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('corner-bar')).toHaveAttribute('aria-label', 'Barra: 3 a la cistella');
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('loading: «Carregant les comandes…» over two still skeleton cards', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      // The orders' GET and the customer stream are slow to answer.
      let holding = true;
      await page.route(/\/v1\/events\/[^/]+\/(orders(\?|$)|customers\/me\/stream)/, async (route) => {
        while (holding && route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 100));
        await route.fallback();
      });
      await openPlayer(page);
      await openBar(page);
      await page.locator('#bar-tab-orders').click();
      await expect(page.getByTestId('orders')).toContainText('Carregant les comandes…');
      await expect(page.locator('.orders__skeleton')).toHaveCount(2);
      await page.waitForTimeout(400);
      await shot(page, `${name}-22-orders-loading`);
      holding = false;
      await expect(page.getByTestId('order-card')).toBeVisible();
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });

    test('offline: the last orders, marked stale; a list that didn’t load: «Torna-ho a provar»', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      // Neither the orders' GET nor the customer stream answers; then «Torna-ho a provar» reads them (the stream still
      // down, so the list is the retry's).
      let failing = true;
      let streamDown = true;
      await page.route(/\/v1\/events\/[^/]+\/orders(\?|$)/, (route) => (failing && route.request().method() === 'GET' ? route.abort() : route.fallback()));
      await page.route(/\/v1\/events\/[^/]+\/customers\/me\/stream/, (route) => (streamDown ? route.abort() : route.fallback()));
      await openPlayer(page);
      await openBar(page);
      await page.locator('#bar-tab-orders').click();
      await expect(page.getByRole('alert')).toContainText('No s’han pogut carregar les comandes.');
      await shot(page, `${name}-19-orders-error`);
      failing = false;
      await page.getByRole('button', { name: 'Torna-ho a provar' }).click();
      await expect(page.getByTestId('order-card')).toBeVisible();
      streamDown = false;

      await context.setOffline(true);
      await expect(page.locator('.orders[data-stale]')).toBeVisible();
      await expect(page.locator('.orders')).toContainText('Sense connexió');
      await page.waitForTimeout(300);
      await shot(page, `${name}-20-orders-offline`);
      await context.setOffline(false);
      await expect(page.locator('.orders[data-stale]')).toHaveCount(0, { timeout: 15_000 });
      expect(realErrors(errors).filter((e) => !/Failed to fetch|NetworkError|ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
      await context.close();
    });

    test('«Activa el so» shows only while «Sons» is off, and turns it on', async ({ browser }) => {
      const beer = await bar.entry('Birra');
      const placed = await bar.place([{ entry: beer, quantity: 1 }], { token: null });
      const { context, page, errors } = await phone(browser, viewport, placed.customer ?? null);
      await openPlayer(page);
      await page.getByRole('button', { name: 'Ajustos' }).click();
      await page.getByRole('switch', { name: 'Sons' }).click();
      await page.keyboard.press('Escape');
      await openBar(page);
      await openOrder(page);
      const soundOn = page.getByTestId('sound-on');
      await expect(soundOn).toBeVisible();
      await shot(page, `${name}-21-sound-on-row`);
      await soundOn.click();
      await expect(soundOn).toHaveCount(0);
      expect(realErrors(errors)).toEqual([]);
      await context.close();
    });
  });
}
