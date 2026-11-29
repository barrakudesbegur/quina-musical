// The app's own copy of the checkout (slice.ts, D381): what this checkout's slice holds and what it never may, the
// packages from package-lock.json, the natives pruned to darwin-arm64, and the copy itself in a scratch repo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { sourceHashes } from '../../show/relay/build-stamp.ts';
import { SLICE_ENTRIES, keepInPackage, lockLocation, packageName, productionModules, sliceList, sliceProblems, writeSlice } from './slice.ts';

const REPO = path.resolve(import.meta.dirname, '../../..');
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-slice-'));
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

test("this checkout's slice: the entries' code, the stamp's sources, the pages, the manifests, the production packages", async () => {
  const list = await sliceList(REPO);
  const files = new Set(list.files);
  for (const f of [
    ...SLICE_ENTRIES,
    'apps/mac/supervisor/supervisor.ts', 'apps/mac/supervisor/setup/steps.ts', 'apps/show/relay/server.ts', 'apps/show/relay/media-routes.ts',
    'apps/cloud/laptop/preflight/gather.ts', 'apps/cloud/laptop/link.ts', 'packages/protocol/index.ts', 'packages/protocol/app.ts',
    'data/projectors.json', 'data/repertoires/2026.json', 'data/repertoires/2026/songs.json', 'data/repertoires/default.json', 'data/repertoires/default/songs.json',
    'apps/mac/fixtures/s01a-not-set-up.json', 'apps/mac/fixtures/index.json',
    // Node reads "type": "module" from these.
    'package.json', 'apps/mac/package.json', 'apps/show/package.json', 'apps/cloud/package.json', 'packages/protocol/package.json',
  ]) assert.ok(files.has(f), `${f} is in the slice`);
  // The build stamp's every source, so the relay serves the pages as fresh (relay/build-stamp.ts distProblem).
  const missing = Object.keys(sourceHashes(REPO)).filter((f) => !files.has(f));
  assert.deepEqual(missing, [], "every source the pages' stamp hashes");
  assert.deepEqual(list.dirs, ['apps/show/dist']);

  const modules = list.modules.map((m) => m.dir);
  for (const m of ['node_modules/ws', 'node_modules/node-hid', 'node_modules/pkg-prebuilds', 'node_modules/node-addon-api', 'node_modules/node-web-audio-api',
    'node_modules/caller', 'node_modules/webidl-conversions', 'node_modules/@echogarden/rubberband-wasm']) assert.ok(modules.includes(m), `${m} is in`);
  for (const m of modules) assert.doesNotMatch(m, /(^|\/)node_modules\/(vite|esbuild|@esbuild\/.*|typescript|svelte|wrangler|npm|@types\/.*)$/, `${m}: a build or dev tool`);
  assert.deepEqual(list.links, [{ path: 'node_modules/@quina/protocol', target: '../../packages/protocol' }], '@quina/* as relative links into the slice');

  // What never is: npm, tools/prep, secrets, the data root's folders, the overrides, docs, tests.
  assert.deepEqual(sliceProblems([...list.files, ...list.dirs, ...modules]), []);
  for (const f of list.files) {
    assert.doesNotMatch(f, /^(tools|docs|legacy)\/|^data\/(media|out|cache|link)\/|\/overrides\/|\.env\.link$|\.dev\.vars$|(^|\/)tests?\/|\.test\.ts$/, f);
  }
  assert.ok(!list.files.some((f) => f.startsWith('apps/cards/')), 'not the cards generator');
});

test('sliceProblems: every kind that must never be in the app', () => {
  assert.deepEqual(sliceProblems(['apps/cloud/laptop/main.ts', 'apps/show/engine/src/test.ts', 'apps/show/engine/test.html', 'node_modules/ws']), []);
  const bad = ['apps/cloud/.env.link', 'apps/cloud/.dev.vars', 'tools/prep/prepare.py', 'data/media/fx/boom.mp3', 'data/out/hold/index.json', 'data/cache/1/mix.flac',
    'data/link/cloud-plan.json', 'data/repertoires/2026/overrides/1.json', 'docs/GLOSSARY.md', 'apps/show/tests/data-root.test.ts', 'apps/mac/supervisor/view.test.ts',
    'node_modules/npm', 'legacy/2025/server/index.js'];
  assert.deepEqual(sliceProblems(bad).map((p) => p.split(':')[0]), bad);
});

test('the packages by name, and where Node finds each from a folder (the nearest node_modules going up)', () => {
  assert.equal(packageName('ws'), 'ws');
  assert.equal(packageName('@echogarden/rubberband-wasm/rubberband.wasm'), '@echogarden/rubberband-wasm');
  const lock = { 'node_modules/a': {}, 'apps/show/node_modules/a': {}, 'node_modules/b/node_modules/c': {}, 'node_modules/c': {} };
  assert.equal(lockLocation(lock, 'apps/show/engine/src', 'a'), 'apps/show/node_modules/a');
  assert.equal(lockLocation(lock, 'apps/mac/supervisor', 'a'), 'node_modules/a');
  assert.equal(lockLocation(lock, 'node_modules/b', 'c'), 'node_modules/b/node_modules/c');
  assert.equal(lockLocation(lock, 'node_modules/a', 'c'), 'node_modules/c');
  assert.equal(lockLocation(lock, '', 'z'), null);
});

test("productionModules: dependencies, this Mac's optional ones, required peers; never another platform's", () => {
  const lock = {
    'node_modules/hid': { dependencies: { loader: '^1' }, optionalDependencies: { 'hid-linux-x64': '1', 'hid-darwin-arm64': '1' } },
    'node_modules/loader': {},
    'node_modules/hid-linux-x64': { optional: true, os: ['linux'], cpu: ['x64'] },
    'node_modules/hid-darwin-arm64': { optional: true, os: ['darwin'], cpu: ['arm64'] },
    'node_modules/ws': { peerDependencies: { bufferutil: '^4', needed: '1' }, peerDependenciesMeta: { bufferutil: { optional: true } } },
    'node_modules/needed': {},
    'node_modules/bufferutil': {},
    'apps/show/node_modules/audio': { dependencies: { caller: '1' } },
    'node_modules/caller': {},
  };
  assert.deepEqual(productionModules(lock, [{ name: 'hid', from: 'apps/mac/supervisor/wii' }, { name: 'ws', from: 'apps/cloud/laptop' }, { name: 'audio', from: 'apps/show/engine/src' }]), [
    'apps/show/node_modules/audio', 'node_modules/caller', 'node_modules/hid', 'node_modules/hid-darwin-arm64', 'node_modules/loader', 'node_modules/needed', 'node_modules/ws',
  ]);
  assert.throws(() => productionModules(lock, [{ name: 'gone', from: 'apps/mac' }]), /not in package-lock\.json: run npm ci/);
});

test("keepInPackage: darwin-arm64's natives stay, every other platform's go, and so do docs and types", () => {
  for (const keep of ['index.js', 'lib/linux.js', 'node-web-audio-api.darwin-arm64.node', 'prebuilds/HID-darwin-arm64/node-napi-v4.node', 'LICENSE', 'rubberband.wasm', 'build/Release/x.node'])
    assert.ok(keepInPackage(keep), keep);
  for (const drop of ['node-web-audio-api.darwin-x64.node', 'node-web-audio-api.linux-x64-gnu.node', 'node-web-audio-api.win32-arm64-msvc.node',
    'prebuilds/HID-win32-ia32/x.node', 'prebuilds/HID_hidraw-linux-arm64/x.node', 'prebuilds/HID-linux-x64-musl/x.node', 'README.md', 'index.d.ts', 'lib/x.js.map'])
    assert.ok(!keepInPackage(drop), drop);
});

test('writeSlice: the files, the pages, the pruned packages and the links, in the repo\'s layout; a link inside a package never followed; never a forbidden path', () => {
  const repo = scratch();
  write(path.join(repo, 'package.json'), '{"type":"module"}');
  write(path.join(repo, 'apps/x/main.ts'), 'export {};');
  write(path.join(repo, 'apps/show/dist/index.html'), '<!doctype html>');
  write(path.join(repo, 'apps/show/dist/assets/a.js'), '1');
  write(path.join(repo, 'packages/p/index.ts'), 'export {};');
  write(path.join(repo, 'node_modules/hid/index.js'), 'module.exports = 1;');
  write(path.join(repo, 'node_modules/hid/README.md'), '#');
  write(path.join(repo, 'node_modules/hid/prebuilds/HID-darwin-arm64/hid.node'), 'mac');
  write(path.join(repo, 'node_modules/hid/prebuilds/HID-linux-x64/hid.node'), 'linux');
  write(path.join(repo, 'node_modules/hid/node_modules/inner/index.js'), 'nested');
  fs.symlinkSync(path.join(repo, 'node_modules/hid'), path.join(repo, 'node_modules/hid/hid'));
  const dest = path.join(scratch(), 'app');
  const list = { files: ['package.json', 'apps/x/main.ts', 'packages/p/index.ts'], dirs: ['apps/show/dist'], modules: [{ dir: 'node_modules/hid' }],
    links: [{ path: 'node_modules/@quina/p', target: '../../packages/p' }] };
  writeSlice(repo, dest, list);
  const all = fs.readdirSync(dest, { recursive: true }).map(String).sort();
  assert.deepEqual(all.filter((f) => fs.statSync(path.join(dest, f)).isFile()), [
    'apps/show/dist/assets/a.js', 'apps/show/dist/index.html', 'apps/x/main.ts', 'node_modules/@quina/p/index.ts', 'node_modules/hid/index.js',
    'node_modules/hid/prebuilds/HID-darwin-arm64/hid.node', 'package.json', 'packages/p/index.ts',
  ]);
  assert.equal(fs.readlinkSync(path.join(dest, 'node_modules/@quina/p')), '../../packages/p');
  assert.throws(() => writeSlice(repo, dest, { ...list, files: [...list.files, 'apps/cloud/.env.link'] }), /never may:\n {2}apps\/cloud\/\.env\.link/);
  assert.throws(() => writeSlice(repo, dest, { ...list, dirs: ['apps/show/none'] }), /missing: build the pages first/);
});
