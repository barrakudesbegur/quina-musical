// One press belongs to the control it began on (packages/ui/client/press-guard.ts). A hold confirms with the finger
// still down, and its command changes the console's layout: the finger then lifts over whatever took the button's place.
// With a real show, because the layout only changes when the engine answers: «Enrere» held at the night's Welcome goes
// back to the doors, where «Guió de la nit» stands in its spot and opened by itself (the test night, 25 Dec 2026).
// Only Chrome's touch did that: it clicks what's under the finger at the end. The mouse and the pen, which it drops by
// itself, are here to stay that way.
import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { Remote } from './support/remote.ts';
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
    const guide = page.getByTestId('script-hours');
    const close = page.locator('.script-dialog__close');
    const back = page.getByRole('button', { name: /^Enrere/ });
    await expect(page.getByTestId('night-start')).toBeEnabled();
    for (const input of ['touch', 'pen', 'mouse'] as const) {
      await page.getByTestId('night-start').click();
      await expect(page.getByTestId('to-prizes')).toBeEnabled();
      await holdUntil(page, cdp, back, input, script);
      await expect(guide, `lifting the ${input} opens nothing`).toBeHidden();
      // The next press is a press of its own.
      await tap(cdp, script, input);
      await expect(guide, `a tap of the ${input} on «Guió de la nit»`).toBeVisible();
      await close.click();
      await expect(guide).toBeHidden();
    }
    // A key, and assistive technology's bare click, right after a hold.
    for (const activate of [() => script.press('Enter'), () => script.evaluate((el: HTMLElement) => el.click())]) {
      await page.getByTestId('night-start').click();
      await expect(page.getByTestId('to-prizes')).toBeEnabled();
      await holdUntil(page, cdp, back, 'touch', script);
      await activate();
      await expect(guide).toBeVisible();
      await close.click();
      await expect(guide).toBeHidden();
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

test('the console\'s ordinary controls still answer a finger', async ({ browser }) => {
  const relay = await startRelay();
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const sent = () => page.evaluate(() => (window as { __quinaDemoLog?: { cmd?: string }[] }).__quinaDemoLog?.map((c) => c.cmd) ?? []);
    await page.goto(relay.url + '/console/?demo=play');
    await page.evaluate(() => document.fonts.ready);
    // A tab, a label over its hidden field, a key of the pad, a switch, and the big button.
    const search = page.getByRole('tab', { name: 'Cerca' });
    await tap(cdp, search, 'touch');
    await expect(search).toHaveAttribute('aria-selected', 'true');
    const tab = page.locator('.search-tab');
    await tap(cdp, tab.locator('.search-tab__modes').getByText('Cartró'), 'touch');
    const pad = tab.locator('.numpad');
    await expect(pad).toBeVisible();
    for (const digit of '57') await tap(cdp, pad.getByRole('button', { name: digit, exact: true }), 'touch');
    await tap(cdp, pad.locator('.numpad__key--enter'), 'touch');
    await expect(tab.locator('.card-peek__cell')).toHaveCount(12);
    await tap(cdp, page.locator('label, button').filter({ has: page.getByTestId('advance-switch') }).or(page.getByTestId('advance-switch')).first(), 'touch');
    await expect.poll(sent).toContain('setGame');
    await tap(cdp, page.getByRole('button', { name: /^Següent/ }), 'touch');
    await expect.poll(sent).toContain('next');
  } finally {
    await context.close();
    await relay.stop();
  }
});

test('Wii HOME on the Mac opens and dismisses Comprovar on the tablet without claiming or advancing', async ({ browser }) => {
  test.skip(!hasPreparedRepertoire(), 'Requires the prepared repertoire');
  const relay = await startRelay();
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true, serviceWorkers: 'block' });
  const remote = await Remote.connect(relay.ws, 'admin');
  try {
    if (relay.engine === 'chrome') await (await context.newPage()).goto(relay.url + '/show/show.html?fresh=1&auto=0&mute=1');
    const page = await context.newPage();
    await page.goto(relay.url + '/console/');
    for (const id of ['night-start', 'to-prizes', 'shuffle']) {
      await expect(page.getByTestId(id)).toBeEnabled();
      await expect(page.locator('.console')).toHaveAttribute('data-settling', 'false');
      await page.getByTestId(id).click();
    }
    const shuffled = await remote.until('shuffle', s => !!s.shuffle);
    await remote.waitFor(() => Date.now() > (shuffled.shuffle?.endAtMs ?? 0) + 200, 60_000);
    await remote.command('next');
    const playing = await remote.until('first song', s => s.scene === 'play' && s.status === 'playing');
    await remote.command('toggleClaimPad');
    const pad = page.getByTestId('claim-pad');
    await expect(pad).toBeVisible();
    await page.keyboard.type('57');
    await remote.until('a card is ready', s => s.padOpen?.ready === true && s.status === 'hold');
    await remote.command('toggleClaimPad');
    await expect(pad).toBeHidden();
    const back = await remote.until('playing again', s => !s.padOpen && s.status === 'playing');
    expect(back.game.autoAdvance).toBe(playing.game.autoAdvance);
    expect(back.queue.position).toBe(playing.queue.position);
    expect(back.claims).toEqual(playing.claims);
  } finally {
    remote.close();
    await context.close();
    await relay.stop();
  }
});

test('tablet recovery keeps the disabled Auto switch and status beside each other above manual Next', async ({ browser }) => {
  const relay = await startRelay();
  const page = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    await page.goto(relay.url + '/console/?demo=waitingForTablet');
    const toggle = page.getByTestId('advance-switch');
    await expect(toggle).toBeDisabled();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    const next = page.locator('.thumb-cluster__slot--next');
    await expect(next.locator('.button')).toBeEnabled();
    await expect(next.getByRole('status')).toContainText('Esperant la tauleta');
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[320, 568], [390, 844], [568, 320], [844, 390], [1024, 768], [1194, 834]]) {
      await page.setViewportSize({ width, height });
      const fits = await next.evaluate(slot => {
        const rect = (selector: string) => slot.querySelector(selector)!.getBoundingClientRect();
        const chip = rect('.chip');
        const label = slot.querySelector('.chip__label')!;
        return label.scrollWidth === label.clientWidth && chip.left > rect('.switch').right &&
          chip.right < rect('.button').right && chip.bottom < rect('.button__head').top;
      });
      expect(fits, String(width)).toBe(true);
    }
  } finally {
    await page.close();
    await relay.stop();
  }
});
