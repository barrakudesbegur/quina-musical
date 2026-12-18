// «Continua la partida» on a laptop that isn't the one that played (a swap to the spare, 17 Dec): the engine picks its
// Game once, as it boots, from the link's folder, so the cloud's Game must be there before the show process starts. It
// wasn't (the link only starts after the show): a new spare started an empty Game, its link made it the cloud's current
// one, and the phones followed it. Against a fake cloud that speaks the link's hello and fetch, and a fake show that
// writes down what it finds as it starts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION, type AppCommand } from '@quina/protocol';
import { NOTHING_TO_CONTINUE_EXIT, runningShowPid } from '../../show/night/ipc.ts';
import { FAKE_SHOW, scratch } from './children/fake-show.ts';
import { FakeHid } from './wii/fake-hid.ts';
import type { World } from './world.ts';

const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-link-'));
process.env.QUINA_LINK_DIR = LINK_DIR;
const { Supervisor } = await import('./supervisor.ts');

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

const NIGHT = [
  { gameId: 'g-night', seq: 1, atMs: Date.now() - 120_000, kind: 'cards.set', ranges: '1-40' },
  { gameId: 'g-night', seq: 2, atMs: Date.now() - 60_000, kind: 'cards.set', ranges: '1-90' },
];

/** The fake cloud, on the Game NIGHT unless `current` says not; `answers: false`: its /ws/show opens and says nothing. */
async function fakeCloud(o: { current?: boolean; answers?: boolean; resume?: number } = {}) {
  const hellos: unknown[] = [];
  /** The take-overs asked (POST /api/resume): the Game, and the laptop's token as it was sent. */
  const resumes: { gameId: unknown; clientId: unknown }[] = [];
  let current = o.current === false ? null : { gameId: 'g-night', seq: 2 };
  const server = http.createServer((req, res) => {
    const json = (body: unknown, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    if (pathname === '/api/resume' && req.method === 'POST') {
      let body = '';
      req.on('data', (c: Buffer) => (body += String(c)));
      req.on('end', () => {
        const gameId = (JSON.parse(body) as { gameId?: unknown }).gameId;
        resumes.push({ gameId, clientId: req.headers['cf-access-client-id'] });
        // As the GameRoom: the Game becomes current (here, the night's journal stands for it).
        if (o.resume) return json({ ok: false, error: 'no such Game' }, o.resume);
        current = { gameId: 'g-night', seq: 2 };
        json({ ok: true, gameId, seq: 2, laptopOnline: false });
      });
      return;
    }
    if (pathname === '/api/health') return json({ ok: true, edition: '26' });
    if (pathname === '/api/ping') return json({ nowMs: Date.now(), edition: '26', current });
    if (pathname === '/api/stats') return json({ today: { shares: {}, level: 'pass' }, link: { online: false } });
    return res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ server, path: '/ws/show' });
  sockets.on('connection', (ws) => ws.on('message', (data) => {
    const m = JSON.parse(String(data)) as { type: string; gameId: string | null; fromSeq: number };
    const say = (body: object) => ws.send(JSON.stringify({ v: PROTOCOL_VERSION, nowMs: Date.now(), ...body }));
    if (m.type === 'link.hello') hellos.push(m.gameId);
    if (o.answers === false) return;
    if (m.type === 'link.hello') say({ type: 'cloud.welcome', edition: '26', gameId: m.gameId, ackSeq: 0, current });
    if (m.type === 'link.fetch') say({ type: 'cloud.journal', gameId: m.gameId, entries: NIGHT.filter((e) => e.seq >= m.fromSeq), done: true });
  }));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port, hellos, resumes,
    close: async () => {
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Starts the show on a laptop whose link folder is empty; what the show found as it started, and how long it took. */
async function start(cloudPort: number, command: Extract<AppCommand, { cmd: 'start' }>, relayPort: number, waits: object = {}, before?: (s: { home: string; repo: string }) => void) {
  for (const f of fs.readdirSync(LINK_DIR)) fs.rmSync(path.join(LINK_DIR, f), { recursive: true });
  // The downloaded plan names the night's repertoire (D633).
  fs.writeFileSync(path.join(LINK_DIR, 'cloud-plan.json'), JSON.stringify({ savedAtMs: 1, plan: { title: 'Q', rounds: [1], repertoire: '2026' } }));
  const s = scratch();
  const found = path.join(s.base, 'found.json');
  fs.writeFileSync(path.join(s.repo, 'apps/show/night/main.ts'), `import seeFs from 'node:fs';
const seen = (f) => { try { return seeFs.readFileSync(${JSON.stringify(LINK_DIR)} + '/' + f, 'utf8'); } catch { return null; } };
seeFs.writeFileSync(${JSON.stringify(found)}, JSON.stringify({ args: process.argv.slice(2), current: seen('current'), journal: seen('journal/g-night.jsonl'), resume: seen('resume.json') }));
${FAKE_SHOW}`);
  fs.mkdirSync(path.join(s.repo, 'apps/cloud/laptop'), { recursive: true });
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/laptop/main.ts'), 'setInterval(() => {}, 1000);\n');
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), `QUINA_CLOUD_URL=ws://127.0.0.1:${cloudPort}/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n`);
  before?.(s);
  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: relayPort, log: (l) => lines.push(l), onExit: () => {}, hid: async () => new FakeHid(), waits });
  const started = (sup as unknown as { startShow(game: string, takeOver: boolean): Promise<void> }).startShow.bind(sup);
  try {
    // A supervisor's start reads the laptop and asks the cloud; the laptop's setup (its media) isn't what's tested.
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    const { world } = sup as unknown as { world: World };
    const { ownGame } = world;
    const t0 = Date.now();
    void started(command.game, command.takeOver);
    assert.ok(await until(() => fs.existsSync(found), 20_000), `the show starts\n${lines.join('\n')}`);
    const ms = Date.now() - t0;
    await until(() => world.life.kind === 'startFailed', before ? 5000 : 100);
    return { ms, lines, ownGame, life: world.life, ...(JSON.parse(fs.readFileSync(found, 'utf8')) as { args: string[]; current: string | null; journal: string | null; resume: string | null }) };
  } finally {
    // As «Cancel·la»: the start goes no further (it would start the link after this).
    await sup.command({ cmd: 'cancelStart' });
    await sup.shutdown('quit');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  }
}
const CONTINUE = { cmd: 'start', game: 'continue', takeOver: false } as const;

test("«Continua la partida» on a spare laptop: the cloud's Game is in the link's folder before the show boots, and the show is told to continue it", { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud();
  try {
    const r = await start(cloud.port, CONTINUE, 5971);
    assert.equal(r.current, 'g-night');
    assert.deepEqual(r.journal?.trim().split('\n').map((l) => JSON.parse(l) as unknown), NIGHT);
    assert.ok(r.args.includes('--continue'), r.args.join(' '));
    assert.deepEqual(cloud.hellos, [null], "its hello names no Game: the cloud's current one can't change");
  } finally {
    await cloud.close();
  }
});

test('nothing to resume: the start stops with its own words; and the Game this laptop has is read from its journal', { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud();
  try {
    const r = await start(cloud.port, CONTINUE, 5976, {}, ({ home, repo }) => {
      const main = path.join(repo, 'apps/show/night/main.ts');
      fs.writeFileSync(main, fs.readFileSync(main, 'utf8').replace('const args = process.argv.slice(2);', `process.exit(${NOTHING_TO_CONTINUE_EXIT});`));
      // As the engine keeps it (journal-store.ts, file-store.ts).
      const dir = path.join(home, 'engine', '2026');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'mixer.2026.journal.current'), 'g-night');
      fs.writeFileSync(path.join(dir, 'mixer.2026.journal.g-night'), JSON.stringify(NIGHT));
    });
    assert.ok(r.life.kind === 'startFailed', r.life.kind);
    assert.deepEqual([r.life.failed, r.life.why], ['show', { kind: 'nothingToContinue' }]);
    assert.deepEqual(r.ownGame, { gameId: 'g-night', seq: 2, atMs: NIGHT[1]!.atMs, scene: 'before', round: null, intro: null, songsCounted: 0 });
  } finally {
    await cloud.close();
  }
});

test('a cloud that stops answering holds the start for a few seconds at most', { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud({ answers: false });
  try {
    const r = await start(cloud.port, CONTINUE, 5972, { cloudGameMs: 1000 });
    assert.equal(r.current, null);
    assert.ok(r.ms >= 1000 && r.ms < 8000, `${r.ms} ms`);
    // The cloud did say it has a Game: the show must not start an empty one in its place.
    assert.ok(r.args.includes('--continue'), r.args.join(' '));
  } finally {
    await cloud.close();
  }
});

test('no internet, no Game in the cloud, and «Partida nova»: the show starts at once, as before', { timeout: 90_000 }, async () => {
  const off = await start(1, CONTINUE, 5973, { cloudGameMs: 30_000 });
  assert.ok(!off.args.includes('--continue') && off.ms < 15_000, `${off.args.join(' ')} after ${off.ms} ms`);
  const empty = await fakeCloud({ current: false });
  const cloud = await fakeCloud();
  try {
    const none = await start(empty.port, CONTINUE, 5974);
    assert.ok(!none.args.includes('--continue'));
    assert.deepEqual(empty.hellos, [], 'nothing to fetch, no connection');
    const fresh = await start(cloud.port, { cmd: 'start', game: 'new', takeOver: false }, 5975);
    assert.ok(fresh.args.includes('--fresh') && !fresh.args.includes('--continue'));
    assert.equal(fresh.current, null);
    assert.deepEqual(cloud.hellos, []);
  } finally {
    await empty.close();
    await cloud.close();
  }
});

test("the start sheet's take-over of a cloud's Game (D633): the cloud makes it current, resume.json names it, the show continues it", { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud({ current: false });
  try {
    const r = await start(cloud.port, { cmd: 'start', game: 'cloud:g-night', takeOver: false }, 5977);
    assert.deepEqual(cloud.resumes, [{ gameId: 'g-night', clientId: 'test.access' }], "asked once, with the laptop's token");
    const resume = JSON.parse(r.resume ?? 'null') as { gameId: string; seq: number; atMs: number } | null;
    assert.deepEqual([resume?.gameId, resume?.seq], ['g-night', 2]);
    assert.ok(resume && Date.now() - resume.atMs < 60_000, "newer than anything this laptop journalled: chooseResume's first choice");
    assert.equal(r.current, 'g-night');
    assert.ok(r.args.includes('--continue') && !r.args.includes('--fresh'), r.args.join(' '));
  } finally {
    await cloud.close();
  }
});

test('a take-over the cloud refuses stops the start before the show, and says so', { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud({ resume: 404 });
  const LINK_FILE = path.join(LINK_DIR, 'resume.json');
  try {
    for (const f of fs.readdirSync(LINK_DIR)) fs.rmSync(path.join(LINK_DIR, f), { recursive: true });
    fs.writeFileSync(path.join(LINK_DIR, 'cloud-plan.json'), JSON.stringify({ savedAtMs: 1, plan: { title: 'Q', rounds: [1], repertoire: '2026' } }));
    const s = scratch();
    fs.mkdirSync(path.join(s.repo, 'apps/cloud'), { recursive: true });
    fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), `QUINA_CLOUD_URL=ws://127.0.0.1:${cloud.port}/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n`);
    const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5978, log: () => {}, onExit: () => {}, hid: async () => new FakeHid() });
    try {
      await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
      const { world } = sup as unknown as { world: World };
      await (sup as unknown as { startShow(game: string, takeOver: boolean): Promise<void> }).startShow('cloud:g-gone', false);
      assert.ok(world.life.kind === 'startFailed', world.life.kind);
      assert.deepEqual([world.life.failed, world.life.why], ['show', { kind: 'cloudGame', gameId: 'g-gone', status: 404 }]);
      assert.equal(fs.existsSync(LINK_FILE), false, 'no resume.json: nothing to resume from');
      assert.equal(world.show.child, 'off', 'the show never started');
    } finally {
      await sup.command({ cmd: 'cancelStart' });
      await sup.shutdown('quit');
      s.done();
    }
  } finally {
    await cloud.close();
  }
});

test("«Recupera amb el codi» (D634): the code's round is rebuilt on what this laptop has, so no cloud Game is copied over it", { timeout: 60_000 }, async () => {
  const cloud = await fakeCloud();
  try {
    const r = await start(cloud.port, { cmd: 'start', game: 'code', takeOver: false }, 5979);
    assert.equal(r.current, null, "the cloud's Game isn't copied");
    assert.ok(!r.args.includes('--continue') && !r.args.includes('--fresh'), r.args.join(' '));
    assert.deepEqual(cloud.resumes, []);
  } finally {
    await cloud.close();
  }
});
