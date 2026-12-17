// Put this deploy's new hashed files in R2 before the deploy itself (src/domain/shared-build.ts says why): the servers
// still on the version before then answer the new page's files from there.
//   node scripts/share-build.ts [--dry-run]      (inside `npm run deploy`, after scripts/assets.ts and before wrangler)
// Only what earlier deploys haven't put there (build/index.json lists it): about 20 files for a UI change, every one the
// first time. A file that fails stops the deploy: without it phones could go blank.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { SHARED_INDEX_KEY, sharedFile, sharedHeaders, type SharedFile } from '../src/domain/shared-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const BUCKET = 'quina-media';
const PARALLEL = 6;
const WRANGLER = path.join(path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');
const run = promisify(execFile);

export interface FileToShare extends SharedFile {
  file: string;
}

/** The build's hashed files that aren't shared yet, by key. */
export function filesToShare(dist: string, shared: ReadonlySet<string>): FileToShare[] {
  const assets = path.join(dist, 'assets');
  return fs
    .readdirSync(assets, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .flatMap((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      const found = sharedFile(`/${path.relative(dist, file).split(path.sep).join('/')}`);
      return found && !shared.has(found.key) ? [{ ...found, file }] : [];
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** The keys an index names; none from one that can't be read (then everything goes up again, which changes nothing). */
export function readIndex(text: string): Set<string> {
  try {
    const { keys } = JSON.parse(text) as { keys?: unknown };
    return new Set(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

const wrangler = (...args: string[]): string[] => [WRANGLER, 'r2', 'object', ...args, '--remote'];
const options = { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } };

async function put({ key, file, contentType }: FileToShare, cacheControl: string): Promise<void> {
  const args = wrangler('put', `${BUCKET}/${key}`, '--file', file, '--content-type', contentType, '--cache-control', cacheControl);
  // One more try: an upload now and then meets a passing error.
  await run(process.execPath, args, options).catch(() => run(process.execPath, args, options));
}

async function main(): Promise<void> {
  let index = '';
  try {
    index = execFileSync(process.execPath, wrangler('get', `${BUCKET}/${SHARED_INDEX_KEY}`, '--pipe'), { ...options, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    // The first deploy that shares its files: there is no index yet.
  }
  const shared = readIndex(index);
  const files = filesToShare(path.join(ROOT, 'dist'), shared);
  if (process.argv.includes('--dry-run')) return void console.log(`would share ${files.length} files (${shared.size} are there): ${files.map((f) => f.key).join(', ')}`);
  const queue = [...files];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await put(next, sharedHeaders(next)['cache-control'] as string);
    }),
  );
  if (files.length > 0) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'quina-share-')), 'index.json');
    fs.writeFileSync(file, JSON.stringify({ keys: [...shared, ...files.map((f) => f.key)].sort() }));
    await put({ key: SHARED_INDEX_KEY, file, contentType: 'application/json' }, 'no-store');
  }
  console.log(`shared build files: ${files.length} new in R2, ${shared.size} there already`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(`the build's files could not be shared, so nothing was deployed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
