// The relay's /card-prices.json (relay/card-prices.ts): the laptop's screens ask their own origin, and the relay forwards
// to the cloud its link is connected to (`cloudOrigin` in the link's status.json), never another. Linked: the cloud's
// answer; no link running, a cloud that answers something else or nothing: 502, quickly.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { CARD_PRICES_RELAY, linkedCloudOrigin, relayCardPrices } from '../relay/card-prices.ts';

const NOW = 1_800_000_000_000;
const PRICES = { linked: true, prices: { normal: 1050, especial: 500 } };

/** A link folder whose status.json names `cloudOrigin`, written `agoMs` before NOW; or none. */
function linkDir(status: Record<string, unknown> | null): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-relay-prices-'));
  if (status) fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(status));
  return dir;
}

/** A local cloud answering `/card-prices.json` with `answer` (or never answering), and how many asked. */
async function cloud(answer: { status: number; body: unknown } | 'hang'): Promise<{ origin: string; asked: () => string[]; close: () => Promise<void> }> {
  const paths: string[] = [];
  const server = http.createServer((req, res) => {
    paths.push(req.url ?? '');
    if (answer === 'hang') return;
    res.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    asked: () => paths,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

test('linked: the cloud the link is connected to answers, its prices forwarded as they are', async () => {
  const c = await cloud({ status: 200, body: PRICES });
  try {
    const answer = await relayCardPrices(linkDir({ cloudOrigin: c.origin, updatedAtMs: NOW - 4000 }), fetch, NOW);
    assert.deepEqual([answer.status, JSON.parse(answer.body)], [200, PRICES]);
    assert.deepEqual(c.asked(), ['/card-prices.json']);
    const off = await cloud({ status: 200, body: { linked: false } });
    try {
      const unlinked = await relayCardPrices(linkDir({ cloudOrigin: off.origin, updatedAtMs: NOW }), fetch, NOW);
      assert.deepEqual([unlinked.status, JSON.parse(unlinked.body)], [200, { linked: false }], 'the Game not linked to comandes: the cloud says so');
    } finally {
      await off.close();
    }
  } finally {
    await c.close();
  }
});

test('no cloud link running: 502, and no cloud is asked', async () => {
  let asked = 0;
  const counting: typeof fetch = () => {
    asked++;
    return Promise.resolve(Response.json(PRICES));
  };
  for (const [why, status] of [
    ['no status', null],
    ['an old status (the link stopped)', { cloudOrigin: 'https://quina.barrakudesbegur.org', updatedAtMs: NOW - CARD_PRICES_RELAY.linkStaleMs - 1 }],
    ['an older link without its cloud', { updatedAtMs: NOW }],
    ['not an origin', { cloudOrigin: 'wss://quina.barrakudesbegur.org/ws/show', updatedAtMs: NOW }],
  ] as const) {
    const answer = await relayCardPrices(linkDir(status), counting, NOW);
    assert.equal(answer.status, 502, why);
  }
  assert.equal(asked, 0);
  assert.equal(linkedCloudOrigin(linkDir({ cloudOrigin: 'https://quina-dev.example.org', updatedAtMs: NOW }), NOW), 'https://quina-dev.example.org', 'whichever cloud it is linked to');
});

test('the cloud down, failing or answering something else: 502, within the timeout', async () => {
  const hang = await cloud('hang');
  try {
    const started = Date.now();
    const answer = await relayCardPrices(linkDir({ cloudOrigin: hang.origin, updatedAtMs: NOW }), fetch, NOW);
    const took = Date.now() - started;
    assert.equal(answer.status, 502);
    assert.ok(took < CARD_PRICES_RELAY.timeoutMs + 1000, `gave up after ${String(took)} ms`);
  } finally {
    await hang.close();
  }
  for (const reply of [{ status: 502, body: { error: 'comandes could not be read now' } }, { status: 200, body: { hello: 'world' } }]) {
    const c = await cloud(reply);
    try {
      assert.equal((await relayCardPrices(linkDir({ cloudOrigin: c.origin, updatedAtMs: NOW }), fetch, NOW)).status, 502, JSON.stringify(reply));
    } finally {
      await c.close();
    }
  }
  // Nothing listening there at all.
  assert.equal((await relayCardPrices(linkDir({ cloudOrigin: 'http://127.0.0.1:9', updatedAtMs: NOW }), fetch, NOW)).status, 502);
});
