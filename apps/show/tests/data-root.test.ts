// The data root (relay/repertoire.ts, D379): QUINA_ROOT moves every data path (media, outputs, cache, the cloud link's
// folder, a repertoire's files and every media route behind them) while the code, the manifests and the songs lists
// stay in the repo; unset, everything is where it always was. repertoire.ts reads the variables when it loads, so
// each case runs it in a child process with its own environment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const RELAY = path.resolve(import.meta.dirname, '../relay');
const REPO = path.resolve(import.meta.dirname, '../../..');

/** Every route of the relay's table with a data file behind it (relay/media-routes.ts). */
const URLS = [
  '/audio/1.flac', '/stems/1/drums.0.flac', '/signatures/1/1-best-0.flac', '/snippets/1.flac', '/stretch/1/1-best-0@120/mix.flac',
  '/covers/1.jpg', '/analysis/index.json', '/data/keys/index.json', '/cards/cards.json', '/fx/landing.mp3', '/stingers/round.mp3',
  '/holdaudio/loop.flac', '/holdcovers/loop.jpg', '/voiceaudio/doors-60.flac', '/intervalaudio/pausa/a-track.flac',
  '/intervalcovers/pausa/a-track.jpg', '/data/hold/index.json',
  '/data/interval/pausa/index.json', '/data/voice/index.json', '/data/hold-report.md', '/cloud/status.json',
  `/media/${'0'.repeat(32)}.png`,
];

interface Probe {
  REPO: string; SHOW: string; PREP: string; ROOT: string; DATA: string; REPERTOIRES_DIR: string;
  MEDIA: string; OUT: string; CACHE: string; LINK: string;
  repertoires: Record<string, Record<string, string | null>>;
  routes: Record<string, Record<string, string>>;
}

/** repertoire.ts and the media routes as a process with `env` sees them (the caller's QUINA_* variables cleared). */
function probe(env: Record<string, string>, specs: string[] = ['2026', 'default']): Probe {
  const code = `
    const r = await import(${JSON.stringify(pathToFileURL(path.join(RELAY, 'repertoire.ts')).href)});
    const { mediaRoutes } = await import(${JSON.stringify(pathToFileURL(path.join(RELAY, 'media-routes.ts')).href)});
    const specs = ${JSON.stringify(specs)};
    const repertoires = Object.fromEntries(specs.map((s) => [s, r.loadRepertoire(s)]));
    const routes = Object.fromEntries(specs.map((s) => [s, Object.fromEntries(${JSON.stringify(URLS)}.map((u) => [u, mediaRoutes(repertoires[s])(u)?.file]))]));
    const { REPO, SHOW, PREP, ROOT, DATA, REPERTOIRES_DIR, MEDIA, OUT, CACHE, LINK } = r;
    console.log(JSON.stringify({ REPO, SHOW, PREP, ROOT, DATA, REPERTOIRES_DIR, MEDIA, OUT, CACHE, LINK, repertoires, routes }));`;
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^QUINA_(ROOT|OUT_DIR|LINK_DIR|REPERTOIRE)$/.test(k)));
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...clean, ...env }, encoding: 'utf8' })) as Probe;
}

const made: string[] = [];
process.once('exit', () => made.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));
/** A scratch folder, removed when the test's process exits. */
const scratch = (): string => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'quina-root-')));
  made.push(dir);
  return dir;
};
const inside = (dir: string, file: string) => !path.relative(dir, file).startsWith('..') && !path.isAbsolute(path.relative(dir, file));
/** Where a path of the repo's data/ lands under another data root. */
const moved = (root: string, file: string) => path.join(root, path.relative(REPO, file));

test('without QUINA_ROOT the data is the repo\'s, as before', () => {
  const p = probe({});
  assert.equal(p.REPO, REPO);
  assert.equal(p.ROOT, REPO);
  assert.deepEqual([p.DATA, p.REPERTOIRES_DIR, p.MEDIA, p.OUT, p.CACHE, p.LINK],
    ['data', 'data/repertoires', 'data/media', 'data/out', 'data/cache', 'data/link'].map((d) => path.join(REPO, d)));
  const r = p.repertoires['2026']!;
  assert.equal(r.manifest, path.join(REPO, 'data/repertoires/2026.json'));
  assert.equal(r.songsJson, path.join(REPO, 'data/repertoires/2026/songs.json'));
  assert.equal(r.audioDir, path.join(REPO, 'data/media/2026/output/songs'));
  assert.equal(r.dataDir, path.join(REPO, 'data/out/repertoires/2026'));
  assert.equal(r.cacheDir, path.join(REPO, 'data/cache/repertoires/2026'));
  assert.equal(r.overridesDir, path.join(REPO, 'data/repertoires/2026/overrides'));
  assert.equal(p.repertoires.default!.cardsJson, path.join(REPO, 'apps/cards/dist/cards.json'));
  for (const [url, file] of Object.entries(p.routes['2026']!)) assert.ok(inside(path.join(REPO, 'data'), file), `${url} → ${file}`);
});

test('with QUINA_ROOT every data path moves under it; the code, the manifests and the songs lists stay in the repo', () => {
  const root = scratch();
  const before = probe({});
  const p = probe({ QUINA_ROOT: root });
  assert.deepEqual([p.REPO, p.SHOW, p.PREP, p.REPERTOIRES_DIR], [before.REPO, before.SHOW, before.PREP, before.REPERTOIRES_DIR], 'the code and the manifests');
  assert.equal(p.ROOT, root);
  assert.deepEqual([p.DATA, p.MEDIA, p.OUT, p.CACHE, p.LINK], ['data', 'data/media', 'data/out', 'data/cache', 'data/link'].map((d) => path.join(root, d)));
  for (const name of ['2026', 'default']) {
    const was = before.repertoires[name]!;
    const now = p.repertoires[name]!;
    assert.equal(now.manifest, was.manifest, `${name}: its manifest`);
    assert.equal(now.songsJson, was.songsJson, `${name}: its songs list`);
    for (const key of ['audioDir', 'coversDir', 'cardsJson', 'spotifyFeatures', 'dataDir', 'cacheDir', 'overridesDir']) {
      assert.equal(now[key], moved(root, was[key] as string), `${name}: ${key}`);
    }
    for (const url of URLS) {
      const file = p.routes[name]![url]!;
      assert.equal(file, moved(root, before.routes[name]![url]!), `${name}: ${url}`);
      assert.ok(inside(root, file), `${name}: ${url} → ${file}`);
    }
  }
});

test("the music's covers (F23) are served from beside their audio; a name that isn't a track's answers nothing", async () => {
  const routes = probe({}).routes['2026']!;
  assert.equal(routes['/intervalcovers/pausa/a-track.jpg'], path.join(REPO, 'data/cache/interval/pausa/a-track.jpg'));
  assert.equal(routes['/holdcovers/loop.jpg'], path.join(REPO, 'data/cache/hold/loop.jpg'));
  const { mediaRoutes } = await import('../relay/media-routes.ts');
  const { loadRepertoire } = await import('../relay/repertoire.ts');
  const route = mediaRoutes(loadRepertoire('2026'));
  for (const url of ['/intervalcovers/pausa/../x.jpg', '/intervalcovers/a-track.jpg', '/intervalcovers/pausa/a-track.png', '/holdcovers/../x.jpg', '/holdcovers/.x.jpg']) {
    assert.equal(route(url), null, url);
  }
});

test('QUINA_OUT_DIR and QUINA_LINK_DIR still move their folders under any data root', () => {
  const [root, out, link] = [scratch(), scratch(), scratch()];
  const p = probe({ QUINA_ROOT: root, QUINA_OUT_DIR: out, QUINA_LINK_DIR: link });
  assert.deepEqual([p.OUT, p.LINK, p.CACHE], [out, link, path.join(root, 'data/cache')]);
  assert.equal(p.routes['2026']!['/data/hold/index.json'], path.join(out, 'hold/index.json'));
  assert.equal(p.routes['2026']!['/cloud/status.json'], path.join(link, 'status.json'));
});

test("a manifest's absolute paths stay; its relative ones resolve under the data root, its songs list under the repo", () => {
  const [root, dir] = [scratch(), scratch()];
  const manifest = path.join(dir, 'next.json');
  fs.writeFileSync(manifest, JSON.stringify({ name: 'next', songsJson: 'data/repertoires/2026/songs.json', audioDir: '/Volumes/Music/next', cacheDir: 'elsewhere/cache' }));
  const r = probe({ QUINA_ROOT: root }, [manifest]).repertoires[manifest]!;
  assert.equal(r.manifest, manifest);
  assert.equal(r.songsJson, path.join(REPO, 'data/repertoires/2026/songs.json'));
  assert.equal(r.audioDir, '/Volumes/Music/next');
  assert.equal(r.cacheDir, path.join(root, 'elsewhere/cache'));
  assert.equal(r.coversDir, path.join(root, 'elsewhere/cache/covers'));
  assert.equal(r.dataDir, path.join(root, 'data/out/repertoires/next'));
  assert.equal(r.overridesDir, path.join(root, 'data/repertoires/next/overrides'));
});
