// A fake show for the supervisor's tests (D374): a scratch repo whose apps/show/night/main.ts speaks night/ipc.ts's
// socket (ready, the devices, an ack for each message, shutdown), so a supervisor can start it, find it and stop it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const IPC = path.resolve(import.meta.dirname, '../../../show/night/ipc.ts');

export const FAKE_SHOW = `
import fs from 'node:fs';
import net from 'node:net';
import { continuedFrom, listenUnix, readDown, readLines, showSocketFile, takeShowLock, writeLine } from ${JSON.stringify(IPC)};
const args = process.argv.slice(2);
const home = args[args.indexOf('--home') + 1];
const lock = takeShowLock(home);
if (!lock.ok) process.exit(3);
process.on('exit', lock.release);
const fresh = args.includes('--fresh');
const ready = { type: 'ready', pid: process.pid, port: Number(args[args.indexOf('--port') + 1]), lan: [], token: 'FAKETOKEN1234', repertoire: 'fake', test: args.includes('--test'), startedAtMs: continuedFrom(args.includes('--started-at-ms') ? Number(args[args.indexOf('--started-at-ms') + 1]) : NaN, Date.now()), gameId: 'g-1', freshPending: fresh };
const server = net.createServer((socket) => {
  writeLine(socket, ready);
  writeLine(socket, { type: 'devices', devices: [{ id: '7', label: 'Fake' }], sink: args[args.indexOf('--sink') + 1], lost: false });
  readLines(socket, (raw) => {
    const m = readDown(raw);
    if (!m) return;
    if (m.id) writeLine(socket, { type: 'ack', id: m.id, ok: m.type !== 'calibrate' || m.screenId === null, ...(m.type === 'calibrate' && m.screenId ? { message: 'only at the doors or in a Break' } : {}) });
    if (m.type === 'shutdown') setTimeout(() => process.exit(0), 50);
  });
});
fs.rmSync(showSocketFile(home), { force: true }); // a crashed show's, as main.ts does
await listenUnix(server, showSocketFile(home));
setInterval(() => {}, 1000);
`;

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
