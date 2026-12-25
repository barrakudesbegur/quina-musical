// The tablet's console on the laptop's http and https addresses (D684), against the real show process: http can't keep
// the screen on and offers https, which can; an https console that loses the laptop because its name is no longer found
// offers the way back, on the page and after a reload; and the pairing and the tablet's settings go along each time.
import { expect, test, type Page } from '@playwright/test';
import { networkAddress, startHotspot, TOKEN } from './support/hotspot.ts';
import { hasPreparedRepertoire } from './support/relay.ts';

const online = (page: Page) => expect(page.locator('.console')).toHaveAttribute('data-online', 'true');
const secureContext = (page: Page) => page.evaluate(() => [isSecureContext, 'wakeLock' in navigator]);

/** A switch in the menu, pressed: the show's own answer turns it. */
async function commandWorks(page: Page): Promise<void> {
  await page.locator('.header__menu').click();
  const net = page.getByRole('switch', { name: 'Recupera la música si falla' });
  const was = await net.isChecked();
  await net.click();
  await expect(net).toBeChecked({ checked: !was });
}

test.setTimeout(180_000);
test('https keeps the screen on, and losing its name never loses the console', async ({ playwright }, info) => {
  const address = await networkAddress();
  test.skip(!hasPreparedRepertoire() || !address, 'Requires the prepared repertoire and a network');
  const hotspot = await startHotspot(address!);
  const { channel, launchOptions } = info.project.use;
  const browser = await playwright.chromium.launch({ channel, proxy: { server: hotspot.proxy }, args: [...(launchOptions?.args ?? []), '--proxy-bypass-list=<-loopback>', `--ignore-certificate-errors-spki-list=${hotspot.spki}`] });
  try {
    const context = await browser.newContext({ viewport: { width: 1194, height: 834 } });
    // This laptop has no cloud: that warning, seen and dismissed, leaves the banner to the offer.
    await context.addInitScript(() => sessionStorage.setItem('quina.console.ack.network', 'cloud'));
    const page = await context.newPage();
    await page.goto(`${hotspot.plain}/console/?t=${TOKEN}&label=Tauleta`);
    await online(page);
    expect(await secureContext(page)).toEqual([false, false]);
    await page.evaluate(() => localStorage.setItem('quina.console.ui-sounds.v1', '0'));
    const offer = page.locator('.alert-banner[data-state="secure"]');
    await offer.click();
    await page.waitForURL(`${hotspot.secure}/console/**`);
    await online(page);
    expect(await secureContext(page)).toEqual([true, true]);
    expect(new URL(page.url()).search + new URL(page.url()).hash, 'the token and the settings leave the address bar').not.toContain(TOKEN);
    const kept = () => page.evaluate(() => [localStorage.getItem('quina.console.label.v1'), localStorage.getItem('quina.console.ui-sounds.v1')]);
    expect(await kept()).toEqual(['Tauleta', '0']);
    await commandWorks(page);
    await expect(page.locator('.screen-on')).toContainText("La pantalla no s'apaga sola.");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // Spotify's panel asks the laptop, as on http.
    const spotify = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/spotify');
    await page.reload();
    await online(page);
    expect((await (await spotify).response())?.status(), 'the laptop takes it: refused, it would say 403').not.toBe(403);

    // The phone loses its data: what's open goes on; then the socket drops, and the name can't be found again.
    hotspot.internet(false);
    await page.waitForTimeout(2000);
    await online(page);
    hotspot.drop();
    const wayBack = page.locator('button.alert-banner[data-state="disconnected"]');
    await page.waitForTimeout(10_000);
    await expect(wayBack, 'a show that starts again is waited for').toBeHidden();
    await expect(wayBack).toBeVisible({ timeout: 30_000 });
    hotspot.internet(true);
    await online(page);
    await expect(wayBack).toBeHidden();

    // Gone again, and someone reloads: a page of ours, not the browser's error, with the same way back.
    hotspot.internet(false);
    hotspot.drop();
    await expect(wayBack).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await page.getByRole('link', { name: 'Obre la consola' }).click();
    await page.waitForURL(`${hotspot.plain}/console/**`);
    await online(page);
    expect(await kept()).toEqual(['Tauleta', '0']);
    await commandWorks(page);
    await page.reload();
    await online(page);
    await page.waitForTimeout(3000);
    await expect(offer, 'never offered while this tablet can\'t find the name').toBeHidden();
  } catch (error) {
    await info.attach('show.log', { body: hotspot.log(), contentType: 'text/plain' });
    throw error;
  } finally {
    await browser.close();
    await hotspot.stop();
  }
});
