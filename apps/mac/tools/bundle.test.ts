import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  ICON_FILE, SPARKLE_CHECK_INTERVAL_S, SPARKLE_FEED_URL, SPARKLE_KEY_FILE, SPARKLE_VERSION, VARIANTS, destProblem, infoPlist, linkedNodeModules,
  packagesInstall, parseArgs, readNodePin, readSparkleKey, xcodeOnlySwift,
} from './bundle.ts';
import { SPARKLE_FRAMEWORK, SPARKLE_REMOVED } from './sign.ts';

const MAC = path.resolve(import.meta.dirname, '..');
const KEY = 'DxA4m8t9HhqB2fPwE5FxwsiMfMrRDXNbtQVaMRwKBp8=';
/** An Info.plist as plutil reads it. */
const plistJson = (plist: string): Record<string, unknown> => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-plist-'));
  try {
    fs.writeFileSync(path.join(dir, 'Info.plist'), plist);
    return JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path.join(dir, 'Info.plist')], { encoding: 'utf8' })) as Record<string, unknown>;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('the development app goes to ~/Applications; verify runs name their own folder and variant', () => {
  assert.deepEqual(parseArgs([], '/Users/x'), { variant: VARIANTS.dev, dest: '/Users/x/Applications', identity: '-', release: false, timestamp: true });
  const v = parseArgs(['--variant', 'verify', '--dest', '/Users/x/Library/Caches/Quina-verify/app'], '/Users/x');
  assert.equal(v.variant.bundleId, 'org.barrakudesbegur.quina-musical.verify');
  assert.equal(v.variant.home, 'Quina-verify');
  assert.equal(v.dest, '/Users/x/Library/Caches/Quina-verify/app');
  assert.throws(() => parseArgs(['--variant', 'beta'], '/Users/x'), /unknown argument/);
  assert.throws(() => parseArgs(['--open'], '/Users/x'), /unknown argument/);
});

test('only releases get the production name, icon, identity and data directory', () => {
  const local = parseArgs(['--variant', 'app', '--identity', 'ABC'], '/Users/x');
  assert.equal(local.variant, VARIANTS.dev);
  const variants = [local.variant, VARIANTS.verify, VARIANTS.app];
  const plists = variants.map(variant => plistJson(infoPlist({ variant, version: '0.1.0', commit: 'abc12345', sparkleKey: KEY })));
  for (const key of ['CFBundleName', 'CFBundleDisplayName', 'CFBundleIdentifier', 'QuinaHome']) {
    assert.equal(new Set(plists.map(p => p[key])).size, 3, key);
  }
  assert.deepEqual(plists.map(p => p.CFBundleDisplayName), ['Quina Musical Dev', 'Quina Musical Dev Verify', 'Quina Musical']);
  assert.deepEqual(plists.map(p => p.CFBundleIconFile), ['DevIcon.icns', 'DevIcon.icns', 'AppIcon.icns']);
  assert.deepEqual(plists.map(p => p.SUEnableAutomaticChecks), [false, false, true]);
  assert.ok(plists.every(p => p.CFBundleVersion === '0.1.0' && p.CFBundleShortVersionString === '0.1.0'));
});

test('--release (the release workflow, D379): an identity named, the person’s variant only', () => {
  const r = parseArgs(['--release', '--identity', 'Developer ID Application: Example (TEAM123456)', '--dest', '/Users/runner/work/_temp/app'], '/Users/x');
  assert.deepEqual(r, { variant: VARIANTS.app, dest: '/Users/runner/work/_temp/app', identity: 'Developer ID Application: Example (TEAM123456)', release: true, timestamp: true });
  assert.equal(parseArgs(['--release', '--identity', '-'], '/Users/x').identity, '-', 'ad hoc, for trying the release build locally');
  assert.throws(() => parseArgs(['--release'], '/Users/x'), /--release needs --identity/);
  assert.throws(() => parseArgs(['--release', '--identity', '-', '--variant', 'verify'], '/Users/x'), /person’s app only/);
  assert.equal(parseArgs(['--identity', 'ABCDEF0123'], '/Users/x').release, false, 'a developer may sign with their own certificate');
});

test('never under /tmp (macOS refuses notifications there)', () => {
  assert.match(destProblem('/private/tmp/scratch') ?? '', /notifications/);
  assert.match(destProblem('/tmp') ?? '', /notifications/);
  assert.equal(destProblem('/Users/x/Library/Caches/Quina-verify'), null);
  assert.equal(destProblem('/Users/x/tmp'), null);
});

test('Info.plist: local networking, the Local Network reason, Catalan, the variant’s id and home', () => {
  const plist = infoPlist({ variant: VARIANTS.verify, version: '0.1.0', commit: 'abc12345+', sparkleKey: KEY });
  assert.match(plist, /<key>NSAppTransportSecurity<\/key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking<\/key>\n\t\t<true\/>/);
  assert.match(plist, /<key>NSLocalNetworkUsageDescription<\/key>\n\t<string>[^<]+<\/string>/);
  assert.match(plist, /<key>CFBundleDevelopmentRegion<\/key>\n\t<string>ca<\/string>/);
  assert.match(plist, /<key>CFBundleIdentifier<\/key>\n\t<string>org\.barrakudesbegur\.quina-musical\.verify<\/string>/);
  assert.match(plist, /<key>QuinaHome<\/key>\n\t<string>Quina-verify<\/string>/);
  // The login item is the person's build's only (D374, LoginItem.swift): the verify build says so.
  assert.match(plist, /<key>QuinaVariant<\/key>\n\t<string>verify<\/string>/);
  assert.match(infoPlist({ variant: VARIANTS.app, version: '0.1.0', commit: 'x', sparkleKey: KEY }), /<key>QuinaVariant<\/key>\n\t<string>app<\/string>/);
  assert.match(plist, /<key>CFBundleExecutable<\/key>\n\t<string>QuinaMusical<\/string>/);
  assert.match(plist, /<key>CFBundleIconFile<\/key>\n\t<string>DevIcon\.icns<\/string>/);
  // Both versions are package.json's (Sparkle compares CFBundleVersion, R5); the commit has its own key.
  assert.match(plist, /<key>CFBundleShortVersionString<\/key>\n\t<string>0\.1\.0<\/string>/);
  assert.match(plist, /<key>CFBundleVersion<\/key>\n\t<string>0\.1\.0<\/string>/);
  assert.match(plist, /<key>QuinaCommit<\/key>\n\t<string>abc12345\+<\/string>/);
});

test('Info.plist, Sparkle (D379): the feed through the cloud, the public key, checks every 6 h in the person’s app only, never an automatic install', () => {
  const app = plistJson(infoPlist({ variant: VARIANTS.app, version: '0.1.1', commit: 'abc12345', sparkleKey: KEY }));
  assert.equal(app.SUFeedURL, 'https://quina.barrakudesbegur.org/mac/appcast.xml');
  assert.equal(app.SUPublicEDKey, KEY);
  assert.equal(app.SUEnableAutomaticChecks, true);
  assert.equal(app.SUScheduledCheckInterval, 21600, 'an integer, in seconds');
  assert.equal(SPARKLE_CHECK_INTERVAL_S, 6 * 3600);
  assert.equal(app.SUAutomaticallyUpdate, false);
  assert.equal(app.SUAllowsAutomaticUpdates, false, 'the update window offers no «install automatically» checkbox');
  for (const k of ['SUEnableInstallerLauncherService', 'SUEnableDownloaderService']) assert.equal(app[k], undefined, `${k}: not sandboxed, no XPC services`);
  // A verify build never checks by itself: its checks are the agent's («Cerca actualitzacions…», the test socket).
  const verify = plistJson(infoPlist({ variant: VARIANTS.verify, version: '0.1.0', commit: 'x', sparkleKey: KEY }));
  assert.equal(verify.SUEnableAutomaticChecks, false);
  assert.equal(verify.SUAutomaticallyUpdate, false);
  assert.equal(verify.SUFeedURL, SPARKLE_FEED_URL);
});

test('the Sparkle public key: the repo’s file is one; anything else is refused', () => {
  assert.match(readSparkleKey(path.join(MAC, 'Resources', SPARKLE_KEY_FILE)), /^[A-Za-z0-9+/]{43}=$/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-key-'));
  try {
    const f = path.join(dir, 'k.txt');
    fs.writeFileSync(f, `${KEY}\n`);
    assert.equal(readSparkleKey(f), KEY, 'the newline generate_keys leaves is fine');
    for (const bad of ['', 'TODO', KEY.slice(0, 40), `${Buffer.alloc(64).toString('base64')}`]) {
      fs.writeFileSync(f, bad);
      assert.throws(() => readSparkleKey(f), /EdDSA public key/, JSON.stringify(bad));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Sparkle: Package.swift pins one release, Package.resolved agrees, the feed is the release Admin downloads from', () => {
  const pkg = fs.readFileSync(path.join(MAC, 'Package.swift'), 'utf8');
  assert.match(pkg, new RegExp(`\\.package\\(url: "https://github\\.com/sparkle-project/Sparkle", exact: "${SPARKLE_VERSION.replace(/\./g, '\\.')}"\\)`));
  assert.match(pkg, /dependencies: \[\.product\(name: "Sparkle", package: "Sparkle"\)\]/);
  // The executable finds the framework where build.ts puts it.
  assert.match(pkg, /"-rpath", "-Xlinker", "@executable_path\/\.\.\/Frameworks"/);
  assert.equal(SPARKLE_FRAMEWORK, 'Contents/Frameworks/Sparkle.framework');
  const resolved = JSON.parse(fs.readFileSync(path.join(MAC, 'Package.resolved'), 'utf8')) as { pins: { identity: string; state: { version: string } }[] };
  assert.deepEqual(resolved.pins.map((p) => [p.identity, p.state.version]), [['sparkle', SPARKLE_VERSION]]);
  const admin = fs.readFileSync(path.join(MAC, '../admin/config.ts'), 'utf8').match(/downloadUrl: '([^']+)'/)?.[1] ?? '';
  assert.equal(path.posix.dirname(SPARKLE_FEED_URL), path.posix.dirname(admin), 'appcast.xml beside QuinaMusical.dmg, both the cloud’s /mac/ redirects');
});

test('build.ts: Sparkle.framework from SwiftPM’s build into Contents/Frameworks, links kept, without its XPC services', () => {
  const build = fs.readFileSync(path.join(MAC, 'tools/build.ts'), 'utf8');
  assert.match(build, /sparkleFramework\(path\.join\(bin, 'Sparkle\.framework'\), path\.join\(staging, SPARKLE_FRAMEWORK\)\)/);
  assert.match(build, /fs\.cpSync\(from, to, \{ recursive: true, verbatimSymlinks: true \}\)/);
  assert.match(build, /for \(const p of SPARKLE_REMOVED\) fs\.rmSync\(path\.join\(to, p\)/);
  assert.deepEqual(SPARKLE_REMOVED, ['XPCServices', 'Versions/B/XPCServices']);
  assert.match(build, /readSparkleKey\(path\.join\(MAC, 'Resources', SPARKLE_KEY_FILE\)\)/);
});

test('the app shows its version with the commit, as Info.plist carries them', () => {
  for (const f of ['Sources/QuinaMusical/AppDelegate.swift', 'Sources/QuinaMusical/Controller.swift']) {
    const swift = fs.readFileSync(path.join(MAC, f), 'utf8');
    assert.match(swift, /info\?\["QuinaCommit"\]/, f);
    assert.doesNotMatch(swift, /CFBundleVersion/, `${f}: CFBundleVersion is the version again, not the build`);
  }
});

test('the Swift sources build with the Command Line Tools alone (no @State, @Entry, #Preview)', () => {
  assert.deepEqual(xcodeOnlySwift(path.join(MAC, 'Sources')), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-swift-'));
  fs.writeFileSync(path.join(dir, 'A.swift'), 'struct A: View {\n  // @State in a comment is fine\n  @State var x = 1\n}\n#Preview { A() }\n');
  assert.deepEqual(xcodeOnlySwift(dir), ['A.swift:3: @State var x = 1', 'A.swift:5: #Preview { A() }']);
  fs.rmSync(dir, { recursive: true });
});

test('the pinned Node is the official darwin-arm64 tarball with its SHA-256', () => {
  const pin = readNodePin(path.join(MAC, 'node-version.json'));
  assert.match(pin.version, /^v\d+\.\d+\.\d+$/);
  assert.equal(pin.file, `node-${pin.version}-darwin-arm64.tar.gz`);
  assert.match(pin.sha256, /^[0-9a-f]{64}$/);
});

test('only the person’s bundle id may register the login item (LoginItem.swift, D374)', () => {
  const swift = fs.readFileSync(path.join(MAC, 'Sources/QuinaMusical/LoginItem.swift'), 'utf8');
  assert.match(swift, new RegExp(`nonisolated static let personBundleId = "${VARIANTS.app.bundleId.replace(/\./g, '\\.')}"`));
  assert.notEqual(VARIANTS.verify.bundleId, VARIANTS.app.bundleId);
});

test("a fresh clone's packages: npm ci with the bundled Node's npm before the app is built; none when they match the lock", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-bundle-'));
  try {
    const lock = { packages: { '': {}, 'node_modules/ws': { version: '8.22.2' }, 'node_modules/@quina/protocol': { link: true } } };
    fs.writeFileSync(path.join(repo, 'package-lock.json'), JSON.stringify(lock));
    const install = packagesInstall(repo, '/c/node-v26', '/usr/bin');
    assert.deepEqual(install, {
      missing: 1, node: '/c/node-v26/bin/node', args: ['/c/node-v26/lib/node_modules/npm/bin/npm-cli.js', 'ci', '--no-audit', '--no-fund'], cwd: repo, path: '/c/node-v26/bin:/usr/bin',
    });
    fs.mkdirSync(path.join(repo, 'node_modules'));
    fs.writeFileSync(path.join(repo, 'node_modules', '.package-lock.json'), JSON.stringify({ packages: { 'node_modules/ws': { version: '8.22.1' } } }));
    assert.equal(packagesInstall(repo, '/c/node-v26')?.missing, 1, 'out of date with the lock');
    fs.writeFileSync(path.join(repo, 'node_modules', '.package-lock.json'), JSON.stringify({ packages: { 'node_modules/ws': { version: '8.22.2' } } }));
    assert.equal(packagesInstall(repo, '/c/node-v26'), null);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('never npm ci through linked node_modules (an agent’s worktree): it would empty the other checkout’s folders', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'quina-links-')));
  try {
    const main = path.join(root, 'main');
    const wt = path.join(root, 'wt');
    const lock = JSON.stringify({ packages: { '': {}, 'node_modules/ws': { version: '8.22.2' } } });
    for (const d of [main, wt]) {
      fs.mkdirSync(path.join(d, 'apps', 'show'), { recursive: true });
      fs.mkdirSync(path.join(d, 'packages', 'protocol'), { recursive: true });
      fs.writeFileSync(path.join(d, 'package-lock.json'), lock);
    }
    fs.mkdirSync(path.join(main, 'node_modules'));
    fs.mkdirSync(path.join(main, 'apps', 'show', 'node_modules'));
    fs.mkdirSync(path.join(main, 'packages', 'protocol', 'node_modules'));
    assert.deepEqual(linkedNodeModules(main), []);
    assert.equal(packagesInstall(main, '/c/node-v26')?.missing, 1, 'a real checkout installs as before');

    // As link-node-modules.sh lays out a worktree: its own root folder, the apps' folders linked to main's.
    fs.mkdirSync(path.join(wt, 'node_modules'));
    fs.symlinkSync(path.join(main, 'apps', 'show', 'node_modules'), path.join(wt, 'apps', 'show', 'node_modules'));
    assert.deepEqual(linkedNodeModules(wt), ['apps/show/node_modules']);
    assert.throws(() => packagesInstall(wt, '/c/node-v26'), (e: Error) => {
      assert.match(e.message, /node_modules are links \(apps\/show\/node_modules\)/);
      assert.ok(e.message.includes(`Run \`npm ci\` by hand in ${main}, then build again.`), e.message);
      return true;
    });
    // A whole linked node_modules, and a package's.
    fs.rmSync(path.join(wt, 'node_modules'), { recursive: true });
    fs.symlinkSync(path.join(main, 'node_modules'), path.join(wt, 'node_modules'));
    fs.symlinkSync(path.join(main, 'packages', 'protocol', 'node_modules'), path.join(wt, 'packages', 'protocol', 'node_modules'));
    assert.deepEqual(linkedNodeModules(wt), ['node_modules', 'apps/show/node_modules', 'packages/protocol/node_modules']);
    assert.throws(() => packagesInstall(wt, '/c/node-v26'), new RegExp(`by hand in ${main.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, then`));
    // Up to date: nothing to install, links or not.
    fs.writeFileSync(path.join(main, 'node_modules', '.package-lock.json'), JSON.stringify({ packages: { 'node_modules/ws': { version: '8.22.2' } } }));
    assert.equal(packagesInstall(wt, '/c/node-v26'), null);
    // Nothing in main was touched.
    assert.deepEqual(fs.readdirSync(path.join(main, 'apps', 'show', 'node_modules')), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the app finds its code and its Node where build.ts puts them, and gives the supervisor its data root (D381)', () => {
  const read = (f: string) => fs.readFileSync(path.join(MAC, f), 'utf8');
  const build = read('tools/build.ts');
  assert.match(build, /path\.join\(contents, 'MacOS', 'node'\)/, 'build.ts: Contents/MacOS/node');
  assert.match(build, /appCode\(path\.join\(resources, 'app'\)\)/, 'build.ts: Contents/Resources/app');
  assert.doesNotMatch(build, /node_modules', 'npm'|'repo'\)/, 'no npm, no repo path file');
  // The release icon (D386): Contents/Resources/AppIcon.icns, the name Info.plist gives, from apps/mac/Resources.
  assert.match(build, /fs\.copyFileSync\(path\.join\(MAC, 'Resources', ICON_FILE\), path\.join\(resources, ICON_FILE\)\)/);
  assert.equal(ICON_FILE, 'AppIcon.icns');
  const icns = fs.readFileSync(path.join(MAC, 'Resources', ICON_FILE));
  assert.equal(icns.subarray(0, 4).toString('latin1'), 'icns', 'an .icns file');
  assert.equal(icns.readUInt32BE(4), icns.length, 'whole (its header gives its length)');
  const types = new Set<string>();
  for (let at = 8; at + 8 <= icns.length; at += icns.readUInt32BE(at + 4)) types.add(icns.subarray(at, at + 4).toString('latin1'));
  for (const t of ['ic10', 'ic09', 'ic08', 'ic07']) assert.ok(types.has(t), `${t}: the 1024, 512, 256 and 128 px images`);
  assert.match(fs.readFileSync(path.join(MAC, 'Resources', 'AppIcon-1024.svg'), 'utf8'), /^<svg [^>]*width="1024" height="1024"/, 'its source');
  const main = read('Sources/QuinaMusical/main.swift');
  assert.match(main, /resourceURL\?\.appendingPathComponent\("app", isDirectory: true\)/);
  assert.match(main, /executableURL\?\.deletingLastPathComponent\(\)\.appendingPathComponent\("node"\)/);
  assert.match(read('Sources/QuinaMusical/SupervisorClient.swift'), /env\["QUINA_ROOT"\] = config\.home\.path/);
});
