// Regressions at tablet sizes: celebrating must not push anything down, and the FX grid
// shares one frame with either host (the Effects tab in play, a panel during breaks).
import { expect, test } from '@playwright/test';
import { startRelay } from './support/relay.ts';

test('tablet console keeps the music panel height and draws a single frame around effects', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const viewport of [{ width: 1024, height: 768 }, { width: 820, height: 1180 }]) {
      await page.setViewportSize(viewport);
      let breakHeight = 0;
      for (const scene of ['interval', 'celebration', 'celebrationBingo', 'play']) {
        await page.goto(relay.url + '/console/?demo=' + scene);
        await page.locator('.console__main').waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (scene === 'play') {
          await page.getByRole('tab', { name: /Efectes/ }).click();
        } else {
          const height = await page.locator('.interval-music').evaluate((el) => el.getBoundingClientRect().height);
          if (scene === 'interval') breakHeight = height;
          else {
            expect(height).toBe(breakHeight);
            const status = page.locator('.celebration-panel__head [role="status"]');
            await expect(status).toHaveCount(1);
            const field = page.locator('.winner-form input').first();
            const top = await field.evaluate((el) => el.getBoundingClientRect().top);
            await field.fill('Maria');
            expect(await field.evaluate((el) => el.getBoundingClientRect().top)).toBe(top);
            const buttons = page.locator('.interval-music .win-music button');
            await expect(buttons).toHaveCount(3);
            expect(await buttons.evaluateAll((els) => els.every((el) =>
              el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))).toBe(true);
          }
        }
        if (scene === 'play' || scene === 'interval') {
          const pad = page.locator('.sound-pad:visible').first();
          await expect(pad).toHaveCSS('border-top-width', '0px');
          await expect(pad).toHaveCSS('box-shadow', 'none');
          if (scene === 'play') {
            expect(await pad.evaluate((el) => getComputedStyle(el.closest('.tabs')!, '::after').content)).toBe('none');
          }
          expect(await pad.evaluate((el) => {
            const frame = getComputedStyle(el.closest('.panel, .tabs__panel')!);
            const radius = parseFloat(frame.borderTopLeftRadius) - parseFloat(frame.borderTopWidth);
            return radius > 0 && parseFloat(getComputedStyle(el.firstElementChild!).borderTopLeftRadius) === radius
              && parseFloat(getComputedStyle(el.lastElementChild!).borderBottomRightRadius) === radius;
          })).toBe(true);
        }
      }
      for (const scene of ['checkStarted', 'checkTwo']) {
        await page.goto(relay.url + '/console/?demo=' + scene);
        const grid = page.locator('.check-grid');
        await grid.waitFor();
        await page.evaluate(() => document.fonts.ready);
        expect(await grid.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
        if (scene === 'checkStarted') {
          await expect(page.locator('.check-board__back')).toBeEnabled();
          await expect(page.locator('.check-board__back')).toContainText('Descarta el cartró');
        }
      }
    }
  } finally {
    await relay.stop();
  }
});
