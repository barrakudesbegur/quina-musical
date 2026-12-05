// Every open page moves to a new deploy by itself (the user, 5 Dec 2026: "if we make a hotfix during the event ALL phones
// must get the update as soon as possible, even if the players dont refresh the screen"), under `wrangler dev`, which
// serves static files as Cloudflare does: /version.json and the files that keep their address revalidate every time
// (a 304 by their ETag), the covers' hashed copies keep a year, and the phones' feed snapshot names the player build the
// GameRoom read from the same /version.json (packages/protocol/site-version.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readPageBuild, type SiteVersion } from '@quina/protocol';
import { startDevServer } from '../../loadtest/dev-server.ts';
import { coverKey, HASHED_COVERS, pageId, stampHtml, withCoverIndex } from '../../scripts/stamp.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

test('a deploy: /version.json and the stable names revalidate, hashed covers keep a year, the feed names the player build', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-live-'));
  fs.cpSync(path.join(ROOT, 'static'), dir, { recursive: true });
  const put = (file: string, body: string | Uint8Array) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), body);
  };
  const jxl = new Uint8Array([0xff, 0x0a, 1, 2, 3]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 4, 5, 6]);
  const key = coverKey(jxl, jpg);
  put('covers/12.jxl', jxl);
  put('covers/12.jpg', jpg);
  put(`${HASHED_COVERS.slice(1)}12.${key}.jxl`, jxl);
  put(`${HASHED_COVERS.slice(1)}12.${key}.jpg`, jpg);
  put('cards/cards.json', '[]\n');
  const page = withCoverIndex('<!doctype html><html><head><title>Q</title></head><body></body></html>\n', { base: HASHED_COVERS, keys: { '12': key } });
  const build = { id: pageId(page), deployedAtMs: 1_796_000_000_000 };
  put('index.html', stampHtml(page, build));
  const version: SiteVersion = { deployedAtMs: build.deployedAtMs, pages: { player: build.id } };
  put('version.json', JSON.stringify(version));
  const server = await startDevServer({ assets: dir });
  try {
    const get = async (file: string, headers: Record<string, string> = {}) => {
      const response = await fetch(`${server.http}${file}`, { headers });
      await response.arrayBuffer();
      return response;
    };
    // The site's version: never kept without asking, and asking again costs a 304.
    const first = await get('/version.json');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-cache');
    assert.match(first.headers.get('content-type') ?? '', /^application\/json/);
    const etag = first.headers.get('etag');
    assert.ok(etag, 'an ETag to revalidate with');
    assert.equal((await get('/version.json', { 'if-none-match': etag })).status, 304);
    // Stable names revalidate; the covers' plain names (the projector's) too, one value each (no joined rules).
    for (const file of ['/cards/cards.json', '/covers/12.jpg', '/covers/12.jxl']) assert.equal((await get(file)).headers.get('cache-control'), 'no-cache', file);
    assert.equal((await get('/covers/12.jxl')).headers.get('content-type'), 'image/jxl');
    // The phones' covers: named by their content, kept a year.
    for (const ext of ['jxl', 'jpg']) {
      const hashed = await get(`${HASHED_COVERS}12.${key}.${ext}`);
      assert.equal(hashed.status, 200);
      assert.equal(hashed.headers.get('cache-control'), 'public, max-age=31536000, immutable', ext);
    }
    assert.equal((await get(`${HASHED_COVERS}12.${key}.jxl`)).headers.get('content-type'), 'image/jxl');
    // The page carries its build and the covers' index.
    const html = await (await fetch(`${server.http}/26/5`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } })).text();
    assert.match(html, new RegExp(`<meta name="quina-build" content="${build.id}" data-deployed-at-ms="${String(build.deployedAtMs)}" />`));
    assert.match(html, new RegExp(`"12":"${key}"`));
    // A phone's feed: its snapshot names the player build the GameRoom read from /version.json.
    const snapshot = await new Promise<unknown>((resolve, reject) => {
      const socket = new WebSocket(`${server.ws}/feed?cards=5`);
      socket.onmessage = (event) => {
        resolve(JSON.parse(String(event.data)));
        socket.close();
      };
      socket.onerror = () => reject(new Error('the feed did not open'));
    });
    assert.ok(typeof snapshot === 'object' && snapshot !== null);
    assert.deepEqual(readPageBuild(Reflect.get(snapshot, 'build')), build);
  } finally {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
