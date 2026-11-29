// The setup steps' detection (D362), each against a scratch folder: the packages from npm's own record, `.env.link`,
// the media against the manifest by size, the Game plan, the Wii remote among the paired Bluetooth devices.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { detectSetup, importEnvLink, mediaFacts, missingPackages, nodeOk, planFacts, readEnvLink, remotePaired, type SetupPlaces } from './steps.ts';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-steps-'));
const write = (file: string, content: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const ENV = 'QUINA_CLOUD_URL=wss://quina.barrakudesbegur.org/ws/show\nCF_ACCESS_CLIENT_ID=abc.access\nCF_ACCESS_CLIENT_SECRET=s3cret\n';

test('Node 23.6 or newer', () => {
  assert.ok(nodeOk('v26.13.0'));
  assert.ok(nodeOk('23.6.0'));
  assert.ok(!nodeOk('v23.5.1'));
  assert.ok(!nodeOk('v20.0.0'));
});

test('the packages: every locked one installed at its version (optional ones and the workspaces left out)', () => {
  const repo = scratch();
  write(path.join(repo, 'package-lock.json'), { packages: {
    '': {}, 'apps/mac': { version: '0.1.0' }, 'node_modules/@quina/mac': { link: true },
    'node_modules/ws': { version: '8.22.2' }, 'node_modules/@esbuild/linux-x64': { version: '0.25.0', optional: true },
    'apps/show/node_modules/vite': { version: '7.1.0' },
  } });
  assert.equal(missingPackages(repo), 2, 'no node_modules yet');
  write(path.join(repo, 'node_modules', '.package-lock.json'), { packages: { 'node_modules/ws': { version: '8.22.2' }, 'apps/show/node_modules/vite': { version: '7.0.0' } } });
  assert.equal(missingPackages(repo), 1, 'vite at another version');
  write(path.join(repo, 'node_modules', '.package-lock.json'), { packages: { 'node_modules/ws': { version: '8.22.2' }, 'apps/show/node_modules/vite': { version: '7.1.0' } } });
  assert.equal(missingPackages(repo), 0);
});

test('.env.link: all three keys, or it is incomplete; imported private, never a bad one', () => {
  const dir = scratch();
  assert.deepEqual(readEnvLink(path.join(dir, 'none')), { ok: false, problem: 'missing' });
  write(path.join(dir, 'half'), 'QUINA_CLOUD_URL=wss://x/ws/show\n');
  assert.deepEqual(readEnvLink(path.join(dir, 'half')), { ok: false, problem: 'incomplete' });
  write(path.join(dir, 'good'), ENV);
  const good = readEnvLink(path.join(dir, 'good'));
  assert.ok(good.ok && good.cloudUrl === 'wss://quina.barrakudesbegur.org/ws/show');
  const repo = scratch();
  fs.mkdirSync(path.join(repo, 'apps', 'cloud'), { recursive: true });
  assert.equal(importEnvLink(path.join(dir, 'half'), repo), 'bad');
  assert.ok(!fs.existsSync(path.join(repo, 'apps', 'cloud', '.env.link')));
  assert.deepEqual(fs.readdirSync(path.join(repo, 'apps', 'cloud')), [], 'no temp file left');
  assert.equal(importEnvLink(path.join(dir, 'nope'), repo), 'unreadable');
  assert.equal(importEnvLink(path.join(dir, 'good'), repo), 'ok');
  assert.equal(fs.statSync(path.join(repo, 'apps', 'cloud', '.env.link')).mode & 0o777, 0o600);
});

test('the media against the manifest, by size; excluded files never count', () => {
  const dir = scratch();
  const cache = path.join(dir, 'cache');
  const roots = [{ root: 'cache', dir: cache, exclude: (rel: string) => rel === 'relay-token' }];
  const p = { linkDir: dir, repertoire: '2026', roots };
  assert.deepEqual(mediaFacts(p), { done: false, files: 0, missing: 0, bytes: 0, missingBytes: 0, hasReference: false });
  write(path.join(dir, 'media-manifest-2026.json'), { files: { 'cache/1/mix.flac': { size: 5, sha256: 'x' }, 'cache/2/mix.flac': { size: 3, sha256: 'y' }, 'cache/relay-token': { size: 9, sha256: 'z' }, 'covers/1.jpg': { size: 2, sha256: 'w' } } });
  write(path.join(cache, '1', 'mix.flac'), '12345');
  write(path.join(cache, '2', 'mix.flac'), '12');
  const some = mediaFacts(p);
  assert.deepEqual([some.done, some.files, some.missing, some.missingBytes], [false, 4, 2, 5], 'a short file and a root this laptop lacks');
  write(path.join(cache, '2', 'mix.flac'), '123');
  assert.equal(mediaFacts({ ...p, roots: [...roots, { root: 'covers', dir: path.join(dir, 'covers') }] }).missing, 1);
  write(path.join(dir, 'covers', '1.jpg'), 'ab');
  assert.equal(mediaFacts({ ...p, roots: [...roots, { root: 'covers', dir: path.join(dir, 'covers') }] }).done, true);
});

test('the Game plan: the newest of the cloud\'s copy and the laptop\'s own', () => {
  const dir = scratch();
  assert.deepEqual(planFacts(dir), { done: false, title: null, rounds: null, edition: null });
  write(path.join(dir, 'cloud-plan.json'), { savedAtMs: 2, plan: { title: 'Quina Musical 2026', edition: '26', rounds: [1, 2, 3, 4, 5, 6] } });
  write(path.join(dir, 'local-plan.json'), { savedAtMs: 1, plan: { title: 'Older', rounds: [1] } });
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 6, edition: '26' });
});

test('the Wii remote: paired when the Mac lists one, connected or not', () => {
  assert.equal(remotePaired(null), false);
  const bt = (k: string, name: string) => ({ SPBluetoothDataType: [{ [k]: [{ [name]: { device_address: '00:00' } }] }] });
  assert.equal(remotePaired(bt('device_not_connected', 'Galaxy Buds2 (9722)')), false);
  assert.equal(remotePaired(bt('device_not_connected', 'Nintendo RVL-CNT-01')), true);
  assert.equal(remotePaired(bt('device_connected', 'Nintendo RVL-CNT-01-TR')), true);
});

test('detectSetup: every step, in a scratch repo', async () => {
  const repo = scratch();
  write(path.join(repo, 'package-lock.json'), { packages: { 'node_modules/ws': { version: '1' } } });
  write(path.join(repo, 'node_modules', '.package-lock.json'), { packages: { 'node_modules/ws': { version: '1' } } });
  write(path.join(repo, 'apps', 'cloud', '.env.link'), ENV);
  const link = path.join(repo, 'link');
  write(path.join(link, 'cloud-plan.json'), { savedAtMs: 1, plan: { title: 'Q', rounds: [1, 2] } });
  write(path.join(link, 'media-manifest-2026.json'), { files: { 'cache/1/mix.flac': { size: 1 } } });
  write(path.join(repo, 'cache', '1', 'mix.flac'), 'x');
  const apps = path.join(repo, 'Applications');
  fs.mkdirSync(path.join(apps, 'MacWiiPair.app'), { recursive: true });
  const places: SetupPlaces = {
    repo, root: repo, linkDir: link, repertoire: '2026', roots: [{ root: 'cache', dir: path.join(repo, 'cache') }],
    analysisIndex: path.join(repo, 'index.json'), cacheDir: path.join(repo, 'cache'), applications: apps,
    nodeVersion: 'v26.13.0', execPath: '/Users/x/Applications/Quina Musical.app/Contents/Resources/node/bin/node',
    bluetooth: async () => null, playable: () => [1, 2], distProblem: () => null,
  };
  write(places.analysisIndex, {});
  const s = await detectSetup(places);
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.done])), {
    engine: true, disk: s.disk.freeBytes >= 10e9, packages: true, pages: true, macWiiPair: true, envLink: true, media: true, plan: true, remotePairing: false,
  });
  assert.equal(s.engine.bundled, true);
  assert.equal(s.envLink.cloudHost, 'quina.barrakudesbegur.org');
  assert.equal(s.media.songsWithoutAudio, 1, 'song 2 has no mix.flac');
  const stale = await detectSetup({ ...places, distProblem: () => 'dist/ was built from other sources' });
  assert.deepEqual([stale.pages.done, stale.pages.problem], [false, 'dist/ was built from other sources']);
});

test("detectSetup: the disk step measures the data root's volume (QUINA_ROOT), where the media goes, not the code's", async () => {
  const root = scratch();
  const free = fs.statfsSync(root);
  const s = await detectSetup({
    repo: path.join(root, 'no-such-repo'), root, linkDir: path.join(root, 'data', 'link'), repertoire: '2026', roots: [],
    analysisIndex: path.join(root, 'none.json'), cacheDir: path.join(root, 'cache'), applications: path.join(root, 'Applications'),
    nodeVersion: 'v26.13.0', execPath: '/usr/local/bin/node', bluetooth: async () => null, playable: () => [], distProblem: () => null,
  });
  assert.ok(s.disk.freeBytes > 0 && Math.abs(s.disk.freeBytes - free.bavail * free.bsize) < 1e9, `${s.disk.freeBytes} free`);
});
