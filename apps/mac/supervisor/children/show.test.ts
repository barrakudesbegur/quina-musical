// The show process as the supervisor holds it (D374), against a fake show (a scratch repo whose
// apps/show/night/main.ts speaks night/ipc.ts's socket): started detached, `ready`, a message and its ack, a second
// supervisor finding it after the first let go (it plays on), and «Aturar» stopping it, its pid file gone.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../../show/night/ipc.ts';
import { ShowProcess, isShowProcess, showArgs } from './show.ts';

const IPC = path.resolve(import.meta.dirname, '../../../show/night/ipc.ts');

const FAKE_SHOW = `
import net from 'node:net';
import { listenUnix, readDown, readLines, showSocketFile, takeShowLock, writeLine } from ${JSON.stringify(IPC)};
const args = process.argv.slice(2);
const home = args[args.indexOf('--home') + 1];
const lock = takeShowLock(home);
if (!lock.ok) process.exit(3);
process.on('exit', lock.release);
const fresh = args.includes('--fresh');
const ready = { type: 'ready', pid: process.pid, port: Number(args[args.indexOf('--port') + 1]), lan: [], token: 'FAKETOKEN1234', repertoire: 'fake', test: args.includes('--test'), startedAtMs: Date.now(), gameId: 'g-1', freshPending: fresh };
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
await listenUnix(server, showSocketFile(home));
setInterval(() => {}, 1000);
`;

function scratch(): { repo: string; home: string; done: () => void } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-showproc-'));
  const repo = path.join(base, 'repo');
  fs.mkdirSync(path.join(repo, 'apps/show/night'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'apps/show/night/main.ts'), FAKE_SHOW);
  const home = path.join(base, 'h');
  fs.mkdirSync(home);
  return { repo, home, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const args = { port: 5999, repertoire: 'fake', test: true, fresh: true, sink: 'none', deviceLatencyMs: 14.37 };

test('showArgs: the night flags, --fresh only when asked, the device latency rounded', () => {
  assert.deepEqual(showArgs('/h', { ...args, test: false, fresh: false }), ['--home', '/h', '--lan', '--port', '5999', '--repertoire', 'fake', '--sink', 'none', '--device-latency-ms', '14.37']);
  assert.deepEqual(showArgs('/h', args).slice(-2), ['--test', '--fresh']);
});

test('started detached, found again by another supervisor, stopped only by «Aturar»', async () => {
  const s = scratch();
  try {
    const show = ShowProcess.start({ repo: s.repo, home: s.home, args });
    const ready = await show.waitReady(10_000);
    assert.ok(ready, `ready: ${show.lastLine()}`);
    assert.equal(ready.freshPending, true);
    assert.equal(ready.pid, show.pid);
    assert.equal(runningShowPid(s.home), show.pid);
    assert.ok(isShowProcess(show.pid, s.home));
    assert.equal(isShowProcess(process.pid, s.home), false, 'another program with that pid is never the show');
    assert.deepEqual(await show.send({ type: 'calibrate', screenId: 'screen-1' }), { ok: false, message: 'only at the doors or in a Break' });
    assert.deepEqual(await show.send({ type: 'restartAudio' }), { ok: true, message: null });

    // The supervisor goes (a crash): the show plays on, and the next one reattaches.
    show.detach();
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(runningShowPid(s.home), ready.pid, 'still running without a supervisor');
    const again = ShowProcess.find(s.home);
    assert.ok(again);
    assert.equal((await again.waitReady(5000))?.pid, ready.pid);

    let gone = false;
    again.onExit(() => (gone = true));
    await again.stop(5000);
    assert.ok(gone);
    assert.equal(runningShowPid(s.home), null);
    assert.equal(ShowProcess.find(s.home), null);
  } finally {
    s.done();
  }
});

test('a pid file left by a show that is gone finds nothing', () => {
  const s = scratch();
  try {
    fs.writeFileSync(path.join(s.home, 'show.pid'), `${process.pid}\n`);
    assert.equal(ShowProcess.find(s.home), null, 'this test runner is alive, but it is not a show');
  } finally {
    s.done();
  }
});
