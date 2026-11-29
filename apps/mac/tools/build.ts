// `npm run mac` (D362, plan §1.7): builds the Mac app from this checkout and installs it.
//   node apps/mac/tools/build.ts [--variant app|verify] [--dest <dir>]
// Node's own modules only: it runs before `npm ci` on a fresh clone. Steps: refuse Xcode-only SwiftUI (bundle.ts);
// `swift build -c release` (arm64); the official Node tarball pinned in node-version.json, downloaded once into
// ~/Library/Caches/Quina/ and checked against its SHA-256 (Homebrew's node can't be copied into a bundle); `npm ci` with
// that Node's npm when the checkout's packages are missing or out of date with package-lock.json (the supervisor needs
// them to start: bundle.ts packagesInstall); its node and
// npm into Contents/Resources/node/; Info.plist; Contents/Resources/repo with this checkout's path; ad-hoc signing;
// installed as <dest>/Quina Musical.app (default ~/Applications). The person's app opens at the end; the verify variant
// (its own bundle id and home) is left for the agent to launch with --home and --port.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_NAME, EXECUTABLE, MIN_MACOS, destProblem, infoPlist, packagesInstall, parseArgs, readNodePin, xcodeOnlySwift } from './bundle.ts';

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

  const forbidden = xcodeOnlySwift(path.join(MAC, 'Sources'));
  if (forbidden.length) throw new Error(`Xcode-only SwiftUI (no @State, @Entry or #Preview: the app must build with the Command Line Tools):\n  ${forbidden.join('\n  ')}`);

  say('swift build -c release');
  execFileSync('swift', ['build', '-c', 'release', '--arch', 'arm64'], { cwd: MAC, stdio: 'inherit' });
  const binary = path.join(run('swift', ['build', '-c', 'release', '--arch', 'arm64', '--show-bin-path']), EXECUTABLE);

  const nodeDir = await officialNode();

  const install = packagesInstall(REPO, nodeDir);
  if (install) {
    say(`the checkout's packages are missing or out of date with package-lock.json (${install.missing}): npm ci`);
    execFileSync(install.node, install.args, { cwd: install.cwd, stdio: 'inherit', env: { ...process.env, PATH: install.path } });
  }

  const app = path.join(o.dest, `${APP_NAME}.app`);
  const staging = path.join(o.dest, `.${APP_NAME}.app.building`);
  fs.rmSync(staging, { recursive: true, force: true });
  const contents = path.join(staging, 'Contents');
  const resources = path.join(contents, 'Resources');
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
  fs.mkdirSync(path.join(resources, 'node', 'bin'), { recursive: true });
  fs.mkdirSync(path.join(resources, 'node', 'lib', 'node_modules'), { recursive: true });

  // The binary records the SDK it was built against: SwiftPM's default build system writes the deployment target
  // there instead (15.0), and AppKit and SwiftUI then draw the old look (macOS 15's footers, controls). Stamp the real one.
  const sdk = run('xcrun', ['--sdk', 'macosx', '--show-sdk-version']);
  execFileSync('vtool', ['-set-build-version', 'macos', MIN_MACOS, sdk, '-replace', '-output', path.join(contents, 'MacOS', EXECUTABLE), binary], { stdio: 'inherit' });
  fs.copyFileSync(path.join(nodeDir, 'bin', 'node'), path.join(resources, 'node', 'bin', 'node'));
  fs.cpSync(path.join(nodeDir, 'lib', 'node_modules', 'npm'), path.join(resources, 'node', 'lib', 'node_modules', 'npm'), { recursive: true, verbatimSymlinks: true });
  // npm and npx as the tarball has them: links into lib/node_modules/npm.
  for (const tool of ['npm', 'npx']) fs.symlinkSync(fs.readlinkSync(path.join(nodeDir, 'bin', tool)), path.join(resources, 'node', 'bin', tool));

  const pkg = JSON.parse(fs.readFileSync(path.join(MAC, 'package.json'), 'utf8')) as { version: string };
  const sha = run('git', ['rev-parse', '--short=8', 'HEAD'], REPO);
  const dirty = run('git', ['status', '--porcelain', '--', 'apps/mac', 'packages/protocol'], REPO) ? '+' : '';
  fs.writeFileSync(path.join(contents, 'Info.plist'), infoPlist({ variant: o.variant, version: pkg.version, build: `${sha}${dirty}` }));
  fs.writeFileSync(path.join(resources, 'repo'), `${REPO}\n`);

  say('signing (ad hoc)');
  execFileSync('codesign', ['--force', '--sign', '-', '--timestamp=none', staging], { stdio: 'inherit' });

  fs.rmSync(app, { recursive: true, force: true });
  fs.renameSync(staging, app);
  say(`${o.variant.name === 'verify' ? 'verify build' : 'installed'}: ${app} (${o.variant.bundleId}, ${sha}${dirty}, Node ${path.basename(nodeDir)})`);
  if (o.variant.name === 'app') execFileSync('open', [app]);
}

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
