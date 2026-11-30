// Static files under `wrangler dev`, which routes them as Cloudflare does (the workerd tests call the Worker
// directly and never see them): they're served without running the Worker, with the headers of static/_headers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDevServer } from '../../loadtest/dev-server.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');

test("static files: the kill switch for last year's service worker is never cached; _headers stays private; a card link's page and its logos share one origin; /mac/ is the Worker's", async () => {
  const server = await startDevServer();
  try {
    const sw = await fetch(`${server.http}/sw.js`);
    assert.equal(sw.status, 200);
    assert.equal(sw.headers.get('cache-control'), 'no-cache');
    assert.match(sw.headers.get('content-type') ?? '', /javascript/);
    assert.match(await sw.text(), /registration\.unregister\(\)/);
    assert.doesNotMatch(await (await fetch(`${server.http}/_headers`)).text(), /Cache-Control/, '_headers itself is never served');
    assert.equal((await fetch(`${server.http}/`)).status, 200);
    const page = await fetch(`${server.http}/26/123`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });
    assert.equal(page.status, 200, 'a card link opens the player (SPA fallback)');
    assert.match(await page.text(), /<html/);
    // The Mac app's download (D379) is the Worker's redirect, never the player's page, even for a browser's navigation.
    const dmg = await fetch(`${server.http}/mac/QuinaMusical.dmg`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' }, redirect: 'manual' });
    assert.equal(dmg.status, 302);
    assert.match(dmg.headers.get('location') ?? '', /^https:\/\/github\.com\/barrakudesbegur\/quina-musical\/releases\/download\/mac-v\d+\.\d+\.\d+\/QuinaMusical\.dmg$/);
    // A logo the plan names (/media/…) comes from the page's own origin: canvases read its pixels (the stickers, D287).
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5, 4, 3, 2]);
    const uploaded = await fetch(`${server.http}/api/media`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png });
    assert.equal(uploaded.status, 201);
    const logo = new URL(((await uploaded.json()) as { path: string }).path, page.url);
    assert.equal(logo.origin, new URL(page.url).origin);
    const served = await fetch(logo);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(served.headers.get('cross-origin-resource-policy'), null);
  } finally {
    await server.stop();
  }
});

test("static files: Apple Pay's domain association (Stripe's file) is served byte for byte as text, never the player's page", async () => {
  // dist/ as scripts/assets.ts assembles it from static/ (npm test runs it first): the dot folder must reach it.
  const file = '.well-known/apple-developer-merchantid-domain-association';
  const committed = fs.readFileSync(path.join(ROOT, 'static', file));
  const player = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'));
  const server = await startDevServer();
  try {
    // Apple's verifier fetches it plainly; a browser's navigation must get the same file, not the SPA fallback.
    for (const headers of [{}, { accept: 'text/html', 'sec-fetch-mode': 'navigate' }]) {
      const response = await fetch(`${server.http}/${file}`, { headers, redirect: 'manual' });
      const body = Buffer.from(await response.arrayBuffer());
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
      assert.equal(response.headers.get('cache-control'), 'public, max-age=3600');
      assert.ok(body.equals(committed), 'exactly the committed bytes');
      assert.ok(!body.equals(player), "not the player's index.html");
      assert.doesNotMatch(body.toString('latin1'), /<html/i);
    }
  } finally {
    await server.stop();
  }
});

test("static files: the player's PWA (worker, manifest, icons) always revalidates; hashed assets keep a year; only the fonts are shared cross-origin", async () => {
  // A build as scripts/assets.ts assembles it: static/, plus the UI build's PWA files and a hashed asset.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-static-'));
  fs.cpSync(path.join(ROOT, 'static'), dir, { recursive: true });
  const put = (file: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), body);
  };
  put('player-sw.js', "self.addEventListener('fetch', () => {});\n");
  put('player.webmanifest', JSON.stringify({ name: 'Quina Musical', start_url: '/' }));
  put('icons/player-192.png', 'png');
  put('assets/player-AbCd1234.js', 'export {};\n');
  put('assets/nunito-latin-700-normal-AbCd1234.woff2', 'wOF2');
  const server = await startDevServer({ assets: dir });
  try {
    const get = async (file: string) => {
      const response = await fetch(`${server.http}${file}`);
      await response.arrayBuffer();
      assert.equal(response.status, 200, file);
      return response.headers;
    };
    const worker = await get('/player-sw.js');
    assert.equal(worker.get('cache-control'), 'no-cache');
    assert.match(worker.get('content-type') ?? '', /javascript/);
    const manifest = await get('/player.webmanifest');
    assert.equal(manifest.get('cache-control'), 'no-cache');
    assert.match(manifest.get('content-type') ?? '', /^application\/manifest\+json/);
    assert.equal((await get('/icons/player-192.png')).get('cache-control'), 'no-cache');
    const script = await get('/assets/player-AbCd1234.js');
    assert.equal(script.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(script.get('access-control-allow-origin'), null, 'the code stays the site’s own');
    // Stripe's card fields (on js.stripe.com) load Nunito from here.
    const font = await get('/assets/nunito-latin-700-normal-AbCd1234.woff2');
    assert.equal(font.get('access-control-allow-origin'), '*');
    assert.equal(font.get('cache-control'), 'public, max-age=31536000, immutable', 'one rule each: the cache header is not joined');
    assert.equal((await get('/sw.js')).get('cache-control'), 'no-cache', 'the kill switch is unchanged');
    for (const page of ['/', '/26/123']) {
      const response = await fetch(`${server.http}${page}`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });
      await response.arrayBuffer();
      assert.doesNotMatch(response.headers.get('cache-control') ?? '', /immutable|max-age=[1-9]/, `${page} is never kept`);
    }
  } finally {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
