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
      const active = panel.locator('[data-ring="gold"]');
      await expect(panel.getByRole('article')).toHaveCount(8);
      await expect(active.getByRole('heading', { name: 'Premis de la Quina 3' })).toBeInViewport();
      await panel.getByRole('button', { name: 'Desgraciat' }).press('Enter');
      await expect(active).toBeFocused();
      await expect(active.getByTestId('prize-list')).toHaveAttribute('data-kind', 'desgraciat');
      await expect(active.locator('[data-prize="line"]')).toHaveCount(0);
      await panel.getByRole('button', { name: 'Quina Especial' }).click();
      await expect(active.getByTestId('prize-list')).toHaveAttribute('data-kind', 'special');
      await expect(active.getByRole('heading').first()).toBeInViewport();
      await expect(panel.getByRole('article')).toHaveCount(8);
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
      await expect(active).toBeFocused();
      await expect(active.getByRole('heading', { name: 'Premis de la Quina 2' })).toBeInViewport();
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

test.describe('the full prize index', () => {
  test.use({ hasTouch: true });

  for (const [width, height] of [[1194, 834], [320, 568]]) {
    test(`${width} × ${height} keeps every round and returns to a selected card after scrolling`, async ({ page }) => {
      const relay = await startRelay();
      try {
        await page.setViewportSize({ width, height });
        if (width === 320) await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(relay.url + '/console/?demo=hoursLate');
        await page.getByTestId('script-open').tap();
        await page.locator('.script-dialog').getByRole('tab', { name: 'Premis' }).tap();
        const panel = page.getByTestId('script-prizes');
        const index = panel.getByRole('group', { name: 'Ronda' });
        const cards = panel.getByRole('article');
        const selected = panel.locator('[data-ring="gold"]');
        await expect(cards).toHaveCount(12);
        await expect(selected).toBeFocused();
        await expect(selected.getByRole('heading', { name: 'Premis de la Quina 7' })).toBeInViewport();
        const positions = await cards.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect()));
        expect(positions[1].top === positions[0].top).toBe(width > 320);
        if (width === 320) {
          const rows = await index.getByRole('button').evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().top));
          expect(rows.filter(y => y === rows[0])).toHaveLength(6);
          expect(new Set(rows).size).toBe(2);
        }

        const last = index.getByRole('button', { name: 'Quina Especial' });
        await last.tap();
        await expect(cards.last()).toBeFocused();
        await expect(cards.last().getByRole('heading').first()).toBeInViewport({ ratio: 1 });
        const list = panel.locator('.guide-prizes__cards');
        expect(await list.evaluate(el => el.scrollWidth)).toBe(await list.evaluate(el => el.clientWidth));
        await list.evaluate(el => { el.scrollTop = 0; });
        await expect(cards.first().getByRole('heading').first()).toBeInViewport();
        await expect(index).toBeInViewport({ ratio: 1 });
        await last.tap();
        await expect(cards.last().getByRole('heading').first()).toBeInViewport({ ratio: 1 });
        await expect(cards.last()).toBeFocused();
        await expect(cards).toHaveCount(12);
      } finally {
        await relay.stop();
      }
    });
  }
});
