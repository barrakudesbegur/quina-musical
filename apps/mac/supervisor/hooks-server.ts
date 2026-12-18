// «Cançons» (D623): the hooks server the developer prepares the quina with (the hooks' review, the transition
// playground), run from the hooks worktree of the developer's checkout, never from the app's own copy: the review's
// decisions are files in that worktree, and its relay needs the worktree's own node_modules (Vite). Only for preparing:
// the pane shows only with that worktree on this laptop and the show stopped.
//
// The server starts in its own session (it outlives the supervisor and the app: a review may still be open in the
// browser, and a quit mustn't lose it), with the supervisor's Node (the app's own, so the relay runs on the Node the
// app was checked with), its output appended to a log in the app's home. Stopping it finds whoever listens on the port
// and stops it only when it is a relay (`relay/server.ts`), so a server started from a terminal stops the same way.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AppHooksPage } from '@quina/protocol';

export const HOOKS_PAGES: Record<AppHooksPage, string> = { audition: '/show/audition.html', transitions: '/show/transitions.html' };
/** A start that hasn't answered in this long failed (a cold Vite answers in about 1 s). */
export const HOOKS_START_MS = 60_000;
/** A stop waits this long for the port to free before SIGKILL. */
export const HOOKS_STOP_MS = 5000;

/** The developer's checkout where it usually is (the setting `hooks.checkout` names another). */
export const defaultCheckout = (): string => path.join(os.homedir(), 'Projects', 'barrakudes', 'quina-musical');
/** The hooks worktree's apps/show: the server's working directory. */
export const hooksDir = (checkout: string): string => path.join(checkout, '.claude', 'worktrees', 'hooks', 'apps', 'show');
/** Whether this laptop has the hooks worktree (the spare laptop has no checkout at all). */
export const hasHooksWorktree = (dir: string): boolean => fs.existsSync(path.join(dir, 'relay', 'server.ts'));
export const hooksUrl = (port: number, page: AppHooksPage): string => `http://localhost:${port}${HOOKS_PAGES[page]}`;

/** What answers on the port: the hooks pages ('up'), something else ('other'), or nothing ('off'). */
export async function probeHooks(port: number, timeoutMs = 2000): Promise<'up' | 'other' | 'off'> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}${HOOKS_PAGES.audition}`, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    await res.body?.cancel();
    return res.ok ? 'up' : 'other';
  } catch {
    return (await listening(port)) ? 'other' : 'off';
  }
}

function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** The environment the server gets: the supervisor's, without what points the app's own show at the app's data (the
 * hooks worktree reads its own data/), and a PATH with Homebrew's tools (the prep's Python scripts may call them). */
export function hooksEnv(env: NodeJS.ProcessEnv, node: string): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!k.startsWith('QUINA_') && k !== 'PORT') out[k] = v;
  out.PATH = [path.dirname(node), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');
  return out;
}

export interface HooksStart {
  child: ChildProcess;
  /** The log's size when this start began: its own lines come after. */
  logFrom: number;
}

/** Starts the server: `node relay/server.ts --port <port> --repertoire <name>` in `dir`, its own session, its output
 * appended to `log` after a line saying when and how. */
export function startHooks(o: { dir: string; port: number; repertoire: string; log: string; node?: string }): HooksStart {
  const node = o.node ?? process.execPath;
  const args = ['relay/server.ts', '--port', String(o.port), '--repertoire', o.repertoire];
  fs.mkdirSync(path.dirname(o.log), { recursive: true, mode: 0o700 });
  const logFrom = fs.existsSync(o.log) ? fs.statSync(o.log).size : 0;
  fs.appendFileSync(o.log, `--- ${new Date().toISOString()} ${path.basename(node)} ${args.join(' ')} (in ${o.dir})\n`, { mode: 0o600 });
  const out = fs.openSync(o.log, 'a');
  try {
    const child = spawn(node, args, { cwd: o.dir, env: hooksEnv(process.env, node), detached: true, stdio: ['ignore', out, out] });
    // A spawn that can't start says so as an event: never left unheard (it would end the supervisor).
    child.on('error', () => {});
    child.unref();
    return { child, logFrom };
  } finally {
    fs.closeSync(out);
  }
}

/** The last line the log has after `from` (a start's own), or null. */
export function lastLogLine(log: string, from: number): string | null {
  try {
    const text = fs.readFileSync(log, 'utf8').slice(from);
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('--- '));
    return lines.at(-1) ?? null;
  } catch {
    return null;
  }
}

const run = (file: string, args: string[]): Promise<string> =>
  new Promise((resolve) => execFile(file, args, { encoding: 'utf8', timeout: 3000 }, (_error, stdout) => resolve(stdout ?? '')));

/** The relays listening on the port (their pids), and whether anything else listens there. */
async function listeners(port: number): Promise<{ relays: number[]; others: number }> {
  const pids = (await run('/usr/sbin/lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'])).split('\n').map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const relays: number[] = [];
  let others = 0;
  for (const pid of pids) {
    const command = (await run('/bin/ps', ['-o', 'command=', '-p', String(pid)])).trim();
    if (/\brelay\/server\.ts\b/.test(command)) relays.push(pid);
    else others += 1;
  }
  return { relays, others };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Stops the relay listening on the port (SIGTERM, then SIGKILL after `waitMs`). 'notRelay': something else listens
 * there, left alone; 'stuck': still answering after SIGKILL. */
export async function stopHooks(port: number, waitMs = HOOKS_STOP_MS): Promise<'stopped' | 'notRelay' | 'stuck'> {
  const { relays, others } = await listeners(port);
  if (!relays.length) return others ? 'notRelay' : 'stopped';
  const signal = (sig: NodeJS.Signals) => {
    for (const pid of relays) {
      try {
        process.kill(pid, sig);
      } catch {
        // Gone already.
      }
    }
  };
  signal('SIGTERM');
  for (const until = Date.now() + waitMs; Date.now() < until; await sleep(200)) if (!(await listening(port))) return 'stopped';
  signal('SIGKILL');
  await sleep(300);
  return (await listening(port)) ? 'stuck' : 'stopped';
}
