// What this laptop has, step by step (D362's «Prepara aquest portàtil»): each check reads files and the system only,
// quickly and without the network, so the app can run it at every launch and after every step. Running the steps (the
// media pull, the plan, MacWiiPair) is run.ts's. The app carries its own Node, packages and pages (D381): those are
// never steps (a checkout's own, for developers, is tools/laptop/setup.ts's).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { mediaDirHas, planMediaGaps, planMediaPaths } from '../../../cloud/laptop/plan-media.ts';
import { CLOUD_PLAN_FILE, LOCAL_PLAN_FILE, newestPlan, readStoredPlan } from '../../../show/relay/plan.ts';
import type { RepertoireProblem, SetupFacts } from '../world.ts';

const run = promisify(execFile);

export const NEED_FREE_BYTES = 10e9;
/** And once they are all here: room for a night's journal and logs, the least the checks take too (preflight
 * diskCheck). It asked for the 10 GB still, and a Mac that filled up (its own swap files are enough) could not start its
 * show again. */
export const NIGHT_FREE_BYTES = 1e9;
export const needFree = (media: { done: boolean }): number => (media.done ? NIGHT_FREE_BYTES : NEED_FREE_BYTES);

/** Where each step looks. Paths, so a test can point every one at a scratch folder. */
export interface SetupPlaces {
  /** The data root (QUINA_ROOT, else the repo): the disk step measures its volume, where the media goes. */
  root: string;
  /** «Vincula amb el núvol»: the supervisor knows it (the key it holds, else `.env.link`, and /api/ping's answer:
   * cloud-key.ts cloudKeyFact). */
  cloudKey: SetupFacts['cloudKey'];
  /** The cloud link's folder (data/link, or QUINA_LINK_DIR): the media manifest, the Game plan. */
  linkDir: string;
  /** The night's repertoire: the downloaded plan's, when this app has it (repertoireOf, D633); else null and why. */
  repertoire: string | null;
  repertoireProblem: RepertoireProblem | null;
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

/** The media against the manifest (this laptop's copy of the cloud's, written by every pull and push), by size. */
export function mediaFacts(p: Pick<SetupPlaces, 'linkDir' | 'repertoire' | 'repertoireProblem' | 'roots'>): Omit<SetupFacts['media'], 'step' | 'songsWithoutAudio'> {
  const none = { repertoire: p.repertoire, problem: p.repertoireProblem, done: false, files: 0, missing: 0, bytes: 0, missingBytes: 0, hasReference: false };
  if (p.repertoire === null || p.repertoireProblem !== null) return none;
  const manifest = readJson(path.join(p.linkDir, `media-manifest-${p.repertoire}.json`)) as { files?: Record<string, { size: number }> } | null;
  const files = manifest?.files ? Object.entries(manifest.files) : [];
  if (!files.length) return none;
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
  return { repertoire: p.repertoire, problem: null, done: missing === 0, files: files.length, missing, bytes, missingBytes, hasReference: true };
}

type StoredPlanFile = { savedAtMs?: number; plan?: { title?: string; rounds?: unknown[]; edition?: string; repertoire?: unknown } | null };

/** The newest of the cloud's copy of the plan and the laptop's own, as stored (relay/plan.ts), or null. */
function storedPlan(linkDir: string): StoredPlanFile['plan'] {
  return [CLOUD_PLAN_FILE, LOCAL_PLAN_FILE]
    .map((f) => readJson(path.join(linkDir, f)) as StoredPlanFile | null)
    .filter((s): s is StoredPlanFile => Boolean(s?.plan && typeof s.savedAtMs === 'number'))
    .sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0))[0]?.plan ?? null;
}

/**
 * The night's repertoire (D633, Q17: the plan names it and the app follows): the one the downloaded plan names, when
 * `available` (this app's data/repertoires) has it. Else null, and why: no plan yet, a plan naming none, or a repertoire
 * this app lacks.
 */
export function repertoireOf(linkDir: string, available: readonly string[]): { repertoire: string | null; problem: RepertoireProblem | null } {
  const plan = storedPlan(linkDir);
  if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.rounds)) return { repertoire: null, problem: 'noPlan' };
  const name = typeof plan.repertoire === 'string' && plan.repertoire ? plan.repertoire : null;
  if (!name) return { repertoire: null, problem: 'noRepertoire' };
  return { repertoire: name, problem: available.includes(name) ? null : 'unknownRepertoire' };
}

/** The Game plan the relay would serve: the newest of the cloud's copy and the laptop's own (relay/plan.ts), and its
 * images in the link's copy as the preflight's «Logos i imatges» reads them. */
export function planFacts(linkDir: string): Omit<SetupFacts['plan'], 'step'> {
  const served = newestPlan(readStoredPlan(path.join(linkDir, CLOUD_PLAN_FILE)), readStoredPlan(path.join(linkDir, LOCAL_PLAN_FILE))).plan;
  const paths = served ? planMediaPaths(served) : [];
  const gaps = planMediaGaps(paths, mediaDirHas(linkDir));
  const images = { images: paths.length, imagesMissing: gaps.missing.length, jxlMissing: gaps.jxl.length };
  const plan = storedPlan(linkDir);
  if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.rounds)) return { done: false, title: null, rounds: null, edition: null, repertoire: null, ...images };
  return {
    done: true, title: plan.title, rounds: plan.rounds.length, edition: typeof plan.edition === 'string' ? plan.edition : null,
    repertoire: typeof plan.repertoire === 'string' && plan.repertoire ? plan.repertoire : null, ...images,
  };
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
  let songsWithoutAudio = 0;
  try {
    if (p.repertoire !== null && p.repertoireProblem === null) songsWithoutAudio = p.playable(readJson(p.analysisIndex)).filter((id) => !fs.existsSync(path.join(p.cacheDir, String(id), 'mix.flac'))).length;
  } catch {
    // no analysis index: the media step says the files are missing
  }
  const media = mediaFacts(p);
  const needBytes = needFree(media);
  return {
    disk: { step: 'disk', done: freeBytes >= needBytes, freeBytes, needBytes },
    macWiiPair: { step: 'macWiiPair', done: fs.existsSync(path.join(p.applications, 'MacWiiPair.app')) },
    cloudKey: p.cloudKey,
    media: { step: 'media', ...media, songsWithoutAudio },
    plan: { step: 'plan', ...planFacts(p.linkDir) },
    remotePairing: { step: 'remotePairing', done: remotePaired(await p.bluetooth()) },
  };
}
