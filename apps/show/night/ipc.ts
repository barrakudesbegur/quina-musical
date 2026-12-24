// The show process's socket (plan §1.4, D374): the show process (night/main.ts) runs on its own, detached from the
// supervisor that started it (apps/mac/supervisor), so a crashed supervisor never stops the music. It serves a Unix
// socket, `<home>/show.sock` (mode 600), and keeps its pid in `<home>/show.pid`; a supervisor connects, and a respawned
// one finds it there and reattaches. Newline-delimited JSON, one object per line. Down: what the app asks of the show;
// up: what the show says of itself, to every connected supervisor. A message down with an `id` gets an `ack` with it.
// A supervisor that connects hears at once where the show is: `ready` (once the engine runs), the devices, the Game.
// The screens' names, delays and «Identifica» go to the relay instead (`relay.screens`, `relay.identify`).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { EngineHealth, SpotifyRouteStatus } from '@quina/protocol';
import type { OutputDevice } from '../engine/src/hosts/node/audio.ts';

/** Supervisor → show. */
export type ShowDown =
  | { type: 'spotify'; id?: string; command:
      { action: 'session'; secret: string; automatic?: boolean } |
      { action: 'invite' | 'prepare' | 'test' | 'stop' | 'disconnect'; revision: string; device?: string; invitation?: string } }
  /** «Calibra» (D349): the PA clicks for that projector screen (`screen-N`), or, with null, the clicks stop. */
  | { type: 'calibrate'; id?: string; screenId: string | null }
  /** The output device: an id from `devices`, 'default' (the system's) or 'none'; with that device's own latency
   * (CoreAudio's stream latency, from the app) when known. */
  | { type: 'setOutput'; id?: string; sink: string; deviceLatencyMs?: number }
  /** «Torna a engegar el so» (E8): the output closed and opened again. */
  | { type: 'restartAudio'; id?: string }
  /** The only way the show stops (besides SIGTERM): the supervisor's «Aturar el show». */
  | { type: 'shutdown'; id?: string };

/** Show → supervisor. */
export type ShowUp =
  | { type: 'spotify'; status: SpotifyRouteStatus }
  /**
   * The engine runs: its pid, port, the laptop's LAN addresses (best first; empty without --lan), the relay token, the
   * repertoire it serves, whether it runs in test mode (--test), when the show started (`--started-at-ms` when this process
   * continues one, else this process's start: continuedFrom), and the Game: its id once journalled,
   * and whether a `--fresh` start still waits for the new Game's first entry (a restart before it must be fresh again).
   */
  | { type: 'ready'; pid: number; port: number; lan: string[]; token: string; repertoire: string; test: boolean; startedAtMs: number; gameId: string | null; freshPending: boolean }
  /** `--fresh`'s new Game has its first journal entry: from now on a restart resumes it (omit --fresh). */
  | { type: 'gameStarted'; gameId: string }
  | { type: 'health'; health: EngineHealth }
  /** The output devices, on start and whenever the list changes, and what plays. */
  | { type: 'devices'; devices: OutputDevice[]; sink: string; lost: boolean }
  /** The output's level ten times a second (dBFS; −Infinity as null): the app's meter. */
  | { type: 'level'; peakDb: number | null; rmsDb: number | null }
  /** The console's «Proves» new Game (testReset, test mode only): restart this process with --fresh. */
  | { type: 'testReset' }
  | { type: 'error'; message: string }
  | { type: 'ack'; id: string; ok: boolean; message?: string }
  /** Every SHOW_HEARTBEAT_MS from the main thread: the supervisor's watchdog takes a show that says nothing at all for
   * SHOW_SILENT_MS (apps/mac/supervisor/children/show-watch.ts) as hung, and restarts it (E1). */
  | { type: 'heartbeat' }
  /** The engine's audio clock (D284's watchdog, the state's `audioStalled`): stalled since `sinceMs` (epoch ms), or null
   * once it advances again; said as it changes, and to a supervisor that connects during a stall. A clock that stays
   * stalled after «Torna a engegar el so» is a hung show to the supervisor (show-watch.ts StallWatch), its main thread
   * alive or not. */
  | { type: 'audioStall'; sinceMs: number | null };

/** The show process's exit code when it was told to continue a Game (`--continue`) and has none to resume. */
export const NOTHING_TO_CONTINUE_EXIT = 4;

/** How often the show says `heartbeat`. */
export const SHOW_HEARTBEAT_MS = 1000;

/** The stall a state the engine emits carries (`audioStalled.sinceMs`, D284), or null: what `audioStall` says. */
export function audioStallOf(state: Record<string, unknown>): number | null {
  const stalled = state.audioStalled as { sinceMs?: unknown } | null | undefined;
  return typeof stalled?.sinceMs === 'number' ? stalled.sinceMs : null;
}

/** When the show a process runs started: the `--started-at-ms` it continues (a whole epoch ms, not in the future), else
 * `nowMs`, this process's own start. */
export const continuedFrom = (startedAtMs: number, nowMs: number): number =>
  Number.isSafeInteger(startedAtMs) && startedAtMs > 0 && startedAtMs <= nowMs ? startedAtMs : nowMs;

const DOWN_TYPES = new Set(['spotify', 'calibrate', 'setOutput', 'restartAudio', 'shutdown']);

/** A message from the supervisor, checked as far as its type and fields go; null otherwise. */
export function readDown(message: unknown): ShowDown | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (typeof m.type !== 'string' || !DOWN_TYPES.has(m.type)) return null;
  if (m.id !== undefined && typeof m.id !== 'string') return null;
  if (m.type === 'spotify') {
    const c = (message as Extract<ShowDown, {type: 'spotify'}>).command;
    if (!c || (c.action === 'session' ? typeof c.secret !== 'string' || !c.secret :
        !['invite','prepare','test','stop','disconnect'].includes(c.action) || typeof c.revision !== 'string' ||
        (c.action === 'invite' && typeof c.invitation !== 'string') ||
        (c.action === 'prepare' && typeof c.device !== 'string'))) return null;
  }
  if (m.type === 'setOutput' && (typeof m.sink !== 'string' || (m.deviceLatencyMs !== undefined && !(typeof m.deviceLatencyMs === 'number' && m.deviceLatencyMs >= 0 && m.deviceLatencyMs < 1000)))) return null;
  if (m.type === 'calibrate' && m.screenId !== null && !(typeof m.screenId === 'string' && /^screen-\d{1,2}$/.test(m.screenId))) return null;
  return m as ShowDown;
}

const UP_TYPES = new Set(['spotify', 'ready', 'gameStarted', 'health', 'devices', 'level', 'testReset', 'error', 'ack', 'heartbeat', 'audioStall']);

/** A message from the show, as far as its type goes; null otherwise. */
export function readUp(message: unknown): ShowUp | null {
  if (!message || typeof message !== 'object') return null;
  const type = (message as { type?: unknown }).type;
  return typeof type === 'string' && UP_TYPES.has(type) ? (message as ShowUp) : null;
}

export const showSocketFile = (home: string): string => path.join(home, 'show.sock');
export const showPidFile = (home: string): string => path.join(home, 'show.pid');

/** A Unix socket's path is limited to 103 bytes on macOS, and a scratch home can be longer: such a path is bound (or
 * connected) relative to its folder, which is made the working directory for that one synchronous call. */
const MAX_SOCKET_PATH = 100;
function inFolderOf<T>(file: string, f: (name: string) => T): T {
  if (Buffer.byteLength(file) <= MAX_SOCKET_PATH) return f(file);
  const cwd = process.cwd();
  process.chdir(path.dirname(file));
  try {
    return f(path.basename(file));
  } finally {
    process.chdir(cwd);
  }
}

export function listenUnix(server: net.Server, file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    inFolderOf(file, (name) => server.listen(name, () => {
      server.off('error', reject);
      resolve();
    }));
  });
}

export function connectUnix(file: string): net.Socket {
  return inFolderOf(file, (name) => net.connect(name));
}

/** Calls `onMessage` with each JSON line `socket` receives; a line that isn't JSON is dropped. */
export function readLines(socket: net.Socket, onMessage: (message: unknown) => void): void {
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      try {
        onMessage(JSON.parse(line));
      } catch {
        // not a message
      }
    }
  });
}

export const writeLine = (socket: net.Socket, message: ShowUp | ShowDown): void => {
  if (!socket.destroyed && socket.writable) socket.write(`${JSON.stringify(message)}\n`);
};

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/**
 * Whether `pid` is another program that got the number of the one that wrote `file`: it started after the file was
 * written. A laptop that lost its power keeps the file, and after the restart its low numbers belong to macOS's own
 * programs. Unknown (no answer from ps): false, so a live holder is never pushed out.
 */
export function pidReused(pid: number, file: string): boolean {
  try {
    const started = Date.parse(execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', timeout: 3000, env: { ...process.env, LC_ALL: 'C' } }).trim());
    // ps says whole seconds, and the holder writes its file a moment after it starts.
    return started > fs.statSync(file).mtimeMs + 2000;
  } catch {
    return false;
  }
}

/** The running show process's pid for `home`, or null (no pid file, or its process is gone). */
export function runningShowPid(home: string): number | null {
  try {
    const pid = Number(fs.readFileSync(showPidFile(home), 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 && alive(pid) ? pid : null;
  } catch {
    return null;
  }
}

/**
 * One show process per home (they would share the journal's files): the pid file taken, or the pid of the one that
 * holds it. A pid file whose process is gone (a crash, a kill -9, the laptop's power) is taken over, also when another
 * program has that pid now.
 */
export function takeShowLock(home: string, pid = process.pid): { ok: true; release: () => void } | { ok: false; pid: number } {
  const file = showPidFile(home);
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(file, `${pid}\n`, { flag: 'wx', mode: 0o600 });
      return {
        ok: true,
        release: () => {
          try {
            if (Number(fs.readFileSync(file, 'utf8').trim()) === pid) fs.rmSync(file);
          } catch {
            // already gone
          }
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const holder = runningShowPid(home);
      if (holder !== null && holder !== pid && !pidReused(holder, file)) return { ok: false, pid: holder };
      fs.rmSync(file, { force: true });
    }
  }
  throw new Error(`could not take ${file}`);
}
