import { expect, test } from '@playwright/test';
import { FIXTURES } from '../../packages/ui/fixtures/states.ts';
import { startRelay } from './support/relay.ts';

for (const sameSong of [true, false]) {
  test(`an expired claim ${sameSong ? 'restores the draft and can release its hold' : 'cannot release a new song or submit again'}`, async ({ page }) => {
    const relay = await startRelay();
    try {
      let revision = 1;
      let claims = 0;
      let held = false;
      const releases: number[] = [];
      await page.routeWebSocket(/\/ws$/, socket => {
        socket.onMessage(text => {
          const message = JSON.parse(String(text));
          if (message.type === 'hello') {
            socket.send(JSON.stringify({ v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'Mac' }] }));
          }
          if (message.cmd === 'hold') {
            held = message.on;
            if (!held) releases.push(revision);
          }
          if (message.cmd === 'claim') {
            claims++;
            if (!sameSong) revision++;
            socket.send(JSON.stringify({ v: 1, type: 'command.rejected', cmd: 'claim', reason: 'stalePress', reqId: message.reqId }));
          }
          if (message.cmd !== 'getState' && message.cmd !== 'hold') return;
          const state = FIXTURES.play(Date.now()).state;
          socket.send(JSON.stringify({
            ...state, controls: { revision, replyTo: message.cmd === 'getState' ? message.reqId : undefined },
            status: held ? 'hold' : 'playing', hold: held ? { sinceMs: state.atMs, reason: 'hold', ducked: true, holdMusic: false } : null,
          }));
        });
      });
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(relay.url + '/console/');
      await page.locator('.thumb-cluster__slot--claim .button').click();
      await page.getByTestId('claim-pad').waitFor();
      await expect.poll(() => held).toBe(true);
      await page.keyboard.type('57');
      await expect(page.locator('.console')).toHaveAttribute('data-settling', 'false');
      await page.locator('.claim-pad__submit').click();
      await expect.poll(() => claims).toBe(1);
      await expect(page.locator('.console')).toHaveAttribute('data-online', 'true');
      if (sameSong) {
        await expect(page.locator('.claim-pad__display')).toContainText('57');
        await expect(page.locator('.claim-pad__submit')).toBeEnabled();
        await page.locator('.claim-pad__cancel').click();
        await expect.poll(() => releases).toEqual([1]);
      } else {
        await expect(page.getByTestId('claim-pad')).toHaveCount(0);
        expect(releases).toEqual([]);
      }
      expect(claims).toBe(1);
    } finally {
      await relay.stop();
    }
  });
}

for (const outcome of ['claim', 'finale', 'held', 'changed', 'other pad', 'expired twice'] as const) {
  test(`an expired opening Hold reconciles only this keypad on fresh state (${outcome})`, async ({ page }) => {
    const relay = await startRelay();
    try {
      const finale = outcome === 'finale';
      const holds: boolean[] = [];
      const submissions: string[] = [];
      let refreshed = 0;
      let held = false;
      await page.routeWebSocket(/\/ws$/, socket => {
        socket.onMessage(text => {
          const message = JSON.parse(String(text));
          if (message.type === 'hello') {
            socket.send(JSON.stringify({ v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'laptop' }] }));
          }
          if (message.cmd === 'claim' || message.cmd === 'finale') submissions.push(message.cmd);
          if (message.cmd === 'hold') {
            holds.push(message.on);
            if (holds.length === 1 || (holds.length === 2 && outcome === 'expired twice')) {
              socket.send(JSON.stringify({ v: 1, type: 'command.rejected', cmd: 'hold', reason: 'stalePress', reqId: message.reqId }));
              return;
            }
            held = message.on;
          }
          if (message.cmd !== 'getState' && message.cmd !== 'hold') return;
          if (message.cmd === 'getState' && holds.length) {
            refreshed++;
            if (outcome === 'held') held = true;
          }
          const state = FIXTURES[finale ? 'desgraciatFew' : 'play'](Date.now()).state;
          socket.send(JSON.stringify({
            ...state, controls: { revision: refreshed && outcome === 'changed' ? 2 : 1, replyTo: message.cmd === 'getState' ? message.reqId : undefined },
            padOpen: refreshed && outcome === 'other pad' ? { pad: 'claim', clientId: 'another', label: 'another', ready: true, presses: 0, sinceMs: state.atMs } : null,
            status: held ? 'hold' : 'playing', hold: held ? { sinceMs: state.atMs, reason: 'hold', ducked: false, holdMusic: false } : null,
          }));
        });
      });
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(relay.url + '/console/');
      await (finale ? page.getByTestId('finale-start') : page.locator('.thumb-cluster__slot--claim .button')).click();
      await expect.poll(() => refreshed).toBe(outcome === 'expired twice' ? 2 : 1);
      const pad = page.getByTestId(finale ? 'finale-pad' : 'claim-pad');
      await expect(page.locator('.console')).toHaveAttribute('data-online', 'true');
      if (outcome === 'claim' || finale || outcome === 'held') {
        await expect(pad).toBeVisible();
        await expect.poll(() => held, { timeout: 2500 }).toBe(true);
        await page.keyboard.type('57');
        await expect(pad.locator('.claim-pad__display')).toContainText('57');
        await pad.locator('.claim-pad__cancel').click();
        await expect(pad).toHaveCount(0);
        await expect.poll(() => holds).toEqual(outcome === 'held' ? [true] : [true, true, false]);
      } else {
        await expect(pad).toHaveCount(0);
        expect(holds).toEqual(outcome === 'expired twice' ? [true, true] : [true]);
      }
      expect(submissions).toEqual([]);
    } finally {
      await relay.stop();
    }
  });
}
