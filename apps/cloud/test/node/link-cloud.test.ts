// The consoles' Núvol and Mòbils chips (verify #5): the laptop link tells the relay whether it is online and how many
// phones follow the feed (protocol link.cloud), the count read from the cloud's /api/stats. A fake relay and a fake
// cloud (a WebSocket for /ws/show and /api/stats), no wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { readLinkCloud, type LinkCloud } from '@quina/protocol';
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
  const state = { phones: 0, statsHeaders: [] as http.IncomingHttpHeaders[] };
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
      ws.on('close', () => sockets.delete(ws));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${port}/ws/show`,
    state,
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
    clientId: 'laptop-test', log: () => {}, reconnectFirstMs: 5000, reconnectCapMs: 5000, phonesEveryMs: 100,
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
    assert.deepEqual(said().at(-1), { online: false, phones: null });
    // The relay restarts: the link says it again on its new socket.
    const count = said().length;
    relay.drop();
    await until('said again after the relay reconnected', () => said().length > count);
    assert.deepEqual(said().at(-1), { online: false, phones: null });
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});
