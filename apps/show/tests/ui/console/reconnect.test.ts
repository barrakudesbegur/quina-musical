import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCommand, type Command, type ShowState } from '@quina/protocol';
import { ShowClient } from '../../../../../packages/ui/client/show-client.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import type { TransportHandlers } from '../../../engine/src/net/bus.ts';

const members = (live = true) => ({ v: 1, type: 'relay.clients', clients: live ? [{ role: 'show', clientId: 'Mac' }] : [] });
const snapshot = (revision: number, replyTo?: string): ShowState => ({ ...FIXTURES.play!(50_000).state, controls: { revision, replyTo } });

function tablet() {
  let handlers!: TransportHandlers;
  const sent: Command[] = [];
  const transport = {
    connected: false,
    connect(h: TransportHandlers) { handlers = h; },
    send(frame: string) {
      const m = JSON.parse(frame);
      if (m.type === 'cmd') sent.push(m);
      return true;
    },
  };
  const page = new ShowClient({ role: 'tablet', transport }).start();
  const open = () => { transport.connected = true; handlers.open(); return sent.at(-1)!.reqId; };
  const drop = () => { transport.connected = false; handlers.close(); };
  const hear = (event: unknown) => handlers.message(JSON.stringify(event));
  return { page, open, drop, hear, sent };
}

test('rejoining waits for this socket’s reply even when the relay or cloud replays the last state', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { page, open, drop, hear, sent } = tablet();
  const first = open();
  hear(members());
  hear(snapshot(1, first));
  assert.ok(page.showOnline);
  drop();
  const second = open();
  hear(snapshot(1, first));
  hear(members());
  hear(snapshot(2, 'another-tablet'));
  assert.equal(page.showOnline, false);
  assert.equal(page.send('next'), null);
  assert.equal(sent.filter(m => m.cmd === 'next').length, 0);
  t.mock.timers.tick(2_000);
  const retry = sent.at(-1)!;
  assert.equal(retry.cmd, 'getState');
  assert.notEqual(retry.reqId, second);
  hear(snapshot(2, second));
  assert.equal(page.showOnline, false, 'late response to the superseded request');
  hear(snapshot(3, retry.reqId));
  assert.ok(page.showOnline);
  assert.ok(page.send('next'));
  const next = sent.at(-1)!;
  assert.equal(next.press?.revision, 3);
  assert.ok(Math.abs(next.press!.atMs - 50_000) < 500, 'the show clock is independent of this device’s date');
  hear(members(false));
  hear(members());
  assert.equal(page.showOnline, false, 'the show can reconnect while the cloud socket stays up');
  assert.equal(sent.at(-1)!.cmd, 'getState');
  hear(snapshot(4, sent.at(-1)!.reqId));
  assert.ok(page.showOnline);
  assert.ok(page.send('winnerInfo', { claimId: 'c', name: 'Test' }));
  assert.equal(sent.at(-1)!.press, undefined);
  assert.ok(page.send('winnerInfo', { claimId: 'c', delivered: true }));
  assert.ok(sent.at(-1)!.press);
  assert.ok(page.send('winnerArchive', { claimId: 'c', version: 1, targetGame: 'g', remove: true }));
  assert.ok(sent.at(-1)!.press);
  assert.ok(page.send('winnerAdd', { round: 1, kind: 'line', cardId: 5, version: 1, targetGame: 'g' }));
  assert.ok(sent.at(-1)!.press);
  assert.ok(page.send('checkAuto', { on: false }));
  assert.ok(sent.at(-1)!.press);
  assert.ok(page.send('twoLevelHold', { button: 'hold', on: false }));
  assert.equal(sent.at(-1)!.press, undefined);
  drop();
});

test('older engines retain their original v1 commands', () => {
  const { page, open, drop, hear, sent } = tablet();
  open();
  hear(FIXTURES.play!(1).state);
  hear(members());
  assert.ok(page.showOnline);
  const reqId = page.send('next');
  assert.deepEqual(sent.at(-1), { ...makeCommand('next'), reqId });
  drop();
});

test('a clock correction resynchronizes the sending tablet only, without retrying its action', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { page, open, drop, hear, sent } = tablet();
  const first = open();
  hear(members());
  hear(snapshot(1, first));
  const reqId = page.send('next');
  const stale = { v: 1, type: 'command.rejected', reason: 'stalePress', cmd: 'next', reqId };
  hear({ ...stale, reqId: 'other' });
  assert.equal(sent.at(-1)!.cmd, 'next');
  hear(stale);
  assert.equal(page.showOnline, false);
  assert.equal(sent.at(-1)!.cmd, 'getState');
  hear({ ...snapshot(2, sent.at(-1)!.reqId), atMs: 42_000 });
  assert.equal(page.showOnline, true);
  assert.equal(sent.filter(m => m.cmd === 'next').length, 1);
  assert.ok(page.send('next'));
  assert.ok(Math.abs(sent.at(-1)!.press!.atMs - 42_000) < 500);
  drop();
});
