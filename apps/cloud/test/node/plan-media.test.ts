// The Game plan's images on the laptop (laptop/plan-media.ts): what's missing, the fetch (a real JPEG XL kept, a .jxl
// answered with the fallback leaving its `.no-jxl` marker, a failure counted and tried again), and the link fetching
// one that failed again a while later. A fake cloud (its /media/ and the laptop's socket), no wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION } from '@quina/protocol';
import { CloudLink } from '../../laptop/link.ts';
import { fetchPlanMedia, mediaDirHas, noJxlName, planMediaGaps, planMediaPaths } from '../../laptop/plan-media.ts';
import { fakeRelay } from '../../loadtest/fake-relay.ts';
import { freePort } from '../../loadtest/dev-server.ts';
import { tempDir } from '../support/temp.ts';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const C = 'c'.repeat(32);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 2]);
const JXL = Buffer.from([0xff, 0x0a, 3]);

/** A plan naming A's PNG as a sponsor's logo, B's JPEG as a prize's picture and A's again (once is enough). */
const plan = (more: string[] = []) => ({
  sponsors: [{ id: 'forn', name: 'Forn', logo: `/media/${A}.png` }, ...more.map((logo, i) => ({ id: `s${i}`, name: 'S', logo }))],
  rounds: [{ number: 1, bingo: [{ title: 'Pernil', image: `/media/${B}.jpg` }, { title: 'Cistella', image: `/media/${A}.png` }] }],
});

/** The cloud's /media/: `files` by name; a .jxl it hasn't got answers with the fallback, as the Worker does. */
async function fakeMedia(files: Map<string, { type: string; body: Buffer }>, status: Map<string, number> = new Map()) {
  const port = await freePort();
  const asked: string[] = [];
  const server = http.createServer((req, res) => {
    const name = (req.url ?? '').replace(/^\/media\//, '');
    asked.push(name);
    const forced = status.get(name);
    if (forced) return void res.writeHead(forced).end();
    const file = files.get(name) ?? (name.endsWith('.jxl') ? [...files].find(([n]) => n.startsWith(name.slice(0, 32)) && !n.endsWith('.jxl'))?.[1] : undefined);
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': file.type }).end(file.body);
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { base: `http://127.0.0.1:${port}`, port, server, asked, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test('the paths a plan names, once each, and what is missing here: a fallback, or a JPEG XL neither here nor known to be absent', () => {
  assert.deepEqual(planMediaPaths(plan()), [`/media/${A}.png`, `/media/${B}.jpg`]);
  const here = new Set<string>();
  const has = (name: string) => here.has(name);
  assert.deepEqual(planMediaGaps(planMediaPaths(plan()), has), { missing: [`/media/${A}.png`, `/media/${B}.jpg`], jxl: [`/media/${A}.jxl`, `/media/${B}.jxl`] });
  here.add(`${A}.png`).add(`${A}.jxl`).add(`${B}.jpg`);
  assert.deepEqual(planMediaGaps(planMediaPaths(plan()), has), { missing: [], jxl: [`/media/${B}.jxl`] });
  here.add(noJxlName(B));
  assert.deepEqual(planMediaGaps(planMediaPaths(plan()), has), { missing: [], jxl: [] });
});

test('fetch: the fallbacks, a real JPEG XL kept, the fallback at a .jxl path leaves a marker, a failure is counted and fetched next time', async () => {
  const files = new Map([[`${A}.png`, { type: 'image/png', body: PNG }], [`${A}.jxl`, { type: 'image/jxl', body: JXL }], [`${B}.jpg`, { type: 'image/jpeg', body: JPG }]]);
  const status = new Map([[`${C}.png`, 503]]);
  const cloud = await fakeMedia(files, status);
  const dataDir = tempDir('quina-plan-media-');
  const dir = path.join(dataDir, 'media');
  const lines: string[] = [];
  const o = { base: cloud.base, headers: {}, dataDir, log: (line: string) => lines.push(line) };
  try {
    // C's PNG answers 503, and its .jxl 404 (the cloud has nothing of it): two requests failed.
    const first = await fetchPlanMedia(plan([`/media/${C}.png`]), o);
    assert.deepEqual(first, { fetched: 3, failed: 2 });
    assert.deepEqual(fs.readFileSync(path.join(dir, `${A}.png`)), PNG);
    assert.deepEqual(fs.readFileSync(path.join(dir, `${A}.jxl`)), JXL);
    assert.deepEqual(fs.readFileSync(path.join(dir, `${B}.jpg`)), JPG);
    assert.equal(fs.existsSync(path.join(dir, `${B}.jxl`)), false, 'the fallback is never kept as a JPEG XL');
    assert.equal(fs.existsSync(path.join(dir, noJxlName(B))), true, 'the cloud has none: said so');
    assert.ok(lines.some((l) => l.includes(`/media/${C}.png: HTTP 503`)));
    assert.deepEqual(planMediaGaps(planMediaPaths(plan([`/media/${C}.png`])), mediaDirHas(dataDir)), { missing: [`/media/${C}.png`], jxl: [`/media/${C}.jxl`] });

    // Again: only what's still missing is asked for (not B's .jxl, which the cloud said it hasn't got).
    status.delete(`${C}.png`);
    files.set(`${C}.png`, { type: 'image/png', body: PNG });
    cloud.asked.length = 0;
    assert.deepEqual(await fetchPlanMedia(plan([`/media/${C}.png`]), o), { fetched: 1, failed: 0 });
    assert.deepEqual(cloud.asked, [`${C}.png`, `${C}.jxl`]);
    assert.deepEqual(planMediaGaps(planMediaPaths(plan([`/media/${C}.png`])), mediaDirHas(dataDir)), { missing: [], jxl: [] });

    // `recheckJxl` («Baixa el pla de la nit»): a JPEG XL uploaded since is fetched, and its marker goes.
    files.set(`${B}.jxl`, { type: 'image/jxl', body: JXL });
    cloud.asked.length = 0;
    assert.deepEqual(await fetchPlanMedia(plan(), { ...o, recheckJxl: true }), { fetched: 1, failed: 0 });
    assert.deepEqual(cloud.asked, [`${B}.jxl`]);
    assert.equal(fs.existsSync(path.join(dir, `${B}.jxl`)), true);
    assert.equal(fs.existsSync(path.join(dir, noJxlName(B))), false);
  } finally {
    await cloud.close();
  }
});

test('the link fetches an image that failed again a while later, while the cloud is online', async () => {
  const files = new Map([[`${A}.png`, { type: 'image/png', body: PNG }], [`${B}.jpg`, { type: 'image/jpeg', body: JPG }]]);
  const status = new Map([[`${B}.jpg`, 500]]);
  const cloud = await fakeMedia(files, status);
  // The laptop's socket on the same server, as the cloud has it: a plan as soon as the link says hello.
  const wss = new WebSocketServer({ noServer: true });
  cloud.server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws/show') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'cloud.plan', plan: plan(), savedAtMs: 1, nowMs: Date.now() })));
  });
  const relay = await fakeRelay();
  const dataDir = tempDir('quina-link-media-');
  const lines: string[] = [];
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: `ws://127.0.0.1:${cloud.port}/ws/show`, cloudHeaders: {}, dataDir, clientId: 'laptop-test',
    log: (line) => lines.push(line), mediaRetryMs: 300,
  });
  const has = mediaDirHas(dataDir);
  const until = async (what: string, check: () => boolean, timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    while (!check()) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  try {
    link.start();
    await until('the first fetch', () => has(`${A}.png`) && lines.some((l) => l.includes(`/media/${B}.jpg: HTTP 500`)));
    assert.equal(has(`${B}.jpg`), false);
    status.delete(`${B}.jpg`);
    await until('the retry', () => has(`${B}.jpg`));
    assert.deepEqual(planMediaGaps(planMediaPaths(plan()), has), { missing: [], jxl: [] });
    // Nothing left: no more requests.
    const count = cloud.asked.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(cloud.asked.length, count);
  } finally {
    link.stop();
    wss.clients.forEach((ws) => ws.terminate());
    await relay.close();
    await cloud.close();
  }
});
