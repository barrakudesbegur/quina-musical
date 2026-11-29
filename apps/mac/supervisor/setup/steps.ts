// What this laptop has, step by step (D362's «Prepara aquest portàtil»): each check reads files and the system only,
// quickly and without the network, so the app can run it at every launch and after every step. Running the steps (the
// media pull, the plan, MacWiiPair) is run.ts's. The app carries its own Node, packages and pages (D381): those are
// never steps (a checkout's own, for developers, is tools/laptop/setup.ts's).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { SetupFacts } from '../world.ts';

const run = promisify(execFile);

export const NEED_FREE_BYTES = 10e9;

/** Where each step looks. Paths, so a test can point every one at a scratch folder. */
export interface SetupPlaces {
  /** The code (the app's copy, or a checkout): where `.env.link` is looked for first. */
  repo: string;
  /** The data root (QUINA_ROOT, else the repo): the disk step measures its volume, where the media goes; the app's
   * `.env.link` (envLinkFile). */
  root: string;
  /** The cloud link's folder (data/link, or QUINA_LINK_DIR): the media manifest, the Game plan. */
  linkDir: string;
  repertoire: string;
  /** The repertoire's playback folders by sync root (apps/cloud/laptop/repertoire-roots.ts). */
  roots: readonly { root: string; dir: string; exclude?: (rel: string) => boolean }[];
  /** The repertoire's analysis index and decoded-audio folder, for the songs without audio (E11). */
  analysisIndex: string;
  cacheDir: string;
  /** /Applications, where MacWiiPair goes. */
  applications: string;
  /** `system_profiler SPBluetoothDataType -json`'s output, or null (not a Mac, or it failed). */
  bluetooth: () => Promise<unknown>;
  /** playableSongs from the engine's analysis.ts: the playable songs' ids. */
  playable: (index: unknown) => number[];
}

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** `.env.link`: the cloud's address and the laptop's service token, all three keys (setup.ts step 4). */
export function readEnvLink(file: string): { ok: true; cloudUrl: string; id: string; secret: string } | { ok: false; problem: 'missing' | 'incomplete' } {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { ok: false, problem: 'missing' };
  }
  const env = Object.fromEntries(text.split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  const cloudUrl = env.QUINA_CLOUD_URL;
  const id = env.CF_ACCESS_CLIENT_ID;
  const secret = env.CF_ACCESS_CLIENT_SECRET;
  if (!cloudUrl || !id || !secret || !/^wss?:\/\//.test(cloudUrl)) return { ok: false, problem: 'incomplete' };
  return { ok: true, cloudUrl, id, secret };
}

/** The cloud's https origin from the link's WebSocket address (as the preflight derives it). */
export const cloudOrigin = (wsUrl: string): string => new URL(wsUrl.replace(/^ws/, 'http')).origin;

/**
 * Where `.env.link` is (until R3's sign-in puts the key in the Keychain): the code's apps/cloud/.env.link, as the CLIs
 * read it, else the data root's `<root>/.env.link` (the app's: its own code is never written to). Without QUINA_ROOT
 * the data root is the code, so it is the code's.
 */
export function envLinkFile(repo: string, root: string): string {
  const inCode = path.join(repo, 'apps', 'cloud', '.env.link');
  return root === repo || fs.existsSync(inCode) ? inCode : path.join(root, '.env.link');
}

/** What `.env.link` gives the children that talk to the cloud (the link, the media pull, the plan), in their env: they
 * read it from the code's apps/cloud/.env.link themselves, which the app doesn't have. */
export function envLinkVars(file: string): Record<string, string> {
  const env = readEnvLink(file);
  return env.ok ? { QUINA_CLOUD_URL: env.cloudUrl, CF_ACCESS_CLIENT_ID: env.id, CF_ACCESS_CLIENT_SECRET: env.secret } : {};
}

/** The media against the manifest (this laptop's copy of the cloud's, written by every pull and push), by size. */
export function mediaFacts(p: Pick<SetupPlaces, 'linkDir' | 'repertoire' | 'roots'>): Omit<SetupFacts['media'], 'step' | 'songsWithoutAudio'> {
  const manifest = readJson(path.join(p.linkDir, `media-manifest-${p.repertoire}.json`)) as { files?: Record<string, { size: number }> } | null;
  const files = manifest?.files ? Object.entries(manifest.files) : [];
  if (!files.length) return { done: false, files: 0, missing: 0, bytes: 0, missingBytes: 0, hasReference: false };
  const roots = new Map(p.roots.map((r) => [r.root, r]));
  let missing = 0;
  let bytes = 0;
  let missingBytes = 0;
  for (const [key, { size }] of files) {
    bytes += size;
    const slash = key.indexOf('/');
    const root = roots.get(key.slice(0, slash));
    const rel = key.slice(slash + 1);
    if (root?.exclude?.(rel)) continue;
    let ok = false;
    if (root) {
      try {
        ok = fs.statSync(path.join(root.dir, rel)).size === size;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      missing += 1;
      missingBytes += size;
    }
  }
  return { done: missing === 0, files: files.length, missing, bytes, missingBytes, hasReference: true };
}

/** The Game plan the relay would serve: the newest of the cloud's copy and the laptop's own (relay/plan.ts). */
export function planFacts(linkDir: string): Omit<SetupFacts['plan'], 'step'> {
  const stored = ['cloud-plan.json', 'local-plan.json']
    .map((f) => readJson(path.join(linkDir, f)) as { savedAtMs?: number; plan?: { title?: string; rounds?: unknown[]; edition?: string } | null } | null)
    .filter((s): s is NonNullable<typeof s> => Boolean(s?.plan && typeof s.savedAtMs === 'number'))
    .sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0))[0];
  const plan = stored?.plan;
  if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.rounds)) return { done: false, title: null, rounds: null, edition: null };
  return { done: true, title: plan.title, rounds: plan.rounds.length, edition: typeof plan.edition === 'string' ? plan.edition : null };
}

/** A Wii remote among the Mac's paired Bluetooth devices (RVL-CNT-01 or -TR, paired with MacWiiPair). */
export function remotePaired(bluetooth: unknown): boolean {
  const controllers = (bluetooth as { SPBluetoothDataType?: Record<string, unknown>[] } | null)?.SPBluetoothDataType ?? [];
  const names = controllers.flatMap((c) =>
    ['device_connected', 'device_not_connected'].flatMap((k) => (Array.isArray(c[k]) ? (c[k] as Record<string, unknown>[]).flatMap((d) => Object.keys(d)) : [])));
  return names.some((n) => /RVL-CNT|Nintendo/i.test(n));
}

export async function systemBluetooth(): Promise<unknown> {
  if (process.platform !== 'darwin') return null;
  try {
    return JSON.parse((await run('system_profiler', ['SPBluetoothDataType', '-json'], { timeout: 10_000, maxBuffer: 4 << 20 })).stdout);
  } catch {
    return null;
  }
}

export async function detectSetup(p: SetupPlaces): Promise<SetupFacts> {
  const disk = fs.statfsSync(p.root);
  const freeBytes = disk.bavail * disk.bsize;
  const env = readEnvLink(envLinkFile(p.repo, p.root));
  let songsWithoutAudio = 0;
  try {
    songsWithoutAudio = p.playable(readJson(p.analysisIndex)).filter((id) => !fs.existsSync(path.join(p.cacheDir, String(id), 'mix.flac'))).length;
  } catch {
    // no analysis index: the media step says the files are missing
  }
  return {
    disk: { step: 'disk', done: freeBytes >= NEED_FREE_BYTES, freeBytes, needBytes: NEED_FREE_BYTES },
    macWiiPair: { step: 'macWiiPair', done: fs.existsSync(path.join(p.applications, 'MacWiiPair.app')) },
    envLink: env.ok
      ? { step: 'envLink', done: true, cloudHost: new URL(cloudOrigin(env.cloudUrl)).host, problem: null }
      : { step: 'envLink', done: false, cloudHost: null, problem: env.problem },
    media: { step: 'media', ...mediaFacts(p), songsWithoutAudio },
    plan: { step: 'plan', ...planFacts(p.linkDir) },
    remotePairing: { step: 'remotePairing', done: remotePaired(await p.bluetooth()) },
  };
}

/** `.env.link` copied in from the file the person chose (D362: by hand, from the organizers' password manager), private,
 * to where envLinkFile reads it. */
export function importEnvLink(from: string, repo: string, root: string): 'ok' | 'unreadable' | 'bad' {
  let text: string;
  try {
    text = fs.readFileSync(from, 'utf8');
  } catch {
    return 'unreadable';
  }
  const target = envLinkFile(repo, root);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = path.join(path.dirname(target), `.env.link.${process.pid}.tmp`);
  fs.writeFileSync(temp, text, { mode: 0o600 });
  if (!readEnvLink(temp).ok) {
    fs.rmSync(temp, { force: true });
    return 'bad';
  }
  fs.renameSync(temp, target);
  fs.chmodSync(target, 0o600);
  return 'ok';
}
