import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { emptyPublicState, type PublicState } from '@quina/protocol';
import { REPO, startRelay, type Relay } from './support/relay.ts';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
let relay: Relay;
test.beforeAll(async () => { relay = await startRelay(); });
test.afterAll(async () => { await relay?.stop(); });

const demo = async (page: Page, scene: string, query = 'switch&cards=128') => {
  await page.goto(relay.url + '/player/?demo=' + scene + '&avisos=' + query);
  await expect(page.locator('.player:not([data-booting])')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

test('one question above both tabs, with a choice to leave it off and use settings later', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await demo(page, 'introWelcome', 'switch&cards=128&view=historial&install=prompt');
  const notice = page.locator('.song-notice');
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.install-prompt')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Cartrons' }).tap();
  await expect(notice).toHaveCount(1);
  await notice.getByRole('button', { name: 'Ara no' }).tap();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.install-prompt')).toHaveCount(0);
  await page.setViewportSize({ width: 568, height: 320 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(notice).toHaveCount(0);
  await page.getByTestId('open-settings').tap();
  const songs = page.getByTestId('notices-songs');
  await expect(songs).toHaveAttribute('aria-checked', 'false');
  await songs.tap();
  await expect(songs).toHaveAttribute('aria-checked', 'true');
});

test('the explicit bell action reports the subscription result and agrees with the song switch', async ({ page }) => {
  for (const offer of ['switch', 'failure']) {
    await demo(page, 'roundStart', offer + '&cards=128,57&install=installed');
    const notice = page.locator('.song-notice');
    await notice.getByRole('button', { name: /avisa’m/i }).tap();
    await expect(notice.getByRole('status')).toContainText(offer === 'switch' ? 'Avisos de cançons activats' : 'No s’han pogut activar');
    await expect(notice.getByRole('button')).toHaveCount(0);
    await page.getByTestId('open-settings').tap();
    await expect(page.getByTestId('notices-songs')).toHaveAttribute('aria-checked', String(offer === 'switch'));
  }
});

test('no invitation during doors, breaks, shuffle, music, pause or without a usable card and permission', async ({ page }) => {
  for (const scene of ['beforeCards', 'break', 'turnCardBreak', 'shuffle', 'play', 'openingIntroPaused']) {
    await demo(page, scene);
    await expect(page.locator('.song-notice')).toHaveCount(0);
  }
  for (const offer of ['on', 'blocked', 'install', 'switch&cards=none', 'switch&cards=9999', 'switch&cards=512', 'switch&open=pad']) {
    await demo(page, 'roundStart', offer);
    await expect(page.locator('.song-notice')).toHaveCount(0);
  }
});

// Run the normal storage and feed paths on loopback. The worker, permission, WebSocket and push key
// are all local doubles. Demo URLs intentionally create a fresh player on every reload.
async function player(page: Page) {
  let socket: WebSocketRoute;
  let seq = 0;
  let state: PublicState = {
    ...emptyPublicState('26'), gameId: 'a', scene: 'roundStart', link: { online: true, sinceMs: 1 },
    intro: { round: 1, kind: 'normal' },
  };
  function publish(change: Partial<PublicState>) {
    state = { ...state, ...change };
    socket.send(JSON.stringify({ v: 1, type: 'public.state', seq: ++seq, nowMs: Date.now(), state }));
  }
  await page.routeWebSocket(/\/feed\b/, ws => {
    socket = ws;
    publish({});
  });
  await page.route('**/26/', route => route.fulfill({ path: REPO + '/apps/show/dist/player/index.html', contentType: 'text/html' }));
  await page.route('**/push/songs', route => route.fulfill({ json: { vapidPublicKey: 'demo' } }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('quina.player.v1')) {
      localStorage.setItem('quina.player.v1', JSON.stringify({ v: 1, edition: '26', cards: [{ id: 128, color: 1, addedAtMs: 1 }] }));
    }
    const permission = { permission: 'default' };
    const pushManager = { subscribe: () => {
      sessionStorage.setItem('prompted', 'yes');
      permission.permission = 'denied';
      throw new DOMException('denied', 'NotAllowedError');
    } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }), register: async () => null } });
    Object.defineProperty(window, 'Notification', { value: permission });
    Object.defineProperty(window, 'PushManager', { value: {} });
  });
  await page.goto(relay.url + '/26/');
  await expect(page.getByRole('tab', { name: 'Cartrons' })).toBeVisible();
  return publish;
}

const seen = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('quina.player.v1')!).songNoticeSeen);
const hidden = (page: Page, hide: boolean) => page.evaluate(value => {
  Object.defineProperty(document, 'hidden', { configurable: true, value });
  document.dispatchEvent(new Event('visibilitychange'));
}, hide);

test('a hosted demo never uses the real push endpoint, even with no review hint', async ({ page }) => {
  const calls: string[] = [];
  await page.route('**/push/songs', route => {
    calls.push(route.request().method());
    return route.fulfill({ json: { vapidPublicKey: 'demo' } });
  });
  await page.route('**/26/?demo=*', route => route.fulfill({ path: REPO + '/apps/show/dist/player/index.html', contentType: 'text/html' }));
  const demoUrl = relay.url + '/26/?demo=introWelcome&cards=128';
  await page.goto(demoUrl);
  await expect(page.locator('.player-card__number')).toHaveText('#128');
  await expect(page.locator('.song-notice')).toHaveCount(0);
  await page.goto(demoUrl + '&avisos=switch');
  await page.locator('.song-notice').getByRole('button', { name: /avisa’m/i }).tap();
  await expect(page.locator('.song-notice')).toContainText('Avisos de cançons activats');
  expect(calls).toEqual([]);
});

test('denying the permission from the bell explains the block and leaves songs off', async ({ page }) => {
  await player(page);
  const notice = page.locator('.song-notice');
  await notice.getByRole('button', { name: /avisa’m/i }).tap();
  await expect(notice.getByRole('status')).toContainText('Les notificacions estan bloquejades');
  expect(await page.evaluate(() => sessionStorage.getItem('prompted'))).toBe('yes');
  await page.getByTestId('open-settings').tap();
  await expect(page.getByTestId('notices-songs')).toHaveAttribute('aria-checked', 'false');
});

test('a seen invitation is shared across intros, resets next game and stays dismissed on reload', async ({ page }) => {
  const publish = await player(page);
  const notice = page.locator('.song-notice');
  await expect(notice).toBeVisible();
  await expect.poll(() => seen(page)).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(notice).toHaveCount(1);
  publish({ intro: { round: 4, kind: 'normal' } });
  await expect(page.getByTestId('break-page')).toBeVisible();
  await expect(notice).toHaveCount(0);
  publish({ gameId: 'b' });
  await notice.getByRole('button', { name: 'Ara no' }).tap();
  await page.reload();
  await expect(page.getByTestId('break-page')).toBeVisible();
  await expect.poll(() => seen(page)).toBe(true);
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('prompted'))).toBeNull();
});

test('hidden, covered and offline welcomes leave the next quiet intro eligible', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));
  const publish = await player(page);
  const notice = page.locator('.song-notice');
  await expect(notice).toHaveCount(0);
  await page.getByTestId('open-settings').tap();
  await hidden(page, false);
  await expect(page.getByTestId('notices-songs')).toBeVisible();
  await expect(notice).toHaveCount(0);
  publish({ link: { online: false, sinceMs: 0 } });
  await page.keyboard.press('Escape');
  await expect(page.locator('.player')).toHaveAttribute('data-drawers', '0');
  await expect(notice).toHaveCount(0);
  expect(await seen(page)).toBe(false);
  publish({ link: { online: true, sinceMs: Date.now() }, intro: { round: 4, kind: 'normal' } });
  await expect(notice).toBeVisible();
});

test('an invitation below the fold stays unseen until it scrolls into view', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 250 });
  await player(page);
  const notice = page.locator('.song-notice');
  await expect(notice).toBeVisible();
  await page.waitForTimeout(900);
  expect(await seen(page)).toBe(false);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect.poll(() => seen(page)).toBe(true);
});

test('the card turn remains above the suggestion, which can scroll fully into view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await demo(page, 'turnCard', 'switch&cards=128&install=prompt');
  const turn = page.getByTestId('break-turn');
  const notice = page.locator('.song-notice');
  await expect(turn).toBeInViewport({ ratio: 1 });
  await expect(turn).toContainText('Gireu el cartró!');
  await expect(notice).not.toBeInViewport({ ratio: 0.9 });
  await notice.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.install-prompt')).toHaveCount(0);
});
