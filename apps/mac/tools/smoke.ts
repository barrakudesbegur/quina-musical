// The built app's smoke test (D381; the release workflow runs it before notarizing, R4): the app's own Node runs the
// app's own code, with no checkout on its path, a scratch home and an empty scratch data root, as on a new laptop.
//   node apps/mac/tools/smoke.ts --app <path to Quina Musical.app> [--port 5500] [--keep]
// 1. The app's code is not inside a checkout (no node_modules or package.json above Contents/Resources/app, which Node
//    would find).
// 2. The supervisor (Contents/Resources/app/apps/mac/supervisor/main.ts, started as the Swift app starts it: its cwd the
//    app's code, QUINA_ROOT the data root) reaches S1 with only the steps a laptop still needs, and makes data/.
// 3. After «Sortir», the show process (apps/show/night/main.ts) starts on sink none, its relay serves the pages (the
//    build stamp matches the code, or it would refuse), and stops on `shutdown`. The engine needs the repertoire's
//    analysis index to start, which the media pull brings: the root gets an empty one (no songs), nothing else.
// 4. Every file the two processes hold open is the app's, the scratch folder's or the system's.
// Exit 0 when all pass; each failure says what it saw. --keep leaves the scratch folder (its logs/) for a look.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connectUnix, readLines, readUp, showSocketFile, writeLine, type ShowUp } from '../../show/night/ipc.ts';
import { connectApp } from './app-client.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const appArg = flag('--app');
if (!appArg) {
  console.error('usage: node apps/mac/tools/smoke.ts --app <path to Quina Musical.app> [--port 5500] [--keep]');
  process.exit(2);
}
const app = path.resolve(appArg);
const port = Number(flag('--port') ?? 5500);
const keep = args.includes('--keep');
const node = path.join(app, 'Contents', 'MacOS', 'node');
const code = path.join(app, 'Contents', 'Resources', 'app');

const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'quina-smoke-')));
const home = path.join(scratch, 'home');
const root = path.join(scratch, 'root');
fs.mkdirSync(path.join(home, 'logs'), { recursive: true });
fs.mkdirSync(root);
/** As the Swift app gives it (SupervisorClient.swift): the app's Node first, the system's tools, the data root. Nothing
 * else from this shell (no NODE_PATH, no QUINA_* of a developer's). */
const env: NodeJS.ProcessEnv = { HOME: os.homedir(), TMPDIR: os.tmpdir(), PATH: `${path.dirname(node)}:/usr/bin:/bin:/usr/sbin:/sbin`, QUINA_ROOT: root };

const say = (line: string) => console.log(`smoke: ${line}`);
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  say(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const children: ChildProcess[] = [];
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const log = (name: string) => fs.openSync(path.join(home, 'logs', `${name}.log`), 'a');

/** Every regular file a process holds open or has mapped (lsof: its Node, the native addons too), outside the app,
 * the scratch folder and the system's folders. */
function strayFiles(pid: number): string[] {
  let out = '';
  try {
    out = execFileSync('lsof', ['-p', String(pid), '-Fn'], { encoding: 'utf8' });
  } catch (error) {
    out = (error as { stdout?: string }).stdout ?? '';
  }
  const allowed = [app, scratch, '/System/', '/usr/', '/Library/', '/dev/', '/private/var/db/'];
  return out.split('\n').filter((l) => l.startsWith('n/')).map((l) => l.slice(1))
    .filter((f) => !allowed.some((a) => f.startsWith(a)) && fs.existsSync(f) && fs.statSync(f).isFile());
}

async function main(): Promise<void> {
  check(fs.existsSync(node) && fs.existsSync(path.join(code, 'apps/mac/supervisor/main.ts')), `the app has its Node and its code (${app})`);
  // 1. No checkout around the app's code: Node would resolve packages from there.
  const around: string[] = [];
  for (let dir = path.dirname(code); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    for (const f of ['node_modules', 'package.json']) if (fs.existsSync(path.join(dir, f))) around.push(path.join(dir, f));
  }
  check(around.length === 0, `no checkout around the app's code${around.length ? `: ${around.join(', ')}` : ''}`);
  check(!fs.existsSync(path.join(code, 'node_modules', 'npm')) && !fs.existsSync(path.join(code, 'tools')), 'no npm and no tools/ in the app');

  // 2. The supervisor, as the Swift app starts it.
  const supervisor = spawn(node, [path.join(code, 'apps/mac/supervisor/main.ts'), '--home', home, '--port', String(port)], {
    cwd: code, env, stdio: ['ignore', log('supervisor'), log('supervisor')],
  });
  children.push(supervisor);
  let conn: Awaited<ReturnType<typeof connectApp>> | null = null;
  for (let i = 0; i < 300 && !conn; i += 1) {
    if (supervisor.exitCode !== null) break;
    conn = await connectApp(home, { app: 'smoke' }).catch(() => null);
    if (!conn) await sleep(100);
  }
  if (!conn) throw new Error(`the supervisor never answered (exit ${supervisor.exitCode}); see ${path.join(home, 'logs', 'supervisor.log')}`);
  const view = await conn.untilView(() => true, 30_000);
  check(view.code === 'S1', `the supervisor reaches S1 (${view.code} ${view.estat.header.title})`);
  const ids = view.estat.steps.map((g) => g.steps.map((s) => s.id).join(','));
  check(ids.join(' | ') === 'disk,macWiiPair,media,plan | cloudKey,remotePairing', `S1 lists only the steps a laptop still needs (${ids.join(' | ')})`);
  check(fs.existsSync(path.join(root, 'data')), "the supervisor made the data root's data/");
  const supervisorStray = strayFiles(supervisor.pid!);
  check(supervisorStray.length === 0, `the supervisor holds nothing outside the app and the scratch folder${supervisorStray.length ? `: ${supervisorStray.join(', ')}` : ''}`);
  await conn.cmd({ cmd: 'quit' });
  conn.close();
  const quitAt = Date.now();
  while (supervisor.exitCode === null && Date.now() - quitAt < 15_000) await sleep(100);
  check(supervisor.exitCode === 0, `«Sortir»: the supervisor exits (${supervisor.exitCode})`);

  // 3. The show process on sink none, on a root with an empty analysis index (the media pull's, with no songs).
  const analysis = path.join(root, 'data', 'out', 'repertoires', '2026', 'analysis', 'index.json');
  fs.mkdirSync(path.dirname(analysis), { recursive: true });
  fs.writeFileSync(analysis, `${JSON.stringify({ schemaVersion: 1, songs: [] })}\n`);
  const show = spawn(node, [path.join(code, 'apps/show/night/main.ts'), '--home', home, '--port', String(port), '--repertoire', '2026', '--sink', 'none', '--mute', '--auto', '0'], {
    cwd: path.join(code, 'apps/show'), env, stdio: ['ignore', log('show'), log('show')],
  });
  children.push(show);
  const heard: ShowUp[] = [];
  let socket: ReturnType<typeof connectUnix> | null = null;
  for (let i = 0; i < 300 && !socket; i += 1) {
    if (show.exitCode !== null) break;
    socket = await new Promise<ReturnType<typeof connectUnix> | null>((resolve) => {
      const s = connectUnix(showSocketFile(home));
      s.once('connect', () => resolve(s));
      s.once('error', () => resolve(null));
    });
    if (!socket) await sleep(100);
  }
  if (!socket) throw new Error(`the show process never opened its socket (exit ${show.exitCode}); see ${path.join(home, 'logs', 'show.log')}`);
  readLines(socket, (raw) => {
    const m = readUp(raw);
    if (m) heard.push(m);
  });
  const until = async (what: string, f: () => boolean, ms = 60_000) => {
    const t0 = Date.now();
    while (!f() && Date.now() - t0 < ms && show.exitCode === null) await sleep(100);
    return f();
  };
  const ready = await until('ready', () => heard.some((m) => m.type === 'ready' || m.type === 'error'));
  const error = heard.find((m): m is Extract<ShowUp, { type: 'error' }> => m.type === 'error');
  check(ready && !error, `the show process says ready${error ? ` (error: ${error.message})` : ''}`);
  // The hello sends `ready` then `devices` (night/main.ts), and they can reach us in two reads: wait for the second.
  await until('devices', () => heard.some((m) => m.type === 'devices'), 10_000);
  const devices = heard.findLast((m): m is Extract<ShowUp, { type: 'devices' }> => m.type === 'devices');
  check(devices?.sink === 'none', `it plays on sink none (${devices?.sink ?? 'no devices message'})`);
  const page = await fetch(`http://127.0.0.1:${port}/console/`).catch(() => null);
  check(page?.status === 200 && (await page.text()).includes('<!doctype html>'), `its relay serves the pages (/console/: ${page?.status ?? 'no answer'})`);
  const showStray = strayFiles(show.pid!);
  check(showStray.length === 0, `the show holds nothing outside the app and the scratch folder${showStray.length ? `: ${showStray.join(', ')}` : ''}`);
  writeLine(socket, { type: 'shutdown', id: 'smoke' });
  const stopped = await until('exit', () => show.exitCode !== null, 15_000);
  check(stopped, `the show process stops on shutdown (${show.exitCode})`);
  socket.destroy();
}

main()
  .catch((error: unknown) => {
    failures.push(error instanceof Error ? error.message : String(error));
    say(`FAIL ${failures.at(-1)}`);
  })
  .finally(() => {
    for (const c of children) if (c.exitCode === null) c.kill('SIGKILL');
    if (keep || failures.length) say(`logs in ${path.join(home, 'logs')}`);
    else fs.rmSync(scratch, { recursive: true, force: true });
    say(failures.length ? `${failures.length} failed` : 'all passed');
    process.exit(failures.length ? 1 : 0);
  });
