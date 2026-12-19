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
          expect(await pad.evaluate((el) => {
            const frame = getComputedStyle(el.closest('.panel, .tabs__panel')!);
            const radius = parseFloat(frame.borderTopLeftRadius) - parseFloat(frame.borderTopWidth);
            return radius > 0 && parseFloat(getComputedStyle(el.firstElementChild!).borderTopLeftRadius) === radius
              && parseFloat(getComputedStyle(el.lastElementChild!).borderBottomRightRadius) === radius;
          })).toBe(true);
        }
      }
    }
  } finally {
    await relay.stop();
  }
});
