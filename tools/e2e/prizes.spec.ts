import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { REPO, startRelay } from './support/relay.ts';

test('Premis ends with a full-width hamper item and thanks the same sponsors as the introduction', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(relay.url + '/player/?demo=scheduleLive&open=premis');
    await expect(page.locator('.prize-bundle__title').last()).toHaveText('Lot de Nadal');
    const contents = page.locator('.prize-bundle__contents');
    await expect(contents.locator('li').last()).toHaveText('Samarreta de Barrakudes');
    await page.evaluate(() => document.fonts.ready);
    expect(await contents.evaluate((list) => {
      const first = list.firstElementChild!;
      const last = list.lastElementChild!;
      return last.clientWidth > first.clientWidth && last.clientHeight <= Math.ceil(parseFloat(getComputedStyle(last).lineHeight));
    })).toBe(true);
    const sponsors = page.locator('.prizes__page .sponsor-list');
    await expect(sponsors.getByRole('button', { name: /Ivan Gastronomic/ })).toHaveCount(1);
    await expect(sponsors.getByRole('button', { name: /Ricard Cuadrado/ })).toHaveCount(1);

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
