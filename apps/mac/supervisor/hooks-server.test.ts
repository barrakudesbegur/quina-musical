// «Cançons» (D623): the hooks server started from a checkout's hooks worktree, against a fake relay (a tiny HTTP
// server at the worktree's relay/server.ts) on a free port, never the developer's 5180: it starts in its own session
// with the app's data variables left out, answers, opens the pages, stops; a relay that dies says why; a port that
// something else holds is left alone.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { scratch } from './children/fake-show.ts';
import { FakeHid } from './wii/fake-hid.ts';
import { hasHooksWorktree, hooksDir, hooksEnv, lastLogLine, probeHooks, startHooks, stopHooks } from './hooks-server.ts';
import { view } from './view.ts';
import type { World } from './world.ts';

const { Supervisor } = await import('./supervisor.ts');

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until(f: () => boolean | Promise<boolean>, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (await f()) return true;
  return f();
}

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/** A relay that serves the two pages and writes down what it was started with. */
const FAKE_RELAY = `import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
fs.writeFileSync('started.json', JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env).filter((k) => k.startsWith('QUINA_')), cwd: process.cwd(), detached: Number(execFileSync('/bin/ps', ['-o', 'pgid=', '-p', String(process.pid)], { encoding: 'utf8' }).trim()) === process.pid }));
http.createServer((req, res) => res.writeHead(req.url === '/show/audition.html' || req.url === '/show/transitions.html' ? 200 : 404).end('ok')).listen(port, '127.0.0.1', () => console.log('show relay (fake) on ' + port));
`;

/** A checkout with a hooks worktree whose relay is `relay`. */
function checkout(relay = FAKE_RELAY): { root: string; dir: string; done: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-hooks-'));
  const dir = hooksDir(root);
  fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'relay', 'server.ts'), relay);
  return { root, dir, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('the hooks worktree: found only where its relay is', () => {
  const c = checkout();
  try {
    assert.equal(hasHooksWorktree(c.dir), true);
    assert.equal(hasHooksWorktree(hooksDir(path.join(c.root, 'elsewhere'))), false);
    assert.equal(c.dir, path.join(c.root, '.claude/worktrees/hooks/apps/show'));
  } finally {
    c.done();
  }
});

test("its environment: the app's data variables out, the app's Node and Homebrew's tools on the PATH", () => {
  const env = hooksEnv({ HOME: '/Users/x', QUINA_ROOT: '/Users/x/Library/Application Support/Quina', QUINA_LINK_DIR: '/l', PORT: '1', LANG: 'ca_ES.UTF-8' }, '/Applications/Quina Musical.app/Contents/MacOS/node');
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'LANG', 'PATH']);
  assert.equal(env.PATH, '/Applications/Quina Musical.app/Contents/MacOS:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin');
});

test('started in its own session from the worktree, it answers on its port; stopped, the port is free', { timeout: 30_000 }, async () => {
  const c = checkout();
  const port = await freePort();
  const log = path.join(c.root, 'logs', 'hooks-server.log');
  const before = process.env.QUINA_ROOT;
  process.env.QUINA_ROOT = '/nowhere';
  try {
    assert.equal(await probeHooks(port), 'off');
    const started = startHooks({ dir: c.dir, port, repertoire: '2026', log });
    assert.ok(await until(async () => (await probeHooks(port)) === 'up', 15_000), fs.readFileSync(log, 'utf8'));
    const seen = JSON.parse(fs.readFileSync(path.join(c.dir, 'started.json'), 'utf8')) as { args: string[]; env: string[]; cwd: string; detached: boolean };
    assert.deepEqual(seen.args, ['--port', String(port), '--repertoire', '2026']);
    assert.deepEqual(seen.env, [], 'no QUINA_* variable reaches it');
    assert.equal(fs.realpathSync(seen.cwd), fs.realpathSync(c.dir));
    assert.equal(seen.detached, true, 'its own process group: it outlives the supervisor');
    assert.match(fs.readFileSync(log, 'utf8'), /^--- \S+ node relay\/server\.ts --port \d+ --repertoire 2026 \(in .+\)\n/);
    assert.ok(await until(() => lastLogLine(log, started.logFrom) !== null, 5000));
    assert.equal(lastLogLine(log, started.logFrom), `show relay (fake) on ${port}`);
    assert.equal(await stopHooks(port), 'stopped');
    assert.equal(await probeHooks(port), 'off');
    assert.equal(await stopHooks(port), 'stopped', 'nothing to stop');
  } finally {
    if (before === undefined) delete process.env.QUINA_ROOT;
    else process.env.QUINA_ROOT = before;
    await stopHooks(port);
    c.done();
  }
});

test("a port something else holds: 'other', and the stop leaves it alone", { timeout: 15_000 }, async () => {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((s) => sockets.add(s.on('error', () => {}).end('not http\n')));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  try {
    assert.equal(await probeHooks(port), 'other');
    assert.equal(await stopHooks(port), 'notRelay');
    assert.equal(await probeHooks(port), 'other', 'still there');
  } finally {
    for (const x of sockets) x.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

/** A supervisor on a laptop whose settings point «Cançons» at `root` and `port`; the pages it opens go to `opened`. */
async function supervisor(root: string, port: number, waits: object = {}) {
  const s = scratch();
  fs.writeFileSync(path.join(s.home, 'settings.json'), JSON.stringify({ hooks: { checkout: root, port } }));
  const opened: string[] = [];
  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: await freePort(), log: (l) => lines.push(l), onExit: () => {}, hid: async () => new FakeHid(), openUrl: (u) => opened.push(u), waits });
  await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
  const world = () => (sup as unknown as { world: World }).world;
  return { sup, s, opened, lines, world, v: () => view({ ...world(), nowMs: Date.now() }) };
}

test('«Obre» with nothing on the port starts the server, then opens the page; «Atura el servidor» stops it', { timeout: 60_000 }, async () => {
  const c = checkout();
  const port = await freePort();
  const t = await supervisor(c.root, port);
  try {
    assert.ok(await until(() => t.world().hooks !== null, 5000), 'the worktree is found');
    assert.deepEqual(t.v().cancons?.server.status, { text: 'Aturat', level: 'off' });
    assert.ok(t.v().sidebar.some((x) => x.pane === 'cancons'));
    assert.deepEqual(await t.sup.command({ cmd: 'hooks', op: 'open', page: 'audition' }), { ok: true, message: null });
    assert.equal(t.world().hooks?.busy, 'starting');
    assert.deepEqual(t.v().cancons?.server.status, { text: 'Engegant…', level: 'busy' });
    // A second page asked for while it starts opens with the first.
    assert.deepEqual(await t.sup.command({ cmd: 'hooks', op: 'open', page: 'transitions' }), { ok: true, message: null });
    assert.ok(await until(() => t.opened.length === 2, 20_000), t.lines.join('\n'));
    assert.deepEqual(t.opened, [`http://localhost:${port}/show/audition.html`, `http://localhost:${port}/show/transitions.html`]);
    assert.deepEqual(t.v().cancons?.server.status, { text: `En marxa · localhost:${port}`, level: 'ok' });
    assert.equal(t.v().cancons?.server.stop.enabled, true);
    // Running: «Obre» only opens.
    await t.sup.command({ cmd: 'hooks', op: 'open', page: 'transitions' });
    assert.equal(t.opened.length, 3);
    assert.deepEqual(await t.sup.command({ cmd: 'hooks', op: 'stop' }), { ok: true, message: null });
    assert.ok(await until(() => t.world().hooks?.answer === 'off' && t.world().hooks?.busy === null, 10_000), t.lines.join('\n'));
    assert.equal(t.world().hooks?.failure, null);
    assert.equal(await probeHooks(port), 'off');
  } finally {
    await t.sup.shutdown('quit');
    await stopHooks(port);
    t.s.done();
    c.done();
  }
});

test('the server is left running when the supervisor goes', { timeout: 60_000 }, async () => {
  const c = checkout();
  const port = await freePort();
  const t = await supervisor(c.root, port);
  try {
    await until(() => t.world().hooks !== null, 5000);
    await t.sup.command({ cmd: 'hooks', op: 'open', page: 'audition' });
    assert.ok(await until(() => t.opened.length === 1, 20_000), t.lines.join('\n'));
    await t.sup.shutdown('quit');
    await sleep(300);
    assert.equal(await probeHooks(port), 'up');
  } finally {
    await stopHooks(port);
    t.s.done();
    c.done();
  }
});

test('a relay that dies as it starts: FALLA with its last line; one too slow: stopped, and said', { timeout: 60_000 }, async () => {
  const broken = checkout("console.error(\"Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite'\");\nprocess.exit(1);\n");
  const slow = checkout('setInterval(() => {}, 1000);\n');
  const port = await freePort();
  const a = await supervisor(broken.root, port);
  const b = await supervisor(slow.root, await freePort(), { hooksStartMs: 1500 });
  try {
    await until(() => a.world().hooks !== null && b.world().hooks !== null, 5000);
    await a.sup.command({ cmd: 'hooks', op: 'open', page: 'audition' });
    assert.ok(await until(() => a.world().hooks?.failure !== null, 15_000), a.lines.join('\n'));
    assert.deepEqual(a.world().hooks?.failure, { kind: 'exited', code: 1, line: "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite'" });
    assert.deepEqual(a.v().cancons?.server.status, { text: "No s'ha pogut engegar", level: 'fail' });
    assert.equal(a.v().cancons?.server.detail, "S'ha aturat en engegar (codi 1): Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite'");
    assert.deepEqual(a.opened, []);

    await b.sup.command({ cmd: 'hooks', op: 'open', page: 'audition' });
    assert.ok(await until(() => b.world().hooks?.failure !== null, 15_000), b.lines.join('\n'));
    assert.deepEqual(b.world().hooks?.failure, { kind: 'slow', seconds: 2 });
    assert.deepEqual(b.opened, []);
  } finally {
    await a.sup.shutdown('quit');
    await b.sup.shutdown('quit');
    a.s.done();
    b.s.done();
    broken.done();
    slow.done();
  }
});
