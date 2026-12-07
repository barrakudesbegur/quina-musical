// The activity log's export, for the analysis afterwards (tools/activity/README.md › Analysis):
//   npm run activity -- export [--cloud https://…|--no-cloud] [--game <gameId>] [--home <Quina home>] [--since <ISO time|ms>] [--out <folder>]
// It merges the laptop's rows (<home>/activity/*.ndjson; the home is ~/Library/Application Support/Quina by default) with
// the cloud's (GET /api/activity, with the laptop's service token from apps/cloud/.env.link, as tools/edition does), each
// row once, and writes data/out/activity/<date>/ (or --out): activity.ndjson, journal.ndjson (the Game journal from the
// laptop's own copies: /api/export is for organizers only, never the laptop's token; winners' names left out) and
// queries.sql (this folder's starting DuckDB queries: `duckdb -c ".read queries.sql"` in that folder).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OUT } from '../../apps/show/relay/repertoire.ts';
import { exportDate, fetchCloudRows, mergeRows, readJournal, readLaptopRows, rowsOfGame, writeExport } from './export.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const ENV_LINK = path.join(ROOT, 'apps/cloud/.env.link');
/** Where npm was run from: relative paths are the caller's. */
const CALLER = process.env.INIT_CWD ?? process.cwd();

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const usage = 'usage: npm run activity -- export [--cloud https://…|--no-cloud] [--game <gameId>] [--home <Quina home>] [--since <ISO time|ms>] [--out <folder>]';
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

if (args[0] !== 'export') fail(usage);

const home = path.resolve(CALLER, flag('--home') ?? path.join(os.homedir(), 'Library', 'Application Support', 'Quina'));
const gameId = flag('--game') ?? null;
const sinceText = flag('--since');
const sinceMs = sinceText === undefined ? null : /^\d+$/.test(sinceText) ? Number(sinceText) : Date.parse(sinceText);
if (sinceMs !== null && !Number.isFinite(sinceMs)) fail(`--since ${sinceText}: an ISO time or epoch ms`);

/** The cloud's https origin and the laptop's service token headers, or null for --no-cloud or no cloud known. */
function cloudAccess(): { cloud: string; headers: Record<string, string> } | null {
  if (args.includes('--no-cloud')) return null;
  if (fs.existsSync(ENV_LINK)) process.loadEnvFile(ENV_LINK);
  const wsUrl = process.env.QUINA_CLOUD_URL;
  const given = flag('--cloud');
  if (!given && !wsUrl) return null;
  const cloud = (given ?? (wsUrl as string).replace(/^ws/, 'http').replace(/\/ws\/show$/, '')).replace(/\/+$/, '');
  const id = process.env.CF_ACCESS_CLIENT_ID;
  const secret = process.env.CF_ACCESS_CLIENT_SECRET;
  return { cloud, headers: id && secret ? { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret } : {} };
}

const laptop = readLaptopRows(path.join(home, 'activity'));
console.log(`laptop: ${laptop.rows.length} rows in ${laptop.files} files of ${path.join(home, 'activity')}${laptop.bad ? ` (${laptop.bad} bad lines skipped: ${laptop.firstError})` : ''}`);

let cloudRows: typeof laptop.rows = [];
const access = cloudAccess();
if (!access) console.log('cloud: not asked (--no-cloud, or no --cloud and no QUINA_CLOUD_URL in apps/cloud/.env.link)');
else {
  try {
    const cloud = await fetchCloudRows(access.cloud, access.headers, { sinceMs });
    cloudRows = cloud.rows;
    console.log(`cloud: ${cloud.rows.length} rows from ${access.cloud} in ${cloud.pages} page(s)${cloud.bad ? ` (${cloud.bad} bad lines skipped: ${cloud.firstError})` : ''}`);
  } catch (error) {
    console.error(`cloud: NOT READ (${error instanceof Error ? error.message : String(error)}): the export has the laptop's rows only`);
  }
}

let rows = mergeRows(laptop.rows, cloudRows);
if (sinceMs !== null) rows = rows.filter((r) => r.atMs >= sinceMs);
if (gameId) rows = rowsOfGame(rows, gameId);
const journal = readJournal(home, gameId);
const dir = path.resolve(CALLER, flag('--out') ?? path.join(OUT, 'activity', exportDate(rows, Date.now())));
writeExport(dir, rows, journal.entries, fs.readFileSync(path.join(import.meta.dirname, 'queries.sql'), 'utf8'));
console.log(`wrote ${dir}: ${rows.length} activity rows${gameId ? ` of Game ${gameId}` : ''}, ${journal.entries.length} journal entries (from ${journal.files} files), queries.sql`);
console.log(`  cd "${dir}" && duckdb -c ".read queries.sql"`);
