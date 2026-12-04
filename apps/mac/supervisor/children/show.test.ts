// The show process as the supervisor holds it (D374), against a fake show (a scratch repo whose
// apps/show/night/main.ts speaks night/ipc.ts's socket): started detached, `ready`, a message and its ack, a second
// supervisor finding it after the first let go (it plays on), and «Aturar» stopping it, its pid file gone; a show
// restarted after a crash keeping the show's start, so a supervisor that reattaches later reads «En marxa fa …» right;
// and «Preparació»'s ticks (F1), kept in settings.json until «Aturar el show» unticks them. The fake show itself must
// outlive a supervisor that hangs up at any moment, or a reattach finds no show (4 Dec's random failures).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { connectUnix, continuedFrom, runningShowPid, showSocketFile } from '../../../show/night/ipc.ts';
import { loadSettings } from '../settings.ts';
import { Supervisor } from '../supervisor.ts';
import { FakeHid } from '../wii/fake-hid.ts';
import { hang, scratch } from './fake-show.ts';
import { ShowProcess, isShowProcess, showArgs } from './show.ts';

const args = { port: 5999, repertoire: 'fake', test: true, fresh: true, sink: 'none', deviceLatencyMs: 14.37 };

test('showArgs: the night flags, --fresh only when asked, the device latency rounded', () => {
  assert.deepEqual(showArgs('/h', { ...args, test: false, fresh: false }), ['--home', '/h', '--lan', '--port', '5999', '--repertoire', 'fake', '--sink', 'none', '--device-latency-ms', '14.37']);
  assert.deepEqual(showArgs('/h', args).slice(-2), ['--test', '--fresh']);
  assert.deepEqual(showArgs('/h', { ...args, startedAtMs: 1764400000000 }).slice(-2), ['--started-at-ms', '1764400000000'], 'a show continued');
});

test("a show's start: the one a process continues, else its own; never one in the future or not a time", () => {
  assert.equal(continuedFrom(1000, 5000), 1000);
  for (const odd of [NaN, 0, -1, 6000, 1.5]) assert.equal(continuedFrom(odd, 5000), 5000, String(odd));
});

test('«En marxa fa …» after a crashed show and then a respawned supervisor: the show\'s start, not the new process\'s (D374)', async () => {
  const s = scratch();
  const supervisors: Supervisor[] = [];
  const supervisor = async () => {
    const sup = new Supervisor({ home: s.home, repo: s.repo, port: 5999, log: () => {}, onExit: () => {}, hid: async () => new FakeHid() });
    supervisors.push(sup);
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    return sup;
  };
  const since = (sup: Supervisor) => {
    const life = (sup as unknown as { world: { life: { kind: string; sinceMs?: number } } }).world.life;
    return life.kind === 'running' ? life.sinceMs : null;
  };
  try {
    // A show running since 40 minutes ago (started by a supervisor gone since), and a supervisor that reattaches to it.
    const startedAtMs = Date.now() - 40 * 60_000;
    const first = ShowProcess.start({ repo: s.repo, home: s.home, args: { ...args, fresh: false, startedAtMs } });
    assert.ok(await first.waitReady(10_000));
    first.detach();
    const a = await supervisor();
    assert.equal(since(a), startedAtMs, 'reattached: the show\'s start');
    // The show crashes (E1): the supervisor starts it again, and the new process continues the same show.
    const crashed = runningShowPid(s.home)!;
    process.kill(crashed, 'SIGKILL');
    // Restarted and running: the supervisor holds the new process, which holds the pid file. (Here the crashed show is
    // this test's own child, a zombie for a moment, so the first restart can find its pid file still held and retry.)
    const sa = a as unknown as { show: ShowProcess | null; world: { show: { child: string } } };
    const restarted = () => {
      const pid = sa.show?.ready?.pid ?? null;
      return pid !== null && pid !== crashed && sa.world.show.child === 'up' && runningShowPid(s.home) === pid;
    };
    for (let t = 0; t < 150 && !restarted(); t += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(restarted(), 'restarted, and the supervisor has the new process');
    assert.equal(since(a), startedAtMs);
    // That supervisor goes too (killed); the next one reads the show's start from the restarted process.
    await supervisors.shift()!.shutdown('replaced');
    const b = await supervisor();
    assert.equal(since(b), startedAtMs, 'after a restart and a respawn: still the show\'s start');
  } finally {
    for (const sup of supervisors) await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  }
});

test("«Preparació»'s ticks (F1): saved as they're ticked, refused while the show stops, all unticked once it has", async () => {
  const s = scratch();
  const sup = new Supervisor({ home: s.home, repo: s.repo, port: 5999, log: () => {}, onExit: () => {}, hid: async () => new FakeHid() });
  const life = () => (sup as unknown as { world: { life: { kind: string } } }).world.life.kind;
  try {
    const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { ...args, fresh: false } });
    assert.ok(await show.waitReady(10_000));
    show.detach();
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    assert.equal(life(), 'running', 'reattached to the show');
    assert.deepEqual(await sup.command({ cmd: 'checklist', item: 'reach', done: true }), { ok: true, message: null });
    assert.deepEqual(await sup.command({ cmd: 'checklist', item: 'hotspot', done: true }), { ok: true, message: null });
    assert.deepEqual(loadSettings(s.home, '2026').checklist, ['hotspot', 'reach'], 'in settings.json at once');
    const bogus = { cmd: 'checklist', item: 'bogus', done: true } as unknown as Parameters<Supervisor['command']>[0];
    assert.equal((await sup.command(bogus)).ok, false);
    assert.deepEqual(await sup.command({ cmd: 'stop', force: true }), { ok: true, message: null });
    assert.equal(life(), 'stopping');
    assert.equal((await sup.command({ cmd: 'checklist', item: 'charger', done: true })).ok, false, 'not while it stops');
    for (let t = 0; t < 100 && life() !== 'stopped'; t += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(life(), 'stopped');
    assert.deepEqual(loadSettings(s.home, '2026').checklist, [], 'the next night starts with them to do');
    // Ticked while stopped: kept for the next start.
    assert.deepEqual(await sup.command({ cmd: 'checklist', item: 'charger', done: true }), { ok: true, message: null });
    assert.deepEqual(loadSettings(s.home, '2026').checklist, ['charger']);
  } finally {
    await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  }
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

test('the fake show outlives a supervisor that hangs up before it is answered (its EPIPE once ended it, 4 Dec)', { timeout: 20_000 }, async () => {
  const s = scratch();
  try {
    const show = ShowProcess.start({ repo: s.repo, home: s.home, args });
    assert.ok(await show.waitReady(10_000));
    show.detach();
    // Its main thread blocked for 800 ms (as a loaded machine can pause it between two writes): a supervisor connects
    // and hangs up meanwhile, so the show's first lines to it go to a closed socket.
    hang(s.home, 800);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const socket = connectUnix(showSocketFile(s.home));
    await new Promise((resolve) => socket.once('connect', resolve));
    socket.destroy();
    await new Promise((resolve) => setTimeout(resolve, 800 + 700));
    assert.equal(runningShowPid(s.home), show.pid, `still running: ${show.lastLine()}`);
    const again = ShowProcess.find(s.home);
    assert.equal((await again?.waitReady(5000))?.pid, show.pid, 'and a supervisor reattaches to it');
    again?.detach();
  } finally {
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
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
