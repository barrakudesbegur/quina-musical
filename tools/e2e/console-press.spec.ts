// One press belongs to the control it began on (packages/ui/client/press-guard.ts). A hold confirms with the finger
// still down, and its command changes the console's layout: the finger then lifts over whatever took the button's place.
// With a real show, because the layout only changes when the engine answers: «Enrere» held at the night's Welcome goes
// back to the doors, where «Guió de la nit» stands in its spot and opened by itself (the test night, 25 Dec 2026).
import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { hasPreparedRepertoire, startRelay } from './support/relay.ts';

type Input = 'touch' | 'mouse' | 'pen';

/** The browser's own input, as a finger, a mouse or a pen gives it: down where the control is, `up` when called. */
async function press(cdp: CDPSession, control: Locator, input: Input): Promise<{ up: () => Promise<void> }> {
  const box = await control.boundingBox();
  if (!box) throw new Error('nothing to press');
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (input === 'touch') {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    return { up: async () => void (await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })) };
  }
  const mouse = { ...at, button: 'left', clickCount: 1, pointerType: input } as const;
  await cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed', buttons: 1 });
  return { up: async () => void (await cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased', buttons: 0 })) };
}

async function tap(cdp: CDPSession, control: Locator, input: Input): Promise<void> {
  await (await press(cdp, control, input)).up();
}

/** A press lasts past the hold's 900 ms, until the layout has changed under it, and then ends. */
async function holdUntil(page: Page, cdp: CDPSession, control: Locator, input: Input, swapped: Locator): Promise<void> {
  const held = await press(cdp, control, input);
  await expect(swapped).toBeVisible();
  await page.waitForTimeout(400);
  await held.up();
  // Long enough for the click a browser makes of a tap.
  await page.waitForTimeout(400);
}

test('a hold that changes the layout never presses the button that takes its place', async ({ browser }) => {
  test.skip(!hasPreparedRepertoire(), 'Requires the prepared repertoire');
  const relay = await startRelay();
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    if (relay.engine === 'chrome') await (await context.newPage()).goto(relay.url + '/show/show.html?fresh=1&auto=0&mute=1');
    const page = await context.newPage();
    await page.goto(relay.url + '/console/');
    const cdp = await context.newCDPSession(page);
    const script = page.getByTestId('opening-script');
    const welcome = page.getByTestId('script-welcome');
    const close = page.locator('.script-dialog__close');
    const back = page.getByRole('button', { name: /^Enrere/ });
    await expect(page.getByTestId('night-start')).toBeEnabled();
    for (const input of ['touch', 'pen', 'mouse'] as const) {
      await page.getByTestId('night-start').click();
      await expect(page.getByTestId('to-prizes')).toBeEnabled();
      await holdUntil(page, cdp, back, input, script);
      await expect(welcome, `lifting the ${input} opens nothing`).toBeHidden();
      // The next press is a press of its own.
      await tap(cdp, script, input);
      await expect(welcome, `a tap of the ${input} on «Guió de la nit»`).toBeVisible();
      await close.click();
      await expect(welcome).toBeHidden();
    }
    // A key, and assistive technology's bare click, right after a hold.
    for (const activate of [() => script.press('Enter'), () => script.evaluate((el: HTMLElement) => el.click())]) {
      await page.getByTestId('night-start').click();
      await expect(page.getByTestId('to-prizes')).toBeEnabled();
      await holdUntil(page, cdp, back, 'touch', script);
      await activate();
      await expect(welcome).toBeVisible();
      await close.click();
      await expect(welcome).toBeHidden();
    }
    // The other hold there that swaps itself: Pausa in the intro, and the tap that ends it.
    await page.getByTestId('night-start').click();
    const pause = page.getByTestId('intro-pause');
    const resume = page.getByRole('button', { name: 'Acaba la pausa' });
    await expect(pause).toBeEnabled();
    await holdUntil(page, cdp, pause, 'touch', resume);
    await expect(resume, 'lifting the finger does not end the Pausa it began').toBeVisible();
    await tap(cdp, resume, 'touch');
    await expect(resume).toBeHidden();
  } finally {
    await context.close();
    await relay.stop();
  }
});
