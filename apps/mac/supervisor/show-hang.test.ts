// E1 for a hung show (show-watch.ts). On 30 Nov the show's main thread blocked for good inside node-web-audio-api: no
// sound, no HTTP, no socket, SIGTERM ignored, and only «Torna a engegar el show» by hand brought it back. Against the
// fake show (which hangs the same way, children/fake-show.ts): a show that stops answering is killed (SIGTERM, then
// SIGKILL) and restarted from its journal within SHOW_SILENT_MS + SHOW_TERM_GRACE_MS and a start; one merely busy for
// 2 s is left alone; restarts that hang again count towards E1b, which then waits for a person; and «Torna a engegar el
// so» (E8) that the show doesn't answer restarts the show. The watchdog's clock: a supervisor that was itself paused
// (the laptop asleep, or paged out under memory pressure) starts the count again instead of killing the show.
// The stall (StallWatch): a show that says its audio clock is stalled, its main thread alive (as for 3 minutes on 30 Nov),
// gets the supervisor's own «Torna a engegar el so» after STALL_SOUND_MS, and is restarted as a hung one when that (or a
// person's) didn't bring the clock back in STALL_RESTART_MS; a stall it takes back is left alone; and restarts into the
// same stall count towards E1b even when they outlive the restart's stable time.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../show/night/ipc.ts';
import { hang, hangEachStart, restartAudios, scratch, stall, stallEachStart } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { SHOW_SILENT_MS, SHOW_TERM_GRACE_MS, SHOW_WATCH_LATE_MS, SHOW_WATCH_TICK_MS, SOUND_ANSWER_MS, STALL_RESTART_MS, STALL_SOUND_MS, ShowWatch, StallWatch } from './children/show-watch.ts';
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

test('the stall watch: stalled for STALL_SOUND_MS asks for the sound again; still stalled STALL_RESTART_MS after that is hung', () => {
  assert.equal(STALL_SOUND_MS, 15_000);
  assert.equal(STALL_RESTART_MS, 10_000);
  const at = (s: number) => ({ monoMs: s * 1000, wallMs: 1_764_500_000_000 + s * 1000 });

  // Stalled from the look at 1 s: nothing for 15 s, then the sound once; hung 10 s after the sound was restarted.
  const w = new StallWatch(at(0));
  for (let s = 1; s < 16; s += 1) assert.equal(w.tick(at(s), true), null, `${s} s`);
  assert.equal(w.stalledForMs(at(16)), 15_000);
  assert.equal(w.tick(at(16), true), 'restartSound');
  w.soundRestarted(at(16));
  for (let s = 17; s < 26; s += 1) assert.equal(w.tick(at(s), true), null, `${s} s`);
  assert.equal(w.tick(at(26), true), 'hung');

  // The clock back before 15 s: nothing; a new stall counts from its own start. Back after the sound's restart: the
  // restart is forgotten, and the next stall gets one of its own.
  const back = new StallWatch(at(0));
  for (let s = 1; s <= 14; s += 1) back.tick(at(s), true);
  assert.equal(back.tick(at(15), false), null);
  assert.equal(back.stalledForMs(at(15)), null);
  for (let s = 16; s < 31; s += 1) assert.equal(back.tick(at(s), true), null, `${s} s`);
  assert.equal(back.tick(at(31), true), 'restartSound');
  back.soundRestarted(at(31));
  assert.equal(back.tick(at(33), false), null, 'the sound restart brought it back');
  for (let s = 34; s < 49; s += 1) assert.equal(back.tick(at(s), true), null, `${s} s`);
  assert.equal(back.tick(at(49), true), 'restartSound');

  // A person's «Torna a engegar el so» at 2 s into the stall is the restart: none of the supervisor's own, and hung at
  // 15 s, its 10 s long past. At 14 s into it: hung 10 s after the press.
  const early = new StallWatch(at(0));
  early.tick(at(1), true);
  early.tick(at(2), true);
  early.soundRestarted(at(3));
  for (let s = 3; s < 16; s += 1) assert.equal(early.tick(at(s), true), null, `${s} s`);
  assert.equal(early.tick(at(16), true), 'hung');
  const late = new StallWatch(at(0));
  for (let s = 1; s <= 15; s += 1) late.tick(at(s), true);
  late.soundRestarted(at(15));
  for (let s = 16; s < 25; s += 1) assert.equal(late.tick(at(s), true), null, `${s} s`);
  assert.equal(late.tick(at(25), true), 'hung');

  // A press while the clock advances is forgotten at the next look.
  const before = new StallWatch(at(0));
  before.soundRestarted(at(0));
  assert.equal(before.tick(at(1), false), null);
  for (let s = 2; s < 17; s += 1) assert.equal(before.tick(at(s), true), null, `${s} s`);
  assert.equal(before.tick(at(17), true), 'restartSound');

  // The supervisor paused (a look 10 s late, the show's lines unread meanwhile): both counts start again at that look.
  const paused = new StallWatch(at(0));
  for (let s = 1; s <= 10; s += 1) paused.tick(at(s), true);
  assert.equal(paused.tick(at(20), true), null, 'late: the stall counts from here');
  for (let s = 21; s < 35; s += 1) assert.equal(paused.tick(at(s), true), null, `${s} s`);
  assert.equal(paused.tick(at(35), true), 'restartSound');
  paused.soundRestarted(at(35));
  for (let s = 36; s < 40; s += 1) assert.equal(paused.tick(at(s), true), null, `${s} s`);
  assert.equal(paused.tick(at(50), true), null, 'late again: the restart counts from here too');
  for (let s = 51; s < 65; s += 1) assert.equal(paused.tick(at(s), true), null, `${s} s`);
  assert.equal(paused.tick(at(65), true), 'hung');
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
    const hung = r.said(/^the show process \(pid \d+\) has said nothing for 8 s: it is hung; stopping it \(SIGTERM, SIGKILL after 2 s\) to start it again$/);
    assert.ok(hung, r.lines.map((l) => l.line).join('\n'));
    const restarted = r.said(/^show process started \(pid \d+\)$/);
    assert.ok(restarted, 'started again (E1), not as a new Game');
    // Started again within the silence, a tick and the grace, by the supervisor's own log: the new process's own start
    // up is the machine's, and a loaded one makes it slower.
    const took = restarted.atMs - t0;
    assert.ok(took < SHOW_SILENT_MS + SHOW_WATCH_TICK_MS + SHOW_TERM_GRACE_MS + 3000, `back within ${took} ms`);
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
      "the show's restart ended before it had run 30 s with its audio clock advancing (1)",
      "the show's restart ended before it had run 30 s with its audio clock advancing (2)",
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

test('a show that says its audio clock stays stalled, its main thread alive, gets the sound again and then a restart', { timeout: 60_000 }, async () => {
  // The silence watch far off (the fake show says its heartbeat all along): the stall is what restarts it.
  const r = await running(5790, { showSilentMs: 60_000, stallSoundMs: 1500, stallRestartMs: 1500 });
  try {
    r.reattached();
    const t0 = Date.now();
    stall(r.s.home, 'never');
    assert.ok(await until(() => r.upPid() !== null && r.upPid() !== r.pid, 15_000), `restarted: ${r.lines.map((l) => l.line).join('\n')}`);
    const heard = r.said(/^the show says its audio clock is stalled \(since \d{4}-\d\d-\d\dT[\d:.]+Z\)$/);
    const sound = r.said(/^the show's audio clock has been stalled for \d+ s: restarting its sound \(E8\), and the show if that doesn't bring it back in 1\.5 s$/);
    const hung = r.said(/^the show process \(pid \d+\) has said its audio clock is stalled for \d+ s, and «Torna a engegar el so» didn't bring it back in 1\.5 s: it is hung; stopping it \(SIGTERM, SIGKILL after 2 s\) to start it again$/);
    assert.ok(heard && sound && hung, r.lines.map((l) => l.line).join('\n'));
    assert.ok(sound.atMs - t0 >= 1500 - 100, `the sound after the stall's 1.5 s: ${sound.atMs - t0} ms`);
    assert.ok(hung.atMs - sound.atMs >= 1500 - 100, `the show 1.5 s after the sound: ${hung.atMs - sound.atMs} ms`);
    assert.equal(restartAudios(r.s.home), 1, 'one «Torna a engegar el so», the supervisor\'s');
    assert.ok(r.said(/^show process started \(pid \d+\)$/), 'started again from its journal (E1), not as a new Game');
    assert.equal(r.inner.world.show.restarts, 1);
    // The new show's clock runs: it stays.
    const pid = r.upPid();
    await sleep(1500 + 1500 + 1500);
    assert.equal(r.upPid(), pid);
  } finally {
    await r.done();
  }
});

test('a stall the show takes back is left alone: by itself before the sound\'s turn, or after the supervisor restarts the sound', { timeout: 60_000 }, async () => {
  const r = await running(5791, { showSilentMs: 60_000, stallSoundMs: 1500, stallRestartMs: 1500 });
  try {
    r.reattached();
    stall(r.s.home, 500);
    await sleep(500 + 1500 + 1500 + 1500);
    assert.equal(restartAudios(r.s.home), 0, 'back in 0.5 s: the sound untouched');
    assert.ok(r.said(/^the show says its audio clock advances again$/), r.lines.map((l) => l.line).join('\n'));
    stall(r.s.home, 'restartAudio');
    assert.ok(await until(() => restartAudios(r.s.home) === 1, 5000), `the sound restarted: ${r.lines.map((l) => l.line).join('\n')}`);
    await sleep(1500 + 3000);
    assert.equal(r.said(/hung/), null, r.lines.map((l) => l.line).join('\n'));
    assert.equal(r.upPid(), r.pid, 'the same show');
    assert.equal(r.inner.world.show.restarts, 0);
    assert.equal(r.lines.filter((l) => l.line === 'the show says its audio clock advances again').length, 2);
  } finally {
    await r.done();
  }
});

test("a person's «Torna a engegar el so» early in a stall is its restart: the supervisor sends none, the show restarts after the stall's wait", { timeout: 60_000 }, async () => {
  const r = await running(5793, { showSilentMs: 60_000, stallSoundMs: 3000, stallRestartMs: 1000 });
  try {
    r.reattached();
    stall(r.s.home, 'never');
    assert.ok(await until(() => r.said(/audio clock is stalled/) !== null, 5000), 'the stall heard');
    const t0 = Date.now();
    assert.deepEqual(await r.sup.command({ cmd: 'restartSound' }), { ok: true, message: null });
    assert.ok(await until(() => r.upPid() !== null && r.upPid() !== r.pid, 15_000), `restarted: ${r.lines.map((l) => l.line).join('\n')}`);
    const hung = r.said(/^the show process \(pid \d+\) has said its audio clock is stalled for \d+ s, and «Torna a engegar el so» didn't bring it back in 1 s: it is hung/);
    assert.ok(hung, r.lines.map((l) => l.line).join('\n'));
    assert.ok(hung.atMs - t0 >= 3000 - 1000 - 100, `not before the stall's 3 s: ${hung.atMs - t0} ms after the press`);
    assert.equal(r.said(/restarting its sound/), null, 'the person\'s restart was the one');
    assert.equal(restartAudios(r.s.home), 1);
  } finally {
    await r.done();
  }
});

test('restarts into the same stall count towards E1b, also when they outlive the restart\'s stable time', { timeout: 60_000 }, async () => {
  // A restart counts as working after 1 s here, and the stall stops each one about 2–3 s after its start: only one
  // whose audio clock advanced at its stable time worked.
  const r = await running(5792, { showSilentMs: 60_000, stallSoundMs: 1000, stallRestartMs: 1000, showStableMs: 1000 });
  try {
    r.reattached();
    stallEachStart(r.s.home, true);
    stall(r.s.home, 'never');
    assert.ok(await until(() => r.inner.world.show.child === 'failed', 40_000), `E1b: ${r.inner.world.show.child}\n${r.lines.map((l) => l.line).join('\n')}`);
    assert.equal(r.inner.world.show.restarts, 2, 'the stalled show, then two restarts that stalled too');
    assert.deepEqual(r.lines.map((l) => l.line).filter((l) => l.startsWith("the show's restart ended")), [
      "the show's restart ended before it had run 1 s with its audio clock advancing (1)",
      "the show's restart ended before it had run 1 s with its audio clock advancing (2)",
    ]);
    assert.equal(r.sup.current().estat.banners.find((b) => b.id === 'e1b')?.title, "El show no s'ha pogut tornar a engegar.");
    await sleep(3000);
    assert.equal(r.lines.filter((l) => l.line.startsWith('show process started')).length, 2, 'nothing starts while it waits for a person');

    // «Torna a engegar» (the cause gone): it starts and stays up.
    stallEachStart(r.s.home, false);
    assert.deepEqual(await r.sup.command({ cmd: 'restartShow' }), { ok: true, message: null });
    assert.ok(await until(() => r.upPid() !== null, 10_000), 'up again');
    const pid = r.upPid();
    await sleep(1000 + 1000 + 2000);
    assert.equal(r.upPid(), pid, 'and stays');
  } finally {
    await r.done();
  }
});
