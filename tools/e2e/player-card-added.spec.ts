import { expect, test } from '@playwright/test';
import { startRelay } from './support/relay.ts';

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });

test('adding a card keeps the confirmation and its footer together on a small phone', async ({ page }) => {
  const relay = await startRelay();
  try {
    const open = async (cards: string) => {
      await page.goto(relay.url + '/player/?demo=play&view=cartrons&open=pad&cards=' + cards);
      await page.locator('.number-pad').waitFor();
      await page.evaluate(() => document.fonts.ready);
    };
    const footer = page.locator('.number-pad__footer');
    const again = footer.getByRole('button', { name: 'Un altre' });
    const done = footer.getByRole('button', { name: 'Fet' });
    const marks = page.locator('.pad-saved__mark-item');
    async function save(id: number) {
      for (const digit of String(id)) await page.locator(`.number-pad__keys [data-key="${digit}"]`).tap();
      await footer.getByRole('button', { name: 'Desar' }).tap();
      await expect(done).toBeFocused();
      await expect(page.locator('.pad-saved__title')).toHaveText(`Cartró #${id} afegit!`);
      await expect(done).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.locator('.drawer--pad .sheet__body, .pad-saved').evaluateAll(nodes =>
        nodes.every(el => el.scrollHeight === el.clientHeight && el.scrollWidth === el.clientWidth),
      )).toBe(true);
    }

    await open('none');
    await save(128);
    await expect(page.locator('.pad-saved__yours')).toHaveCount(0);
    await expect(footer.getByRole('group', { name: 'Afegir un altre cartró?' })).toBeVisible();
    await expect(again).toBeInViewport({ ratio: 1 });
    await again.tap();
    await save(123);
    await expect(marks).toHaveCount(2);
    await expect(footer.getByRole('group', { name: 'Afegir un altre cartró?' })).toBeVisible();
    await done.tap();
    await expect(page.locator('.drawer--pad')).toHaveCount(0);

    await open(Array.from({ length: 29 }, (_, i) => i + 1).join(','));
    await page.locator('.number-pad__name input').fill('WWWWWWWWWWWWWWWWWWWW');
    await save(128);
    await expect(marks).toHaveCount(30);
    await expect(again).toHaveCount(0);
    await expect(footer).toContainText('Ja en tens 30, que és el màxim.');
    await expect(page.locator('.pad-saved__disc')).toBeInViewport({ ratio: 1 });
    await expect(marks.last()).toBeInViewport({ ratio: 1 });
    await done.tap();
    await expect(page.locator('.drawer--pad')).toHaveCount(0);
  } finally {
    await relay.stop();
  }
});
