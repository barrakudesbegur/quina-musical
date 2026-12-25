// `npm run mac` (D362, plan §1.7): builds the Mac app from this checkout and installs it.
//   node apps/mac/tools/build.ts [--variant app|verify] [--dest <dir>] [--identity <name>] [--release]
// Node's own modules only at the top: it runs before `npm ci` on a fresh clone. Steps: refuse Xcode-only SwiftUI
// (bundle.ts); `swift build -c release` (arm64); the official Node tarball pinned in node-version.json, downloaded once
// into ~/Library/Caches/Quina/ and checked against its SHA-256 (Homebrew's node can't be copied into a bundle); `npm ci`
// with that Node's npm when the checkout's packages are missing or out of date with package-lock.json (bundle.ts
// packagesInstall: the slice copies them); its node as Contents/MacOS/node (no npm); the pages built (`npm run build`)
// and the app's own copy of the checkout in Contents/Resources/app (slice.ts: the code, the pages, the manifests, a
// production node_modules), so the app needs nothing from this checkout once built (D381); the icon (Resources/AppIcon.icns,
// D386); Sparkle.framework as SwiftPM built it, in Contents/Frameworks without its XPC services (D379); Info.plist, with
// Sparkle's feed and the public key in Resources/sparkle-public-key.txt; signed inside-out
// with the hardened runtime (sign.ts: ad hoc unless --identity names a certificate) and checked with codesign --verify;
// installed under its variant name (default ~/Applications). The dev app opens at the end; the verify variant
// (its own bundle id and home) is left for the agent to launch with --home and --port. --release is the release
// workflow's (D379, .github/workflows/mac-release.yml): an identity named, a clean checkout (QuinaCommit is exactly the
// sha), the person's variant, and nothing opened; the workflow then runs smoke.ts, notarizes and builds the dmg.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXECUTABLE, ICON_FILE, MIN_MACOS, SPARKLE_KEY_FILE, destProblem, infoPlist, packagesInstall, parseArgs, readNodePin, readSparkleKey, xcodeOnlySwift } from './bundle.ts';
import { APP_ENTITLEMENTS, NODE_ENTITLEMENTS, SPARKLE_FRAMEWORK, SPARKLE_REMOVED, entitlementsPlist, machOFiles, signSteps } from './sign.ts';

const MAC = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(MAC, '../..');
const CACHE = path.join(os.homedir(), 'Library', 'Caches', 'Quina');

const say = (line: string) => console.log(`mac: ${line}`);
const run = (cmd: string, args: string[], cwd = MAC): string => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

async function main(): Promise<void> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('the Mac app builds on an Apple silicon Mac only');
  const o = parseArgs(process.argv.slice(2), os.homedir());
  const problem = destProblem(o.dest);
  if (problem) throw new Error(problem);
  // The app carries the whole slice: a changed tracked file anywhere marks the build, and a release refuses it.
  const dirty = run('git', ['status', '--porcelain', '--untracked-files=no'], REPO) ? '+' : '';
  if (o.release && dirty) throw new Error('--release: the checkout has changed tracked files (git status); a release is built from a commit as it is');

  const forbidden = xcodeOnlySwift(path.join(MAC, 'Sources'));
  if (forbidden.length) throw new Error(`Xcode-only SwiftUI (no @State, @Entry or #Preview: the app must build with the Command Line Tools):\n  ${forbidden.join('\n  ')}`);

  const sparkleKey = readSparkleKey(path.join(MAC, 'Resources', SPARKLE_KEY_FILE));

  say('swift build -c release');
  execFileSync('swift', ['build', '-c', 'release', '--arch', 'arm64'], { cwd: MAC, stdio: 'inherit' });
  const bin = run('swift', ['build', '-c', 'release', '--arch', 'arm64', '--show-bin-path']);
  const binary = path.join(bin, EXECUTABLE);

  const nodeDir = await officialNode();

  const install = packagesInstall(REPO, nodeDir);
  if (install) {
    say(`the checkout's packages are missing or out of date with package-lock.json (${install.missing}): npm ci`);
    execFileSync(install.node, install.args, { cwd: install.cwd, stdio: 'inherit', env: { ...process.env, PATH: install.path } });
  }

  const app = path.join(o.dest, `${o.variant.displayName}.app`);
  const staging = path.join(o.dest, `.${o.variant.displayName}.app.building`);
  fs.rmSync(staging, { recursive: true, force: true });
  const contents = path.join(staging, 'Contents');
  const resources = path.join(contents, 'Resources');
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
  fs.mkdirSync(resources, { recursive: true });

  // The binary records the SDK it was built against: SwiftPM's default build system writes the deployment target
  // there instead (15.0), and AppKit and SwiftUI then draw the old look (macOS 15's footers, controls). Stamp the real one.
  const sdk = run('xcrun', ['--sdk', 'macosx', '--show-sdk-version']);
  execFileSync('vtool', ['-set-build-version', 'macos', MIN_MACOS, sdk, '-replace', '-output', path.join(contents, 'MacOS', EXECUTABLE), binary], { stdio: 'inherit' });
  fs.copyFileSync(path.join(nodeDir, 'bin', 'node'), path.join(contents, 'MacOS', 'node'));
  if (o.release) {
    fs.copyFileSync(path.join(MAC, 'Resources', ICON_FILE), path.join(resources, ICON_FILE));
  } else {
    const icons = path.join(staging, 'Dev.iconset');
    run('swift', ['tools/dev-icon.swift', path.join(MAC, 'Resources', 'DevIcon-1024.svg'), icons]);
    run('iconutil', ['-c', 'icns', icons, '-o', path.join(resources, o.variant.icon)]);
    fs.rmSync(icons, { recursive: true });
  }
  sparkleFramework(path.join(bin, 'Sparkle.framework'), path.join(staging, SPARKLE_FRAMEWORK));
  await appCode(path.join(resources, 'app'));
  execFileSync('clang', ['-arch', 'arm64', '-mmacosx-version-min=' + MIN_MACOS, '-fobjc-arc', '-O2',
    '-framework', 'Foundation', '-framework', 'CoreAudio', path.join(MAC, 'tools/spotify-route.m'),
    '-o', path.join(resources, 'app/connect-route')], { stdio: 'inherit' });

  const pkg = JSON.parse(fs.readFileSync(path.join(MAC, 'package.json'), 'utf8')) as { version: string };
  const sha = run('git', ['rev-parse', '--short=8', 'HEAD'], REPO);
  fs.writeFileSync(path.join(contents, 'Info.plist'), infoPlist({ variant: o.variant, version: pkg.version, commit: `${sha}${dirty}`, sparkleKey }));

  sign(staging, o.variant.bundleId, o.identity, o.timestamp);

  fs.rmSync(app, { recursive: true, force: true });
  fs.renameSync(staging, app);
  say(`${o.variant.name === 'verify' ? 'verify build' : o.release ? 'release build' : 'installed'}: ${app} (${o.variant.bundleId} ${pkg.version}, ${sha}${dirty}, Node ${path.basename(nodeDir)}, ${mb(du(app))} MB)`);
  if (o.variant.name === 'dev') execFileSync('open', [app]);
}

/** Sparkle.framework as SwiftPM built it (its links kept: Versions/Current, the top-level names), without the XPC
 * services only a sandboxed app uses (D379). */
function sparkleFramework(from: string, to: string): void {
  if (!fs.existsSync(path.join(from, 'Versions', 'B', 'Sparkle'))) throw new Error(`${from}: swift build left no Sparkle.framework (Package.swift's Sparkle dependency)`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
  for (const p of SPARKLE_REMOVED) fs.rmSync(path.join(to, p), { recursive: true, force: true });
}

/** Inside-out with the hardened runtime (sign.ts), then codesign's strict check of the whole bundle. */
function sign(app: string, bundleId: string, identity: string, timestamp: boolean): void {
  const natives = machOFiles(path.join(app, 'Contents', 'Resources', 'app'));
  say(`signing (${identity === '-' ? 'ad hoc' : identity}, hardened runtime): ${natives.length} natives, Sparkle, node, the app`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-sign-'));
  try {
    const nodeEntitlements = path.join(scratch, 'node.entitlements');
    fs.writeFileSync(nodeEntitlements, entitlementsPlist(NODE_ENTITLEMENTS));
    const appEntitlements = path.join(scratch, 'app.entitlements');
    fs.writeFileSync(appEntitlements, entitlementsPlist(APP_ENTITLEMENTS));
    for (const step of signSteps({ app, bundleId, identity, natives, nodeEntitlements, appEntitlements, timestamp })) execFileSync('codesign', step.args, { stdio: 'inherit' });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=1', app], { stdio: 'inherit' });
}

/**
 * The app's own copy of the checkout (D381, slice.ts): the pages built first (their build stamp must match the sources
 * the slice carries), then the slice copied into Contents/Resources/app. Imported here, not at the top: slice.ts reads
 * esbuild, which exists only once the checkout's packages are installed.
 */
async function appCode(dest: string): Promise<void> {
  say('npm run build (the pages)');
  execFileSync('npm', ['run', 'build'], { cwd: REPO, stdio: 'inherit' });
  const { sliceList, writeSlice } = await import('./slice.ts');
  const list = await sliceList(REPO);
  const bytes = writeSlice(REPO, dest, list);
  say(`the app's code: ${list.files.length} files, ${list.dirs.join(', ')}, ${list.modules.length} packages (${list.modules.map((m) => path.basename(m.dir)).join(', ')}), ${mb(bytes)} MB`);
}

const mb = (bytes: number): string => (bytes / 1e6).toFixed(1);
const du = (dir: string): number => Number(run('du', ['-sk', dir]).split(/\s+/)[0]) * 1024;

/** The pinned official Node, downloaded once and checked; returns its extracted folder. */
async function officialNode(): Promise<string> {
  const pin = readNodePin(path.join(MAC, 'node-version.json'));
  fs.mkdirSync(CACHE, { recursive: true });
  const tarball = path.join(CACHE, pin.file);
  const dir = path.join(CACHE, pin.file.replace(/\.tar\.gz$/, ''));
  const sha256 = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

  if (!fs.existsSync(tarball) || sha256(tarball) !== pin.sha256) {
    const url = `https://nodejs.org/dist/${pin.version}/${pin.file}`;
    say(`downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const part = `${tarball}.part`;
    fs.writeFileSync(part, Buffer.from(await res.arrayBuffer()));
    const got = sha256(part);
    if (got !== pin.sha256) {
      fs.rmSync(part, { force: true });
      throw new Error(`${pin.file}: SHA-256 ${got}, node-version.json pins ${pin.sha256}`);
    }
    fs.renameSync(part, tarball);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(dir, 'bin', 'node'))) {
    say(`extracting ${pin.file}`);
    const tmp = `${dir}.part`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    execFileSync('tar', ['-xzf', tarball, '-C', tmp, '--strip-components', '1'], { stdio: 'inherit' });
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
  }
  return dir;
}

main().catch((error: unknown) => {
  console.error(`mac: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
