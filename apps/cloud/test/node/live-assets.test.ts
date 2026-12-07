// The live site's build files (scripts/live-assets.ts) and the deploy's carry of them (scripts/carry-live.ts), against a
// local fake site shaped like the live one: a page with its entry script, preloads and stylesheets, scripts that import
// (statically, dynamically, through Vite's preload list) and point at assets with new URL(), a stylesheet's fonts, the
// console behind an Access redirect, the player's service worker's list and the build's own /build-files.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { crawlLive, referencesIn, wrongType } from '../../scripts/live-assets.ts';
import { CarryError, carryLive } from '../../scripts/carry-live.ts';

type Answer = { status?: number; type: string; body: string; hang?: boolean; location?: string };

const PAGE = `<!doctype html><html><head>
<script type="module" crossorigin src="/assets/player-AAAAAAAA.js"></script>
<link rel="modulepreload" crossorigin href="/assets/shared-BBBB_BBB.js">
<link rel="stylesheet" crossorigin href="/assets/player-CCCC-CCC.css">
<link rel="manifest" href="/player.webmanifest"><link rel="icon" href="/icons/favicon.svg" type="image/svg+xml">
</head><body><div id="app"></div></body></html>`;

function site(overrides: Record<string, Answer> = {}): Record<string, Answer> {
  const js = (body: string): Answer => ({ type: 'text/javascript; charset=utf-8', body });
  return {
    '/': { type: 'text/html', body: PAGE },
    '/26/1': { type: 'text/html', body: PAGE },
    '/projector/': { type: 'text/html', body: '<script type="module" src="/assets/stage-JJJJJJJJ.js"></script>' },
    '/console/': { status: 302, type: 'text/html', body: '', location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x?meta=secret' },
    '/admin/': { status: 302, type: 'text/html', body: '', location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x' },
    '/player-sw.js': js('(()=>{const p=["/assets/player-AAAAAAAA.js","/assets/player-CCCC-CCC.css"];self.x="jxl_enc_mt.wasm"})();'),
    '/build-files.json': { type: 'application/json', body: JSON.stringify({ files: ['/assets/console-IIIIIIII.js', '/assets/player-AAAAAAAA.js'] }) },
    '/assets/player-AAAAAAAA.js': js(
      'import{a as b}from"./shared-BBBB_BBB.js";const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/lazy-DDDDDDDD.js","assets/lazy-EEEEEEEE.css"])))=>i.map(i=>d[i]);' +
        'const l=()=>import(`./lazy-DDDDDDDD.js`);const u=new URL(`/assets/pic-FFFFFFFF.svg`,``+import.meta.url).href;const w="jxl_enc_mt.wasm";const n="not-a-file.js";const s="./package.json";',
    ),
    '/assets/shared-BBBB_BBB.js': js('export const a=1;'),
    '/assets/player-CCCC-CCC.css': { type: 'text/css', body: '@font-face{src:url(/assets/font-HHHHHHHH.woff2)format("woff2")}.x{background:url(./pic-FFFFFFFF.svg)}' },
    '/assets/lazy-DDDDDDDD.js': js('import"./deep-GGGGGGGG.js";export{};'),
    '/assets/lazy-EEEEEEEE.css': { type: 'text/css', body: '.lazy{}' },
    '/assets/deep-GGGGGGGG.js': js('export{};'),
    '/assets/pic-FFFFFFFF.svg': { type: 'image/svg+xml', body: '<svg/>' },
    '/assets/font-HHHHHHHH.woff2': { type: 'font/woff2', body: 'wOF2' },
    '/assets/stage-JJJJJJJJ.js': js('import"./shared-BBBB_BBB.js";'),
    '/assets/console-IIIIIIII.js': js('import"./console-only-KKKKKKKK.js";'),
    '/assets/console-only-KKKKKKKK.js': js('export{};'),
    ...overrides,
  };
}

/** The fake site; a path it doesn't know answers as the old SPA fallback did (the page, 200 text/html). */
async function serve(files: Record<string, Answer>): Promise<{ origin: string; hits: string[]; close: () => Promise<void> }> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    hits.push(url.pathname + url.search);
    const answer = files[url.pathname] ?? { type: 'text/html', body: PAGE };
    if (answer.hang) return; // never answers
    res.writeHead(answer.status ?? 200, { 'content-type': answer.type, ...(answer.location ? { location: answer.location } : {}) });
    res.end(answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    hits,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

const ALL = [
  '/assets/console-IIIIIIII.js',
  '/assets/console-only-KKKKKKKK.js',
  '/assets/deep-GGGGGGGG.js',
  '/assets/font-HHHHHHHH.woff2',
  '/assets/lazy-DDDDDDDD.js',
  '/assets/lazy-EEEEEEEE.css',
  '/assets/pic-FFFFFFFF.svg',
  '/assets/player-AAAAAAAA.js',
  '/assets/player-CCCC-CCC.css',
  '/assets/shared-BBBB_BBB.js',
  '/assets/stage-JJJJJJJJ.js',
];

test("a page's, a script's and a stylesheet's references: hashed /assets/ files only, resolved as the browser would", () => {
  const origin = 'https://quina.example';
  assert.deepEqual(referencesIn(PAGE, `${origin}/?quina-live-check=1`), ['/assets/player-AAAAAAAA.js', '/assets/player-CCCC-CCC.css', '/assets/shared-BBBB_BBB.js']);
  assert.deepEqual(referencesIn(site()['/assets/player-AAAAAAAA.js']?.body ?? '', `${origin}/assets/player-AAAAAAAA.js`), [
    '/assets/lazy-DDDDDDDD.js',
    '/assets/lazy-EEEEEEEE.css',
    '/assets/pic-FFFFFFFF.svg',
    '/assets/shared-BBBB_BBB.js',
  ]);
  assert.deepEqual(referencesIn('a{src:url(./font-HHHHHHHH.woff2)}', `${origin}/assets/x-CCCCCCCC.css`), ['/assets/font-HHHHHHHH.woff2']);
  assert.deepEqual(referencesIn('"https://other.example/assets/x-AAAAAAAA.js" "/icons/player-192.png" "./package.json" "./x.js"', `${origin}/assets/y-BBBBBBBB.js`), []);
  assert.equal(wrongType('/assets/a-AAAAAAAA.js', 'text/html'), 'HTML (text/html) instead of the file');
  assert.match(wrongType('/assets/a-AAAAAAAA.css', 'text/plain') ?? '', /not CSS/);
  assert.equal(wrongType('/assets/a-AAAAAAAA.js', 'application/javascript'), null);
  assert.equal(wrongType('/assets/a-AAAAAAAA.woff2', 'font/woff2'), null);
});

test('the crawl follows every import, url() and the build list transitively; Access pages are noted, not read', async () => {
  const fake = await serve(site());
  try {
    const crawl = await crawlLive({ origin: fake.origin, pages: ['/', '/26/1', '/projector/', '/console/', '/admin/', '/player-sw.js'], plain: true, buildFiles: true, bust: 'b1' });
    assert.equal(crawl.unreachable, null);
    assert.deepEqual(crawl.failures, []);
    assert.deepEqual([...crawl.files.keys()].sort(), ALL);
    assert.deepEqual(crawl.buildFiles, ['/assets/console-IIIIIIII.js', '/assets/player-AAAAAAAA.js']);
    assert.match(crawl.pages.find((p) => p.url.includes('/console/'))?.skipped ?? '', /redirected \(302\).*Access/);
    assert.doesNotMatch(crawl.pages.map((p) => p.skipped).join(' '), /meta=secret/, 'a login link is never logged whole');
    assert.ok(fake.hits.includes('/?quina-live-check=b1'), 'pages are fetched past the edge cache');
    assert.ok(fake.hits.includes('/'), '…and as phones get them');
    assert.equal(fake.hits.filter((h) => h === '/assets/shared-BBBB_BBB.js').length, 1, 'each file once');
  } finally {
    await fake.close();
  }
});

test("the carry writes the live version's files this build lacks, never overwriting one of its own; a dry run writes nothing", async () => {
  const fake = await serve(site());
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-carry-'));
  try {
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(path.join(dist, 'assets', 'shared-BBBB_BBB.js'), 'this build');
    const lines: string[] = [];
    const dry = await carryLive({ dist, origin: fake.origin, dryRun: true, log: (l) => lines.push(l) });
    assert.equal(dry.carried.length, ALL.length - 1);
    assert.deepEqual(fs.readdirSync(path.join(dist, 'assets')), ['shared-BBBB_BBB.js'], 'a dry run writes nothing');
    assert.match(lines[0] ?? '', /^would carry 10 files from the live version .*player \/assets\/player-AAAAAAAA\.js.*11 referenced, 1 already in this build, its \/build-files\.json listed 2/);

    const result = await carryLive({ dist, origin: fake.origin, log: (l) => lines.push(l) });
    assert.deepEqual(result.carried, ALL.filter((f) => f !== '/assets/shared-BBBB_BBB.js'));
    assert.equal(result.shared, 1);
    assert.deepEqual(result.notes.length, 2, '/console/ and /admin/, once each');
    assert.equal(fs.readFileSync(path.join(dist, 'assets', 'shared-BBBB_BBB.js'), 'utf8'), 'this build', "this build's file is never overwritten");
    assert.equal(fs.readFileSync(path.join(dist, 'assets', 'deep-GGGGGGGG.js'), 'utf8'), 'export{};');
    assert.match(lines[1] ?? '', /^carried 10 files from the live version/);
  } finally {
    await fake.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('a referenced file the live site answers with its page (the old SPA fallback), a 404 or not at all stops the deploy', async () => {
  for (const [name, broken] of [
    ['the page instead of the script', { '/assets/deep-GGGGGGGG.js': { type: 'text/html', body: PAGE } }],
    ['a 404', { '/assets/font-HHHHHHHH.woff2': { status: 404, type: 'text/plain', body: 'not found' } }],
    ['no answer in time', { '/assets/pic-FFFFFFFF.svg': { type: 'image/svg+xml', body: '', hang: true } }],
  ] as const) {
    const fake = await serve(site(broken));
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-carry-'));
    try {
      await assert.rejects(carryLive({ dist, origin: fake.origin, timeoutMs: 500, log: () => {} }), (error: unknown) => {
        assert.ok(error instanceof CarryError, name);
        assert.match(error.message, new RegExp(Object.keys(broken)[0] as string), name);
        assert.match(error.message, /--no-carry/);
        return true;
      });
      assert.equal(fs.existsSync(path.join(dist, 'assets')), false, `${name}: nothing written`);
    } finally {
      await fake.close();
      fs.rmSync(dist, { recursive: true, force: true });
    }
  }
});

test("a referenced file the live site lacks but this build has doesn't stop the deploy (the edge's page of a rolled-back deploy, 7 Dec)", async () => {
  const fake = await serve(site({ '/assets/font-HHHHHHHH.woff2': { status: 404, type: 'text/plain', body: 'not found' } }));
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-carry-'));
  try {
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(path.join(dist, 'assets', 'font-HHHHHHHH.woff2'), 'this build');
    const result = await carryLive({ dist, origin: fake.origin, log: () => {} });
    assert.ok(!result.carried.includes('/assets/font-HHHHHHHH.woff2'));
    assert.equal(fs.readFileSync(path.join(dist, 'assets', 'font-HHHHHHHH.woff2'), 'utf8'), 'this build');
    assert.ok(result.carried.includes('/assets/deep-GGGGGGGG.js'), `the rest is carried as usual: ${result.carried.join(' ')}`);
  } finally {
    await fake.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('a live site that cannot be reached is a warning, not a stop', async () => {
  const fake = await serve(site());
  const origin = fake.origin;
  await fake.close();
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-carry-'));
  try {
    const result = await carryLive({ dist, origin, timeoutMs: 1000, log: () => {} });
    assert.match(result.skipped ?? '', /didn't answer/);
    assert.deepEqual(result.carried, []);
  } finally {
    fs.rmSync(dist, { recursive: true, force: true });
  }
});
