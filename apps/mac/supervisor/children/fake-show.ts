// A fake show for the supervisor's tests (D374): a scratch repo whose apps/show/night/main.ts speaks night/ipc.ts's
// socket (ready, the devices, an ack for each message, shutdown, a heartbeat every SHOW_HEARTBEAT_MS), so a supervisor
// can start it, find it and stop it. It can also hang as the real one did on 30 Nov (hang()): its main thread blocked,
// so it says nothing, answers nothing and ignores SIGTERM (it has a handler, as main.ts does, that never gets to run).
// Or its audio clock stalls as the real one's did first that day (stall()): it says `audioStall` and goes on answering
// everything, and the stall ends by itself, at the next `restartAudio` (which it notes in its log), or never.
// A supervisor that hangs up at any moment never ends it (4 Dec: on a loaded machine one did between `ready` and
// `devices`, the EPIPE killed the fake show, and the supervisor under test found no show to reattach to).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const IPC = path.resolve(import.meta.dirname, '../../../show/night/ipc.ts');
const HANG_NOW = 'fake-hang-now.json';
const HANG_EACH_START = 'fake-hang-each-start.json';
const STALL_NOW = 'fake-stall-now.json';
const STALL_EACH_START = 'fake-stall-each-start.json';

export const FAKE_SHOW = `
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { SHOW_HEARTBEAT_MS, continuedFrom, listenUnix, readDown, readLines, showSocketFile, takeShowLock, writeLine } from ${JSON.stringify(IPC)};
const args = process.argv.slice(2);
const home = args[args.indexOf('--home') + 1];
const block = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms ?? Infinity);
const lock = takeShowLock(home);
if (!lock.ok) process.exit(3);
process.on('exit', lock.release);
const fresh = args.includes('--fresh');
const ready = { type: 'ready', pid: process.pid, port: Number(args[args.indexOf('--port') + 1]), lan: [], token: 'FAKETOKEN1234', repertoire: 'fake', test: args.includes('--test'), startedAtMs: continuedFrom(args.includes('--started-at-ms') ? Number(args[args.indexOf('--started-at-ms') + 1]) : NaN, Date.now()), gameId: 'g-1', freshPending: fresh };
// ${HANG_NOW}: block for its number of ms (null: for good), once; ${HANG_EACH_START}: every start hangs for good that
// many ms after its first ready (a restart that comes up, then hangs).
const hangEach = fs.existsSync(path.join(home, ${JSON.stringify(HANG_EACH_START)})) ? JSON.parse(fs.readFileSync(path.join(home, ${JSON.stringify(HANG_EACH_START)}), 'utf8')) : null;
let hangArmed = false;
const sockets = new Set();
const say = (m) => {
  for (const socket of sockets) writeLine(socket, m);
};
// The audio clock: stalled since (epoch ms) or null, and how the stall ends: after a number of ms, 'restartAudio', 'never'.
// ${STALL_NOW}: a stall now, once; ${STALL_EACH_START}: every start's clock stalls for good as a supervisor connects.
let stalledSince = null;
let stallUntil = null;
const advance = () => {
  if (stalledSince === null) return;
  stalledSince = stallUntil = null;
  say({ type: 'audioStall', sinceMs: null });
};
const stall = (until) => {
  stalledSince = Date.now();
  stallUntil = until;
  say({ type: 'audioStall', sinceMs: stalledSince });
  if (typeof until === 'number') setTimeout(advance, until);
};
const stallEach = fs.existsSync(path.join(home, ${JSON.stringify(STALL_EACH_START)}));
let stallArmed = false;
const server = net.createServer((socket) => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  // As main.ts does: a supervisor can hang up between two of these lines (a test's ShowProcess reads 'ready' and
  // detaches), and the next write's EPIPE, with no listener, would end this process (its pid file with it).
  socket.on('error', () => sockets.delete(socket));
  writeLine(socket, ready);
  if (typeof hangEach === 'number' && !hangArmed) {
    hangArmed = true;
    setTimeout(() => block(null), hangEach);
  }
  writeLine(socket, { type: 'devices', devices: [{ id: '7', label: 'Fake' }], sink: args[args.indexOf('--sink') + 1], lost: false });
  if (stalledSince !== null) writeLine(socket, { type: 'audioStall', sinceMs: stalledSince });
  if (stallEach && !stallArmed) {
    stallArmed = true;
    stall('never');
  }
  readLines(socket, (raw) => {
    const m = readDown(raw);
    if (!m) return;
    if (m.id) writeLine(socket, { type: 'ack', id: m.id, ok: m.type !== 'calibrate' || m.screenId === null, ...(m.type === 'calibrate' && m.screenId ? { message: 'only at the doors or in a Break' } : {}) });
    if (m.type === 'shutdown') setTimeout(() => process.exit(0), 50);
    if (m.type === 'restartAudio') {
      console.log('fake show: restartAudio');
      if (stallUntil === 'restartAudio') setTimeout(advance, 300);
    }
  });
});
fs.rmSync(showSocketFile(home), { force: true }); // a crashed show's, as main.ts does
await listenUnix(server, showSocketFile(home));
process.on('SIGTERM', () => process.exit(0));
setInterval(() => {
  for (const socket of sockets) writeLine(socket, { type: 'heartbeat' });
}, SHOW_HEARTBEAT_MS);
setInterval(() => {
  const stallFile = path.join(home, ${JSON.stringify(STALL_NOW)});
  if (fs.existsSync(stallFile)) {
    const { until } = JSON.parse(fs.readFileSync(stallFile, 'utf8'));
    fs.rmSync(stallFile);
    stall(until);
  }
  const file = path.join(home, ${JSON.stringify(HANG_NOW)});
  if (!fs.existsSync(file)) return;
  const ms = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.rmSync(file);
  block(ms);
}, 50);
`;

/** Written whole (a temporary file renamed): the fake show never reads half of it. */
function writeWhole(file: string, value: unknown): void {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}

/** Makes the fake show for `home` block its main thread now, for `ms` (null: for good, as the 30 Nov hang). */
export function hang(home: string, ms: number | null): void {
  writeWhole(path.join(home, HANG_NOW), ms);
}

/** Makes every fake show started for `home` from now on hang for good `ms` after its first `ready` (a restart that
 * comes up, then hangs); `null` stops it. */
export function hangEachStart(home: string, ms: number | null): void {
  if (ms === null) fs.rmSync(path.join(home, HANG_EACH_START), { force: true });
  else writeWhole(path.join(home, HANG_EACH_START), ms);
}

/** Makes the fake show for `home` say its audio clock is stalled now, its main thread alive: the stall ends by itself
 * after `until` ms, at the next `restartAudio` (300 ms after it), or never. */
export function stall(home: string, until: number | 'restartAudio' | 'never'): void {
  writeWhole(path.join(home, STALL_NOW), { until });
}

/** Makes every fake show started for `home` from now on say its clock is stalled for good as a supervisor connects (a
 * restart into the same stall); false stops it. */
export function stallEachStart(home: string, on: boolean): void {
  if (on) writeWhole(path.join(home, STALL_EACH_START), true);
  else fs.rmSync(path.join(home, STALL_EACH_START), { force: true });
}

/** How many `restartAudio` the fake shows for `home` were sent (their log's notes). */
export function restartAudios(home: string): number {
  try {
    return fs.readFileSync(path.join(home, 'logs', 'show.log'), 'utf8').split('\n').filter((l) => l === 'fake show: restartAudio').length;
  } catch {
    return 0;
  }
}

/** A scratch repo holding the fake show, and an empty home beside it; `done` removes both. */
export function scratch(): { base: string; repo: string; home: string; done: () => void } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-showproc-'));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(path.join(repo, 'apps/show/night'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'apps/show/night/main.ts'), FAKE_SHOW);
  const home = path.join(base, 'h');
  fs.mkdirSync(home);
  return { base, repo, home, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}
