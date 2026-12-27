// The edition file (D116): one JSON per edition with all it needs, kept in git and sent to the cloud by hand.
//   npm run edition -- build 2026 [--plan data/editions/2026.plan.json] [--out data/editions/2026.json]
//   npm run edition -- check <file> [--repertoire 2026]
//   npm run edition -- upload <file> [--repertoire 2026] [--start "2026-11-27 19:00"] [--cloud https://…] [--yes]
//   npm run edition -- logos <plan file> --from <list.json> [--dir <folder>] [--factor <0–1>] [--cloud https://…] [--yes]
//   npm run edition -- history [<savedAtMs>] [--cloud https://…]
//   npm run edition -- qr [<map file>] [--api https://…/v1] [--event evt_…] [--key cpk_…]
//   npm run edition -- review pull [--repertoire 2026] [--cloud https://…] [--no-commit]
//   npm run edition -- review replay <journal.jsonl> [--repertoire 2026] [--cloud https://…]
//   npm run edition -- review files <journal.jsonl> [--repertoire 2026] [--cloud https://…] [--over ID,ID]
// <file> is a plan source (data/editions/2026.plan.json, a GamePlan), an edition file (checked whole with the
// protocol's checkEdition, then its `plan`), or a backup this tool saved (data/link/backups/…, to undo an upload).
// - build: the plan source, the repertoire's songs with their pools and its printed card types and cards, in one
//   file checked with checkEdition (the cards' songs from their side's pool). Whether it's committed waits on U75.
// - check: the plan as the cloud and the screens read it, and, with a repertoire, each round's card side against
//   its card-types.json and each side's pool against its songs.
// - upload: the same check, then what would change. With --yes it saves the cloud's plan to data/link/backups/
//   (gitignored) and replaces it. --start moves the first round (Begur's time) and the doors an hour before, for
//   a test, without touching the file.
// - logos: each sponsor's prepared sticker file (`--from`: tools/logos' upload.json, whose `sponsors` have `id` and
//   `logoFile`, relative to `--dir`, by default the list's own folder: `sticker/<id>.png`), all shrunk by ONE common
//   factor, the largest at which every file fits the cloud's limit, at most `--factor` (default 1; less, so the phones
//   download less) (D328: the screens draw them all at one zoom, so their relative sizes must stay), and uploaded with
//   their JPEG XL; with --yes, the plan file gets their /media/ paths.
// - history: the plans saves replaced in the cloud (the newest 20: when, size, title, rounds, sponsors); with a
//   savedAtMs, that one saved to data/link/backups/, to restore with `upload <that file> --yes`.
// - qr: the venue's printed QR map (by default data/editions/2026.qr.json) against comandes's public table list of the
//   event (production's Quina 2026 by default: qr.ts LIVE): every table code's id is one of its tables, with the label
//   the map prints. Read-only; it needs the network, so it is never part of the tests.
// - review pull (D630): the hooks' review and the transition notes the Mac app and the relay saved to the cloud, into
//   data/repertoires/<name>/overrides/*.json and transition-notes.jsonl, committed (only those files) unless --no-commit.
//   review replay: a Mac's local journal (<data>/review/<name>/journal.jsonl) sent to the cloud again (review.ts).
//   review files: the repo's own files as a new journal, one new row per song, for `replay` to make them the newest.
//   It stops when the cloud holds a hook somebody chose that a file hasn't, unless --over names the song.
// The cloud and the laptop's service token come from apps/cloud/.env.link, as for the link and the media sync.
// Not yet (U68–U75 are with the user): the cards as uploaded data, a rehearsal reset.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { printedCardTypes, poolSongCounts } from '../../apps/cloud/laptop/preflight/checks.ts';
import { DATA, loadRepertoire } from '../../apps/show/relay/repertoire.ts';
import { checkEdition } from '@quina/protocol';
import { buildEdition } from './build.ts';
import { logoFiles, uploadLogos } from './logos.ts';
import { checkPlan, venueTimeMs, withStart, type PlanContext } from './plan.ts';
import { checkQrMap, fetchLiveTables, LIVE } from './qr.ts';
import { uploadPlan } from './upload.ts';
import { applyReview, commitFiles, decidedElsewhere, fetchReview, filesJournal, replayJournal } from './review.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BACKUPS = path.join(DATA, 'link', 'backups');
const ENV_LINK = path.join(ROOT, 'apps/cloud/.env.link');
/** Where npm was run from: relative paths are the caller's. */
const CALLER = process.env.INIT_CWD ?? process.cwd();

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const usage = [
  'usage: npm run edition -- build <repertoire> [--plan <plan source>] [--out <edition file>]',
  '       npm run edition -- check|upload <file> [--repertoire NAME] [--start "YYYY-MM-DD HH:MM"] [--cloud https://…] [--yes]',
  '       npm run edition -- logos <plan file> --from <list.json> [--dir <folder>] [--factor <0–1>] [--cloud https://…] [--yes]',
  '       npm run edition -- history [<savedAtMs>] [--cloud https://…]',
  '       npm run edition -- qr [<map file>] [--api https://…/v1] [--event evt_…] [--key cpk_…]',
  '       npm run edition -- review pull|replay|files [<journal.jsonl>] [--repertoire NAME] [--cloud https://…] [--no-commit]',
].join('\n');
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(CALLER, file), 'utf8'));
  } catch (error) {
    return fail(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

/** The cloud's https origin and the laptop's service token headers. */
function cloudAccess(): { cloud: string; headers: Record<string, string> } {
  if (fs.existsSync(ENV_LINK)) process.loadEnvFile(ENV_LINK);
  const wsUrl = process.env.QUINA_CLOUD_URL ?? 'ws://localhost:8787/ws/show';
  const cloud = (flag('--cloud') ?? wsUrl.replace(/^ws/, 'http').replace(/\/ws\/show$/, '')).replace(/\/+$/, '');
  const id = process.env.CF_ACCESS_CLIENT_ID;
  const secret = process.env.CF_ACCESS_CLIENT_SECRET;
  return { cloud, headers: id && secret ? { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret } : {} };
}

/** What the plan is checked against: the repertoire's printed card types and its songs' pools. */
function context(name: string | undefined): PlanContext {
  if (!name) return { cardTypes: null };
  const repertoire = loadRepertoire(name);
  const read = (p: string | null | undefined): unknown => (p && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
  const typesFile = repertoire.cardsJson ? path.join(path.dirname(repertoire.cardsJson), 'card-types.json') : null;
  const cardTypes = printedCardTypes(read(typesFile));
  if (!cardTypes) console.warn(`repertoire ${repertoire.name}: no card-types.json beside its cards (${typesFile ?? 'no cardsJson'}), so the sides aren't checked`);
  return { cardTypes, poolSongs: poolSongCounts(read(repertoire.songsJson)) };
}

async function logos(file: string): Promise<void> {
  const from = flag('--from');
  if (!from) return fail(usage);
  const plan = readJson(file) as { sponsors?: { id: string; logo: string | null }[] };
  if (!Array.isArray(plan.sponsors)) fail(`${file}: no sponsors (a plan source has them)`);
  const listFile = path.resolve(CALLER, from);
  const dirFlag = flag('--dir');
  const { files, without } = logoFiles(plan.sponsors!, readJson(from), listFile, dirFlag === undefined ? undefined : path.resolve(CALLER, dirFlag));
  if (without.length) console.warn(`no logo file for ${without.length} sponsor(s): ${without.join(', ')}`);

  const { cloud, headers } = cloudAccess();
  const yes = args.includes('--yes');
  const factorFlag = flag('--factor');
  const maxFactor = factorFlag === undefined ? 1 : Number(factorFlag);
  if (!(maxFactor > 0 && maxFactor <= 1)) return fail(`--factor must be over 0 and at most 1 (got ${factorFlag})`);
  const results = await uploadLogos(files, {
    yes,
    maxFactor,
    post: async (bytes, type, name) => {
      const res = await fetch(`${cloud}/api/media?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...headers, 'content-type': type }, body: bytes, signal: AbortSignal.timeout(30_000) });
      const answer = (await res.json().catch(() => null)) as { path?: string; error?: string } | null;
      if (!res.ok || !answer?.path) throw new Error(`${name}: the cloud refused the logo (HTTP ${res.status}${answer?.error ? `: ${answer.error}` : ''})`);
      return answer.path;
    },
    // As Admin's uploadMediaJxl (packages/ui/data/cloud-plan.ts): a failed JPEG XL doesn't fail the upload, the cloud
    // then serves the PNG at the .jxl path.
    putJxl: async (key, bytes) => {
      const res = await fetch(`${cloud}/api/media/${encodeURIComponent(key)}.jxl`, { method: 'PUT', headers: { ...headers, 'content-type': 'image/jxl' }, body: bytes, signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (!res?.ok) console.warn(`WARN  ${key}.jxl: the cloud refused the JPEG XL (HTTP ${res?.status ?? 'none'}); it serves the PNG there`);
    },
  });
  for (const r of results.filter((r) => r.problem)) console.warn(`WARN  ${r.sponsorId}: ${path.basename(r.file)}: ${r.problem}`);
  const ok = results.filter((r) => !r.problem);
  const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
  const bySize = [...ok].sort((a, b) => a.width * a.height - b.width * b.height);
  const [small, large] = [bySize[0], bySize[bySize.length - 1]];
  const jxls = ok.filter((r) => r.jxlBytes !== null);
  if (small && large) {
    console.log(`factor ${ok[0]!.factor === 1 ? '1' : ok[0]!.factor.toFixed(3)}; largest ${large.sponsorId} ${large.width}×${large.height} ${kb(large.bytes)}, smallest ${small.sponsorId} ${small.width}×${small.height} ${kb(small.bytes)}; heaviest ${kb(Math.max(...ok.map((r) => r.bytes)))}`);
  }
  console.log(`${ok.length} sticker(s), ${kb(ok.reduce((sum, r) => sum + r.bytes, 0))} in all, ${jxls.length} JPEG XL ${kb(jxls.reduce((sum, r) => sum + (r.jxlBytes ?? 0), 0))}, ${yes ? `uploaded to ${cloud}` : 'ready'}.`);
  if (!yes) {
    console.log('Run again with --yes to upload them and write their paths into the plan file.');
    return;
  }
  const paths = new Map(ok.map((r) => [r.sponsorId, r.path]));
  for (const sponsor of plan.sponsors!) if (paths.get(sponsor.id)) sponsor.logo = paths.get(sponsor.id)!;
  fs.writeFileSync(path.resolve(CALLER, file), `${JSON.stringify(plan, null, 2)}\n`);
  console.log(`${file}: ${paths.size} sponsor logo path(s) written.`);
}

function build(name: string): void {
  const repertoire = loadRepertoire(name);
  const planFile = flag('--plan') ?? path.join(ROOT, 'data/editions', `${repertoire.name}.plan.json`);
  const out = path.resolve(CALLER, flag('--out') ?? path.join(ROOT, 'data/editions', `${repertoire.name}.json`));
  const result = buildEdition(repertoire, readJson(planFile));
  for (const warning of result.warnings) console.warn(`WARN  ${warning}`);
  if (!result.ok) {
    for (const error of result.errors) console.error(`ERROR ${error}`);
    return fail(`the edition from repertoire ${repertoire.name} doesn't fit: ${result.errors.length} error(s); nothing was written.`);
  }
  const { edition } = result;
  fs.writeFileSync(out, `${JSON.stringify(edition, null, 2)}\n`);
  console.log(`${path.relative(CALLER, out)}: repertoire ${edition.repertoire}, ${edition.plan.rounds.length} rounds, ${edition.songs.length} songs, ${edition.cards?.length ?? 0} cards${result.warnings.length ? `, ${result.warnings.length} warning(s)` : ''}.`);
}

/** The cloud's replaced plans, or one of them saved as a backup file `upload` takes. */
async function history(version: string | undefined): Promise<void> {
  const { cloud, headers } = cloudAccess();
  const get = async (url: string) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return fail(`${url}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.json() as Promise<unknown>;
  };
  if (version === undefined) {
    const { history: items } = (await get(`${cloud}/api/plan/history`)) as { history: { savedAtMs: number; replacedAtMs: number; bytes: number; title: string | null; rounds: number | null; sponsors: number | null }[] };
    if (!items.length) return void console.log(`${cloud}: no replaced plan kept yet.`);
    const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
    for (const h of items) console.log(`${h.savedAtMs}  saved ${when(h.savedAtMs)}, replaced ${when(h.replacedAtMs)}  ${(h.bytes / 1024).toFixed(1)} KB  «${h.title ?? '?'}», ${h.rounds ?? '?'} round(s), ${h.sponsors ?? '?'} sponsor(s)`);
    return void console.log('To restore one: npm run edition -- history <savedAtMs>, then npm run edition -- upload <the file it writes> --yes');
  }
  if (!/^\d{1,16}$/.test(version)) return fail(usage);
  const kept = await get(`${cloud}/api/plan/history/${version}`);
  fs.mkdirSync(BACKUPS, { recursive: true });
  const file = path.join(BACKUPS, `${new URL(cloud).host.replace(/[^a-z0-9.-]/gi, '_')}-plan-history-${version}.json`);
  fs.writeFileSync(file, `${JSON.stringify({ cloud, ...(kept as object) }, null, 2)}\n`, { mode: 0o600 });
  console.log(`saved to ${file}. To restore it: npm run edition -- upload ${file} --yes`);
}

/** The printed QR map against comandes's live table list (qr.ts). */
async function qr(file: string | undefined): Promise<void> {
  const mapFile = file === undefined || file.startsWith('--') ? path.join(ROOT, 'data/editions/2026.qr.json') : file;
  const map = readJson(mapFile);
  const source = { api: flag('--api') ?? LIVE.api, eventId: flag('--event') ?? LIVE.eventId, clientKey: flag('--key') ?? LIVE.clientKey };
  const tables = await fetchLiveTables(source);
  const check = checkQrMap(map, tables);
  for (const warning of check.warnings) console.warn(`WARN  ${warning}`);
  for (const error of check.errors) console.error(`ERROR ${error}`);
  if (check.errors.length > 0) return fail(`${mapFile}: ${check.errors.length} printed QR(s) don't match ${source.eventId}'s tables.`);
  console.log(`${mapFile}: all ${check.matched} table codes match ${source.eventId}'s ${tables.length} tables (ids and labels); ${check.unplaced} backup cards not on the map.`);
}

/** The cloud's review into the repo, or a Mac's journal back into the cloud (review.ts). */
async function review(what: string | undefined, journal: string | undefined): Promise<void> {
  const repertoire = loadRepertoire(flag('--repertoire') ?? '2026');
  const { cloud, headers } = cloudAccess();
  if (what === 'files') {
    if (!journal || journal.startsWith('--')) return fail(usage);
    const over = new Set((flag('--over') ?? '').split(',').map(Number));
    const lost = decidedElsewhere(await fetchReview(cloud, headers, repertoire.name), repertoire.overridesDir).filter((x) => !over.has(x.songId));
    for (const x of lost) console.error(`song ${x.songId}: the cloud has ${x.hooks.join(', ')} (${x.version}, ${x.at}), not in the repo's file`);
    if (lost.length) return fail('Bring those into the files first, or name the songs whose files win: --over ID,ID');
    const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const rows = filesJournal(repertoire.overridesDir, { device: 'repo-files', version: `edition review files ${head}` }, Date.now());
    fs.writeFileSync(path.resolve(CALLER, journal), rows.map((r) => `${JSON.stringify(r)}\n`).join(''), { flag: 'wx' });
    return void console.log(`${journal}: ${rows.length} song(s), nothing sent. Next: npm run edition -- review replay ${journal}`);
  }
  if (what === 'replay') {
    if (!journal || journal.startsWith('--')) return fail(usage);
    const r = await replayJournal(path.resolve(CALLER, journal), cloud, headers, repertoire.name);
    for (const line of r.refused) console.warn(`REFUSED ${line}`);
    return void console.log(`${cloud}: ${r.sent} row(s) sent, ${r.duplicates} it had already, ${r.refused.length} refused.`);
  }
  if (what !== 'pull') return fail(usage);
  // The cloud's rows replace the files whatever their age: a decision only in the files (the preview's) would be lost.
  const unsaved = execFileSync('git', ['status', '--porcelain', '--', repertoire.overridesDir], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (unsaved) return fail(`Some hook files here aren't committed. Commit them, and send them with «review files», before a pull:\n${unsaved}`);
  const state = await fetchReview(cloud, headers, repertoire.name);
  const notesFile = path.join(DATA, 'repertoires', repertoire.name, 'transition-notes.jsonl');
  const r = applyReview(state, { repertoire: repertoire.name, overridesDir: repertoire.overridesDir, notesFile });
  console.log(`${cloud}: ${Object.keys(state.hooks).length} song(s) decided, ${state.notes.length} note(s); here ${r.written} override(s) written, ${r.removed} removed, ${r.unchanged} unchanged, ${r.notesAdded} note(s) added.`);
  if (args.includes('--no-commit') || !r.changed.length) return;
  const inRepo = r.changed.filter((f) => !path.relative(ROOT, f).startsWith('..'));
  const songs = r.written + r.removed;
  if (commitFiles(ROOT, inRepo, `Review pull (D630): ${songs} song(s)' hook decisions and ${r.notesAdded} transition note(s) from the cloud's review store (${new URL(cloud).host})`)) {
    console.log(`committed ${inRepo.length} file(s): git log -1 --stat`);
  }
}

const isEditionFile = (json: unknown): boolean => Boolean(json) && typeof json === 'object' && 'songs' in (json as object) && 'repertoire' in (json as object);

async function main(): Promise<void> {
  const [action, file] = args;
  if (action === 'history') return history(file?.startsWith('--') ? undefined : file);
  if (action === 'qr') return qr(file);
  if (action === 'review') return review(file, args[2]);
  if (!file || (action !== 'build' && action !== 'check' && action !== 'upload' && action !== 'logos')) return fail(usage);
  if (action === 'logos') return logos(file);
  if (action === 'build') return build(file);

  const json = readJson(file);
  if (isEditionFile(json)) {
    // A built edition is checked whole (songs, cards against their pools) before its plan goes anywhere.
    const whole = checkEdition(json);
    for (const warning of whole.warnings) console.warn(`WARN  ${warning}`);
    if (!whole.ok) {
      for (const error of whole.errors) console.error(`ERROR ${error}`);
      return fail(`${file}: ${whole.errors.length} error(s); nothing was sent.`);
    }
  }
  const report = checkPlan(json, context(flag('--repertoire')));
  for (const warning of report.warnings) console.warn(`WARN  ${warning}`);
  for (const error of report.errors) console.error(`ERROR ${error}`);
  if (!report.plan || report.errors.length > 0) return fail(`${file}: ${report.errors.length} error(s); nothing was sent.`);
  let plan = report.plan;
  console.log(`${file}: the plan passes (${plan.rounds.length} rounds${report.warnings.length ? `, ${report.warnings.length} warning(s)` : ''}).`);
  if (action === 'check') return;

  const start = flag('--start');
  if (start !== undefined) {
    const startAtMs = venueTimeMs(start);
    if (startAtMs === null) return fail(`--start "${start}": give Begur's local time as YYYY-MM-DD HH:MM`);
    plan = withStart(plan, startAtMs);
  }
  const { cloud, headers } = cloudAccess();
  await uploadPlan({ cloud, headers, plan, backupDir: BACKUPS, yes: args.includes('--yes') });
}

await main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
