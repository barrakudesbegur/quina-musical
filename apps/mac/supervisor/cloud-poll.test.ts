// The supervisor's cloud poll against a fake cloud on this machine (a scratch repo's apps/cloud/.env.link names it):
// /api/health and /api/ping every CLOUD_EVERY_MS while it answers, and /api/stats only while the show runs, at most
// every CLOUD_STATS_EVERY_MS; while it fails (30 Nov: the GameRoom down for the day, its health still answering), each
// poll in a row waits twice as long, up to CLOUD_BACKOFF_MAX_MS; the window opening, or the link reaching the cloud
// again, asks at once. Each request to the cloud is a Worker request, and /api/ping and /api/stats also a GameRoom one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { AppInbound } from '@quina/protocol';
import { runningShowPid } from '../../show/night/ipc.ts';
import { scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import type { AppClient, AppServerHandlers } from './server.ts';
import type { SupervisorWaits } from './supervisor.ts';
import { FakeHid } from './wii/fake-hid.ts';
import { readCloudStats, readCloudGames } from './world.ts';

// The link's status.json, which the supervisor reads (and the last test writes): repertoire.ts takes QUINA_LINK_DIR
// when it loads, so the supervisor is imported after it is set.
const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-link-'));
process.env.QUINA_LINK_DIR = LINK_DIR;
const { CLOUD_BACKOFF_MAX_MS, CLOUD_EVERY_MS, CLOUD_STATS_EVERY_MS, Supervisor, cloudPollDelayMs } = await import('./supervisor.ts');

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

/** The fake cloud: health and ping answer `status` (ping's 500 is a GameRoom that is down), stats the usage; `at` is
 * when each request came. */
async function fakeCloud() {
  const seen: string[] = [];
  const at: number[] = [];
  const status: { health: number; ping: number; writes?: unknown } = { health: 200, ping: 200 };
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    seen.push(pathname);
    at.push(Date.now());
    const json = (code: number, body: unknown) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (pathname === '/api/health') return json(status.health, { ok: status.health === 200, edition: '26' });
    if (pathname === '/api/ping') return status.ping === 200 ? json(200, { nowMs: Date.now(), edition: '26', current: null }) : json(status.ping, { error: 'the GameRoom is down' });
    if (pathname === '/api/stats') return json(200, { today: { shares: { requests: 0.01 }, level: 'pass' }, link: { online: false }, writes: status.writes });
    return res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  /** The requests by poll (each begins with /api/health), each poll's sorted. */
  const polls = () => seen.reduce<string[][]>((all, p) => (p === '/api/health' || !all.length ? [...all, [p]] : [...all.slice(0, -1), [...all.at(-1)!, p].sort()]), []);
  return { seen, at, status, port, polls, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

/** A scratch repo with the fake show, a link that stays up, and `.env.link` naming the fake cloud. */
function scratchWithCloud(port: number) {
  const s = scratch();
  fs.rmSync(path.join(LINK_DIR, 'status.json'), { force: true });
  fs.mkdirSync(path.join(s.repo, 'apps/cloud/laptop'), { recursive: true });
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/laptop/main.ts'), 'setInterval(() => {}, 1000);\n');
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), `QUINA_CLOUD_URL=ws://127.0.0.1:${port}/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n`);
  return s;
}

/** A supervisor on `s`, started; one whose start failed is shut down before the error goes on (a supervisor left
 * running, or the fake cloud left listening, keeps this file's process alive after its tests, as link-restart.test.ts's
 * did for 5 hours on 4 Dec). */
async function supervisor(s: { base: string; repo: string; home: string }, lines: string[], waits: Partial<SupervisorWaits> = {}, check: (sup: InstanceType<typeof Supervisor>) => void = () => {}) {
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5998, log: (line) => lines.push(line), onExit: () => {}, hid: async () => new FakeHid(), waits });
  let handlers: AppServerHandlers | null = null;
  try {
    await sup.start(async (h) => {
      handlers = h;
      return { clients: () => [], broadcast: () => {}, close: async () => {} };
    });
    check(sup);
  } catch (error) {
    await sup.shutdown('replaced');
    throw error;
  }
  const client: AppClient = { id: 1, ready: true, windowOpen: false, app: 'test', send: () => {} };
  const send = (m: AppInbound) => handlers!.onMessage(client, m);
  return { sup, send };
}

/** A running fake show (detached), and a supervisor reattached to it. */
async function runningSupervisor(s: { base: string; repo: string; home: string }, lines: string[], waits: Partial<SupervisorWaits> = {}) {
  const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port: 5998, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
  assert.ok(await show.waitReady(10_000), `the fake show is up: ${show.lastLine()}`);
  show.detach();
  return supervisor(s, lines, waits, (sup) => {
    assert.equal((sup as unknown as { world: { life: { kind: string } } }).world.life.kind, 'running', `reattached to the show\n${lines.join('\n')}`);
  });
}

const killShow = (home: string) => {
  const pid = runningShowPid(home);
  if (pid) process.kill(pid, 'SIGKILL');
};

test('the wait between polls: CLOUD_EVERY_MS while the cloud answers, doubling with each failure, at most CLOUD_BACKOFF_MAX_MS', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 20].map(cloudPollDelayMs), [10_000, 20_000, 40_000, 80_000, 120_000, 120_000, 120_000]);
  assert.equal(cloudPollDelayMs(0), CLOUD_EVERY_MS);
  assert.equal(cloudPollDelayMs(1000), CLOUD_BACKOFF_MAX_MS, 'no overflow after a day of failures');
  assert.equal(CLOUD_STATS_EVERY_MS, 60_000);
});

test("/api/stats as the app reads it: the usage, another laptop's link, and the write breaker (quina-musical-4b's `writes`)", () => {
  const writes = {
    tripped: true, trippedAtMs: 1_700_000_000_000, trips: 1, lastMinute: { rowsWritten: 820, counted: 2280 },
    sinceWake: { sinceMs: 1_699_999_000_000, rowsWritten: 5000, skipped: 1460, deferred: 30 },
    top: [{ statement: 'INSERT usage', rows: 820, skipped: 1460 }, { statement: 'INSERT snapshot', rows: 40, skipped: 0 }],
    limits: { tripRows: 1000, clearRows: 250, windowMs: 60_000, quietMs: 60_000, snapshotEveryMs: 5000 },
  };
  assert.deepEqual(readCloudStats({ today: { shares: { requests: 0.3, rowsWritten: 0.61 }, level: 'warn' }, link: { online: true }, writes }), {
    usage: { share: 0.61, level: 'warn' },
    linkOnline: true,
    writes: { tripped: true, trippedAtMs: 1_700_000_000_000, top: { statement: 'INSERT usage', rows: 820, skipped: 1460 } },
  });
  assert.deepEqual(readCloudStats({ today: { level: 'pass' }, link: { online: false }, writes: { ...writes, tripped: false, trippedAtMs: null, top: [] } }).writes, { tripped: false, trippedAtMs: null, top: null });
  assert.equal(readCloudStats({ today: { level: 'pass' }, link: {} }).writes, null, 'a cloud before the breaker');
  assert.deepEqual(readCloudStats('nope'), { usage: null, linkOnline: false, writes: null });
  assert.equal(readCloudStats({ writes: { tripped: 'yes' } }).writes, null);
});

test("/api/games for the start sheet (D633): malformed rows skipped, a malformed answer is none", () => {
  assert.deepEqual(readCloudGames({ games: [{ gameId: 'g-a', seq: 3, lastAtMs: 9, rounds: 2, current: true }, { gameId: 7 }, { gameId: 'g-b', seq: 1, lastAtMs: 5 }] }), [
    { gameId: 'g-a', seq: 3, lastAtMs: 9, rounds: 2, current: true },
    { gameId: 'g-b', seq: 1, lastAtMs: 5, rounds: 0, current: false },
  ]);
  assert.equal(readCloudGames('nope'), null);
});

test('stopped: no /api/stats; a GameRoom that is down is asked less and less often; the window opening asks at once', { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud();
  const s = scratchWithCloud(cloud.port);
  const lines: string[] = [];
  cloud.status.ping = 500;
  let sup: InstanceType<typeof Supervisor> | null = null;
  try {
    const started = await supervisor(s, lines);
    sup = started.sup;
    const send = started.send;
    const t0 = Date.now();
    assert.ok(await until(() => cloud.seen.includes('/api/ping'), 5000), 'the first poll, at the start');
    // The next poll after a failure is CLOUD_EVERY_MS × 2 away: nothing more for over CLOUD_EVERY_MS (the old poll
    // asked health, ping and stats again every 10 s, whatever they answered).
    await sleep(CLOUD_EVERY_MS + 1500 - (Date.now() - t0));
    assert.deepEqual(cloud.seen, ['/api/health', '/api/ping'], 'one poll, and never /api/stats while the show is stopped');
    assert.ok(lines.some((l) => l === "the cloud doesn't answer (health 200, ping 500): asking it less often until it does"), lines.join('\n'));

    // The window opens while it still fails: asked at once, and that second failure in a row waits 40 s, not 20 s.
    send({ type: 'ui', windowOpen: true });
    assert.ok(await until(() => cloud.seen.length === 4, 3000), `asked when the window opened: ${cloud.seen.join(' ')}`);
    const t2 = cloud.at[2]!;
    await sleep(cloudPollDelayMs(1) + 1500 - (Date.now() - t2));
    assert.equal(cloud.seen.length, 4, `nothing ${cloudPollDelayMs(1) / 1000} s after the second failure: ${cloud.seen.join(' ')}`);

    // The cloud is back, and the person opens the window again: asked at once, not at the end of the wait.
    cloud.status.ping = 200;
    send({ type: 'ui', windowOpen: false });
    send({ type: 'ui', windowOpen: true });
    assert.ok(await until(() => cloud.seen.length === 7, 3000), `asked when the window opened: ${cloud.seen.join(' ')}`);
    // Answered and stopped: the cloud's Games too, once, for the start sheet (D633).
    assert.deepEqual(cloud.seen.slice(4), ['/api/health', '/api/ping', '/api/games']);
    assert.ok(await until(() => lines.includes('the cloud answers again'), 1000));
    // Answering, the window opening again asks nothing more (the poll keeps its CLOUD_EVERY_MS).
    send({ type: 'ui', windowOpen: false });
    send({ type: 'ui', windowOpen: true });
    await sleep(500);
    assert.equal(cloud.seen.length, 7);
  } finally {
    await sup?.shutdown('replaced');
    await cloud.close();
    s.done();
  }
});

test('running: /api/stats on the first poll, then at most every CLOUD_STATS_EVERY_MS (15 s here), with health and ping every 10 s; the write breaker read from it', { timeout: 40_000 }, async () => {
  const cloud = await fakeCloud();
  const s = scratchWithCloud(cloud.port);
  const lines: string[] = [];
  cloud.status.writes = { tripped: true, trippedAtMs: Date.now() - 60_000, trips: 1, top: [{ statement: 'INSERT usage', rows: 820, skipped: 1460 }] };
  let sup: InstanceType<typeof Supervisor> | null = null;
  const writes = () => (sup as unknown as { world: { cloud: { answer: { writes: unknown } | null } } }).world.cloud.answer?.writes;
  try {
    sup = (await runningSupervisor(s, lines, { cloudStatsMs: 15_000 })).sup;
    assert.ok(await until(() => cloud.seen.includes('/api/stats') && writes() !== undefined, 5000), cloud.seen.join(' '));
    assert.deepEqual(writes(), { tripped: true, trippedAtMs: (cloud.status.writes as { trippedAtMs: number }).trippedAtMs, top: { statement: 'INSERT usage', rows: 820, skipped: 1460 } });
    assert.ok(lines.includes("the cloud's write breaker tripped: it skips the writes it can do without (most: INSERT usage, 2280 rows in the last minute)"), lines.join('\n'));
    // The poll without stats keeps the last answer's breaker; the next with stats says it cleared.
    cloud.status.writes = { tripped: false, trippedAtMs: null, trips: 1, top: [] };
    // Polls at about 0, 10 and 20 s: stats at 0 and 20 (cba47adf's poll asked it every 10 s; d6db4aef's, only every 60 s).
    assert.ok(await until(() => cloud.polls().length === 2, CLOUD_EVERY_MS + 5000), cloud.seen.join(' '));
    await sleep(200);
    assert.equal((writes() as { tripped: boolean }).tripped, true, 'a poll without /api/stats keeps the last breaker');
    assert.ok(await until(() => cloud.polls().length === 3 && cloud.polls()[2]!.length === 3, CLOUD_EVERY_MS + 5000), cloud.seen.join(' '));
    assert.deepEqual(cloud.polls(), [['/api/health', '/api/ping', '/api/stats'], ['/api/health', '/api/ping'], ['/api/health', '/api/ping', '/api/stats']]);
    assert.ok(await until(() => lines.includes("the cloud's write breaker cleared"), 2000), lines.join('\n'));
    assert.deepEqual(writes(), { tripped: false, trippedAtMs: null, top: null });
  } finally {
    await sup?.shutdown('replaced');
    killShow(s.home);
    await cloud.close();
    s.done();
  }
});

test('running: the link reaching the cloud again asks it at once, not at the end of the wait', { timeout: 30_000 }, async () => {
  const cloud = await fakeCloud();
  const s = scratchWithCloud(cloud.port);
  const lines: string[] = [];
  cloud.status.ping = 500;
  let sup: InstanceType<typeof Supervisor> | null = null;
  const status = (linkCloud: string) => fs.writeFileSync(path.join(LINK_DIR, 'status.json'), JSON.stringify({ updatedAtMs: Date.now(), cloud: linkCloud, gameId: null, journalled: 0, ackSeq: 0, pending: 0, uploader: { kind: 'idle' } }));
  try {
    sup = (await runningSupervisor(s, lines)).sup;
    assert.ok(await until(() => cloud.seen.includes('/api/ping'), 5000), 'the first poll fails');
    const t0 = cloud.at[0]!;
    status('connecting');
    // The GameRoom is back; the link's own reconnect gets there first and says so in its status.
    await sleep(CLOUD_EVERY_MS + 500 - (Date.now() - t0));
    cloud.status.ping = 200;
    status('online');
    // pollLink reads it within 2 s: asked then, well before the poll's own 20 s.
    assert.ok(await until(() => cloud.polls().length === 2, 5000), cloud.seen.join(' '));
    const asked = cloud.at[2]! - t0;
    assert.ok(asked < cloudPollDelayMs(1) - 4000, `asked ${asked} ms after the failure`);
    assert.ok(await until(() => lines.includes('the cloud answers again'), 2000), lines.join('\n'));
  } finally {
    await sup?.shutdown('replaced');
    killShow(s.home);
    await cloud.close();
    s.done();
  }
});
