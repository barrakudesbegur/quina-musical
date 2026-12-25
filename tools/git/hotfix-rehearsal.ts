// The hotfix rehearsed whole, away from the person's app: a copy of an app plays a round with no speaker, the hotfix goes
// in under it, the show restarts and the Game is where it was; then the way back. Prints how long each part took.
//   node tools/git/hotfix-rehearsal.ts <the app in use> <the fix's app>      both signed builds; about a minute
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connectApp } from '../../apps/mac/tools/app-client.ts';
import { Remote } from '../soak/remote.ts';
import { about, requirement, restartShow, swap, type Places } from './hotfix.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const [inUse, fix] = process.argv.slice(2).map((p) => path.resolve(p));
assert(inUse && fix, 'usage: node tools/git/hotfix-rehearsal.ts <the app in use> <the fix\'s app>');
const PORT = 5512;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const until = async (what: string, f: () => unknown, ms: number) => {
  const from = Date.now();
  while (!f()) {
    if (Date.now() - from > ms) throw new Error(`${what}: not in ${ms / 1000} s`);
    await sleep(25);
  }
  return (Date.now() - from) / 1000;
};
const say = (line: string) => console.log(`rehearsal: ${line}`);

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qhot-')));
const p: Places = { installed: path.join(root, 'Applications', 'Quina Musical.app'), home: path.join(root, 'home'), store: path.join(root, 'store') };
const clone = (from: string, to: string) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  execFileSync('cp', ['-Rc', from, to]);
};
const waiting = path.join(p.store, 'new', 'Quina Musical.app');
const kept = path.join(p.store, 'before', 'Quina Musical.app');
clone(inUse, p.installed);
clone(fix, waiting);
clone(path.join(ROOT, 'data'), path.join(p.home, 'data'));
fs.mkdirSync(path.join(p.home, 'logs'), { recursive: true });
assert.equal(requirement(waiting), requirement(p.installed), 'signed as the same app');

const env: NodeJS.ProcessEnv = { HOME: os.homedir(), TMPDIR: os.tmpdir(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin', QUINA_ROOT: p.home, QUINA_REPERTOIRE: '2026' };
const log = fs.openSync(path.join(p.home, 'logs', 'supervisor.log'), 'a');
fs.writeFileSync(path.join(p.home, 'settings.json'), JSON.stringify({ output: 'none' }));
const code = path.join(p.installed, 'Contents/Resources/app');
const supervisor = spawn(path.join(p.installed, 'Contents/MacOS/node'), [path.join(code, 'apps/mac/supervisor/main.ts'), '--home', p.home, '--port', String(PORT)], { cwd: code, env, stdio: ['ignore', log, log] });
const showPids = () => execFileSync('ps', ['-Ao', 'pid,command'], { encoding: 'utf8' }).split('\n').filter((l) => l.includes(root) && l.includes('night/main.ts')).map((l) => Number(l.trim().split(/\s+/)[0]));
let failed = false;
try {
  let app: Awaited<ReturnType<typeof connectApp>> | null = null;
  for (let i = 0; i < 100 && !app; i++) app = await connectApp(p.home, { app: 'rehearsal' }).catch(async () => (await sleep(100), null));
  assert(app, 'the supervisor answers');
  const view = await app.untilView((v) => v.code !== 'S3', 30_000);
  say(`the copy runs ${about(p.installed)}: ${view.state}`);
  if (process.env.SHOW_STEPS) console.log(JSON.stringify(view.estat.steps, null, 1).slice(0, 3000));
  const started = await app.cmd({ cmd: 'start', game: 'new', takeOver: true });
  assert(started.ok, `start: ${JSON.stringify(started)}`);
  await app.untilView((v) => v.state === 'doors', 90_000);
  const remote = new Remote(`ws://127.0.0.1:${PORT}/ws`);
  await until('the state', () => remote.state, 20_000);
  let landings = 0;
  remote.listeners.push((e) => void (e.type === 'transition.landed' && landings++));
  await remote.command('unlock');
  await remote.command('roundIntro', { number: 1 });
  await remote.command('newRound', { number: 1 });
  await until('the round', () => remote.state?.scene === 'play', 40_000);
  await sleep(300);
  await remote.command('next');
  await until('a landing', () => landings > 0, 40_000);
  await sleep(1500);
  const at = () => ({ game: remote.state?.gameId, round: remote.state?.round?.number, scene: remote.state?.scene });
  const was = JSON.stringify(at());

  for (const [what, from, keep] of [['the hotfix', waiting, kept], ['the way back', kept, path.join(p.store, 'undone', 'Quina Musical.app')]] as const) {
    const old = showPids();
    const start = Date.now();
    swap(p, from, keep);
    const swapped = Date.now() - start;
    assert(showPids().join() === old.join(), 'the show plays on while its app changes');
    assert(await restartShow(p), 'a show was running');
    await until('the old show gone', () => !showPids().some((pid) => old.includes(pid)), 30_000);
    remote.state = null;
    await until('the new show', () => remote.state?.gameId, 40_000);
    say(`${what}: files changed in ${swapped} ms, the show back ${((Date.now() - start) / 1000).toFixed(1)} s after the order, now ${about(p.installed)}`);
    assert.equal(JSON.stringify(at()), was, 'the same Game, in the same round');
    await sleep(500);
    if (remote.state?.pause) await remote.command('pause', { on: false });
    landings = 0;
    await remote.command('next');
    await until('the next song', () => landings > 0, 40_000);
    say(`${what}: the next song landed`);
    await sleep(1500);
  }
  remote.close();
  await app.cmd({ cmd: 'quit' });
  await until('the end', () => supervisor.exitCode !== null, 30_000);
} catch (error) {
  failed = true;
  console.error(error);
  console.error(fs.readFileSync(path.join(p.home, 'logs', 'supervisor.log'), 'utf8').slice(-1500));
} finally {
  for (const pid of [...showPids(), ...(supervisor.exitCode === null ? [supervisor.pid!] : [])]) try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // gone meanwhile
  }
  if (failed) say(`left for a look: ${root}`);
  else fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
