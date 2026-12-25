// How build.ts signs the app (D379, R4), as data (tested in sign.test.ts): inside-out, with the hardened runtime that
// notarization requires. Node's own modules only.
// 1. Every Mach-O in Contents/Resources/app (the natives: node-web-audio-api's .node, node-hid's prebuild; found by
//    their first bytes, not by name), deepest first. Code under Resources is sealed as a resource of the app, so
//    nothing signs it unless we do, and the notary service refuses any unsigned or un-timestamped Mach-O in the app.
// 2. Sparkle.framework's code (D379): its two helpers (Autoupdate, Updater.app), then the framework. Its XPC services
//    are removed before (SPARKLE_REMOVED): the app isn't sandboxed, so Sparkle never uses them.
// 3. Contents/MacOS/node, with NODE_ENTITLEMENTS (the official Node's own signature is replaced: the app's team signs
//    every piece, as the notary service wants).
// 4. The app, which signs its main executable (QuinaMusical) with APP_ENTITLEMENTS and seals everything above.
// The identity is a Developer ID Application certificate's name or SHA-1 (the release workflow's temporary keychain),
// or `-` for ad hoc (developers, verify runs). Apple's timestamp service signs only real identities.
import fs from 'node:fs';
import path from 'node:path';

/** Node's entitlements (measured with Node 26.13.1, 29 Nov 2026): without allow-jit V8 crashes at start (it maps its
 * code MAP_JIT; allow-unsigned-executable-memory is not needed). disable-library-validation lets the ad hoc build load
 * its natives: an ad hoc signature has no team, and dyld refuses a library whose team differs from node's. */
export const NODE_ENTITLEMENTS = ['com.apple.security.cs.allow-jit', 'com.apple.security.cs.disable-library-validation'];
/** The app's executable links Sparkle.framework (D379). Measured 29 Nov 2026 on a verify build: signed ad hoc with the
 * hardened runtime, dyld refuses to load the ad hoc framework at launch («Library not loaded … code signature … not
 * valid for use in process»: an ad hoc signature has no team), so the app exits before main. Every identity signs the
 * same way, so the Developer ID build carries it too (the notary service accepts it; the app isn't sandboxed). */
export const APP_ENTITLEMENTS = ['com.apple.security.cs.disable-library-validation'];

/** Where build.ts puts Sparkle (D379); the executable finds it by its rpath, @executable_path/../Frameworks. */
export const SPARKLE_FRAMEWORK = 'Contents/Frameworks/Sparkle.framework';
/** What build.ts takes out of the copied framework: the XPC services (the link and the folder), which only a sandboxed
 * app needs (Sparkle's sandboxing guide). */
export const SPARKLE_REMOVED = ['XPCServices', 'Versions/B/XPCServices'];

/** Sparkle's code inside-out: Autoupdate (the installer), Updater.app (its progress), then the framework itself. */
export function sparkleTargets(app: string): string[] {
  const fw = path.join(app, SPARKLE_FRAMEWORK);
  return [path.join(fw, 'Versions', 'B', 'Autoupdate'), path.join(fw, 'Versions', 'B', 'Updater.app'), fw];
}

/** 64-bit and 32-bit Mach-O in either byte order, and universal (fat) binaries. */
const MACH_O_MAGICS = new Set([0xfeedfacf, 0xcffaedfe, 0xfeedface, 0xcefaedfe, 0xcafebabe, 0xbebafeca]);

export function isMachO(file: string): boolean {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(4);
    return fs.readSync(fd, head, 0, 4, 0) === 4 && MACH_O_MAGICS.has(head.readUInt32BE(0));
  } finally {
    fs.closeSync(fd);
  }
}

/** Every Mach-O file under `dir` (links not followed), deepest first, then by path. */
export function machOFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && isMachO(p)) found.push(p);
    }
  };
  walk(dir);
  const depth = (p: string) => p.split(path.sep).length;
  return found.sort((a, b) => depth(b) - depth(a) || a.localeCompare(b));
}

export interface SignStep {
  /** What is signed. */
  target: string;
  args: string[];
}

/** codesign's arguments for each step, in order; `natives` from machOFiles(Contents/Resources/app). Sparkle's parts keep
 * their own identifiers. Node gets the app's bundle id with `.node` as its identifier, the same with every identity (ad
 * hoc would make up `node-<hash>`). Every identity signs the same pieces the same way. `timestamp: false` asks Apple's
 * timestamp server for nothing: notarization wants its stamp, a build for this very Mac (a hotfix) doesn't, and that server
 * doesn't always answer. */
export function signSteps(o: { app: string; bundleId: string; identity: string; natives: string[]; nodeEntitlements: string; appEntitlements: string; timestamp?: boolean }): SignStep[] {
  const base = ['--force', '--sign', o.identity, '--options', 'runtime', o.identity === '-' || o.timestamp === false ? '--timestamp=none' : '--timestamp'];
  const node = path.join(o.app, 'Contents', 'MacOS', 'node');
  return [
    ...o.natives.map((target) => ({ target, args: [...base, target] })),
    ...sparkleTargets(o.app).map((target) => ({ target, args: [...base, target] })),
    { target: node, args: [...base, '--identifier', `${o.bundleId}.node`, '--entitlements', o.nodeEntitlements, node] },
    { target: o.app, args: [...base, '--entitlements', o.appEntitlements, o.app] },
  ];
}

/** An entitlements plist (build.ts writes NODE_ENTITLEMENTS and APP_ENTITLEMENTS to scratch files for codesign). */
export function entitlementsPlist(keys: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    ...keys.flatMap((k) => [`\t<key>${k}</key>`, '\t<true/>']),
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}
