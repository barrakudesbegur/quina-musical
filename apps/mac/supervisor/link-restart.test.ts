// E2 and E2b against a running (fake) show: a cloud link that crashes as soon as it starts (30 Nov's review: a full
// disk in journal-copy.ts) was started again every second for as long as the show ran, and one that runs but never
// writes its status (a full disk or a folder it can't write, once journal-copy.ts stopped crashing) was stopped for its
// silence and started again every 61 s, each start a /ws/show upgrade on the cloud. Now each run in a row that ends
// before it worked (still writing its status RESTART_STABLE_MS after its start), by a crash or by E2's stop, waits twice
// as long, and after LINK_FAILURES_MAX the link waits for «Torna a engegar» (E2b, the show's E1b's way); a link stopped
// on purpose («Torna a agafar el relleu», a new key, «Torna a engegar») starts again after LINK_RESTART_MS, never counted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../show/night/ipc.ts';
import type { AppOutbound } from '@quina/protocol';
import { scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { T } from './strings.ts';
import type { SupervisorWaits } from './supervisor.ts';
import { FakeHid } from './wii/fake-hid.ts';

// The link's status.json, which the supervisor reads and the fake links write: repertoire.ts takes QUINA_LINK_DIR when
// it loads, so the supervisor is imported after it is set (the fake links inherit it).
const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-link-'));
process.env.QUINA_LINK_DIR = LINK_DIR;
const { LINK_FAILURES_MAX, LINK_RESTART_MS, Supervisor, linkRestartDelayMs } = await import('./supervisor.ts');
const STATUS = path.join(LINK_DIR, 'status.json');

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

/** The fake link writes status.json as link.ts's tick() does. */
const WRITE_STATUS = `const writeStatus = () => fs.writeFileSync(${JSON.stringify(STATUS)}, JSON.stringify({ updatedAtMs: Date.now(), cloud: 'offline', gameId: null, journalled: 0, ackSeq: 0, pending: 0, uploader: { kind: 'idle' } }));`;

/**
 * A scratch repo whose cloud link is `body` (after it has appended its start time to `starts`, with `n` its run's number
 * from 1), a running fake show, and a supervisor reattached to it: the link starts with it.
 */
async function running(body: string, waits: Partial<SupervisorWaits> = {}, cloudUrl = 'ws://127.0.0.1:1/ws/show') {
  const s = scratch();
  fs.rmSync(STATUS, { force: true });
  const starts = path.join(s.base, 'starts');
  fs.mkdirSync(path.join(s.repo, 'apps/cloud/laptop'), { recursive: true });
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/laptop/main.ts'), `import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(starts)}, Date.now() + '\\n');
const n = fs.readFileSync(${JSON.stringify(starts)}, 'utf8').trim().split('\\n').length;
${WRITE_STATUS}
${body}
`);
  // By default a cloud that never answers (a closed port): the link only needs one to be named.
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), `QUINA_CLOUD_URL=${cloudUrl}\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n`);
  const startTimes = () => (fs.existsSync(starts) ? fs.readFileSync(starts, 'utf8').trim().split('\n').map(Number) : []);

  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5997, log: (line) => lines.push(line), onExit: () => {}, hid: async () => new FakeHid(), waits });
  const world = () => (sup as unknown as { world: { life: { kind: string }; link: { child: string } } }).world;
  const link = () => (sup as unknown as { link: { process: { pid?: number } } | null }).link;
  // The window is closed (no client): D354's notifications go out, and the test keeps them.
  const notes: { id: string; title: string; body: string }[] = [];
  const done = async () => {
    await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  };
  // Everything started here is stopped when the setup itself fails, too: a supervisor left running (its remote's
  // search, its cloud poll) kept this file's process alive for 5 hours on 4 Dec, after all its tests had ended.
  try {
    const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port: 5997, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
    assert.ok(await show.waitReady(10_000), `the fake show is up: ${show.lastLine()}`);
    show.detach();
    await sup.start(async () => ({ clients: () => [], broadcast: (m: AppOutbound) => void (m.type === 'notify' && notes.push(m)), close: async () => {} }));
    assert.equal(world().life.kind, 'running', `reattached to the show: its link starts\n${lines.join('\n')}`);
  } catch (error) {
    await done();
    throw error;
  }
  return { s, sup, world, link, lines, startTimes, notes, done };
}

/** The view's «Enllaç» is FALLA with E2b and its «Torna a engegar». */
function assertE2b(sup: InstanceType<typeof Supervisor>): void {
  const v = sup.current();
  assert.equal(v.estat.lights.find((l) => l.id === 'enllac')?.level, 'fail');
  const banner = v.estat.banners.find((b) => b.id === 'e2b');
  assert.equal(banner?.title, "L'enllaç amb el núvol no s'ha pogut tornar a engegar.");
  assert.deepEqual(banner?.action?.action, { do: 'cmd', cmd: { cmd: 'restartLink' } });
}

test('the wait before the link starts again: LINK_RESTART_MS, then twice as long after each run in a row that ended before it worked', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(linkRestartDelayMs), [1000, 1000, 2000, 4000, 8000]);
  assert.equal(LINK_RESTART_MS, 1000, 'a link that had worked is back as fast as before');
  // E2b's words count the failures.
  assert.equal(LINK_FAILURES_MAX, 5);
  assert.match(T.banner.e2bDetail, /cinc cops/);
});

test('a link that crashes at once: five starts with growing waits, then E2b and none until «Torna a engegar»', { timeout: 60_000 }, async () => {
  // It crashes at once until `stay` exists, then stays up (writing nothing).
  const stay = path.join(os.tmpdir(), `quina-stay-${process.pid}-${Date.now()}`);
  const r = await running(`if (!fs.existsSync(${JSON.stringify(stay)})) throw new Error('ENOSPC: no space left on device, write');
setInterval(() => {}, 1000);`);
  try {
    // 1 + 2 + 4 + 8 s of waits between five starts (the old restart: every second, about ten in that time, forever).
    assert.ok(await until(() => r.world().link.child === 'failed', 30_000), `E2b: ${r.world().link.child} after ${r.startTimes().length} starts`);
    const times = r.startTimes();
    assert.equal(times.length, LINK_FAILURES_MAX);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    gaps.forEach((gap, i) => assert.ok(gap >= linkRestartDelayMs(i + 1) - 50, `wait ${i + 1}: ${gap} ms`));
    assert.ok(r.lines.includes('the link exited (1): 5 runs in a row ended before it worked for 30 s; not starting it again until «Torna a engegar»'), r.lines.join('\n'));

    // The app shows it as the show's E1b: FALLA on «Enllaç», and the banner's «Torna a engegar»; with the window
    // closed, a notification of its own, after E2's on the same light.
    assertE2b(r.sup);
    assert.ok(await until(() => r.notes.some((n) => n.id.startsWith('enllac-e2b-')), 2000), JSON.stringify(r.notes));
    assert.deepEqual(r.notes.filter((n) => n.id.startsWith('enllac-e2b-')).map((n) => [n.title, n.body]), [['Enllaç: FALLA', "L'enllaç amb el núvol no s'ha pogut tornar a engegar."]]);
    assert.ok(r.notes.some((n) => /^enllac-\d+$/.test(n.id) && n.body === "L'enllaç amb el núvol s'ha aturat. Tornant a engegar…"), 'E2 notified before it');
    await sleep(2000);
    assert.equal(r.startTimes().length, LINK_FAILURES_MAX, 'no start while it waits for the person');

    // «Torna a engegar» (the disk freed): it starts at once and stays up.
    fs.writeFileSync(stay, '');
    assert.deepEqual(await r.sup.command({ cmd: 'restartLink' }), { ok: true, message: null });
    assert.ok(await until(() => r.startTimes().length === LINK_FAILURES_MAX + 1, 10_000), 'started again');
    assert.equal(r.world().link.child, 'up');

    // Stopped on purpose, even just after its start: back after LINK_RESTART_MS, not counted as a failure (the wait the
    // supervisor chose, in its log: by the clock, a loaded machine adds its own time to the new process's start).
    for (let i = 0; i < LINK_FAILURES_MAX; i += 1) {
      const before = r.startTimes().length;
      const t0 = Date.now();
      assert.deepEqual(await r.sup.command({ cmd: 'retakeOver' }), { ok: true, message: null });
      assert.ok(await until(() => r.startTimes().length === before + 1, 10_000), `retake ${i + 1}: started again`);
      assert.match(r.lines.filter((l) => l.startsWith('the link exited')).at(-1) ?? '', /: restarting it in 1 s$/, `retake ${i + 1}: after LINK_RESTART_MS`);
      assert.ok(Date.now() - t0 >= LINK_RESTART_MS - 50, `retake ${i + 1}: not before LINK_RESTART_MS`);
      assert.ok(await until(() => r.world().link.child === 'up', 5000));
    }
  } finally {
    await r.done();
    fs.rmSync(stay, { force: true });
  }
});

test('a link that runs but stops writing its status: E2 stops it with growing waits, then E2b and none until «Torna a engegar»', { timeout: 60_000 }, async () => {
  // One status at its start, then nothing, as link.ts on a full disk (its writeFile fails, caught) or a hung loop. A
  // status at the start alone isn't working: the 30 Nov probe's link restarted every 61 s, forever.
  const silentMs = 1500;
  const r = await running('writeStatus();\nsetInterval(() => {}, 1000);', { linkSilentMs: silentMs });
  // Its starts as the supervisor makes them, not as each link records its own: E2's silence counts from the start, so
  // on a loaded machine (the gate's suites side by side) a link that took over silentMs just to load was stopped
  // before it wrote a line, and the test saw 4 starts of 5 (7 Dec). Each link here lives at least silentMs: a look
  // every 10 ms sees them all.
  const launched: number[] = [];
  let seen: unknown = null;
  const watch = setInterval(() => {
    const now = r.link();
    if (now !== null && now !== seen) launched.push(Date.now());
    seen = now;
  }, 10);
  const startTimes = () => [...launched];
  try {
    assert.ok(await until(() => r.world().link.child === 'failed', 45_000), `E2b: ${r.world().link.child} after ${startTimes().length} starts`);
    const times = startTimes();
    assert.equal(times.length, LINK_FAILURES_MAX);
    // Each run is stopped after its silence, then the next waits 1, 2, 4, 8 s (the old: 1 s each time).
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    gaps.forEach((gap, i) => assert.ok(gap >= silentMs + linkRestartDelayMs(i + 1) - 50, `wait ${i + 1}: ${gap} ms`));
    assert.equal(r.lines.filter((l) => l === 'the link has been silent for over 1.5 s: stopping it').length, LINK_FAILURES_MAX, r.lines.join('\n'));
    assert.ok(r.lines.includes('the link was stopped for its silence: 5 runs in a row ended before it worked for 30 s; not starting it again until «Torna a engegar»'), r.lines.join('\n'));
    assert.equal(r.link(), null, 'the silent link is gone');
    assertE2b(r.sup);
    await sleep(3000);
    assert.equal(startTimes().length, LINK_FAILURES_MAX, 'no start while it waits for the person');

    // «Torna a engegar»: it starts at once, its count from 0 (its next silence waits LINK_RESTART_MS).
    assert.deepEqual(await r.sup.command({ cmd: 'restartLink' }), { ok: true, message: null });
    assert.ok(await until(() => startTimes().length === LINK_FAILURES_MAX + 1, 10_000), 'started again');
    assert.equal(r.world().link.child, 'up');
    assert.ok(await until(() => startTimes().length === LINK_FAILURES_MAX + 2, 20_000), 'stopped for its silence and started again');
    assert.equal(r.lines.filter((l) => l.startsWith('the link was stopped for its silence')).at(-1), 'the link was stopped for its silence: restarting it in 1 s', 'its count from 0: LINK_RESTART_MS');
    const [a, b] = startTimes().slice(-2);
    assert.ok(b! - a! >= silentMs + LINK_RESTART_MS - 50, `after «Torna a engegar», one silence later: ${b! - a!} ms`);
  } finally {
    clearInterval(watch);
    await r.done();
  }
});

test('a run that worked (its status still written RESTART_STABLE_MS after its start) forgets the failures; one up as long without writing it does not', { timeout: 60_000 }, async () => {
  // Each run reads its mode from the file `mode` when it starts: crash at once, work (its status every 200 ms) or idle
  // (up, writing nothing); the test ends run n with the file `end-<n>`.
  const stableMs = 2000;
  const ctl = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-ctl-'));
  const mode = path.join(ctl, 'mode');
  const end = (n: number) => fs.writeFileSync(path.join(ctl, `end-${n}`), '');
  fs.writeFileSync(mode, 'crash');
  const r = await running(`const mode = fs.readFileSync(${JSON.stringify(mode)}, 'utf8');
if (mode === 'crash') throw new Error('ENOSPC: no space left on device, write');
setInterval(() => {
  if (mode === 'work') writeStatus();
  if (fs.existsSync(${JSON.stringify(path.join(ctl, 'end-'))} + n)) process.exit(1);
}, 200);`, { linkStableMs: stableMs });
  const t = r.startTimes;
  const exits = () => r.lines.filter((l) => l.startsWith('the link exited'));
  try {
    // Two crashes (1 s, then 2 s), then a run that works for longer than stableMs and exits: back after 1 s, not 4 s.
    assert.ok(await until(() => exits().length === 2, 5000), 'two crashes');
    fs.writeFileSync(mode, 'work');
    assert.ok(await until(() => t().length === 3, 5000));
    await sleep(stableMs + 600);
    fs.writeFileSync(mode, 'idle');
    const end3 = Date.now();
    end(3);
    assert.ok(await until(() => t().length === 4, 10_000), 'started again after the run that worked');
    // The wait is the one the supervisor chose (its log line), at least that long by the clock. Never at most that plus
    // a margin: a loaded machine adds its own time to the new process's start (4 Dec, in the gate: 1973 ms for 1 s).
    assert.equal(exits()[2], 'the link exited (1): restarting it in 1 s', 'after the run that worked: 1 s, not 4 s');
    assert.ok(t()[3]! - end3 >= LINK_RESTART_MS - 50, `after the run that worked: ${t()[3]! - end3} ms`);

    // A run up for longer than stableMs that never wrote its status didn't work: counted, so the crash after it is the
    // second in a row and waits 2 s (as up-time alone counted, it would have waited 1 s).
    await sleep(stableMs + 600);
    fs.writeFileSync(mode, 'crash');
    const end4 = Date.now();
    end(4);
    assert.ok(await until(() => t().length === 6, 15_000), `${t().length} starts`);
    const [run5, run6] = t().slice(4);
    assert.equal(exits()[3], 'the link exited (1): restarting it in 1 s', 'after the idle run: 1 s');
    assert.ok(run5! - end4 >= LINK_RESTART_MS - 50, `after the idle run: ${run5! - end4} ms`);
    assert.ok(run6! - run5! >= linkRestartDelayMs(2) - 50, `after the crash that followed it: ${run6! - run5!} ms`);
    assert.deepEqual(exits().slice(0, 5), [
      'the link exited (1): restarting it in 1 s',
      'the link exited (1): restarting it in 2 s',
      'the link exited (1): restarting it in 1 s',
      'the link exited (1): restarting it in 1 s',
      'the link exited (1): restarting it in 2 s',
    ]);
  } finally {
    await r.done();
    fs.rmSync(ctl, { recursive: true, force: true });
  }
});

test('«Aturar el show» with no internet: no wait for uploads that cannot go, the entries wait in the journal (21 Dec)', { timeout: 60_000 }, async () => {
  // The night laptop on 21 Dec: the show ran with the cloud unreachable, the link at 85 journalled, 0 in the cloud. The
  // stop waited for those uploads forever, with «Atura igualment…» only in the window: it looked hung until a quit.
  const r = await running(`const offline = () => fs.writeFileSync(${JSON.stringify(STATUS)}, JSON.stringify({ updatedAtMs: Date.now(), cloud: 'offline', gameId: 'g-test', journalled: 85, ackSeq: 0, pending: 0, uploader: { kind: 'waiting' } }));
offline();
setInterval(offline, 200);`);
  try {
    const status = () => (r.world() as unknown as { link: { status: { journalled: number } | null } }).link.status;
    assert.ok(await until(() => status()?.journalled === 85, 5000), 'the link says 85 to upload, offline');
    const t0 = Date.now();
    assert.deepEqual(await r.sup.command({ cmd: 'stop', force: false }), { ok: true, message: null });
    assert.ok(await until(() => r.world().life.kind === 'stopped', 20_000), `stopped: ${r.world().life.kind}`);
    assert.ok(Date.now() - t0 < 20_000, 'well before the 30 s of «Atura igualment»');
    assert.ok(r.lines.includes('stopping with 85 entries not in the cloud (no internet: the link offline, the cloud not answering): they wait in the journal for the next start'), r.lines.join('\n'));
    assert.equal(r.link(), null, 'the link stopped with the show');
  } finally {
    await r.done();
  }
});

/** A cloud whose /api/health answers 200 while `up`, else 503 (a failed poll, as no internet). */
async function toggledCloud() {
  const c = { up: true, url: '', close: () => {} };
  const server = http.createServer((_req, res) => res.writeHead(c.up ? 200 : 503, { 'content-type': 'application/json' }).end('{"ok":true}'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  c.url = `ws://127.0.0.1:${(server.address() as { port: number }).port}/ws/show`;
  c.close = () => void server.close();
  return c;
}

/** A link that keeps writing `cloud` with `journalled` entries, none acknowledged. */
const linkSays = (cloud: string, journalled: number) => `const say = () => fs.writeFileSync(${JSON.stringify(STATUS)}, JSON.stringify({ updatedAtMs: Date.now(), cloud: '${cloud}', gameId: 'g-test', journalled: ${journalled}, ackSeq: 0, pending: 0, uploader: { kind: 'waiting' } }));
say();
setInterval(say, 200);`;

const downSince = (r: { world: () => unknown }) => (r.world() as { cloud: { downSinceMs: number | null } }).cloud.downSinceMs;

test('«Aturar el show» when the internet went just now (the last poll still answered): the fresh answer ends the wait', { timeout: 60_000 }, async () => {
  const cloud = await toggledCloud();
  const r = await running(linkSays('connecting', 5), {}, cloud.url);
  try {
    const status = () => (r.world() as unknown as { link: { status: { journalled: number } | null } }).link.status;
    assert.ok(await until(() => status()?.journalled === 5 && (r.world() as unknown as { cloud: { answer: unknown } }).cloud.answer !== null, 5000), 'the cloud answered, the link says 5 to upload');
    assert.equal(downSince(r), null);
    cloud.up = false;
    const t0 = Date.now();
    assert.deepEqual(await r.sup.command({ cmd: 'stop', force: false }), { ok: true, message: null });
    assert.ok(await until(() => r.world().life.kind === 'stopped', 20_000), `stopped: ${r.world().life.kind}`);
    assert.ok(Date.now() - t0 < 20_000);
    assert.ok(r.lines.includes('stopping with 5 entries not in the cloud (no internet: the link connecting, the cloud not answering): they wait in the journal for the next start'), r.lines.join('\n'));
  } finally {
    await r.done();
    cloud.close();
  }
});

test('«Aturar el show» while the link only reconnects and the internet is back (an old poll still says down): it waits for the uploads', { timeout: 60_000 }, async () => {
  // The night's last entries go up before the link stops, or they'd wait for the next start.
  const cloud = await toggledCloud();
  cloud.up = false;
  const r = await running(linkSays('connecting', 5), {}, cloud.url);
  try {
    const status = () => (r.world() as unknown as { link: { status: { journalled: number } | null } }).link.status;
    assert.ok(await until(() => status()?.journalled === 5 && downSince(r) !== null, 10_000), 'the link says 5 to upload; the start\'s poll found the cloud down (and stays so: the next poll is 20 s later)');
    cloud.up = true;
    assert.deepEqual(await r.sup.command({ cmd: 'stop', force: false }), { ok: true, message: null });
    await sleep(4000);
    assert.equal(r.world().life.kind, 'stopping', 'waiting for the uploads: the stop\'s own answer, not the old poll\'s');
    // «Atura igualment»: the person's choice, as before.
    assert.deepEqual(await r.sup.command({ cmd: 'stop', force: true }), { ok: true, message: null });
    assert.ok(await until(() => r.world().life.kind === 'stopped', 20_000), `stopped: ${r.world().life.kind}`);
    assert.ok(r.lines.includes('stopping with 5 entries not in the cloud («Atura igualment»): they wait in the journal for the next start'), r.lines.join('\n'));
  } finally {
    await r.done();
    cloud.close();
  }
});
