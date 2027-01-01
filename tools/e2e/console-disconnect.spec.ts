import { expect, test, type WebSocketRoute } from '@playwright/test';
import { SUPERVISOR_CLIENT_ID, remoteStatusMessage } from '@quina/protocol';
import { peer } from '../../apps/show/tests/support/relay.ts';
import { FIXTURES } from '../../packages/ui/fixtures/states.ts';
import { startRelay } from './support/relay.ts';

test('a disconnected tablet offers the last remote, keeps its shortcuts, and forgets a vanished host on reconnect', async ({ page }) => {
  const relay = await startRelay();
  try {
    let show = await peer(relay.ws, 'show', 'show');
    const remote = await peer(relay.ws, 'admin', SUPERVISOR_CLIENT_ID);
    remote.send({ ...remoteStatusMessage({ connected: true, battery: 0.9, sinceMs: Date.now() }) });
    const sockets: WebSocketRoute[] = [];
    let resume!: () => void;
    let wait = new Promise<void>((resolve) => { resume = resolve; });
    await page.routeWebSocket(/\/ws$/, async (socket) => {
      if (sockets.length > 0) await wait;
      sockets.push(socket);
      socket.connectToServer();
    });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(relay.url + '/console/');
    await show.hears(m => m.cmd === 'getState', 'the console asking for state');
    const state = FIXTURES.play(Date.now()).state;
    show.send({ ...state });
    const fallback = page.locator('.disconnected-controls');
    const cluster = page.locator('.thumb-cluster');
    const timer = page.locator('.now-playing__ring [role="timer"]');
    const next = cluster.locator('.thumb-cluster__slot--next .button');
    // Only the cloud is missing in this local relay. The supervisor's report came through the LAN.
    await expect(page.locator('.console[data-wii][data-online="true"]')).toBeVisible();
    await expect(fallback).toHaveCount(0);
    await expect(next).toBeEnabled();
    // A vanished show cannot be controlled by the remote, even if its supervisor is still present.
    show.close();
    await expect(fallback.getByRole('heading')).toHaveAccessibleName('El show no respon');
    await expect(fallback).toContainText('Comprova el portàtil.');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(fallback.getByRole('heading')).toHaveAccessibleName('El show no respon');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(fallback).not.toContainText('Wii');
    show = await peer(relay.ws, 'show', 'show');
    show.send({ ...state, atMs: Date.now() });
    await expect(fallback).toHaveCount(0);
    await expect(next).toBeEnabled();

    await sockets[0].close();
    await expect(fallback).toContainText('comandament Wii');
    await expect(fallback.getByRole('heading')).toHaveAccessibleName('Tauleta sense connexió');
    await expect(fallback).toContainText('portàtil');
    await expect(page.locator('.alert-banner [role=alert]')).toHaveText('Reconnectant amb el portàtil…');
    await expect(cluster).toHaveAttribute('inert', '');
    await expect(timer).toHaveAccessibleName('Compte enrere no disponible');
    await expect(page.locator('.alert-banner [role=alert]')).toHaveCount(1);
    await expect(page.locator('.alert-banner__age')).toContainText('Dades de fa');
    await expect(page.locator('[role=alert] .alert-banner__age')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('script-open').click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    remote.close();
    show.heard.length = 0;
    resume();
    await show.hears(m => m.cmd === 'getState', 'the tablet reconnecting');
    show.send({ ...state, atMs: Date.now(), seq: state.seq + 1 });
    await expect(page.locator('.console[data-online="true"]')).toBeVisible();
    await expect(page.locator('.console[data-wii]')).toHaveCount(0);
    await expect(fallback).toHaveCount(0);
    await expect(next).toBeEnabled();
    expect(show.heard.some(m => m.cmd === 'next')).toBe(false);

    // While offline, neither the on-screen nor the external keypad can submit or change a claim.
    await cluster.locator('.thumb-cluster__slot--claim .button').click();
    await page.keyboard.press('5');
    await page.keyboard.press('7');
    await page.getByTestId('claim-pad-enter').click();
    await page.keyboard.press('1');
    const digits = page.locator('.claim-pad__display');
    await expect(digits).toContainText('1');
    wait = new Promise<void>((resolve) => { resume = resolve; });
    await sockets[1].close();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(fallback).toContainText('Introdueix els números');
    await expect(fallback).toContainText('#57 · #1');
    await expect(fallback).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.console__board')).toHaveAttribute('inert', '');
    await page.keyboard.press('2');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(fallback).not.toContainText('#12');
    await expect(fallback).toContainText('#57 · #1');
    show.heard.length = 0;
    resume();
    await show.hears(m => m.cmd === 'getState', 'the tablet returning to the keypad');
    show.send({ ...state, atMs: Date.now(), seq: state.seq + 2 });
    await expect(fallback).toHaveCount(0);
    await expect(digits).toContainText('1');
    await expect(page.locator('.claim-pad__submit')).toBeEnabled();
    expect(show.heard.some(m => m.cmd === 'claim')).toBe(false);
    show.close();
  } finally {
    await relay.stop();
  }
});

test('a disconnected Check stops the heartbeat without revealing an answer', async ({ page }) => {
  const relay = await startRelay();
  try {
    let first: WebSocketRoute | undefined;
    await page.routeWebSocket(/\/ws$/, socket => {
      if (first) return;
      first = socket;
      socket.onMessage(text => {
        const request = JSON.parse(String(text));
        if (request.cmd !== 'getState') return;
        socket.send(JSON.stringify({ v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show' }] }));
        socket.send(JSON.stringify({ ...FIXTURES.checkHeartbeat(Date.now()).state, controls: { revision: 1, replyTo: request.reqId } }));
      });
    });
    await page.clock.install();
    await page.goto(relay.url + '/console/');
    const active = page.locator('.check-cell[data-suspense="active"]');
    await expect(active).toHaveCount(1);
    await first!.close();
    await expect(page.locator('.disconnected-controls')).toBeVisible();
    await expect(active).toHaveCount(0);
    await expect(page.locator('.check-cell[data-playing]')).toHaveCount(0);
    await page.clock.fastForward(5000);
    await expect(page.getByTestId('check-result')).toHaveCount(0);
  } finally {
    await relay.stop();
  }
});

test('the fallback fits small screens with or without a remote', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const withRemote of [true, false]) {
      await page.goto(relay.url + '/console/?demo=' + (withRemote ? 'tabletOfflineWii' : 'tabletOffline'));
      const fallback = page.locator('.disconnected-controls');
      await expect(fallback).toBeVisible();
      await expect(fallback.locator('p')).toHaveText(withRemote ? 'Prova el comandament Wii o continua al portàtil.' : 'Continua des del portàtil.');
      for (const [width, height] of [[1024, 768], [390, 844], [320, 568], [568, 320], [844, 390], [820, 1180], [1180, 820]]) {
        await page.setViewportSize({ width, height });
        await expect(fallback.getByRole('heading')).toHaveAccessibleName(width < 768 || height < 448 ? 'Sense connexió' : 'Tauleta sense connexió');
        await expect(fallback).toBeInViewport({ ratio: 1 });
        await expect(page.locator('.alert-banner')).toBeInViewport({ ratio: 1 });
        if (height === 320) await expect(page.locator('.console__main')).toBeHidden();
        if (width === 390 && withRemote) {
          await expect(page.locator('.thumb-cluster__slot--next .wii-badge')).toHaveCSS('animation-name', 'none');
        }
      }
    }
  } finally {
    await relay.stop();
  }
});
