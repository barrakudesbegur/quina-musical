import { expect, test } from '@playwright/test';
import { hasPreparedRepertoire, startRelay } from './support/relay.ts';

test('sound check keeps its keyboard controls in place and leaves arrows on faders', async ({ context, page }) => {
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
    const position = await next.boundingBox();
    await step('Enter', 'songsParlem');
    await step('Enter', 'check');
    await step('ArrowRight', 'doors');
    await step('ArrowLeft', 'check');
    expect(await next.boundingBox()).toEqual(position);
    const slider = active.locator('input[type=range]');
    const value = Number(await slider.inputValue());
    await slider.focus();
    await step('ArrowRight', 'check');
    await expect(slider).toHaveValue(String(value + 1));
    await page.locator('[data-ch=pausa] button.slider__label').click();
    await expect(active).toHaveAttribute('data-ch', 'pausa');
    await expect(next).toBeFocused();
    await step('Enter', 'end');
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      await expect(active).toBeInViewport({ ratio: 0.95 });
    }
    await page.locator('.transport-row .mini-button').click();
    await expect(active).toHaveCount(0);
  } finally {
    await relay.stop();
  }
});
