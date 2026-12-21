import { expect, test } from '@playwright/test';
import { hasPreparedRepertoire, startRelay } from './support/relay.ts';

test('sound check follows the highlighted fader and leaves arrow keys on sliders', async ({ context, page }) => {
  test.skip(!hasPreparedRepertoire(), 'Requires the prepared repertoire');
  const relay = await startRelay();
  try {
    if (relay.engine === 'chrome') {
      const show = await context.newPage();
      await show.goto(relay.url + '/show/show.html?fresh=1&auto=0&mute=1');
    }
    await page.goto(relay.url + '/console/');
    await page.locator('.header__menu').click();
    const start = page.getByTestId('start-sound-check');
    await expect(start).toBeEnabled();
    const background = page.locator('[data-ch=pausa]');
    await expect(page.locator('.fader[title], .fader [title]')).toHaveCount(0);
    await expect(page.getByTestId('volume-songs')).toHaveAttribute('aria-valuetext', '0 dB');
    await expect(page.getByTestId('volume-breaks')).toHaveAttribute('aria-valuetext', '−6 dB');
    await expect(background.locator('output')).toHaveText('−20 dB');
    const song = page.getByTestId('volume-songs');
    const travel = () => song.evaluate((el: HTMLInputElement) => el.valueAsNumber / Number(el.max));
    expect(await travel()).toBeCloseTo(0.75);
    // At the midpoint of the physical track the old range fell all the way to −37 dB.
    await song.click();
    await expect(song).toHaveAttribute('aria-valuetext', /^−[89] dB$/);
    await song.press('End');
    await song.press('PageDown');
    await expect(song).toHaveAttribute('aria-valuetext', '−4 dB');
    await page.getByRole('button', { name: 'Cançons: puja 1 dB', exact: true }).click();
    await expect(song).toHaveAttribute('aria-valuetext', '−3 dB');
    // WebKit can deliver a final input and touchend without a change event. The
    // thumb must still release and follow the next command in the displayed units.
    await song.evaluate((el: HTMLInputElement) => {
      el.valueAsNumber = Number(el.max) * 0.56;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('touchend', { bubbles: true }));
    });
    await expect(song).toHaveAttribute('aria-valuetext', '−6 dB');
    for (let i = 0; i < 6; i++) await song.press('ArrowRight');
    await expect(song).toHaveAttribute('aria-valuetext', '0 dB');
    expect(await travel()).toBeCloseTo(0.75);
    await background.getByRole('button', { name: 'De fons', exact: true }).hover();
    const hint = page.locator('[role=tooltip]:popover-open');
    await expect(hint).toContainText('en entrar en pausa');
    await page.keyboard.press('Escape');
    await expect(hint).toHaveCount(0);
    await expect(start).toBeVisible();
    await start.hover();
    await page.mouse.down();
    const next = page.getByRole('button', { name: 'Següent', exact: true });
    await expect(next).toBeFocused();
    await page.mouse.up();
    const active = page.locator('[data-playing][data-ch]');
    const step = async (key: string, channel: string) => {
      await page.keyboard.press(key);
      await expect(active).toHaveAttribute('data-ch', channel);
    };
    const panel = page.getByRole('group', { name: 'Prova de so' });
    const checkPosition = async () => {
      await expect(active).toBeInViewport({ ratio: 0.95 });
      await expect(panel).toBeInViewport({ ratio: 0.99 });
      await expect.poll(async () => {
        const row = await active.boundingBox();
        const controls = await panel.boundingBox();
        if (!row || !controls) return false;
        const gap = Math.max(row.y - controls.y - controls.height, controls.y - row.y - row.height);
        return gap >= 12 && gap <= 18 && Math.abs(controls.x + controls.width / 2 - row.x - row.width / 2) < 3;
      }).toBe(true);
    };
    const highlight = (row: Element) => {
      const style = getComputedStyle(row, '::before');
      return [style.inset, style.borderRadius, style.boxShadow.match(/-?[\d.]+px/g)];
    };
    const general = await page.locator('[data-ch=master]').evaluate(highlight);
    expect(general[0]).toBe('-3px 0px');
    expect(await active.evaluate(highlight)).toEqual(general);
    await checkPosition();
    // Tabbing to a fader that the panel would cover must move the panel out of its way.
    await page.keyboard.press('Tab');
    const under = page.locator('[data-ch=songsParlem] input[type=range]');
    await under.focus();
    await expect.poll(async () => {
      const field = await under.boundingBox();
      const controls = await panel.boundingBox();
      return field && controls && (field.y >= controls.y + controls.height || field.y + field.height <= controls.y);
    }).toBe(true);
    await next.focus();
    await step('Enter', 'songsParlem');
    await expect(panel.locator('.step-index')).toHaveAccessibleName('2/16 · Mostra el canal Parlem');
    await step('Enter', 'check');
    await step('ArrowRight', 'doors');
    await step('ArrowLeft', 'check');
    await checkPosition();
    await expect(next).toBeFocused();
    const slider = active.locator('input[type=range]');
    await expect(slider).toHaveAttribute('aria-valuetext', '−2 dB');
    await slider.focus();
    await step('ArrowRight', 'check');
    await expect(slider).toHaveAttribute('aria-valuetext', '−1 dB');
    await page.locator('[data-ch=pausa] button.slider__label').click();
    await expect(active).toHaveAttribute('data-ch', 'pausa');
    await expect(next).toBeFocused();
    const level = page.getByTestId('volume-pausa');
    await level.press('Home');
    await expect(level).toHaveAttribute('aria-valuetext', '−∞ dB');
    await level.press('End');
    await expect(level).toHaveAttribute('aria-valuetext', '+6 dB');
    for (let n = 0; n < 6; n++) await level.press('ArrowLeft');
    await expect(level).toHaveAttribute('aria-valuetext', '0 dB');
    await expect(page.getByTestId('volume-songsParlem')).toHaveAttribute('aria-valuetext', '−14 dB');
    await step('Enter', 'end');
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      await checkPosition();
    }
    await page.locator('.transport-row .mini-button').click();
    await expect(active).toHaveCount(0);
  } finally {
    await relay.stop();
  }
});
