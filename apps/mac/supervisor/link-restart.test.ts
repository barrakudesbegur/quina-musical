// E2 and E2b against a running (fake) show: a cloud link that crashes as soon as it starts (30 Nov's review: a full
// disk in journal-copy.ts) was started again every second for as long as the show ran, each start a /ws/show upgrade
// on the cloud. Now each exit in a row within RESTART_STABLE_MS of its start waits twice as long, and after
// LINK_FAILURES_MAX the link waits for «Torna a engegar» (E2b, the show's E1b's way); a link stopped on purpose
// («Torna a agafar el relleu», a new key, E2's silence) starts again after LINK_RESTART_MS, never counted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../show/night/ipc.ts';
import { scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { T } from './strings.ts';
import { LINK_FAILURES_MAX, LINK_RESTART_MS, Supervisor, linkRestartDelayMs } from './supervisor.ts';
import { FakeHid } from './wii/fake-hid.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

test('the wait before the link starts again: LINK_RESTART_MS, then twice as long after each quick exit in a row', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(linkRestartDelayMs), [1000, 1000, 2000, 4000, 8000]);
  assert.equal(LINK_RESTART_MS, 1000, 'a link that had been up a while is back as fast as before');
  // E2b's words count the failures.
  assert.equal(LINK_FAILURES_MAX, 5);
  assert.match(T.banner.e2bDetail, /cinc cops/);
});

test('a link that crashes at once: five starts with growing waits, then E2b and none until «Torna a engegar»', { timeout: 60_000 }, async () => {
  const s = scratch();
  // The fake link writes when it starts, then crashes, until `stay` exists.
  const starts = path.join(s.base, 'starts');
  const stay = path.join(s.base, 'stay');
  fs.mkdirSync(path.join(s.repo, 'apps/cloud/laptop'), { recursive: true });
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/laptop/main.ts'), `import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(starts)}, Date.now() + '\\n');
if (!fs.existsSync(${JSON.stringify(stay)})) throw new Error('ENOSPC: no space left on device, write');
setInterval(() => {}, 1000);
`);
  // A cloud that never answers (a closed port): the link only needs one to be named.
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), 'QUINA_CLOUD_URL=ws://127.0.0.1:1/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n');
  const startTimes = () => (fs.existsSync(starts) ? fs.readFileSync(starts, 'utf8').trim().split('\n').map(Number) : []);

  const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port: 5997, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
  assert.ok(await show.waitReady(10_000));
  show.detach();
  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5997, log: (line) => lines.push(line), onExit: () => {}, hid: async () => new FakeHid() });
  const world = () => (sup as unknown as { world: { life: { kind: string }; link: { child: string } } }).world;
  try {
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    assert.equal(world().life.kind, 'running', 'reattached to the show: its link starts');

    // 1 + 2 + 4 + 8 s of waits between five starts (the old restart: every second, about ten in that time, forever).
    assert.ok(await until(() => world().link.child === 'failed', 30_000), `E2b: ${world().link.child} after ${startTimes().length} starts`);
    const times = startTimes();
    assert.equal(times.length, LINK_FAILURES_MAX);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    gaps.forEach((gap, i) => assert.ok(gap >= linkRestartDelayMs(i + 1) - 50, `wait ${i + 1}: ${gap} ms`));
    assert.ok(lines.some((l) => /^the link exited \(1\), 5 times in a row within 30 s of its start: not starting it again until «Torna a engegar»$/.test(l)), lines.join('\n'));

    // The app shows it as the show's E1b: FALLA on «Enllaç», and the banner's «Torna a engegar».
    const v = sup.current();
    assert.equal(v.estat.lights.find((l) => l.id === 'enllac')?.level, 'fail');
    const banner = v.estat.banners.find((b) => b.id === 'e2b');
    assert.equal(banner?.title, "L'enllaç amb el núvol no s'ha pogut tornar a engegar.");
    assert.deepEqual(banner?.action?.action, { do: 'cmd', cmd: { cmd: 'restartLink' } });
    await sleep(2000);
    assert.equal(startTimes().length, LINK_FAILURES_MAX, 'no start while it waits for the person');

    // «Torna a engegar» (the disk freed): it starts at once and stays up.
    fs.writeFileSync(stay, '');
    assert.deepEqual(await sup.command({ cmd: 'restartLink' }), { ok: true, message: null });
    assert.ok(await until(() => startTimes().length === LINK_FAILURES_MAX + 1, 3000), 'started again');
    assert.equal(world().link.child, 'up');

    // Stopped on purpose, even just after its start: back after LINK_RESTART_MS, not counted as a failure.
    for (let i = 0; i < LINK_FAILURES_MAX; i += 1) {
      const before = startTimes().length;
      const t0 = Date.now();
      assert.deepEqual(await sup.command({ cmd: 'retakeOver' }), { ok: true, message: null });
      assert.ok(await until(() => startTimes().length === before + 1, 3000), `retake ${i + 1}: started again`);
      assert.ok(Date.now() - t0 < LINK_RESTART_MS + 1500, `retake ${i + 1}: after about LINK_RESTART_MS`);
      assert.ok(await until(() => world().link.child === 'up', 1000));
    }
  } finally {
    await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  }
});
