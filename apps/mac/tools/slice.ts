// The app's own copy of the checkout (D379, D381): Contents/Resources/app, a slice of the repo with the same layout
// holding everything the app runs, so the person opens the .app and nothing else (no clone, no npm, no env vars).
//   - the code the entries need, found with esbuild's metafile (the sources stay .ts: the app's Node runs them);
//   - the build stamp's sources (relay/build-stamp.ts), so the relay and the preflight see apps/show/dist as fresh;
//   - apps/show/dist, the pages (built by build.ts just before);
//   - data/repertoires' manifests and songs lists (no overrides: the media pull brings them), data/projectors.json;
//   - apps/mac/fixtures (the app's --fixture and --snapshot-index runs read them);
//   - every package.json above those files (Node reads "type": "module" there);
//   - a production node_modules: the packages the code imports and their dependencies, from package-lock.json, with
//     only darwin-arm64's native binaries, and @quina/* as relative links into the slice.
// Never in it: npm, tools/prep, `.env.link`, `.dev.vars`, data/{media,out,cache,link}, docs, tests (sliceProblems).
// The list is pure but for reading the checkout; writeSlice copies it. Tested in slice.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { sourceHashes } from '../../show/relay/build-stamp.ts';

/** What the app runs: the supervisor, and everything it starts. The preflight runs inside the supervisor. */
export const SLICE_ENTRIES: readonly string[] = [
  'apps/mac/supervisor/main.ts',
  // Preloaded into the supervisor's forked children (children/children.ts).
  'apps/mac/supervisor/children/exit-with-parent.ts',
  // The show process (children/show.ts) and its Blend workers (night/stretch-pool.ts, by URL).
  'apps/show/night/main.ts',
  'apps/show/night/stretch-worker.ts',
  // The cloud link, and «Prepara»'s media pull and plan (setup/run.ts).
  'apps/cloud/laptop/main.ts',
  'apps/cloud/laptop/media.ts',
];

/** Imported only on a path the app never takes: the relay loads Vite only without --dist (the show always serves the
 * build). */
export const DEV_ONLY_IMPORTS: ReadonlySet<string> = new Set(['vite']);

/** The pages: built into the checkout, copied whole. */
export const DIST = 'apps/show/dist';

export interface ModuleCopy {
  /** Its folder in the checkout and in the slice (the same path: node_modules/ws, apps/show/node_modules/x). */
  dir: string;
}

export interface SliceList {
  /** Repo-relative files, sorted. */
  files: string[];
  /** Repo-relative folders copied whole. */
  dirs: string[];
  /** The production packages, by their node_modules folder. */
  modules: ModuleCopy[];
  /** Links to make: node_modules/@quina/<name> → its workspace folder, relative. */
  links: { path: string; target: string }[];
}

const posix = (p: string): string => p.split(path.sep).join('/');

/** The entries' code: the repo files the metafile lists, the npm packages they import by name (dev-only ones aside), and
 * the workspaces (@quina/*) they import by name. */
export async function codeGraph(repo: string, entries: readonly string[] = SLICE_ENTRIES): Promise<{ files: string[]; packages: { name: string; from: string }[]; workspaces: string[] }> {
  const { build } = await import('esbuild');
  const packages = new Map<string, { name: string; from: string }>();
  const workspaces = new Set<string>();
  const result = await build({
    absWorkingDir: repo,
    entryPoints: [...entries],
    bundle: true,
    write: false,
    metafile: true,
    platform: 'node',
    format: 'esm',
    outdir: path.join(repo, '.slice-out'),
    logLevel: 'silent',
    plugins: [{
      name: 'packages',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (a) => {
          if (a.path.startsWith('node:')) return { external: true };
          const name = packageName(a.path);
          // The workspaces: esbuild follows them into packages/ (their links resolve there), so their files are listed.
          if (name.startsWith('@quina/')) {
            workspaces.add(name);
            return undefined;
          }
          if (!DEV_ONLY_IMPORTS.has(name)) packages.set(`${name} ${posix(path.relative(repo, a.resolveDir))}`, { name, from: posix(path.relative(repo, a.resolveDir)) });
          return { external: true };
        });
      },
    }],
  });
  const files = Object.keys(result.metafile.inputs).map(posix).filter((f) => !f.startsWith('node_modules/'));
  return { files: files.sort(), packages: [...packages.values()], workspaces: [...workspaces].sort() };
}

/** `ws` → ws, `@echogarden/rubberband-wasm/rubberband.wasm` → @echogarden/rubberband-wasm. */
export function packageName(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
}

interface LockEntry {
  version?: string;
  link?: boolean;
  resolved?: string;
  dev?: boolean;
  optional?: boolean;
  os?: string[];
  cpu?: string[];
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

/** Where Node finds `name` from the folder `from` (repo-relative): the nearest node_modules/<name> going up, as npm
 * laid it out (package-lock.json's keys). */
export function lockLocation(lock: Record<string, LockEntry>, from: string, name: string): string | null {
  const parts = from ? from.split('/') : [];
  for (let i = parts.length; i >= 0; i -= 1) {
    if (i > 0 && parts[i - 1] === 'node_modules') continue;
    const key = [...parts.slice(0, i), 'node_modules', name].join('/');
    if (lock[key]) return key;
  }
  return null;
}

const forDarwinArm64 = (e: LockEntry): boolean =>
  (!e.os || e.os.some((o) => o === 'darwin' || o === '!win32')) && (!e.cpu || e.cpu.includes('arm64'));

/**
 * The packages the code needs at run time: those it imports, and theirs (dependencies, the optional ones this Mac can
 * load, and required peers), each at the folder npm installed it in. A package the lock doesn't list is an error: the
 * checkout's install is out of date.
 */
export function productionModules(lock: Record<string, LockEntry>, imports: readonly { name: string; from: string }[]): string[] {
  const out = new Set<string>();
  const visit = (from: string, name: string, required: boolean) => {
    const key = lockLocation(lock, from, name);
    if (!key) {
      if (required) throw new Error(`${name} (imported from ${from || 'the repo'}) is not in package-lock.json: run npm ci`);
      return;
    }
    const entry = lock[key]!;
    if (entry.link) throw new Error(`${name} is a workspace link (${key}): the code imports it as a package`);
    if (!forDarwinArm64(entry) || out.has(key)) return;
    out.add(key);
    for (const dep of Object.keys(entry.dependencies ?? {})) visit(key, dep, true);
    for (const dep of Object.keys(entry.optionalDependencies ?? {})) visit(key, dep, false);
    for (const dep of Object.keys(entry.peerDependencies ?? {})) if (!entry.peerDependenciesMeta?.[dep]?.optional) visit(key, dep, true);
  };
  for (const i of imports) visit(i.from, i.name, true);
  return [...out].sort();
}

const PLATFORMS = /(?:^|[-_.])(darwin|macos|linux|linuxmusl|win32|windows|freebsd|openbsd|netbsd|android|sunos|aix)(?=[-_.]|$)/i;
const ARCHS = /(?:^|[-_.])(x64|x86_64|arm64|aarch64|arm|armv7|armhf|ia32|x86|ppc64|ppc64le|s390x|riscv64|loong64|mips64el|universal)(?=[-_.]|$)/i;
const DOCS = /\.(md|markdown|d\.ts|d\.mts|d\.cts|map)$/i;

/**
 * Whether a file or folder inside a package stays in the app: a native build for another platform goes (a name with a
 * platform and an architecture, as node-web-audio-api.linux-x64-gnu.node or prebuilds/HID-win32-x64), and so do docs,
 * type declarations and source maps. Only darwin-arm64 (or universal) builds stay.
 */
export function keepInPackage(rel: string): boolean {
  for (const segment of rel.split('/')) {
    const platform = PLATFORMS.exec(segment)?.[1]?.toLowerCase();
    const arch = ARCHS.exec(segment)?.[1]?.toLowerCase();
    if (platform && arch && !((platform === 'darwin' || platform === 'macos') && (arch === 'arm64' || arch === 'aarch64' || arch === 'universal'))) return false;
  }
  return !DOCS.test(rel);
}

/** The data the app ships: the projector presets, and each repertoire manifest with its songs list. */
export function dataFiles(repo: string): string[] {
  const out = ['data/projectors.json'];
  const dir = path.join(repo, 'data', 'repertoires');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    out.push(`data/repertoires/${f}`);
    const songs = (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { songsJson?: unknown }).songsJson;
    if (typeof songs === 'string' && !path.isAbsolute(songs) && fs.existsSync(path.join(repo, songs))) out.push(posix(path.normalize(songs)));
  }
  return out;
}

/** The regular files under `dir` (repo-relative). Links inside it are never followed: a stray one (main's
 * node_modules/ws/ws once linked to itself) would copy a package into itself. */
function listDir(repo: string, dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(repo, rel), { withFileTypes: true })) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(child);
      else if (e.isFile()) out.push(child);
    }
  };
  walk(dir);
  return out;
}

/** Every package.json from each file's folder up to the repo (Node reads the module type there). */
export function packageJsons(repo: string, files: readonly string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    let dir = path.posix.dirname(f);
    for (;;) {
      const pj = dir === '.' ? 'package.json' : `${dir}/package.json`;
      if (fs.existsSync(path.join(repo, pj))) out.add(pj);
      if (dir === '.') break;
      dir = path.posix.dirname(dir);
    }
  }
  return [...out];
}

/** What the slice holds, from the checkout as it is (its working tree, as the pages were built from). */
export async function sliceList(repo: string): Promise<SliceList> {
  const code = await codeGraph(repo);
  const stamp = Object.keys(sourceHashes(repo));
  const lock = (JSON.parse(fs.readFileSync(path.join(repo, 'package-lock.json'), 'utf8')) as { packages: Record<string, LockEntry> }).packages;
  const links = code.workspaces.map((name) => {
    const target = lock[`node_modules/${name}`]?.resolved;
    if (!target) throw new Error(`${name}: no workspace in package-lock.json`);
    return { path: `node_modules/${name}`, target: posix(path.relative(path.posix.dirname(`node_modules/${name}`), target)) };
  });
  const files = new Set([...code.files, ...stamp, ...dataFiles(repo), ...listDir(repo, 'apps/mac/fixtures')]);
  for (const pj of packageJsons(repo, [...files])) files.add(pj);
  return {
    files: [...files].sort(),
    dirs: [DIST],
    modules: productionModules(lock, code.packages).map((dir) => ({ dir })),
    links,
  };
}

/** Paths that must never be in the app, with why. */
const NEVER: readonly [RegExp, string][] = [
  [/(^|\/)\.env\.link$/, "the laptop's cloud key"],
  [/(^|\/)\.dev\.vars$/, "the cloud's development secrets"],
  [/(^|\/)\.env(\.|$)/, 'an env file'],
  [/^tools\//, 'the preparation and developer tools'],
  [/^data\/(media|out|cache|link)\//, "the data root's (the media pull brings it)"],
  [/^data\/repertoires\/[^/]+\/overrides\//, 'the overrides (the media pull brings them)'],
  [/^docs\//, 'the docs'],
  [/(^|\/)tests?\/|\.test\.ts$/, 'a test'],
  [/(^|\/)node_modules\/(npm|npx|corepack)(\/|$)/, 'npm'],
  [/^legacy\//, "last year's app"],
];

/** Each path in the list that must never be in the app, with the first reason (empty when the list is clean). */
export function sliceProblems(paths: readonly string[]): string[] {
  return paths.flatMap((p) => {
    const why = NEVER.find(([re]) => re.test(p))?.[1];
    return why ? [`${p}: ${why}`] : [];
  });
}

/** Copies the slice into `dest` (made fresh). Files are APFS clones where the volume allows. Returns the bytes copied. */
export function writeSlice(repo: string, dest: string, list: SliceList): number {
  const problems = sliceProblems([...list.files, ...list.dirs, ...list.modules.map((m) => m.dir)]);
  if (problems.length) throw new Error(`the app's slice holds what it never may:\n  ${problems.join('\n  ')}`);
  fs.rmSync(dest, { recursive: true, force: true });
  let bytes = 0;
  const copy = (rel: string) => {
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(repo, rel), to, fs.constants.COPYFILE_FICLONE);
    bytes += fs.statSync(to).size;
  };
  for (const f of list.files) copy(f);
  for (const d of list.dirs) {
    if (!fs.existsSync(path.join(repo, d))) throw new Error(`${d} is missing: build the pages first`);
    for (const f of listDir(repo, d)) copy(f);
  }
  for (const m of list.modules) {
    // A package's own nested node_modules are packages of their own (listed apart when needed).
    for (const f of listDir(repo, m.dir).filter((f) => {
      const rel = f.slice(m.dir.length + 1);
      return !rel.split('/').includes('node_modules') && keepInPackage(rel);
    })) copy(f);
  }
  for (const l of list.links) {
    const at = path.join(dest, l.path);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.symlinkSync(l.target, at);
  }
  return bytes;
}
