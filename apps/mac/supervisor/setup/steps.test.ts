// The setup steps' detection (D362), each against a scratch folder: the media against the manifest by size, the Game
// plan, the Wii remote among the paired Bluetooth devices. The app carries its Node, packages and pages (D381): never
// steps. The cloud key's step is the supervisor's to know (cloud-key.test.ts).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { APP_SETUP_STEPS } from '@quina/protocol';
import type { SetupFacts } from '../world.ts';
import { detectSetup, mediaFacts, needFree, planFacts, remotePaired, repertoireOf, type SetupPlaces } from './steps.ts';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-steps-'));
const write = (file: string, content: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const LINKED: SetupFacts['cloudKey'] = { step: 'cloudKey', done: true, source: 'key', cloudHost: 'quina.barrakudesbegur.org', by: 'a@b.org', problem: null };

test('«Prepara» has no engine, packages or pages steps: the app carries them (D381)', () => {
  assert.deepEqual([...APP_SETUP_STEPS], ['disk', 'macWiiPair', 'cloudKey', 'media', 'plan', 'remotePairing']);
});

test('the media against the manifest, by size; excluded files never count', () => {
  const dir = scratch();
  const cache = path.join(dir, 'cache');
  const roots = [{ root: 'cache', dir: cache, exclude: (rel: string) => rel === 'relay-token' }];
  const p = { linkDir: dir, repertoire: '2026', repertoireProblem: null, roots };
  assert.deepEqual(mediaFacts(p), { repertoire: '2026', problem: null, done: false, files: 0, missing: 0, bytes: 0, missingBytes: 0, hasReference: false });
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

const NO_IMAGES = { images: 0, imagesMissing: 0, jxlMissing: 0 };

test('the Game plan: the newest of the cloud\'s copy and the laptop\'s own', () => {
  const dir = scratch();
  assert.deepEqual(planFacts(dir), { done: false, title: null, rounds: null, edition: null, repertoire: null, ...NO_IMAGES });
  write(path.join(dir, 'cloud-plan.json'), { savedAtMs: 2, plan: { title: 'Quina Musical 2026', edition: '26', repertoire: '2026', rounds: [1, 2, 3, 4, 5, 6] } });
  write(path.join(dir, 'local-plan.json'), { savedAtMs: 1, plan: { title: 'Older', rounds: [1] } });
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 6, edition: '26', repertoire: '2026', ...NO_IMAGES });
});

test("the Game plan's images in the link's copy, as the preflight reads them; a missing one never undoes the step", () => {
  const dir = scratch();
  const a = 'a'.repeat(32);
  const b = 'b'.repeat(32);
  // A valid plan (the relay serves only those): a sponsor's sticker and a prize's picture.
  const plan = {
    v: 3, edition: '26', title: 'Quina Musical 2026', prizeReveal: 'perRound',
    rounds: [{ number: 1, kind: 'normal', cardType: 'normal', line: [], bingo: [{ title: 'Pernil', detail: null, sponsorId: 'forn', image: `/media/${b}.jpg`, headline: true }] }],
    sponsors: [{ id: 'forn', name: 'Forn', logo: `/media/${a}.png` }],
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 10 },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  };
  write(path.join(dir, 'cloud-plan.json'), { savedAtMs: 2, plan });
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 1, edition: '26', repertoire: null, images: 2, imagesMissing: 2, jxlMissing: 2 });
  write(path.join(dir, 'media', `${a}.png`), 'png');
  write(path.join(dir, 'media', `${b}.jpg`), 'jpg');
  write(path.join(dir, 'media', `${a}.jxl`), 'jxl');
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 1, edition: '26', repertoire: null, images: 2, imagesMissing: 0, jxlMissing: 1 });
  write(path.join(dir, 'media', `${b}.no-jxl`), '');
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 1, edition: '26', repertoire: null, images: 2, imagesMissing: 0, jxlMissing: 0 });
  // The laptop's own newer plan is the one served: its images count.
  write(path.join(dir, 'local-plan.json'), { savedAtMs: 3, plan: { ...plan, sponsors: [{ id: 'forn', name: 'Forn', logo: `/media/${'c'.repeat(32)}.png` }] } });
  assert.deepEqual(planFacts(dir), { done: true, title: 'Quina Musical 2026', rounds: 1, edition: '26', repertoire: null, images: 2, imagesMissing: 1, jxlMissing: 1 });
});

test("the night's repertoire is the downloaded plan's (D633): none before the plan, none named, or one this app lacks", () => {
  const dir = scratch();
  assert.deepEqual(repertoireOf(dir, ['2026']), { repertoire: null, problem: 'noPlan' });
  write(path.join(dir, 'cloud-plan.json'), { savedAtMs: 1, plan: { title: 'Q', rounds: [1] } });
  assert.deepEqual(repertoireOf(dir, ['2026']), { repertoire: null, problem: 'noRepertoire' });
  write(path.join(dir, 'cloud-plan.json'), { savedAtMs: 1, plan: { title: 'Q', rounds: [1], repertoire: '2027' } });
  assert.deepEqual(repertoireOf(dir, ['2026']), { repertoire: '2027', problem: 'unknownRepertoire' });
  write(path.join(dir, 'local-plan.json'), { savedAtMs: 2, plan: { title: 'Q', rounds: [1], repertoire: '2026' } });
  assert.deepEqual(repertoireOf(dir, ['2026']), { repertoire: '2026', problem: null }, 'the newest plan names it');
  const none = mediaFacts({ linkDir: dir, repertoire: null, repertoireProblem: 'noRepertoire', roots: [] });
  assert.deepEqual([none.done, none.problem], [false, 'noRepertoire'], 'no media to check: never done');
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
  const link = path.join(repo, 'link');
  write(path.join(link, 'cloud-plan.json'), { savedAtMs: 1, plan: { title: 'Q', rounds: [1, 2] } });
  write(path.join(link, 'media-manifest-2026.json'), { files: { 'cache/1/mix.flac': { size: 1 } } });
  write(path.join(repo, 'cache', '1', 'mix.flac'), 'x');
  const apps = path.join(repo, 'Applications');
  fs.mkdirSync(path.join(apps, 'MacWiiPair.app'), { recursive: true });
  const places: SetupPlaces = {
    root: repo, cloudKey: LINKED, linkDir: link, repertoire: '2026', repertoireProblem: null, roots: [{ root: 'cache', dir: path.join(repo, 'cache') }],
    analysisIndex: path.join(repo, 'index.json'), cacheDir: path.join(repo, 'cache'), applications: apps,
    bluetooth: async () => null, playable: () => [1, 2],
  };
  write(places.analysisIndex, {});
  const s = await detectSetup(places);
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.done])), {
    disk: s.disk.freeBytes >= 1e9, macWiiPair: true, cloudKey: true, media: true, plan: true, remotePairing: false,
  });
  assert.equal(s.disk.needBytes, 1e9, 'every song is here');
  assert.deepEqual(s.cloudKey, LINKED, 'as the supervisor knows it');
  assert.equal(s.media.songsWithoutAudio, 1, 'song 2 has no mix.flac');
});

test('the disk: 10 GB while the songs are still to come; once they are here, 1 GB, or a Mac that filled up could not start its show', () => {
  const need = (done: boolean) => needFree({ done });
  assert.deepEqual([need(false), need(true)], [10e9, 1e9]);
});

test("detectSetup: the disk step measures the data root's volume (QUINA_ROOT), where the media goes, not the code's", async () => {
  const root = scratch();
  const free = fs.statfsSync(root);
  const s = await detectSetup({
    root, cloudKey: LINKED, linkDir: path.join(root, 'data', 'link'), repertoire: '2026', repertoireProblem: null, roots: [],
    analysisIndex: path.join(root, 'none.json'), cacheDir: path.join(root, 'cache'), applications: path.join(root, 'Applications'),
    bluetooth: async () => null, playable: () => [],
  });
  assert.ok(s.disk.freeBytes > 0 && Math.abs(s.disk.freeBytes - free.bavail * free.bsize) < 1e9, `${s.disk.freeBytes} free`);
  assert.equal(s.disk.needBytes, 10e9, 'the songs are still to come');
});
