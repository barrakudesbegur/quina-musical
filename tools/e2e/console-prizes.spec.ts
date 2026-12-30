import { expect, test } from '@playwright/test';
import { startRelay } from './support/relay.ts';

test('private prize lookup, shortcut and return to a winner with edits in progress', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const viewport of [{ width: 1024, height: 768 }, { width: 390, height: 680 }]) {
      await page.setViewportSize(viewport);
      await page.goto(relay.url + '/console/?demo=play');
      const guide = page.locator('.script-dialog');
      const open = page.getByTestId('script-open');
      await open.click();
      await guide.getByRole('tab', { name: 'Horari' }).click();
      await page.keyboard.press('ArrowRight');
      await expect(guide.getByRole('tab', { name: 'Premis' })).toBeFocused();
      const panel = guide.getByTestId('script-prizes');
      await expect(panel.getByRole('heading', { name: 'Premis de la Quina 3' })).toBeVisible();
      await panel.getByRole('button', { name: 'Desgraciat' }).click();
      await expect(panel.getByTestId('prize-list')).toHaveAttribute('data-kind', 'desgraciat');
      await expect(panel.locator('[data-prize="line"]')).toHaveCount(0);
      await panel.getByRole('button', { name: 'Quina Especial' }).click();
      await expect(panel.getByTestId('prize-list')).toHaveAttribute('data-kind', 'special');
      await expect(panel.getByText('Revelar premis')).toHaveCount(0);
      await guide.getByRole('tab', { name: 'Benvinguda' }).click();
      await page.keyboard.press('Escape');
      await expect(guide).toBeHidden();

      await page.locator('.open-prizes').click();
      const drawer = page.locator('#show-winners');
      const search = drawer.getByPlaceholder('Cerca per cartró, nom o ronda');
      await search.fill('77');
      await drawer.getByRole('button', { name: /^Cartró 77/ }).click();
      const name = drawer.locator('[name=winner]');
      const notes = drawer.locator('[name=notes]');
      await name.fill('Prova');
      await notes.fill('Assaig');
      const shortcut = drawer.getByTestId('winner-prizes');
      await shortcut.scrollIntoViewIfNeeded();
      await shortcut.focus();
      const top = () => drawer.locator('.ledgerlist').evaluate(el => el.scrollTop);
      const before = await top();
      if (viewport.width < 500) expect(before).toBeGreaterThan(0);
      await page.keyboard.press('Enter');
      await expect(panel.getByRole('heading', { name: 'Premis de la Quina 2' })).toBeVisible();
      await panel.getByRole('button', { name: 'Quina Especial' }).click();
      for (const key of ['PageDown', 'ArrowRight', '+']) await page.keyboard.press(key);
      if (viewport.width < 500) await page.keyboard.press('Escape');
      else await guide.getByRole('button', { name: 'Torna a Guanyadors' }).click();
      await expect(guide).toBeHidden();
      await expect(shortcut).toBeFocused();
      await expect(search).toHaveValue('77');
      await expect(name).toHaveValue('Prova');
      await expect(notes).toHaveValue('Assaig');
      expect(await top()).toBe(before);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();

      await open.click();
      await expect(guide.getByRole('tab', { name: 'Benvinguda' })).toHaveAttribute('aria-selected', 'true');
      const sent = await page.evaluate(() => (window as { __quinaDemoLog?: { cmd?: string }[] }).__quinaDemoLog?.map(c => c.cmd) ?? []);
      expect(sent.filter(cmd => cmd !== 'winnerInfo')).toEqual([]);
    }
  } finally {
    await relay.stop();
  }
});
