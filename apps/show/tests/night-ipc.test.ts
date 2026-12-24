// The show process's socket (night/ipc.ts, D374): what it accepts from a supervisor, the one-show-per-home pid file,
// and a socket path too long for macOS's 103 bytes bound relative to its folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { audioStallOf, connectUnix, listenUnix, readDown, readLines, readUp, runningShowPid, showPidFile, takeShowLock } from '../night/ipc.ts';

test('readDown: only the four messages a supervisor sends, with their fields checked', () => {
  assert.deepEqual(readDown({ type: 'calibrate', id: 'a', screenId: 'screen-2' }), { type: 'calibrate', id: 'a', screenId: 'screen-2' });
  assert.deepEqual(readDown({ type: 'calibrate', screenId: null }), { type: 'calibrate', screenId: null });
  assert.equal(readDown({ type: 'calibrate', screenId: 'projector' }), null);
  assert.deepEqual(readDown({ type: 'setOutput', sink: 'none', deviceLatencyMs: 14.4 }), { type: 'setOutput', sink: 'none', deviceLatencyMs: 14.4 });
  assert.equal(readDown({ type: 'setOutput', sink: 'none', deviceLatencyMs: -1 }), null);
  assert.equal(readDown({ type: 'setOutput' }), null);
  assert.deepEqual(readDown({ type: 'restartAudio' }), { type: 'restartAudio' });
  assert.deepEqual(readDown({ type: 'shutdown', id: '7' }), { type: 'shutdown', id: '7' });
  // What the relay takes instead (relay.screens, relay.identify) is not the show's.
  assert.equal(readDown({ type: 'setScreens', screens: [] }), null);
  assert.equal(readDown({ type: 'identify', screenId: 'screen-1', untilMs: 1 }), null);
  assert.equal(readDown({ type: 'shutdown', id: 7 }), null);
  assert.equal(readUp({ type: 'testReset' })?.type, 'testReset');
  assert.equal(readUp({ type: 'heartbeat' })?.type, 'heartbeat', "the supervisor's watchdog hears it");
  assert.deepEqual(readUp({ type: 'audioStall', sinceMs: 5 }), { type: 'audioStall', sinceMs: 5 }, "the supervisor's stall watch hears it");
  assert.equal(readUp({ type: 'whatever' }), null);
});

test("audioStallOf: the stall a state carries, as the show says it to the supervisor (`audioStall`)", () => {
  assert.equal(audioStallOf({ type: 'state', audioStalled: { sinceMs: 1_764_500_000_000 } }), 1_764_500_000_000);
  assert.equal(audioStallOf({ type: 'state', audioStalled: null }), null);
  assert.equal(audioStallOf({ type: 'state' }), null, 'an older engine says nothing of it');
  assert.equal(audioStallOf({ type: 'state', audioStalled: { sinceMs: '5' } }), null);
});

test('one show per home: a live pid file refuses another; a dead one is taken over; release removes only its own', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-show-lock-'));
  try {
    const first = takeShowLock(home);
    assert.ok(first.ok);
    assert.equal(runningShowPid(home), process.pid);
    const second = takeShowLock(home, process.pid + 1);
    assert.deepEqual(second, { ok: false, pid: process.pid });
    if (first.ok) first.release();
    assert.equal(fs.existsSync(showPidFile(home)), false);
    // A kill -9 leaves the file: its pid is gone, so the next show takes it.
    fs.writeFileSync(showPidFile(home), '999999\n');
    assert.equal(runningShowPid(home), null);
    const third = takeShowLock(home);
    assert.ok(third.ok);
    if (third.ok) third.release();
    // The laptop lost its power: after the restart that pid is another program's (here this test's, started after the
    // file was written), which must never keep the show from starting.
    fs.writeFileSync(showPidFile(home), `${process.pid}\n`);
    const before = new Date(Date.now() - 3_600_000);
    fs.utimesSync(showPidFile(home), before, before);
    const fourth = takeShowLock(home, process.pid + 1);
    assert.ok(fourth.ok);
    if (fourth.ok) fourth.release();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('a socket under a home path longer than macOS allows still listens and connects, one JSON line at a time', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-show-sock-'));
  const home = path.join(base, 'a-very-long-folder-name-for-a-scratch-home'.repeat(3));
  fs.mkdirSync(home, { recursive: true });
  const file = path.join(home, 'show.sock');
  assert.ok(Buffer.byteLength(file) > 103);
  const cwd = process.cwd();
  const server = net.createServer((socket) => socket.end(`${JSON.stringify({ type: 'testReset' })}\n`));
  try {
    await listenUnix(server, file);
    assert.equal(process.cwd(), cwd, 'the working directory is back');
    const client = connectUnix(file);
    const got = await new Promise<unknown>((resolve) => readLines(client, resolve));
    client.destroy();
    assert.deepEqual(got, { type: 'testReset' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(base, { recursive: true, force: true });
  }
});
