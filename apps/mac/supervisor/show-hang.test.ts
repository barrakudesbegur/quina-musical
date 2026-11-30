// E1 for a hung show (show-watch.ts). On 30 Nov the show's main thread blocked for good inside node-web-audio-api: no
// sound, no HTTP, no socket, SIGTERM ignored, and only «Torna a engegar el show» by hand brought it back. Against the
// fake show (which hangs the same way, children/fake-show.ts): a show that stops answering is killed (SIGTERM, then
// SIGKILL) and restarted from its journal within SHOW_SILENT_MS + SHOW_TERM_GRACE_MS and a start; one merely busy for
// 2 s is left alone; restarts that hang again count towards E1b, which then waits for a person; and «Torna a engegar el
// so» (E8) that the show doesn't answer restarts the show. The watchdog's clock: a supervisor that was itself paused
// (the laptop asleep, or paged out under memory pressure) starts the count again instead of killing the show.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../show/night/ipc.ts';
import { hang, hangEachStart, scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { SHOW_SILENT_MS, SHOW_TERM_GRACE_MS, SHOW_WATCH_LATE_MS, SHOW_WATCH_TICK_MS, SOUND_ANSWER_MS, ShowWatch } from './children/show-watch.ts';
import { Supervisor, type SupervisorWaits } from './supervisor.ts';
import { FakeHid } from './wii/fake-hid.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

test('the watch: silent for SHOW_SILENT_MS is hung; any line starts the count again; so does a tick that came late', () => {
  assert.equal(SHOW_SILENT_MS, 8000);
  assert.equal(SHOW_TERM_GRACE_MS, 2000);
  assert.equal(SOUND_ANSWER_MS, 5000);
  // Each tick on time, one second apart, the wall clock with it.
  const at = (s: number, wallOffsetS = 0) => ({ monoMs: s * 1000, wallMs: 1_764_500_000_000 + (s + wallOffsetS) * 1000 });
  const w = new ShowWatch(at(0));
  for (let s = 1; s < 8; s += 1) assert.equal(w.tick(at(s), 0), false, `${s} s`);
  assert.equal(w.tick(at(8), 0), true, 'silent since the adoption for 8 s');

  // Heard at 5 s: hung 8 s after that, not before.
  const heard = new ShowWatch(at(0));
  for (let s = 1; s <= 12; s += 1) assert.equal(heard.tick(at(s), 5000), false, `${s} s`);
  assert.equal(heard.tick(at(13), 5000), true);

  // The supervisor paged out for 10 s (its tick 10 s late, the show's lines waiting unread in the socket): the count
  // starts again at that tick.
  const paused = new ShowWatch(at(0));
  for (let s = 1; s <= 5; s += 1) paused.tick(at(s), 0);
  assert.equal(paused.tick(at(15), 0), false, 'late by 9 s: not a hang');
  for (let s = 16; s < 23; s += 1) assert.equal(paused.tick(at(s), 0), false, `${s} s`);
  assert.equal(paused.tick(at(23), 0), true, '8 s of its own on-time ticks');
  // A tick just within the margin is on time.
  const onTime = new ShowWatch(at(0));
  assert.equal(onTime.tick({ monoMs: SHOW_WATCH_TICK_MS + SHOW_WATCH_LATE_MS, wallMs: at(0).wallMs + SHOW_WATCH_TICK_MS + SHOW_WATCH_LATE_MS }, 0), false);
  for (let s = 4; s < 8; s += 1) onTime.tick(at(s), 0);
  assert.equal(onTime.tick(at(8), 0), true, 'not restarted by a tick within the margin');

  // The Mac slept for an hour: the monotonic clock stood still, the wall clock jumped. The count starts again.
  const slept = new ShowWatch(at(0));
  for (let s = 1; s <= 6; s += 1) slept.tick(at(s), 0);
  assert.equal(slept.tick(at(7, 3600), 0), false, 'just woke');
  for (let s = 8; s < 15; s += 1) assert.equal(slept.tick(at(s, 3600), 0), false, `${s} s`);
  assert.equal(slept.tick(at(15, 3600), 0), true);
});

/** A running fake show on `port`, and a supervisor reattached to it (as after a respawn), its log kept; `done` stops
 * both, also when the reattach didn't happen (each test checks it inside its try). */
async function running(port: number, waits: Partial<SupervisorWaits> = {}) {
  const s = scratch();
  const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
  const up = await show.waitReady(10_000);
  show.detach();
  const lines: { atMs: number; line: string }[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port, log: (line) => lines.push({ atMs: Date.now(), line }), onExit: () => {}, hid: async () => new FakeHid(), waits });
  const failed = await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} })).then(() => null, (error: unknown) => error);
  const inner = sup as unknown as { show: ShowProcess | null; world: { life: { kind: string }; show: { child: string; restarts: number } } };
  const reattached = () => {
    assert.ok(up, `the fake show is up: ${show.lastLine()}`);
    assert.equal(failed, null, 'the supervisor started');
    assert.equal(inner.world.life.kind, 'running', `reattached: ${lines.map((l) => l.line).join('\n')}`);
  };
  /** The pid of the show the supervisor holds once it is up, else null. */
  const upPid = () => (inner.world.show.child === 'up' ? (inner.show?.ready?.pid ?? null) : null);
  const said = (re: RegExp) => lines.find((l) => re.test(l.line)) ?? null;
  const done = async () => {
    await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  };
  return { s, sup, inner, pid: show.pid, upPid, lines, said, reattached, done };
}

test('a show busy for 2 s is left alone; one that stops answering is killed and restarted from its journal', { timeout: 60_000 }, async () => {
  const r = await running(5760);
  try {
    r.reattached();
    // Busy for 2 s (its main thread blocked, then back): nothing happens, for a whole silence's length after.
    hang(r.s.home, 2000);
    await sleep(2000 + SHOW_SILENT_MS + 1500);
    assert.equal(r.upPid(), r.pid, 'the same show');
    assert.equal(r.said(/hung/), null, r.lines.map((l) => l.line).join('\n'));

    // Blocked for good, as on 30 Nov: it ignores SIGTERM (its handler never runs), gets SIGKILL, and a new show runs.
    const t0 = Date.now();
    hang(r.s.home, null);
    assert.ok(await until(() => r.upPid() !== null && r.upPid() !== r.pid, SHOW_SILENT_MS + SHOW_TERM_GRACE_MS + 8000), `restarted: ${r.lines.map((l) => l.line).join('\n')}`);
    const took = Date.now() - t0;
    assert.ok(took < SHOW_SILENT_MS + SHOW_WATCH_TICK_MS + SHOW_TERM_GRACE_MS + 3000, `back within ${took} ms`);
    const hung = r.said(/^the show process \(pid \d+\) has said nothing for 8 s: it is hung; stopping it \(SIGTERM, SIGKILL after 2 s\) to start it again$/);
    assert.ok(hung, r.lines.map((l) => l.line).join('\n'));
    const restarted = r.said(/^show process started \(pid \d+\)$/);
    assert.ok(restarted, 'started again (E1), not as a new Game');
    assert.ok(restarted.atMs - hung.atMs >= SHOW_TERM_GRACE_MS - 200, 'SIGTERM was ignored: SIGKILL after the grace');
    assert.ok(hung.atMs - t0 >= SHOW_SILENT_MS - 500, `not before its silence: ${hung.atMs - t0} ms`);
    assert.equal(r.inner.world.show.restarts, 1);
    assert.equal(runningShowPid(r.s.home), r.upPid(), 'the new show holds the pid file');
  } finally {
    await r.done();
  }
});

test('restarts that hang again count towards E1b: after two, the show waits for «Torna a engegar»', { timeout: 60_000 }, async () => {
  const r = await running(5761, { showSilentMs: 1500, showTermGraceMs: 500 });
  try {
    r.reattached();
    // Every new show hangs for good 300 ms after it comes up; the running one hangs now.
    hangEachStart(r.s.home, 300);
    hang(r.s.home, null);
    assert.ok(await until(() => r.inner.world.show.child === 'failed', 30_000), `E1b: ${r.inner.world.show.child}\n${r.lines.map((l) => l.line).join('\n')}`);
    assert.equal(r.inner.world.show.restarts, 2, 'the hung show, then two restarts that hung too');
    assert.deepEqual(r.lines.map((l) => l.line).filter((l) => l.startsWith("the show's restart ended")), [
      "the show's restart ended before it had run 30 s (1)",
      "the show's restart ended before it had run 30 s (2)",
    ]);
    const v = r.sup.current();
    assert.equal(v.estat.banners.find((b) => b.id === 'e1b')?.title, "El show no s'ha pogut tornar a engegar.");
    await sleep(3000);
    assert.equal(r.lines.filter((l) => l.line.startsWith('show process started')).length, 2, 'nothing starts while it waits for a person');

    // «Torna a engegar» (the cause gone): it starts and stays up.
    hangEachStart(r.s.home, null);
    assert.deepEqual(await r.sup.command({ cmd: 'restartShow' }), { ok: true, message: null });
    assert.ok(await until(() => r.upPid() !== null, 10_000), 'up again');
    const pid = r.upPid();
    await sleep(1500 + 2000);
    assert.equal(r.upPid(), pid, 'and stays');
  } finally {
    await r.done();
  }
});

test('«Torna a engegar el so» (E8) the show doesn\'t answer restarts the show; answered, it is the sound alone', { timeout: 60_000 }, async () => {
  // The watchdog's own silence far off, so the unanswered command is what restarts it.
  const r = await running(5762, { showSilentMs: 60_000, soundAnswerMs: 1000 });
  try {
    r.reattached();
    assert.deepEqual(await r.sup.command({ cmd: 'restartSound' }), { ok: true, message: null }, `answered: ${r.lines.map((l) => l.line).join('\n')}`);
    assert.equal(r.said(/hung/), null, 'answered: no restart');
    hang(r.s.home, null);
    await sleep(200);
    assert.deepEqual(await r.sup.command({ cmd: 'restartSound' }), { ok: true, message: null }, 'taken: the show restarts');
    assert.ok(r.said(/^the show process \(pid \d+\) didn't answer «Torna a engegar el so» in 1 s: it is hung; stopping it/), r.lines.map((l) => l.line).join('\n'));
    assert.ok(await until(() => r.upPid() !== null && r.upPid() !== r.pid, 10_000), 'restarted');
    assert.equal(r.inner.world.show.restarts, 1);
  } finally {
    await r.done();
  }
});
