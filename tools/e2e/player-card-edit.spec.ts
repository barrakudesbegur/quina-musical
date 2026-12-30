import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { REPO, startRelay, type Relay } from './support/relay.ts';

test.skip(!fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html')), 'needs the UI build');
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });

let relay: Relay;
test.beforeAll(async () => { relay = await startRelay(); });
test.afterAll(async () => { await relay?.stop(); });

async function open(page: Page, demo: string) {
  await page.goto(relay.url + '/player/?view=cartrons&demo=' + demo);
  await expect(page.locator('.ara[data-view="cartrons"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('the expanded card editor confirms the saved card and keeps the whole draft on cancel', async ({ page }) => {
  await open(page, 'play&cards=123,57');
  await page.locator('.card-tile').first().tap();
  const edit = page.getByRole('button', { name: 'Editar el cartró #123' });
  await edit.tap();
  const number = page.locator('.rename .number-field__digits');
  const name = page.locator('.rename .text-field__input');
  const remove = page.getByRole('button', { name: 'Treure el cartró' });
  await number.fill('57');
  await name.fill('Prova');
  await page.locator('.rename .icon-picker__option').nth(3).tap();
  await remove.tap();
  const confirm = page.locator('.drawer--remove');
  await expect(confirm).toContainText('Treure el cartró #123?');
  await expect(confirm).toContainText('Àvia');
  await confirm.locator('.confirm__no').tap();
  await expect(remove).toBeFocused();
  await expect(number).toHaveValue('57');
  await expect(name).toHaveValue('Prova');
  await expect(page.locator('.rename input[type=radio]:checked')).toHaveValue('4');
  await remove.tap();
  await confirm.locator('.confirm__yes').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.player-card__number')).toHaveText('#57');
  await expect(page.locator('.player-card__edit')).toBeFocused();
  await expect(page.locator('.player-card__name')).toHaveCount(0);
});

test('one card can be edited directly, revisited in Ajustos, and removed from the phone', async ({ page }) => {
  await open(page, 'play&cards=123&avisos=on');
  const edit = page.locator('.player-card__edit');
  await edit.tap();
  await page.locator('.rename .number-field__digits').fill('57');
  await page.locator('.rename .text-field__input').fill('Prova');
  await page.locator('.rename .icon-picker__option').nth(3).tap();
  await page.getByRole('button', { name: 'Desar' }).tap();
  await expect(edit).toBeFocused();
  await expect(page.locator('.player-card__number')).toHaveText('#57');
  await expect(page.locator('.player-card__name')).toHaveText('Prova');
  await expect(page.locator('.player-card')).toHaveAttribute('data-identity', '4');
  await page.getByTestId('open-settings').tap();
  await page.locator('.menu__card-edit').tap();
  await expect(page.locator('.rename .number-field__digits')).toHaveValue('57');
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--rename')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer--ajustos')).toHaveCount(0);
  await edit.tap();
  await page.getByRole('button', { name: 'Treure el cartró' }).tap();
  await page.locator('.confirm__yes').tap();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.empty-cards__write').first()).toBeFocused();
});

for (const [width, height] of [[320, 568], [390, 844]]) {
  test(`${width} × ${height} tapping where Edit will be first holds the preview`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 'play&teach=peek');
    await expect(page.locator('.card-pop__countdown')).toHaveCSS('opacity', '1');
    const edit = page.locator('.player-card__edit');
    await expect(edit).toBeHidden();
    const spot = await edit.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.touchscreen.tap(spot.x, spot.y);
    await expect(edit).toBeVisible();
    await expect(page.locator('.drawer--rename')).toHaveCount(0, { timeout: 1000 });
    await edit.tap();
    await expect(page.locator('.drawer--rename')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(edit).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
}

test('keyboard users can hold a preview, edit, then dismiss the editor and card separately', async ({ page }) => {
  await open(page, 'play&teach=peek');
  await expect(page.locator('.card-pop__countdown')).toHaveCSS('opacity', '1');
  const edit = page.locator('.player-card__edit');
  await page.keyboard.press('Tab');
  await expect(edit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.drawer--rename')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  // Back on a native modal uses the same cancel request as Escape.
  await page.locator('.card-pop').evaluate(dialog => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});
