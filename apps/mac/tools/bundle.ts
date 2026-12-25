// What build.ts writes, as pure functions (tested in bundle.test.ts): the options, the Info.plist, the variants, and
// the rule that keeps the app buildable with the Command Line Tools alone. Node's own modules only.
import fs from 'node:fs';
import path from 'node:path';

export const APP_NAME = 'Quina Musical';
/** Package.swift's `.macOS(.v15)`. */
export const MIN_MACOS = '15.0';
export const EXECUTABLE = 'QuinaMusical';
/** The app's icon (D386): apps/mac/Resources/AppIcon.icns, made from AppIcon-1024.svg beside it (rendered into an
 * iconset at 16–1024 px, then `iconutil -c icns`); build.ts copies it into Contents/Resources. */
export const ICON_FILE = 'AppIcon.icns';

/** Sparkle (D379): Package.swift pins this release (`exact:`), and the release workflow's generate_appcast is the one
 * SwiftPM fetched with it (.build/artifacts/sparkle/Sparkle/bin). */
export const SPARKLE_VERSION = '2.10.1';
/** The appcast, through the cloud: /mac/appcast.xml redirects to the one on the newest release `mac-vX.Y.Z` (the release
 * workflow puts it there; GitHub's releases are immutable, so no fixed release can hold it), beside the dmg Admin's
 * /mac/QuinaMusical.dmg redirects to. Its enclosure is that versioned release's dmg, so an app updates to that exact file. */
export const SPARKLE_FEED_URL = 'https://quina.barrakudesbegur.org/mac/appcast.xml';
/** The person's app checks by itself every 6 h, and only while the show is stopped (Updates.swift's gate). */
export const SPARKLE_CHECK_INTERVAL_S = 6 * 60 * 60;
/** The EdDSA public key Sparkle checks every update against (Info.plist SUPublicEDKey): apps/mac/Resources/<this>. Its
 * private half is only the release workflow's secret SPARKLE_EDDSA_PRIVATE_KEY. */
export const SPARKLE_KEY_FILE = 'sparkle-public-key.txt';

export interface Variant {
  name: 'app' | 'dev' | 'verify';
  displayName: string;
  icon: string;
  bundleId: string;
  /** The supervisor's home under ~/Library/Application Support (Info.plist QuinaHome). */
  home: string;
}

/** Separate identities and data for release, local development and automated verification. */
export const VARIANTS: Record<Variant['name'], Variant> = {
  app: { name: 'app', displayName: APP_NAME, icon: ICON_FILE, bundleId: 'org.barrakudesbegur.quina-musical', home: 'Quina' },
  dev: { name: 'dev', displayName: 'Quina Musical Dev', icon: 'DevIcon.icns', bundleId: 'org.barrakudesbegur.quina-musical.dev', home: 'Quina-dev' },
  verify: { name: 'verify', displayName: 'Quina Musical Dev Verify', icon: 'DevIcon.icns', bundleId: 'org.barrakudesbegur.quina-musical.verify', home: 'Quina-verify' },
};

export interface BuildOptions {
  variant: Variant;
  /** The folder the app goes in. */
  dest: string;
  /** codesign's identity: a Developer ID Application certificate's name or SHA-1, or `-` (ad hoc, the default). */
  identity: string;
  /** The release workflow's build (D379): the person's variant, an identity named, a clean checkout, not opened. */
  release: boolean;
  /** Signed with Apple's timestamp, which notarization wants; off for a hotfix, which may be made with no internet. */
  timestamp: boolean;
}

/** `[--variant app|verify] [--dest <dir>] [--identity <name>] [--release] [--no-timestamp]`; a local app build is Dev in
 * ~/Applications, signed ad hoc. */
export function parseArgs(args: string[], homedir: string): BuildOptions {
  let variant = VARIANTS.app;
  let dest = path.join(homedir, 'Applications');
  let identity: string | null = null;
  let release = false;
  let timestamp = true;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    const value = args[i + 1];
    if (a === '--variant' && (value === 'app' || value === 'verify')) {
      variant = VARIANTS[value];
      i++;
    } else if (a === '--dest' && value) {
      dest = path.resolve(value);
      i++;
    } else if (a === '--identity' && value) {
      identity = value;
      i++;
    } else if (a === '--release') {
      release = true;
    } else if (a === '--no-timestamp') {
      timestamp = false;
    } else {
      throw new Error(`unknown argument ${a}${value && a.startsWith('--') ? ` ${value}` : ''} (use --variant app|verify, --dest <dir>, --identity <name>, --release)`);
    }
  }
  if (release && identity === null) throw new Error('--release needs --identity (the Developer ID Application certificate, or - for ad hoc)');
  if (release && variant !== VARIANTS.app) throw new Error('--release builds the person’s app only (not --variant verify)');
  if (!release && variant === VARIANTS.app) variant = VARIANTS.dev;
  return { variant, dest, identity: identity ?? '-', release, timestamp };
}

/** Never under /private/tmp or /tmp: macOS refuses notifications to an app there (mac-app-form.md). */
export function destProblem(dest: string): string | null {
  const real = dest.replace(/^\/private/, '');
  return real === '/tmp' || real.startsWith('/tmp/') ? `${dest}: macOS refuses notifications to apps under /tmp; build into ~/Applications or ~/Library/Caches/…` : null;
}

/** `@State`, `@Entry` and `#Preview` need Xcode's SwiftUI macros: with them the app wouldn't build on a laptop with the
 * Command Line Tools only (mac-app-form.md). Returns `file:line: text` for each use. */
export function xcodeOnlySwift(sourcesDir: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.swift')) {
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '');
          if (/@State\b|@Entry\b|#Preview\b/.test(code)) found.push(`${path.relative(sourcesDir, p)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  };
  walk(sourcesDir);
  return found;
}

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type PlistValue = string | number | boolean | string[] | { [key: string]: PlistValue };

function plistValue(v: PlistValue, indent: string): string {
  if (typeof v === 'boolean') return `${indent}<${v}/>`;
  if (typeof v === 'number') return `${indent}<integer>${Math.trunc(v)}</integer>`;
  if (typeof v === 'string') return `${indent}<string>${xml(v)}</string>`;
  if (Array.isArray(v)) return [`${indent}<array>`, ...v.map((s) => plistValue(s, `${indent}\t`)), `${indent}</array>`].join('\n');
  return [
    `${indent}<dict>`,
    ...Object.entries(v).flatMap(([k, val]) => [`${indent}\t<key>${xml(k)}</key>`, plistValue(val, `${indent}\t`)]),
    `${indent}</dict>`,
  ].join('\n');
}

/** The app's Info.plist (plan §1.6): local networking allowed, the Local Network prompt's reason, Catalan. Both
 * versions are apps/mac's package.json version (Sparkle compares CFBundleVersion); QuinaCommit is the checkout's
 * short sha, with `+` when a tracked file was changed (never in a release). Sparkle (D379): the feed, the public key,
 * checks by itself every 6 h in the person's app and never in a verify build (whose checks are asked for), and never
 * an automatic install (nor the update window's checkbox that would turn one on). */
export function infoPlist(o: { variant: Variant; version: string; commit: string; sparkleKey: string }): string {
  const dict: Record<string, PlistValue> = {
    CFBundleIdentifier: o.variant.bundleId,
    CFBundleName: o.variant.displayName,
    CFBundleDisplayName: o.variant.displayName,
    NSAudioCaptureUsageDescription: 'Per enviar només el so de Spotify a la sortida de Quina i silenciar-lo durant les rondes.',
    CFBundleExecutable: EXECUTABLE,
    CFBundlePackageType: 'APPL',
    CFBundleIconFile: o.variant.icon,
    CFBundleShortVersionString: o.version,
    CFBundleVersion: o.version,
    CFBundleDevelopmentRegion: 'ca',
    CFBundleLocalizations: ['ca'],
    LSMinimumSystemVersion: MIN_MACOS,
    LSArchitecturePriority: ['arm64'],
    NSPrincipalClass: 'NSApplication',
    NSHighResolutionCapable: true,
    NSSupportsAutomaticTermination: false,
    NSSupportsSuddenTermination: false,
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    NSLocalNetworkUsageDescription:
      'Quina Musical serveix el show a la xarxa local: la consola a la tauleta, els mòbils i les pantalles.',
    QuinaHome: o.variant.home,
    /** The app registers its login item only when this says "app" (LoginItem.swift, D374). */
    QuinaVariant: o.variant.name,
    QuinaCommit: o.commit,
    SUFeedURL: SPARKLE_FEED_URL,
    SUPublicEDKey: o.sparkleKey,
    SUEnableAutomaticChecks: o.variant.name === 'app',
    SUScheduledCheckInterval: SPARKLE_CHECK_INTERVAL_S,
    SUAutomaticallyUpdate: false,
    SUAllowsAutomaticUpdates: false,
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    plistValue(dict, ''),
    '</plist>',
    '',
  ].join('\n');
}

/** The public key in apps/mac/Resources/sparkle-public-key.txt: an Ed25519 key, base64 (generate_keys prints it). */
export function readSparkleKey(file: string): string {
  const key = fs.readFileSync(file, 'utf8').trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(key) || Buffer.from(key, 'base64').length !== 32) {
    throw new Error(`${file}: needs Sparkle's EdDSA public key (generate_keys -p prints it: 32 bytes, base64)`);
  }
  return key;
}

export interface NodePin {
  version: string;
  file: string;
  sha256: string;
}

export function readNodePin(file: string): NodePin {
  const pin = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<NodePin>;
  if (typeof pin.version !== 'string' || typeof pin.file !== 'string' || !/^[0-9a-f]{64}$/.test(pin.sha256 ?? '')) {
    throw new Error(`${file}: needs version, file and a SHA-256 from nodejs.org's SHASUMS256.txt`);
  }
  if (!pin.file.endsWith('-darwin-arm64.tar.gz')) throw new Error(`${file}: the app is arm64 only (${pin.file})`);
  return pin as NodePin;
}

/** How `npm run mac` installs the checkout's packages with the bundled Node's own npm (native binaries match it). */
/** npm as the official Node tarball lays it out (lib/node_modules/npm): the build's own npm, never the app's (D381). */
export const npmCli = (node: string): string => path.join(path.dirname(node), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * The checkout's packages: every package package-lock.json lists is in node_modules at its version, as npm's own
 * record of what it installed (node_modules/.package-lock.json) says. Optional packages are left out (another
 * platform's binaries), and so are the workspaces' own links. Returns how many are missing.
 */
export function missingPackages(repo: string): number {
  const want = (readJson(path.join(repo, 'package-lock.json')) as { packages?: Record<string, { version?: string; link?: boolean; optional?: boolean }> } | null)?.packages;
  if (!want) return 1;
  const have = (readJson(path.join(repo, 'node_modules', '.package-lock.json')) as { packages?: Record<string, { version?: string }> } | null)?.packages ?? {};
  let missing = 0;
  for (const [key, entry] of Object.entries(want)) {
    if (!/(^|\/)node_modules\//.test(key) || entry.link || entry.optional) continue;
    if (have[key]?.version !== entry.version) missing += 1;
  }
  return missing;
}

export interface PackagesInstall {
  /** Packages package-lock.json lists that node_modules lacks, or has at another version. */
  missing: number;
  node: string;
  args: string[];
  cwd: string;
  /** PATH for npm's scripts: that Node first. */
  path: string;
}

/** The checkout's node_modules folders that are symlinks (the root's, apps/*'s, packages/*'s): an agent's worktree
 * linked to another checkout's packages. */
export function linkedNodeModules(repo: string): string[] {
  const dirs = ['node_modules'];
  for (const parent of ['apps', 'packages']) {
    let names: string[] = [];
    try {
      names = fs.readdirSync(path.join(repo, parent));
    } catch {
      continue;
    }
    for (const n of names.sort()) dirs.push(path.join(parent, n, 'node_modules'));
  }
  return dirs.filter((d) => fs.lstatSync(path.join(repo, d), { throwIfNoEntry: false })?.isSymbolicLink());
}

/**
 * `npm ci` when the checkout's packages are missing or out of date with package-lock.json (a fresh clone, a pull that
 * changed the lock), else null: the supervisor imports them (@quina/protocol, ws) before «Prepara aquest portàtil»
 * could install them, so without them the app can't start at all. The developers' path (D379's released app ships them).
 * Never through linked node_modules: npm ci empties a linked folder's target, another checkout's packages (it emptied
 * the main checkout's apps/show/node_modules once, 29 Nov); it throws and names the checkout to run it in by hand.
 */
export function packagesInstall(repo: string, nodeDir: string, pathEnv = process.env.PATH ?? ''): PackagesInstall | null {
  const missing = missingPackages(repo);
  if (missing === 0) return null;
  const linked = linkedNodeModules(repo);
  if (linked.length) {
    // <checkout>/node_modules, or <checkout>/<apps|packages>/<name>/node_modules.
    const first = linked[0] ?? 'node_modules';
    const real = fs.realpathSync(path.join(repo, first));
    const target = first === 'node_modules' ? path.dirname(real) : path.resolve(real, '../../..');
    throw new Error(
      `the checkout's packages are missing or out of date with package-lock.json (${missing}), and its node_modules are links ` +
        `(${linked.join(', ')}): npm ci here would empty the folders they point to. Run \`npm ci\` by hand in ${target}, then build again.`,
    );
  }
  const node = path.join(nodeDir, 'bin', 'node');
  return { missing, node, args: [npmCli(node), 'ci', '--no-audit', '--no-fund'], cwd: repo, path: `${path.join(nodeDir, 'bin')}:${pathEnv}` };
}
