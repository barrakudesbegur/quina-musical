// The deploy's stamps (scripts/stamp.ts) and the GameRoom's read of them (src/domain/served-build.ts): a page's id stays
// the same for the same code and changes with any file it runs, the meta is written once, the covers' index can't close
// its script, and the GameRoom reads /version.json once (again later only after a miss).
import test from 'node:test';
import assert from 'node:assert/strict';
import { metaBuild, readSiteVersion, SITE_VERSION_PATH } from '@quina/protocol';
import { coverKey, pageId, stampHtml, withCoverIndex } from '../../scripts/stamp.ts';
import { BUILD_RETRY_MS, ServedBuild } from '../../src/domain/served-build.ts';

const HTML = '<!doctype html>\n<html lang="ca">\n  <head>\n    <meta charset="utf-8" />\n    <title>Quina</title>\n  </head>\n  <body></body>\n</html>\n';

test("a page's id: the same code keeps it, any change (its worker too) gives another", () => {
  assert.match(pageId(HTML), /^[0-9a-f]{12}$/);
  assert.equal(pageId(HTML), pageId(HTML));
  assert.notEqual(pageId(HTML), pageId(HTML.replace('Quina', 'Quina!')));
  const worker = new TextEncoder().encode('self.skipWaiting()');
  assert.notEqual(pageId(HTML, worker), pageId(HTML), 'the player with its service worker');
  assert.notEqual(pageId(HTML, worker), pageId(HTML, new TextEncoder().encode('self.skipWaiting();')));
  assert.notEqual(coverKey(new Uint8Array([1]), new Uint8Array([2])), coverKey(new Uint8Array([1, 2]), new Uint8Array([])), 'the two files stay apart');
});

test('the meta goes at the end of <head>, once, and reads back as the build', () => {
  const build = { id: pageId(HTML), deployedAtMs: 1_796_000_000_000 };
  const once = stampHtml(HTML, build);
  const twice = stampHtml(once, { ...build, deployedAtMs: build.deployedAtMs + 1 });
  assert.equal(twice.match(/name="quina-build"/g)?.length, 1, 'a second stamp replaces the first');
  const meta = /<meta name="quina-build" content="([0-9a-f]{12})" data-deployed-at-ms="(\d+)" \/>/.exec(once);
  assert.ok(meta);
  assert.deepEqual(metaBuild(meta[1] ?? null, meta[2] ?? null), build);
  assert.ok(once.indexOf('quina-build') > once.indexOf('<meta charset') && once.indexOf('quina-build') < once.indexOf('</head>'), 'the charset first');
  assert.throws(() => stampHtml('<p>no head</p>', build));
});

test("the covers' index can't close its script", () => {
  const page = withCoverIndex(HTML, { base: '/assets/covers/</script><script>alert(1)//', keys: { '1': 'aaaaaaaaaaaa' } });
  assert.equal(page.match(/<\/script>/g)?.length, 1);
  const json = /<script type="application\/json" id="quina-covers">(.*?)<\/script>/.exec(page)?.[1];
  assert.ok(json);
  assert.deepEqual(JSON.parse(json), { base: '/assets/covers/</script><script>alert(1)//', keys: { '1': 'aaaaaaaaaaaa' } });
});

test("the covers' sheet is asked for as the page opens, by the browsers that show JPEG XL; none without one", () => {
  const index = { base: '/assets/covers/', keys: { '1': 'aaaaaaaaaaaa' } };
  assert.doesNotMatch(withCoverIndex(HTML, index), /preload/);
  const page = withCoverIndex(HTML, { ...index, sheet: { key: 'bbbbbbbbbbbb', cols: 12, px: 40 } });
  assert.match(page, /<link rel="preload" as="image" type="image\/jxl" href="\/assets\/covers\/sheet\.bbbbbbbbbbbb\.jxl" \/>\s*<\/head>/);
});

test("the GameRoom reads the player's build once; after a miss, again only after BUILD_RETRY_MS", async () => {
  let now = 0;
  let asked = 0;
  let body: unknown = null;
  const served = new ServedBuild(async (path) => {
    asked += 1;
    assert.equal(path, SITE_VERSION_PATH);
    return body === null ? new Response('not found', { status: 404 }) : Response.json(body);
  }, () => now);
  await served.ensure();
  assert.equal(served.player, null);
  body = { deployedAtMs: 5, pages: { player: 'bbbbbbbbbbbb' } };
  await served.ensure();
  assert.equal(asked, 1, 'a miss is tried again only later');
  now += BUILD_RETRY_MS;
  await Promise.all([served.ensure(), served.ensure()]);
  assert.equal(asked, 2, 'one read for phones arriving together');
  assert.deepEqual(served.player, { id: 'bbbbbbbbbbbb', deployedAtMs: 5 });
  now += 10 * BUILD_RETRY_MS;
  await served.ensure();
  assert.equal(asked, 2, 'kept once read: the deploy that runs the GameRoom never changes under it');
  assert.ok(readSiteVersion(body));
});
