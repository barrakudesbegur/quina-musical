// A fix during the event, when the ordinary release (10 to 50 minutes: two rounds of checks, GitHub's Mac, Apple) is too
// slow. docs/night-runbook.md › A hotfix on the day says when. It skips checks on purpose, so it always keeps the way back.
//
//   npm run hotfix -- check            the day before: is everything it needs here?
//   npm run hotfix -- app              builds and tries the laptop's app from this commit; nothing playing is touched
//   npm run hotfix -- app --now        puts that build in place and restarts the show: some 6 s without it, then the Game goes on
//                                      (in a Break by itself; in a round it waits in Pausa)
//   npm run hotfix -- app --back       the app as it was, and the show restarted
//   npm run hotfix -- web              the website (phones, online console, online projector), from this commit
//   npm run hotfix -- web --back       the website as it was
//
// The app is signed here with the same Developer ID as the released one, so macOS keeps its permissions (the Wii remote's
// among them); it isn't notarized, which only a downloaded app needs, so nothing of the app's needs the internet. Its version stays the live one: an update offered
// later replaces it as any other. While a show plays, everything heavy runs on the slow cores.
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const NAME = 'Quina Musical.app';
const SITE = 'https://quina.barrakudesbegur.org';

/** Where things are; the rehearsal (hotfix-rehearsal.ts) gives its own. */
export interface Places {
  /** The app in use. */
  installed: string;
  /** The app's home (its supervisor's socket). */
  home: string;
  /** This command's own folder: the build waiting, and the app as it was. Outside any checkout. */
  store: string;
}
export const PLACES: Places = {
  installed: path.join('/Applications', NAME),
  home: path.join(os.homedir(), 'Library', 'Application Support', 'Quina'),
  store: path.join(os.homedir(), 'Library', 'Caches', 'Quina', 'hotfix'),
};
const waiting = (p: Places) => path.join(p.store, 'new', NAME);
const before = (p: Places) => path.join(p.store, 'before', NAME);

const say = (line: string) => console.log(`hotfix: ${line}`);
const sh = (cmd: string, args: string[], cwd = ROOT) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...args: string[]) => sh('git', args);

/** Whether the installed app's show is playing now: then the slow cores do the work. */
const playing = (): boolean => /Quina Musical\.app\S*\/node .*night\/main\.ts/.test(sh('ps', ['-Ao', 'command']));
function heavy(cmd: string, args: string[], cwd = ROOT, env: NodeJS.ProcessEnv = process.env): void {
  const quiet = playing();
  const r = spawnSync(quiet ? 'taskpolicy' : cmd, quiet ? ['-b', cmd, ...args] : args, { cwd, env, stdio: 'inherit' });
  assert.equal(r.status, 0, `${[cmd, ...args].join(' ').slice(0, 120)} failed. Nothing was put in place.`);
}

const info = (app: string, key: string) => sh('plutil', ['-extract', key, 'raw', path.join(app, 'Contents', 'Info.plist')]);
export const about = (app: string) => (fs.existsSync(app) ? `${info(app, 'CFBundleShortVersionString')} (${info(app, 'QuinaCommit')})` : 'none');
/** codesign's designated requirement: what macOS's permissions are tied to. */
export const requirement = (app: string) => spawnSync('codesign', ['-d', '-r-', app], { encoding: 'utf8' }).stdout.trim();
const teamOf = (app: string) => /^TeamIdentifier=(.+)$/m.exec(spawnSync('codesign', ['-dv', '--verbose=2', app], { encoding: 'utf8' }).stderr)?.[1] ?? '';

/** The Developer ID certificate of the installed app's team, from `security find-identity`'s output. */
export const identityOf = (listed: string, team: string): string | null =>
  listed.split('\n').find((line) => line.includes('"Developer ID Application: ') && line.includes(`(${team})"`))?.trim().split(/\s+/)[1] ?? null;

const live = async (route: string) => fetch(SITE + route, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
const liveVersion = async () => (await live('/mac/appcast.xml')).headers.get('location')?.match(/mac-v(\d+\.\d+\.\d+)\//)?.[1] ?? null;

/** The commit is saved, starts from what is live, and keeps its version (the update feed points at that release). */
async function commit(): Promise<string> {
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '', 'Commit the fix first: a hotfix is built from a commit, so it can be found again.');
  const version = (JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/mac/package.json'), 'utf8')) as { version: string }).version;
  const now = await liveVersion().catch(() => null);
  if (now) assert.equal(version, now, `apps/mac says ${version} and the live release is ${now}: start the fix from the tag mac-v${now}, and leave its version alone.`);
  if (spawnSync('git', ['merge-base', '--is-ancestor', `mac-v${version}`, 'HEAD'], { cwd: ROOT }).status !== 0) throw new Error(`This commit doesn't start from mac-v${version}. git fetch --tags, then start the fix from it.`);
  return git('rev-parse', '--short=8', 'HEAD');
}

function identity(p: Places): string {
  const team = teamOf(p.installed);
  const id = identityOf(sh('security', ['find-identity', '-v', '-p', 'codesigning']), team);
  assert(id, `No Developer ID certificate of the installed app's team in this Mac's keychain: the app would lose its permissions. Use the ordinary release.`);
  return id;
}

/** Build, sign and try the app; it waits in the store. */
export async function prepareApp(p: Places, build: (dest: string) => void): Promise<void> {
  const dest = path.dirname(waiting(p));
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  build(dest);
  assert.equal(requirement(waiting(p)), requirement(p.installed), 'The build is signed as another app: macOS would ask for every permission again.');
}

/** Two renames: the build in place, what was there kept. The show playing goes on with its own files until it restarts. */
export function swap(p: Places, from: string, keep: string): void {
  assert(fs.existsSync(from), `Nothing to put in place (${from}).`);
  const aside = `${keep}.${process.pid}`;
  fs.mkdirSync(path.dirname(keep), { recursive: true });
  // cp -Rc: a clone, so it takes no time or space; a rename at the end, so the app is never half there.
  const next = path.join(path.dirname(p.installed), `.${NAME}.hotfix`);
  fs.rmSync(next, { recursive: true, force: true });
  sh('cp', ['-Rc', from, next]);
  fs.renameSync(p.installed, aside);
  try {
    fs.renameSync(next, p.installed);
  } catch (error) {
    fs.renameSync(aside, p.installed);
    throw error;
  }
  fs.rmSync(keep, { recursive: true, force: true });
  fs.renameSync(aside, keep);
}

/** The app's states with a show running: the doors, a round, Pausa, a Break, the end (protocol app.ts). */
const RUNNING: ReadonlySet<string> = new Set(['S5', 'S6', 'S7', 'S8', 'S9']);

/** Ask the app to restart its show, and wait until the new one plays. False when no show is running. */
export async function restartShow(p: Places): Promise<boolean> {
  // Here, not at the top: GitHub's quick check runs this folder's tests with no packages installed.
  const { connectApp } = await import('../../apps/mac/tools/app-client.ts');
  const app = await connectApp(p.home, { app: 'hotfix' }).catch(() => null);
  if (!app) return false;
  try {
    const view = await app.untilView(() => true, 10_000);
    if (!RUNNING.has(view.code)) return false;
    const ack = await app.cmd({ cmd: 'restartShow' });
    assert(ack.ok, `The app refused to restart the show: ${JSON.stringify(ack)}`);
    return true;
  } finally {
    app.close();
  }
}

async function app(p: Places, mode: 'prepare' | 'now' | 'back'): Promise<void> {
  if (mode === 'prepare') {
    const sha = await commit();
    const id = identity(p);
    const from = Date.now();
    for (const config of ['tsconfig.json', 'tsconfig.node.json', 'tsconfig.ui.json']) heavy('npx', ['tsc', '--noEmit', '-p', `apps/show/${config}`]);
    await prepareApp(p, (dest) => heavy('node', ['apps/mac/tools/build.ts', '--release', '--no-timestamp', '--identity', id, '--dest', dest]));
    heavy('node', ['apps/mac/tools/smoke.ts', '--app', waiting(p), '--port', '5510']);
    say(`ready in ${Math.round((Date.now() - from) / 1000)} s: ${about(waiting(p))}. In use: ${about(p.installed)}.`);
    say(`Nothing has changed yet. At the next Break (some 6 s without music): npm run hotfix -- app --now   (commit ${sha})`);
    return;
  }
  const was = about(p.installed);
  const put = path.join(p.store, 'put.txt');
  if (mode === 'now') {
    swap(p, waiting(p), before(p));
    // Used once: a build of another day is never put in place by mistake.
    fs.rmSync(path.dirname(waiting(p)), { recursive: true, force: true });
    fs.writeFileSync(put, about(p.installed));
  } else {
    const ours = fs.existsSync(put) ? fs.readFileSync(put, 'utf8') : 'nothing';
    assert.equal(was, ours, `The app in use (${was}) isn't the hotfix (${ours}): an update has gone over it since, and there is nothing to undo.`);
    swap(p, before(p), path.join(p.store, 'undone', NAME));
    fs.rmSync(put);
  }
  const restarted = await restartShow(p);
  say(`${was} → ${about(p.installed)}. ${restarted ? 'The show is restarting. In a Break the music is back in about 6 s; in a round it waits in Pausa: end it on the console.' : 'No show was running: open the app and start it as always.'}`);
  if (restarted) say('Reload the tablet if its page doesn\'t do it by itself. After the show, quit the app and open it again, so its own window is the new one too.');
  if (mode === 'now') say('Worse than before? npm run hotfix -- app --back');
}

const WEB_BEFORE = path.join(PLACES.store, 'worker-before.txt');
const wrangler = (...args: string[]) => sh('../../node_modules/.bin/wrangler', args, path.join(ROOT, 'apps/cloud'));
function liveWorker(): string {
  const history = JSON.parse(wrangler('deployments', 'list', '--name', 'quina-cloud', '--json')) as { created_on: string; versions: { version_id: string; percentage: number }[] }[];
  const latest = history.toSorted((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on))[0];
  assert(latest?.versions.length === 1, 'The live website is in an unknown state.');
  return latest.versions[0]!.version_id;
}

async function web(back: boolean): Promise<void> {
  const from = Date.now();
  if (back) {
    const id = fs.readFileSync(WEB_BEFORE, 'utf8').trim();
    execFileSync('../../node_modules/.bin/wrangler', ['rollback', id, '--name', 'quina-cloud', '--message', '🤖 Hotfix undone', '--yes'], { cwd: path.join(ROOT, 'apps/cloud'), stdio: 'inherit' });
    say(`the website is ${id} again (${Math.round((Date.now() - from) / 1000)} s)`);
    return;
  }
  const sha = await commit();
  for (const file of ['cards.json', 'card-types.json']) assert(fs.existsSync(path.join(ROOT, 'data/media/2026/cards', file)), `data/media/2026/cards/${file} is missing: without it the phones lose their cards.`);
  const env = { ...process.env, QUINA_REPERTOIRE: '2026', CODEX_THREAD_ID: process.env.CODEX_THREAD_ID ?? `hotfix-${sha}` };
  execFileSync('sh', ['tools/git/release.sh', 'claim'], { cwd: ROOT, env, stdio: 'inherit' });
  try {
    fs.mkdirSync(PLACES.store, { recursive: true });
    const was = liveWorker();
    heavy('npm', ['run', 'build'], ROOT, env);
    fs.writeFileSync(WEB_BEFORE, `${was}\n`);
    heavy('npm', ['run', 'deploy', '-w', '@quina/cloud'], ROOT, env);
    say(`live in ${Math.round((Date.now() - from) / 1000)} s (${sha}). Before it: ${was}. Checking it…`);
    const check = spawnSync('npm', ['run', 'verify-live', '-w', '@quina/cloud'], { cwd: ROOT, env, stdio: 'inherit' });
    say(check.status === 0 ? 'it answers as it should. Phones take it when they reload.' : 'THE CHECK FAILED. Go back: npm run hotfix -- web --back');
    process.exitCode = check.status ?? 1;
  } finally {
    execFileSync('sh', ['tools/git/release.sh', 'finish'], { cwd: ROOT, env, stdio: 'inherit' });
  }
}

async function check(p: Places): Promise<void> {
  const rows: [string, () => unknown][] = [
    ['the certificate that signs the installed app', () => identity(p) && 'here'],
    ['the installed app', () => about(p.installed)],
    ['the packages (npm ci)', () => (assert(fs.existsSync(path.join(ROOT, 'node_modules/typescript'))), 'here')],
    ['the cards, for the website', () => (assert(fs.existsSync(path.join(ROOT, 'data/media/2026/cards/cards.json'))), 'here')],
    ['the website\'s deployment (Wrangler)', () => liveWorker()],
    ['room on the disk', () => { const free = fs.statfsSync(ROOT); const gb = (free.bavail * free.bsize) / 1e9; assert(gb > 3, `${gb.toFixed(1)} GB`); return `${gb.toFixed(1)} GB`; }],
    ['this checkout starts from the live release', () => commit()],
  ];
  for (const [what, look] of rows) {
    try {
      say(`ok   ${what}: ${String(await look())}`);
    } catch (error) {
      process.exitCode = 1;
      say(`NO   ${what}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
    }
  }
}

if (import.meta.main) {
  const [what, how] = process.argv.slice(2);
  if (what === 'check') await check(PLACES);
  else if (what === 'app' && (how === undefined || how === '--now' || how === '--back')) await app(PLACES, how === '--now' ? 'now' : how === '--back' ? 'back' : 'prepare');
  else if (what === 'web' && (how === undefined || how === '--back')) await web(how === '--back');
  else {
    console.error('usage: npm run hotfix -- check | app [--now|--back] | web [--back]');
    process.exitCode = 2;
  }
}
