// How build.ts signs the app (sign.ts, D379): the natives found by their bytes, the order inside-out, the hardened
// runtime and the timestamp, and Node's entitlements kept to what it needs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { APP_ENTITLEMENTS, NODE_ENTITLEMENTS, entitlementsPlist, isMachO, machOFiles, signSteps } from './sign.ts';

const MAC = path.resolve(import.meta.dirname, '..');
const write = (file: string, bytes: Buffer | string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
};
const magic = (n: number) => {
  const b = Buffer.alloc(64);
  b.writeUInt32BE(n, 0);
  return b;
};

test('the Mach-O files in the app’s code: by their first bytes, deepest first, links not followed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-sign-'));
  try {
    write(path.join(dir, 'node_modules/node-hid/prebuilds/HID-darwin-arm64/node-napi-v4.node'), magic(0xcffaedfe));
    write(path.join(dir, 'node_modules/node-web-audio-api/node-web-audio-api.darwin-arm64.node'), magic(0xcffaedfe));
    write(path.join(dir, 'node_modules/x/lib/universal.dylib'), magic(0xcafebabe));
    write(path.join(dir, 'node_modules/x/bin/tool'), magic(0xfeedfacf));
    write(path.join(dir, 'node_modules/x/fake.node'), 'module.exports = 1;\n');
    write(path.join(dir, 'node_modules/x/tiny'), 'ab');
    write(path.join(dir, 'node_modules/x/rubberband.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
    fs.symlinkSync(path.join(dir, 'node_modules/x/bin/tool'), path.join(dir, 'node_modules/x/link-to-tool'));
    assert.equal(isMachO(path.join(dir, 'node_modules/x/fake.node')), false);
    assert.deepEqual(machOFiles(dir).map((f) => path.relative(dir, f)), [
      'node_modules/node-hid/prebuilds/HID-darwin-arm64/node-napi-v4.node',
      'node_modules/x/bin/tool',
      'node_modules/x/lib/universal.dylib',
      'node_modules/node-web-audio-api/node-web-audio-api.darwin-arm64.node',
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('inside-out: each native, Sparkle’s helpers then its framework, node with its entitlements and identifier, then the app; hardened runtime and a secure timestamp', () => {
  const app = '/w/Quina Musical.app';
  const natives = [`${app}/Contents/Resources/app/node_modules/a/a.node`, `${app}/Contents/Resources/app/node_modules/b.node`];
  const steps = signSteps({ app, bundleId: 'org.barrakudesbegur.quina-musical', identity: 'ABCDEF', natives, nodeEntitlements: '/s/node.entitlements', appEntitlements: '/s/app.entitlements' });
  const fw = `${app}/Contents/Frameworks/Sparkle.framework`;
  assert.deepEqual(steps.map((s) => s.target), [...natives, `${fw}/Versions/B/Autoupdate`, `${fw}/Versions/B/Updater.app`, fw, `${app}/Contents/MacOS/node`, app]);
  const base = ['--force', '--sign', 'ABCDEF', '--options', 'runtime', '--timestamp'];
  assert.deepEqual(steps[0]?.args, [...base, natives[0]]);
  assert.deepEqual(steps[2]?.args, [...base, `${fw}/Versions/B/Autoupdate`], 'Sparkle’s pieces keep their own identifiers');
  assert.deepEqual(steps[4]?.args, [...base, fw]);
  assert.deepEqual(steps[5]?.args, [...base, '--identifier', 'org.barrakudesbegur.quina-musical.node', '--entitlements', '/s/node.entitlements', `${app}/Contents/MacOS/node`]);
  assert.deepEqual(steps[6]?.args, [...base, '--entitlements', '/s/app.entitlements', app], 'the app loads Sparkle.framework: library validation off');
  assert.deepEqual(APP_ENTITLEMENTS, ['com.apple.security.cs.disable-library-validation']);
  // A hotfix: the same identity, and nothing asked of Apple.
  const hotfix = signSteps({ app, bundleId: 'b', identity: 'ABCDEF', natives, nodeEntitlements: '/s/e', appEntitlements: '/s/a', timestamp: false });
  for (const s of hotfix) assert.deepEqual(s.args.slice(0, 6), ['--force', '--sign', 'ABCDEF', '--options', 'runtime', '--timestamp=none']);
  // Ad hoc: Apple's timestamp service signs only real identities.
  const adHoc = signSteps({ app, bundleId: 'b', identity: '-', natives: [], nodeEntitlements: '/s/e', appEntitlements: '/s/a' });
  for (const s of adHoc) assert.deepEqual(s.args.slice(0, 6), ['--force', '--sign', '-', '--options', 'runtime', '--timestamp=none']);
});

test('node’s entitlements: JIT, and loading the natives an ad hoc build signs (no more)', () => {
  assert.deepEqual(NODE_ENTITLEMENTS, ['com.apple.security.cs.allow-jit', 'com.apple.security.cs.disable-library-validation']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-ent-'));
  try {
    const file = path.join(dir, 'node.entitlements');
    fs.writeFileSync(file, entitlementsPlist(NODE_ENTITLEMENTS));
    const json = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' })) as Record<string, unknown>;
    assert.deepEqual(json, { 'com.apple.security.cs.allow-jit': true, 'com.apple.security.cs.disable-library-validation': true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('build.ts signs with sign.ts and checks the bundle', () => {
  const build = fs.readFileSync(path.join(MAC, 'tools/build.ts'), 'utf8');
  assert.match(build, /signSteps\(\{ app, bundleId, identity, natives, nodeEntitlements, appEntitlements, timestamp \}\)/);
  assert.match(build, /machOFiles\(path\.join\(app, 'Contents', 'Resources', 'app'\)\)/);
  assert.match(build, /'codesign', \['--verify', '--deep', '--strict'/);
  assert.doesNotMatch(build, /'--sign', '-', '--timestamp=none', staging/, 'no more ad hoc signing of the bundle alone');
});
