// The show process (apps/show/night/main.ts: the relay and the engine, D348) as the supervisor holds it (D374): started
// detached, in its own session, its output appended to <home>/logs/show.log, so it outlives a supervisor that crashes
// (the music never stops for the app). The supervisor talks to it over its socket, <home>/show.sock; a respawned
// supervisor finds it through <home>/show.pid and reattaches. It stops only by the supervisor's `shutdown`.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import type net from 'node:net';
import path from 'node:path';
import { connectUnix, readLines, readUp, runningShowPid, showSocketFile, writeLine, type ShowDown, type ShowUp } from '../../../show/night/ipc.ts';

export type ShowReady = Extract<ShowUp, { type: 'ready' }>;
/** A message's answer: its `ack`, or a refusal; `timedOut` when the show didn't answer in time (a hung show, E8). */
export type ShowAnswer = { ok: boolean; message: string | null; timedOut?: true };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** Every `--` flag the show process takes from the supervisor. */
export interface ShowArgs {
  port: number;
  repertoire: string;
  test: boolean;
  /** A new Game (once: a restart omits it unless that Game has no journal entry yet). */
  fresh: boolean;
  /** «Continua la partida» with a Game in the cloud (once, at the person's start): the later of this laptop's and the
   * cloud's, and no new Game in their place. */
  continueGame?: boolean;
  /** An output device id (the show's own list), 'default' or 'none'. */
  sink: string;
  deviceLatencyMs: number;
  /** When the show this process continues started (a restart, a test mode's new Game): «En marxa fa …» counts from it. */
  startedAtMs?: number;
}

export const showArgs = (home: string, a: ShowArgs): string[] => [
  '--home', home, '--lan', '--port', String(a.port), '--repertoire', a.repertoire, '--sink', a.sink,
  '--device-latency-ms', String(Math.round(a.deviceLatencyMs * 100) / 100),
  ...(a.test ? ['--test'] : []), ...(a.fresh ? ['--fresh'] : []), ...(a.continueGame ? ['--continue'] : []),
  ...(a.startedAtMs !== undefined ? ['--started-at-ms', String(a.startedAtMs)] : []),
];

export class ShowProcess {
  readonly pid: number;
  readonly home: string;
  private socket: net.Socket | null = null;
  private listeners = new Set<(message: ShowUp) => void>();
  private pending = new Map<string, (ack: ShowAnswer) => void>();
  private nextId = 1;
  private gone = false;
  /** Its exit code once it exited, when this supervisor started it (null: a signal, or not known). */
  exitCode: number | null = null;
  private goneListeners = new Set<() => void>();
  private watch: NodeJS.Timeout;
  /** The log's size when this process started: its own lines come after. */
  private readonly logFile: string;
  private readonly logFrom: number;
  /** The last `ready` it said, or null before the engine runs. */
  ready: ShowReady | null = null;
  /** When it last said anything (performance.now()): show-watch.ts's sign of life. */
  lastHeardMs = performance.now();
  /** Its last `audioStall`: since when its audio clock has been stalled (epoch ms), or null while it advances (show-watch.ts
   * StallWatch). */
  audioStalledSinceMs: number | null = null;

  private constructor(pid: number, home: string, logFile: string, logFrom: number) {
    this.pid = pid;
    this.home = home;
    this.logFile = logFile;
    this.logFrom = logFrom;
    // A process that isn't the supervisor's child (after a reattach) gives no exit event: look every half second.
    this.watch = setInterval(() => {
      if (!alive(pid)) this.markGone();
    }, 500);
    this.watch.unref();
  }

  /** Starts a show process for `home`, detached (its own session), and connects to its socket. */
  static start(o: { repo: string; home: string; args: ShowArgs; env?: NodeJS.ProcessEnv }): ShowProcess {
    const logFile = path.join(o.home, 'logs', 'show.log');
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const fd = fs.openSync(logFile, 'a');
    const logFrom = fs.fstatSync(fd).size;
    try {
      fs.writeSync(fd, `\n---- ${new Date().toISOString()} ${showArgs(o.home, o.args).join(' ')}\n`);
    } catch {
      // A full disk: the show starts all the same, its lines lost as this one is (E1's restart threw here, unhandled, and
      // ended the supervisor).
    }
    const child = spawn(process.execPath, [path.join(o.repo, 'apps/show/night/main.ts'), ...showArgs(o.home, o.args)], {
      cwd: path.join(o.repo, 'apps/show'),
      env: o.env ?? process.env,
      detached: true,
      stdio: ['ignore', fd, fd],
    });
    fs.closeSync(fd);
    child.unref();
    if (!child.pid) throw new Error('the show process did not start');
    const show = new ShowProcess(child.pid, o.home, logFile, logFrom);
    child.once('exit', (code) => {
      show.exitCode = code;
      show.markGone();
    });
    show.connect();
    return show;
  }

  /** The show process running for `home` (a supervisor that was respawned), connected, or null. A pid file whose pid
   * now belongs to another program (a stale file, the pid reused) is no show: never signalled. */
  static find(home: string): ShowProcess | null {
    const pid = runningShowPid(home);
    if (pid === null || !isShowProcess(pid, home)) return null;
    const logFile = path.join(home, 'logs', 'show.log');
    const show = new ShowProcess(pid, home, logFile, 0);
    show.connect();
    return show;
  }

  /** Its socket, (re)tried until it answers, while the process lives. */
  private connect(): void {
    if (this.gone) return;
    const socket = connectUnix(showSocketFile(this.home));
    socket.once('connect', () => {
      this.socket = socket;
      readLines(socket, (raw) => {
        this.lastHeardMs = performance.now();
        const message = readUp(raw);
        if (!message) return;
        if (message.type === 'ready') this.ready = message;
        if (message.type === 'audioStall') this.audioStalledSinceMs = typeof message.sinceMs === 'number' ? message.sinceMs : null;
        if (message.type === 'ack') {
          this.pending.get(message.id)?.({ ok: message.ok, message: message.message ?? null });
          this.pending.delete(message.id);
        }
        for (const listener of this.listeners) listener(message);
      });
    });
    socket.once('error', () => undefined);
    socket.once('close', () => {
      if (this.socket === socket) this.socket = null;
      for (const resolve of this.pending.values()) resolve({ ok: false, message: 'the show closed its socket' });
      this.pending.clear();
      if (!this.gone) setTimeout(() => this.connect(), 200).unref();
    });
  }

  private markGone(): void {
    if (this.gone) return;
    this.gone = true;
    clearInterval(this.watch);
    this.socket?.destroy();
    for (const listener of this.goneListeners) listener();
  }

  get exited(): boolean {
    return this.gone;
  }

  on(listener: (message: ShowUp) => void): void {
    this.listeners.add(listener);
  }

  /** Called once, when the process is gone (an exit, a crash, a kill). */
  onExit(listener: () => void): void {
    if (this.gone) listener();
    else this.goneListeners.add(listener);
  }

  /** Resolves with `ready` once the engine runs, or null if the process goes or `timeoutMs` passes first. */
  async waitReady(timeoutMs: number): Promise<ShowReady | null> {
    const t0 = Date.now();
    while (!this.ready && !this.gone && Date.now() - t0 < timeoutMs) await sleep(100);
    return this.gone ? null : this.ready;
  }

  /** A message down, answered by its `ack` (or a refusal when the show isn't reachable). */
  send(message: ShowDown, timeoutMs = 5000): Promise<ShowAnswer> {
    const socket = this.socket;
    if (!socket) return Promise.resolve({ ok: false, message: 'the show is not reachable' });
    const id = `s${this.nextId++}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, message: 'the show did not answer', timedOut: true });
      }, timeoutMs);
      this.pending.set(id, (ack) => {
        clearTimeout(timer);
        resolve(ack);
      });
      writeLine(socket, { ...message, id } as ShowDown);
    });
  }

  /** «Aturar el show»: `shutdown`, then SIGTERM, then SIGKILL; resolves once it's gone. */
  async stop(graceMs = 8000): Promise<void> {
    if (this.gone) return;
    void this.send({ type: 'shutdown' }, graceMs);
    const t0 = Date.now();
    while (!this.gone && Date.now() - t0 < graceMs) await sleep(100);
    if (!this.gone) this.kill('SIGTERM');
    while (!this.gone && Date.now() - t0 < graceMs + 3000) await sleep(100);
    if (!this.gone) this.kill('SIGKILL');
    while (!this.gone && Date.now() - t0 < graceMs + 5000) await sleep(100);
    this.markGone();
  }

  /** A hung show that was running (show-watch.ts): SIGTERM, and SIGKILL if it's still there `graceMs` later (a blocked
   * main thread never runs its SIGTERM handler). Resolves once it's gone, or when SIGKILL has been sent. */
  async terminate(graceMs: number): Promise<void> {
    if (this.gone) return;
    this.kill('SIGTERM');
    const t0 = Date.now();
    while (!this.gone && Date.now() - t0 < graceMs) await sleep(100);
    if (!this.gone) this.kill('SIGKILL');
  }

  /** A hung show (no answer on its socket): killed at once. */
  kill(signal: NodeJS.Signals = 'SIGKILL'): void {
    try {
      process.kill(this.pid, signal);
    } catch {
      // already gone
    }
  }

  /** The last non-empty line it wrote to its log since it started, for a start that failed. */
  lastLine(): string | null {
    try {
      const size = fs.statSync(this.logFile).size;
      const from = Math.max(this.logFrom, size - 8192);
      const fd = fs.openSync(this.logFile, 'r');
      const buffer = Buffer.alloc(size - from);
      fs.readSync(fd, buffer, 0, buffer.length, from);
      fs.closeSync(fd);
      const lines = buffer.toString('utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('---- '));
      return lines.at(-1) ?? null;
    } catch {
      return null;
    }
  }

  /** Stops listening (the supervisor going): the process plays on. */
  detach(): void {
    clearInterval(this.watch);
    this.listeners.clear();
    this.goneListeners.clear();
    const socket = this.socket;
    this.socket = null;
    this.gone = true;
    socket?.destroy();
  }
}

/** Whether `pid` runs the show process for `home` (its command line, as `ps` gives it). */
export function isShowProcess(pid: number, home: string): boolean {
  try {
    const command = execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 3000 });
    return command.includes('night/main.ts') && command.includes(`--home ${home}`);
  } catch {
    return false;
  }
}

/** keep-awake for the show's whole life (plan §1.4): `caffeinate -dis -w <show pid>`, detached, so it lasts as long as
 * the show does, with or without a supervisor, and ends with it. Started unless one already watches that pid. */
export function keepAwakeForShow(showPid: number): void {
  try {
    const ps = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8', timeout: 3000 });
    if (ps.split('\n').some((line) => line.trim() === `caffeinate -dis -w ${showPid}`)) return;
  } catch {
    // no ps: start one
  }
  spawn('caffeinate', ['-dis', '-w', String(showPid)], { stdio: 'ignore', detached: true }).unref();
}

