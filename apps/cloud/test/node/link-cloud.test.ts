// The consoles' Núvol and Mòbils chips (verify #5) and the Mac app's Pantalles (verify #3): the laptop link tells the
// relay whether it is online, how many phones follow the feed and which online projector screens are on (protocol
// link.cloud), the count read from the cloud's /api/stats, the screens from the cloud's `cloud.screens`. A fake relay and
// a fake cloud (a WebSocket for /ws/show and /api/stats), no wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { PROTOCOL_VERSION, noticeSetMessage, readLinkCloud, type LinkCloud } from '@quina/protocol';
import { CloudLink } from '../../laptop/link.ts';
import { fakeRelay } from '../../loadtest/fake-relay.ts';
import { freePort } from '../../loadtest/dev-server.ts';
import { tempDir } from '../support/temp.ts';

async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** A stand-in cloud: the laptop's socket, and /api/stats answering `phones`, with the headers it was asked with. */
async function fakeCloud() {
  const port = await freePort();
  const state = { phones: 0, statsHeaders: [] as http.IncomingHttpHeaders[], heard: [] as Record<string, unknown>[] };
  const sockets = new Set<ServerSocket>();
  const wss = new WebSocketServer({ noServer: true });
  const server = http.createServer((req, res) => {
    if (req.url !== '/api/stats') return void res.writeHead(404).end();
    state.statsHeaders.push(req.headers);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ phonesConnected: state.phones, consolesConnected: 0 }));
  });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws/show') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws);
      ws.on('message', (data) => state.heard.push(JSON.parse(String(data)) as Record<string, unknown>));
      ws.on('close', () => sockets.delete(ws));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${port}/ws/show`,
    state,
    /** A message from the cloud to the laptop. */
    send: (message: object) => sockets.forEach((ws) => ws.send(JSON.stringify({ v: PROTOCOL_VERSION, nowMs: Date.now(), ...message }))),
    /** The cloud drops the laptop (a deploy, the internet gone). */
    drop: () => sockets.forEach((ws) => ws.terminate()),
    close: () => new Promise<void>((resolve) => {
      sockets.forEach((ws) => ws.terminate());
      server.close(() => resolve());
    }),
  };
}

test('the link tells the relay its cloud: online, the phones on the feed as /api/stats counts them, offline when it drops', async () => {
  const relay = await fakeRelay();
  const cloud = await fakeCloud();
  cloud.state.phones = 312;
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: { 'CF-Access-Client-Id': 'test-id' }, dataDir: tempDir('quina-link-cloud-'),
    clientId: 'laptop-test', log: () => {}, random: () => 1, reconnectFirstMs: 5000, reconnectCapMs: 5000, phonesEveryMs: 100,
  });
  const said = () => relay.received.map(readLinkCloud).filter((m): m is LinkCloud => m !== null);
  try {
    link.start();
    await until('the link online with 312 phones', () => said().some((m) => m.online && m.phones === 312));
    assert.equal(cloud.state.statsHeaders[0]?.['cf-access-client-id'], 'test-id', 'with the laptop\'s token');
    cloud.state.phones = 290;
    await until('the next read', () => said().at(-1)?.phones === 290);
    const before = said().length;
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(said().length, before, 'nothing again while nothing changed');
    cloud.drop();
    await until('offline', () => said().at(-1)?.online === false);
    assert.deepEqual(said().at(-1), { online: false, phones: null, screens: [] });
    // The relay restarts: the link says it again on its new socket.
    const count = said().length;
    relay.drop();
    await until('said again after the relay reconnected', () => said().length > count);
    assert.deepEqual(said().at(-1), { online: false, phones: null, screens: [] });
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('the link tells the relay which online projector screens are on, as the cloud says, and none once it drops', async () => {
  const relay = await fakeRelay();
  const cloud = await fakeCloud();
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: {}, dataDir: tempDir('quina-link-screens-'),
    clientId: 'laptop-test', log: () => {}, random: () => 1, reconnectFirstMs: 5000, reconnectCapMs: 5000, phonesEveryMs: 60_000,
  });
  const said = () => relay.received.map(readLinkCloud).filter((m): m is LinkCloud => m !== null);
  try {
    link.start();
    await until('the link online', () => said().some((m) => m.online));
    assert.deepEqual(said().at(-1)?.screens, [], 'none until the cloud says');
    cloud.send({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    await until('Projector 2 online', () => said().at(-1)?.screens.length === 1);
    assert.deepEqual(said().at(-1)?.screens, [{ screen: 2 }]);
    cloud.send({ type: 'cloud.screens', screens: [{ screen: 2 }, { screen: 3 }] });
    await until('a second one', () => said().at(-1)?.screens.length === 2);
    cloud.send({ type: 'cloud.screens', screens: [] });
    await until('both gone', () => said().at(-1)?.screens.length === 0);
    cloud.send({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    await until('back', () => said().at(-1)?.screens.length === 1);
    cloud.drop();
    await until('offline', () => said().at(-1)?.online === false);
    assert.deepEqual(said().at(-1), { online: false, phones: null, screens: [] }, 'offline, no screen is online');
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test("the phones' «Avís»: a console's notice.set goes up as link.notice; the cloud's cloud.notice rides on link.cloud, gone once it drops", async () => {
  const relay = await fakeRelay();
  const cloud = await fakeCloud();
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: {}, dataDir: tempDir('quina-link-notice-'),
    clientId: 'laptop-test', log: () => {}, random: () => 1, reconnectFirstMs: 5000, reconnectCapMs: 5000, phonesEveryMs: 60_000,
  });
  const said = () => relay.received.map(readLinkCloud).filter((m): m is LinkCloud => m !== null);
  const ups = () => cloud.state.heard.filter((m) => m.type === 'link.notice');
  try {
    link.start();
    await until('the link online', () => said().some((m) => m.online));
    assert.equal(said().at(-1)?.notice, undefined, 'not known until the cloud says');
    cloud.send({ type: 'cloud.notice', notice: null });
    await until('none up', () => said().at(-1)?.notice?.text === null);
    relay.emit(noticeSetMessage('  El bar tanca a les 00:30 '));
    await until('link.notice', () => ups().length === 1);
    assert.equal(ups()[0]?.notice, 'El bar tanca a les 00:30');
    assert.equal(typeof ups()[0]?.sentAtMs, 'number');
    relay.emit({ v: PROTOCOL_VERSION, type: 'notice.set', notice: 'x'.repeat(201) });
    relay.emit(noticeSetMessage(null));
    await until('the «Treu»', () => ups().length === 2);
    assert.equal(ups()[1]?.notice, null, 'the long one never went up');
    cloud.send({ type: 'cloud.notice', notice: 'El bar tanca a les 00:30' });
    await until('the answer on link.cloud', () => said().at(-1)?.notice?.text === 'El bar tanca a les 00:30');
    cloud.drop();
    await until('offline', () => said().at(-1)?.online === false);
    assert.deepEqual(said().at(-1), { online: false, phones: null, screens: [] }, 'offline: not known');
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('the show gets cached observations again when its matching plan arrives after reconnect', async () => {
  const relay = await fakeRelay();
  const cloud = await fakeCloud();
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: {}, dataDir: tempDir('quina-link-live-'),
    clientId: 'live-test', log: () => {},
  });
  const updates = () => relay.received.filter((m) => (m as { type?: string }).type === 'cloud.followed');
  try {
    link.start();
    await until('both sockets', () => link.status().relay && link.status().cloud === 'online');
    cloud.send({ type: 'cloud.followed', edition: '26', gameId: 'g-1', since: 2, cards: [1, 5] });
    await until('first observation', () => updates().length === 1);
    relay.emit({ v: 1, type: 'relay.plan', plan: { edition: '26' }, savedAtMs: 1 });
    await until('plan catch-up', () => updates().length === 2);
    assert.deepEqual(updates()[1], updates()[0]);
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});
