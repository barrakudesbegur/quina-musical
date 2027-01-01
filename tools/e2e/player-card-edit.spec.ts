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
  await expect(page.locator('#ara-view-cartrons')).toBeFocused();
  await expect(page.locator('.player-card__name')).toHaveCount(0);
});

test('the compact editor keeps remove beside save and guards unsaved changes on dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, 'play&cards=123,57');
  await page.locator('.card-tile').first().tap();
  const edit = page.getByRole('button', { name: 'Editar el cartró #123' });
  await edit.tap();
  const actions = page.locator('.rename__actions');
  await expect(actions.getByRole('button')).toHaveCount(2);
  const remove = actions.getByRole('button', { name: 'Treure el cartró' });
  const save = actions.getByRole('button', { name: 'Desar' });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(save).toHaveAttribute('data-size', 'l');
  // Sample both controls on one frame, even while the drawer is sliding into place.
  const { bin, submit } = await actions.evaluate(el => ({
    bin: el.querySelector('.icon-button__piece')!.getBoundingClientRect(),
    submit: el.querySelector('.button__piece')!.getBoundingClientRect(),
  }));
  expect(Math.round(Math.min(bin.width, bin.height))).toBeGreaterThanOrEqual(48);
  expect(bin.height).toBeCloseTo(submit.height);
  expect(bin.right).toBeLessThan(submit.left);
  expect(bin.y + bin.height / 2).toBeCloseTo(submit.y + submit.height / 2);
  const name = page.locator('.rename .text-field__input');
  await name.fill('Prova');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pad-leave__continue')).toBeFocused();
  await page.locator('.pad-leave__continue').tap();
  await expect(name).toHaveValue('Prova');
  await page.keyboard.press('Escape');
  await page.locator('.pad-leave__discard').tap();
  await expect(edit).toBeFocused();
  await expect(page.locator('.player-card__name')).toHaveText('Àvia');
});

test('a single card stays unchanged and can still be edited and removed via Ajustos', async ({ page }) => {
  await open(page, 'play&cards=123&avisos=on');
  await expect(page.locator('.player-card__number')).toHaveText('#123');
  await expect(page.locator('.player-card button, .card-pop__edit')).toHaveCount(0);
  await page.getByTestId('open-settings').tap();
  const edit = page.locator('.menu__card-edit');
  await edit.tap();
  await page.locator('.rename .number-field__digits').fill('57');
  await page.locator('.rename .text-field__input').fill('Prova');
  await page.locator('.rename .icon-picker__option').nth(3).tap();
  await page.getByRole('button', { name: 'Desar' }).tap();
  await expect(page.locator('.player-card__number')).toHaveText('#57');
  await expect(page.locator('.player-card__name')).toHaveText('Prova');
  await expect(page.locator('.player-card')).toHaveAttribute('data-identity', '4');
  await edit.tap();
  await expect(page.locator('.rename .number-field__digits')).toHaveValue('57');
  await page.getByRole('button', { name: 'Treure el cartró' }).tap();
  await page.locator('.confirm__yes').tap();
  await expect(edit).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.empty-cards__write').first()).toBeVisible();
});

for (const [width, height] of [[320, 568], [390, 844]]) {
  test(`${width} × ${height} a preview stays read-only even when held, and the next explicit tap can edit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 'play&teach=peek');
    const countdown = page.locator('.card-pop__countdown');
    await expect(countdown).toHaveCSS('opacity', '1');
    const edit = page.locator('.card-pop__edit');
    await expect(edit).toHaveCount(0);
    await page.locator('.card-pop__card').tap();
    await expect(countdown).toBeHidden();
    await expect(edit).toHaveCount(0);
    await expect(page.locator('.drawer--rename')).toHaveCount(0);
    await page.touchscreen.tap(4, 4);
    await expect(page.locator('.card-pop')).toHaveCount(0);
    await page.locator('.tiles .card-tile').first().tap();
    await expect(edit).toHaveCSS('opacity', '1');
    const { card, action } = await page.locator('.card-pop').evaluate(el => ({
      card: el.querySelector('.player-card')!.getBoundingClientRect(),
      action: el.querySelector('.card-pop__edit')!.getBoundingClientRect(),
    }));
    expect(action.top).toBeGreaterThan(card.bottom);
    expect(action.bottom).toBeLessThanOrEqual(height);
    expect(action.height).toBeGreaterThanOrEqual(44);
    await edit.tap();
    await expect(page.locator('.drawer--rename')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(edit).toBeFocused();
    // Tap the backdrop beside the edit button, outside the physical card.
    await page.touchscreen.tap(action.left - 10, action.top + 10);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
}

test('keyboard users can edit an expanded card, then dismiss the editor and card separately', async ({ page }) => {
  await open(page, 'play&cards=123,57');
  const tile = page.locator('.tiles .card-tile').first();
  await tile.press('Enter');
  await expect(page.locator('.card-pop__card')).toBeFocused();
  const edit = page.locator('.card-pop__edit');
  await page.keyboard.press('Tab');
  await expect(edit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.drawer--rename')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  // Back on a native modal uses the same cancel request as Escape.
  await page.locator('.card-pop').evaluate(dialog => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test('renumbering closes the old card and preserves the tile location', async ({ page }) => {
  await open(page, 'play&cards=123,1');
  const tile = page.locator('.tiles .card-tile').first();
  await tile.tap();
  await page.locator('.card-pop__edit').tap();
  await page.locator('.rename .number-field__digits').fill('57');
  await page.getByRole('button', { name: 'Desar' }).tap();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(tile).toBeFocused();
  await tile.tap();
  await expect(page.locator('.player-card__number')).toHaveText('#57');
});

test('the expanded card keeps Editar reachable when the viewport changes', async ({ page }) => {
  await open(page, 'play&cards=123,57,1,7,90,120,31,43');
  await page.locator('.tiles .card-tile').first().tap();
  const edit = page.locator('.card-pop__edit');
  const dialog = page.locator('.card-pop');
  await expect(edit).toHaveCSS('opacity', '1');
  for (const [width, height] of [[428, 560], [468, 560], [500, 575], [430, 704], [460, 720]]) {
    await page.setViewportSize({ width, height });
    await expect(edit).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.ara__add')).toHaveCSS('opacity', '0');
    expect(await dialog.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
  }

  // Landscape cannot fit the whole card. Scroll the dialog without moving the tiles underneath.
  await page.setViewportSize({ width: 568, height: 320 });
  const scroll = () => page.locator('.player__scroll').evaluate(el => el.scrollTop);
  const before = await scroll();
  await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(edit).toBeInViewport({ ratio: 1 });
  expect(await scroll()).toBe(before);
  await edit.tap();
  await expect(page.locator('.drawer--rename')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.ara__add')).toHaveCSS('opacity', '1');
});
