// The e2e's phone (support/phone.ts) says what broke its following: a seq gap, or the cloud closing its feed. Before,
// either left its view behind with nothing in the report but checks that timed out on it.
import { once } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocketServer, type WebSocket } from 'ws';
import { emptyPublicState, PROTOCOL_VERSION } from '@quina/protocol';
import { Phone } from './phone.ts';

/** A feed on a free local port, and the phone's socket once it connected. */
async function feed(): Promise<{ url: string; socket: Promise<WebSocket>; stop: () => Promise<void> }> {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address !== 'object') throw new Error('no port');
  const socket = once(server, 'connection').then(([ws]) => ws as WebSocket);
  return { url: `ws://127.0.0.1:${String(address.port)}/feed`, socket, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}

const snapshot = (seq: number) => JSON.stringify({ v: PROTOCOL_VERSION, type: 'public.state', seq, nowMs: 1, state: emptyPublicState('26') });
const delta = (seq: number) => JSON.stringify({ v: PROTOCOL_VERSION, type: 'public.delta', seq, nowMs: 1, changes: [{ kind: 'scene', scene: 'play' }] });

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(check(), 'timed out');
}

test('a feed that follows leaves no break', async () => {
  const f = await feed();
  const phone = new Phone(f.url);
  const ws = await f.socket;
  ws.send(snapshot(4));
  ws.send(delta(5));
  await until(() => phone.view?.seq === 5);
  assert.equal(phone.view?.state.scene, 'play');
  assert.deepEqual(phone.breaks, []);
  phone.close();
  await once(ws, 'close');
  assert.deepEqual(phone.breaks, [], 'its own close is no break');
  await f.stop();
});

test('a gap is a break, named with both seqs; the view stays where it was', async () => {
  const f = await feed();
  const phone = new Phone(f.url);
  const ws = await f.socket;
  ws.send(snapshot(4));
  ws.send(delta(6));
  await until(() => phone.breaks.length === 1);
  assert.match(phone.breaks[0] ?? '', /^\d{4}-\d\d-\d\dT\S+Z a gap: seq 6 after seq 4$/);
  assert.equal(phone.view?.seq, 4);
  assert.match(phone.report(), /breaks: \n.*a gap: seq 6 after seq 4\nthe last 2 of 2 messages:\n/);
  phone.close();
  await f.stop();
});

test('the cloud closing the feed is a break, with its code and reason and the seq it left the view at', async () => {
  const f = await feed();
  const phone = new Phone(f.url);
  const ws = await f.socket;
  ws.send(snapshot(7));
  await until(() => phone.view?.seq === 7);
  ws.close(1012, 'restarting');
  await until(() => phone.breaks.length === 1);
  assert.match(phone.breaks[0] ?? '', / the cloud closed the feed: 1012 restarting, at seq 7$/);
  await f.stop();
});
