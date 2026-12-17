// The load test's own cloud: a Worker named quina-loadtest, built from this checkout's source and the player's built
// files, with its own GameRoom, its own D1 and its own hostname, so nothing it does reaches the night's.
//   npm run loadtest:cloud -- up [--dist loadtest/out/dist] [--dry-run]    create the D1, deploy, wait until it answers
//   npm run loadtest:cloud -- down                                        delete the Worker, its GameRoom and the D1
// wrangler.loadtest.jsonc (gitignored) is written from wrangler.jsonc each time: the same compatibility date, bindings,
// migration, assets' rules and deploy strategy; only the names, the hostname and the edition change, and what a load
// test must not have is left out: R2 (the repertoire's bucket), the hourly Cron and the pushes' keys. No comandes secret
// and no ordering link exist there, so it never calls comandes.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { LIVE_ORIGIN } from '../scripts/carry-live.ts';
import { LOADTEST } from './target.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
/** Gitignored: the built files to serve, the run's key, the reports' raw numbers. */
export const OUT = path.join(ROOT, 'loadtest/out');
export const DIST = path.join(OUT, 'dist');
export const CONFIG = path.join(ROOT, 'wrangler.loadtest.jsonc');
/** A database id for a config that isn't deployed. */
const NO_DATABASE = '00000000-0000-0000-0000-000000000000';
const KEY_FILE = path.join(OUT, 'key.json');
const WRANGLER = path.join(path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');

/** The load test's wrangler config, from the night's. `databaseId`: its own D1 (any id locally). */
export function loadtestConfig(source: string, { databaseId, dist }: { databaseId: string; dist: string }): Record<string, unknown> {
  const { config, error } = ts.parseConfigFileTextToJson('wrangler.jsonc', source) as { config?: Record<string, unknown>; error?: ts.Diagnostic };
  if (!config || error) throw new Error('wrangler.jsonc could not be read');
  const { r2_buckets: _bucket, triggers: _cron, ...kept } = config;
  return {
    ...kept,
    name: LOADTEST.worker,
    main: 'loadtest/worker.ts',
    routes: [{ pattern: LOADTEST.host, custom_domain: true }],
    vars: { EDITION: LOADTEST.edition, VAPID_PUBLIC_KEY: '', VAPID_SUBJECT: `https://${LOADTEST.host}` },
    assets: { ...(config.assets as Record<string, unknown>), directory: dist },
    d1_databases: [{ binding: 'ORDERING_DB', database_name: LOADTEST.database, database_id: databaseId, migrations_dir: 'migrations/ordering' }],
  };
}

export function writeConfig(options: { databaseId: string; dist: string }): string {
  const config = loadtestConfig(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'), options);
  fs.writeFileSync(CONFIG, `// Written by loadtest/cloud.ts from wrangler.jsonc. Not for the night.\n${JSON.stringify(config, null, 2)}\n`);
  return CONFIG;
}

/** The built files a phone gets: whole (the player, its worker, the cards), never the tests' placeholder page. */
export function checkDist(dist: string): void {
  for (const file of ['version.json', 'index.html', 'player-sw.js', 'cards/cards.json', 'assets/covers']) {
    if (fs.existsSync(path.join(dist, file))) continue;
    throw new Error(`${dist} has no ${file}: put the deployed build there (cp -Rc <the worktree that deployed>/apps/cloud/dist ${DIST}), or name one with --dist`);
  }
}

/** The key `up` made for the deployed Worker's private routes. */
export function readKey(): string {
  if (!fs.existsSync(KEY_FILE)) throw new Error(`no ${KEY_FILE}: deploy the load test's cloud first (npm run loadtest:cloud -- up)`);
  return (JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')) as { LOADTEST_KEY: string }).LOADTEST_KEY;
}

const wrangler = (args: string[], stdio: 'inherit' | 'pipe' = 'inherit'): string =>
  String(execFileSync(process.execPath, [WRANGLER, ...args], { cwd: ROOT, stdio: stdio === 'inherit' ? 'inherit' : ['ignore', 'pipe', 'inherit'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }) ?? '');

const databases = (): { uuid: string; name: string }[] => JSON.parse(wrangler(['d1', 'list', '--json'], 'pipe')) as { uuid: string; name: string }[];

async function up(dist: string, dryRun: boolean): Promise<void> {
  checkDist(dist);
  const version = (text: string) => (JSON.parse(text) as { pages: { player: string } }).pages.player;
  const mine = version(fs.readFileSync(path.join(dist, 'version.json'), 'utf8'));
  if (dryRun) {
    writeConfig({ databaseId: NO_DATABASE, dist });
    wrangler(['deploy', '--config', CONFIG, '--dry-run']);
    return;
  }
  const live = version(await (await fetch(`${LIVE_ORIGIN}/version.json`)).text());
  console.log(mine === live ? `player ${mine}: the build phones get now` : `WARNING: this folder's player is ${mine}, the live one ${live}: copy the deployed dist/ for a test of today's phones`);
  // With its own config, so wrangler's offer to write the new binding into one can't touch the night's wrangler.jsonc.
  writeConfig({ databaseId: NO_DATABASE, dist });
  if (!databases().some((d) => d.name === LOADTEST.database)) wrangler(['d1', 'create', LOADTEST.database, '--jurisdiction', 'eu', '--config', CONFIG]);
  const database = databases().find((d) => d.name === LOADTEST.database);
  if (!database) throw new Error(`no D1 named ${LOADTEST.database} after making it`);
  writeConfig({ databaseId: database.uuid, dist });
  wrangler(['d1', 'migrations', 'apply', 'ORDERING_DB', '--remote', '--config', CONFIG]);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(KEY_FILE, JSON.stringify({ LOADTEST_KEY: randomBytes(32).toString('hex') }), { mode: 0o600 });
  wrangler(['deploy', '--config', CONFIG, '--secrets-file', KEY_FILE]);
  console.log(`waiting for https://${LOADTEST.host} (a new hostname's certificate can take a few minutes)`);
  for (const deadline = Date.now() + 15 * 60_000; Date.now() < deadline; await new Promise((resolve) => setTimeout(resolve, 10_000))) {
    const health = await fetch(`https://${LOADTEST.host}/api/health`).then((r) => r.json() as Promise<{ edition?: string }>, () => null);
    if (health?.edition !== LOADTEST.edition) continue;
    console.log(`ready: npm run loadtest -- --target https://${LOADTEST.host}`);
    return;
  }
  throw new Error('it does not answer yet: try the run in a few minutes, or undo with `npm run loadtest:cloud -- down`');
}

async function down(): Promise<void> {
  // Named twice, by its own config and by --name: this command can only ever delete the load test's, never quina-cloud.
  writeConfig({ databaseId: databases().find((d) => d.name === LOADTEST.database)?.uuid ?? NO_DATABASE, dist: DIST });
  try {
    wrangler(['delete', '--config', CONFIG, '--name', LOADTEST.worker]);
  } catch {
    console.log(`the Worker ${LOADTEST.worker} was not deleted (never deployed, or wrangler's reason above)`);
  }
  if (databases().some((d) => d.name === LOADTEST.database)) wrangler(['d1', 'delete', LOADTEST.database, '--config', CONFIG]);
  for (const file of [KEY_FILE, CONFIG]) fs.rmSync(file, { force: true });
  const answers = await fetch(`https://${LOADTEST.host}/api/health`).then((r) => r.ok, () => false);
  console.log(answers ? `${LOADTEST.host} still answers: look again in a minute` : `${LOADTEST.host} no longer answers`);
  console.log(`Look once in the dashboard: barrakudesbegur.org › DNS has no ${LOADTEST.worker} record left, and SSL/TLS › Edge Certificates may keep its certificate (harmless; delete it there).`);
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  const at = rest.indexOf('--dist');
  if (command === 'up') await up(at >= 0 ? path.resolve(rest[at + 1] as string) : DIST, rest.includes('--dry-run'));
  else if (command === 'down') await down();
  else {
    console.error('npm run loadtest:cloud -- up [--dist <folder>] [--dry-run] | down');
    process.exitCode = 1;
  }
}
