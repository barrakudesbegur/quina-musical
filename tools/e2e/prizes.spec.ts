import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { REPO, startRelay } from './support/relay.ts';

test('Premis aligns the final hamper item and thanks the same sponsors as the introduction', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    // The test relay has no uploaded stickers. Exercise the logo and caption together.
    await page.route('**/media/*', (route) => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="white"/></svg>',
    }));
    await page.goto(relay.url + '/player/?demo=scheduleLive&open=premis');
    await expect(page.locator('.prize-bundle__title').last()).toHaveText('Lot de Nadal');
    const contents = page.locator('.prize-bundle__contents');
    await expect(contents.locator('li').last()).toHaveText('Samarreta de Barrakudes');
    await page.evaluate(() => document.fonts.ready);
    for (const [width, columns] of [[320, 1], [390, 2], [768, 3]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => contents.evaluate((list, count) => {
        const cells = Array.from(list.children, (el) => el.getBoundingClientRect());
        const last = cells.at(-1)!;
        const line = parseFloat(getComputedStyle(list).lineHeight);
        return {
          columns: cells.filter((cell) => cell.top === cells[0].top).length,
          aligned: Math.abs(last.left - cells[(cells.length - 1) % count].left) < 1,
          fillsRow: Math.abs(last.right - cells[count - 1].right) < 1,
          singleLine: last.height <= Math.ceil(line),
        };
      }, columns)).toEqual({ columns, aligned: true, fillsRow: true, singleLine: true });
    }
    const sponsors = page.locator('.prizes__page .sponsor-list');
    await expect(sponsors.getByRole('button', { name: /Ivan Gastronomic/ })).toHaveCount(1);
    await expect(sponsors.getByRole('button', { name: /Ricard Cuadrado/ })).toHaveCount(1);
    await expect(sponsors.locator('.sponsor-list__name')).toHaveText(['Ivan Gastronomic', 'Ricard Cuadrado Construccions i Reformes']);

    const plan = fs.readFileSync(path.join(REPO, 'data/editions/2026.plan.json'), 'utf8');
    await page.addInitScript((json) => localStorage.setItem('quina.plan.v1', json), plan);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(relay.url + '/console/?demo=openingIntro');
    await page.getByRole('tab', { name: 'Gràcies' }).click();
    const names = page.getByTestId('round-prizes').locator('.sponsor-names li');
    await expect(names).toHaveCount(21);
    await expect(names.filter({ hasText: 'Ivan Gastronomic' })).toHaveCount(1);
    await expect(names.filter({ hasText: 'Ricard Cuadrado' })).toHaveCount(1);
    await page.getByRole('tab', { name: 'Premis' }).click();
    await expect(names).toHaveText(['Croack', 'VillasBegur']);
  } finally {
    await relay.stop();
  }
});
