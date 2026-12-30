import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { REPO, startRelay, type Relay } from './support/relay.ts';

test.skip(!fs.existsSync(path.join(REPO, 'apps/show/dist/player/index.html')), 'needs the UI build');
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });

let relay: Relay;
test.beforeAll(async () => { relay = await startRelay(); });
test.afterAll(async () => { await relay?.stop(); });

async function play(page: Page, query: string) {
  await page.goto(relay.url + '/player/?demo=breakAfterPlay&view=cartrons&avisos=' + query);
  await expect(page.locator('.ara[data-drum]')).toBeVisible();
  await expect(page.locator('.song-notice')).toHaveCount(0);
}

// A background tab and its return, without depending on which headless browser window has focus.
async function hidden(page: Page, value: boolean) {
  await page.evaluate(hide => {
    Object.defineProperty(document, 'hidden', { value: hide, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
}

test('the first break after returning offers song alerts, and dismissal keeps them off', async ({ page }) => {
  await page.clock.install();
  await play(page, 'switch');
  await hidden(page, true);
  await page.clock.fastForward(4100);
  await expect(page.getByTestId('break-page')).toBeVisible();
  await expect(page.locator('.song-notice')).toHaveCount(0);
  await hidden(page, false);
  await page.getByText('Ara no', { exact: true }).tap();
  await hidden(page, true);
  await hidden(page, false);
  await expect(page.locator('.song-notice')).toHaveCount(0);
  await page.getByTestId('open-settings').tap();
  await expect(page.getByTestId('notices-songs')).toHaveAttribute('aria-checked', 'false');
});

test('a deliberate tap uses the song switch and reports both success and failure', async ({ page }) => {
  await page.clock.install();
  for (const offer of ['switch', 'failure']) {
    await play(page, offer);
    await hidden(page, true);
    await hidden(page, false);
    await page.clock.fastForward(4100);
    const notice = page.locator('.song-notice');
    const status = notice.getByRole('status');
    await expect(status).toBeEmpty();
    const original = await status.elementHandle();
    await notice.getByText('Activa els avisos', { exact: true }).tap();
    await expect(status).toContainText(offer === 'switch' ? 'T’avisarem' : 'No s’han pogut activar');
    expect(await status.evaluate((node, before) => node === before, original)).toBe(true);
    await page.getByTestId('open-settings').tap();
    await expect(page.getByTestId('notices-songs')).toHaveAttribute('aria-checked', String(offer === 'switch'));
  }
});

test('no suggestion without a return, a card and a directly usable song switch', async ({ page }) => {
  await page.clock.install();
  for (const offer of ['switch', 'on', 'blocked', 'install', 'switch&cards=none', 'switch&open=pad']) {
    await play(page, offer);
    if (offer !== 'switch') {
      await hidden(page, true);
      await hidden(page, false);
    }
    await page.clock.fastForward(4100);
    await expect(page.getByTestId('break-page')).toBeVisible();
    await expect(page.locator('.song-notice')).toHaveCount(0);
  }
});
