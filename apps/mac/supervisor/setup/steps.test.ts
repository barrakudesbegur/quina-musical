// The setup steps' detection (D362), each against a scratch folder: `.env.link` (the code's, else the data root's),
// the media against the manifest by size, the Game plan, the Wii remote among the paired Bluetooth devices. The app
// carries its Node, packages and pages (D381): never steps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { APP_SETUP_STEPS } from '@quina/protocol';
import { detectSetup, envLinkFile, envLinkVars, importEnvLink, mediaFacts, planFacts, readEnvLink, remotePaired, type SetupPlaces } from './steps.ts';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-steps-'));
const write = (file: string, content: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const ENV = 'QUINA_CLOUD_URL=wss://quina.barrakudesbegur.org/ws/show\nCF_ACCESS_CLIENT_ID=abc.access\nCF_ACCESS_CLIENT_SECRET=s3cret\n';

test('«Prepara» has no engine, packages or pages steps: the app carries them (D381)', () => {
  assert.deepEqual([...APP_SETUP_STEPS], ['disk', 'macWiiPair', 'envLink', 'media', 'plan', 'remotePairing']);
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
  assert.equal(importEnvLink(path.join(dir, 'half'), repo, repo), 'bad');
  assert.ok(!fs.existsSync(path.join(repo, 'apps', 'cloud', '.env.link')));
  assert.deepEqual(fs.readdirSync(path.join(repo, 'apps', 'cloud')), [], 'no temp file left');
  assert.equal(importEnvLink(path.join(dir, 'nope'), repo, repo), 'unreadable');
  assert.equal(importEnvLink(path.join(dir, 'good'), repo, repo), 'ok');
  assert.equal(fs.statSync(path.join(repo, 'apps', 'cloud', '.env.link')).mode & 0o777, 0o600);
  assert.deepEqual(envLinkVars(path.join(dir, 'good')), { QUINA_CLOUD_URL: 'wss://quina.barrakudesbegur.org/ws/show', CF_ACCESS_CLIENT_ID: 'abc.access', CF_ACCESS_CLIENT_SECRET: 's3cret' });
  assert.deepEqual(envLinkVars(path.join(dir, 'half')), {});
});

test('.env.link: the code\'s apps/cloud/.env.link as before, else the data root\'s; the app\'s import goes to its data root', () => {
  const dir = scratch();
  write(path.join(dir, 'good'), ENV);
  // A checkout without QUINA_ROOT: the code's, as the CLIs read it.
  const checkout = scratch();
  assert.equal(envLinkFile(checkout, checkout), path.join(checkout, 'apps', 'cloud', '.env.link'));
  // The app: its code (Contents/Resources/app) never has one, so the data root's; the import writes there, never into the app.
  const app = scratch();
  const root = scratch();
  assert.equal(envLinkFile(app, root), path.join(root, '.env.link'));
  assert.equal(importEnvLink(path.join(dir, 'good'), app, root), 'ok');
  assert.equal(fs.statSync(path.join(root, '.env.link')).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(path.join(app, 'apps')), 'nothing written into the code');
  // A checkout run with QUINA_ROOT: the checkout's own file still wins.
  write(path.join(checkout, 'apps', 'cloud', '.env.link'), ENV);
  assert.equal(envLinkFile(checkout, root), path.join(checkout, 'apps', 'cloud', '.env.link'));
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
    bluetooth: async () => null, playable: () => [1, 2],
  };
  write(places.analysisIndex, {});
  const s = await detectSetup(places);
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.done])), {
    disk: s.disk.freeBytes >= 10e9, macWiiPair: true, envLink: true, media: true, plan: true, remotePairing: false,
  });
  assert.equal(s.envLink.cloudHost, 'quina.barrakudesbegur.org');
  assert.equal(s.media.songsWithoutAudio, 1, 'song 2 has no mix.flac');
});

test("detectSetup in the app: `.env.link` from the data root (its code has none)", async () => {
  const app = scratch();
  const root = scratch();
  const places: SetupPlaces = {
    repo: app, root, linkDir: path.join(root, 'data', 'link'), repertoire: '2026', roots: [],
    analysisIndex: path.join(root, 'none.json'), cacheDir: path.join(root, 'cache'), applications: path.join(root, 'Applications'),
    bluetooth: async () => null, playable: () => [],
  };
  assert.deepEqual((await detectSetup(places)).envLink, { step: 'envLink', done: false, cloudHost: null, problem: 'missing' });
  write(path.join(root, '.env.link'), ENV);
  assert.equal((await detectSetup(places)).envLink.cloudHost, 'quina.barrakudesbegur.org');
});

test("detectSetup: the disk step measures the data root's volume (QUINA_ROOT), where the media goes, not the code's", async () => {
  const root = scratch();
  const free = fs.statfsSync(root);
  const s = await detectSetup({
    repo: path.join(root, 'no-such-repo'), root, linkDir: path.join(root, 'data', 'link'), repertoire: '2026', roots: [],
    analysisIndex: path.join(root, 'none.json'), cacheDir: path.join(root, 'cache'), applications: path.join(root, 'Applications'),
    bluetooth: async () => null, playable: () => [],
  });
  assert.ok(s.disk.freeBytes > 0 && Math.abs(s.disk.freeBytes - free.bavail * free.bsize) < 1e9, `${s.disk.freeBytes} free`);
});
