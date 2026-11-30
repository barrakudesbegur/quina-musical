// The supervisor on a disk that refuses its writes (30 Nov review, #7: a full disk). It wrote link.log through a stream
// with no 'error' listener, last-game.json and settings.json from the relay's and the show's messages, and show.log's
// first line in E1's restart, so a refused write ended its process; Swift started a new one at once, which started the
// link and asked the cloud again, each time with its waits from 0. Now each of them is said in its log (or, for
// show.log's line, lost) and the supervisor goes on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runningShowPid } from '../../show/night/ipc.ts';
import { forkChild, keepAwake } from './children/children.ts';
import { scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { Supervisor } from './supervisor.ts';
import type { ShowGame, World } from './world.ts';
import { FakeHid } from './wii/fake-hid.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(20)) if (f()) return true;
  return f();
}

test("a child whose log can't be written runs as before: its last line kept, said once, nothing thrown", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-logs-'));
  try {
    const script = path.join(dir, 'child.ts');
    fs.writeFileSync(script, "for (let i = 0; i < 50; i += 1) console.log(`line ${i}`);\nconsole.error('the last line');\n");
    const logFile = path.join(dir, 'link.log');
    fs.writeFileSync(logFile, '');
    fs.chmodSync(logFile, 0o444);
    const said: string[] = [];
    const child = forkChild(script, [], { cwd: dir, logFile, report: (line) => said.push(line) });
    assert.equal(await child.exited, 0);
    assert.ok(await until(() => child.lastLine() === 'the last line', 2000), `last line: ${child.lastLine()}`);
    assert.equal(said.length, 1, said.join('\n'));
    assert.match(said[0]!, /^link\.log can't be written \(EACCES: permission denied, open '.*link\.log'\): the output of pid \d+ isn't kept there$/);

    // The start's keep-awake too.
    const awake = keepAwake(path.join(dir, 'link.log'), (line) => said.push(line));
    await sleep(200);
    await awake.stop();
    assert.equal(said.length, 2, said.join('\n'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a supervisor whose home refuses writes keeps the Game's place and the settings in memory, says so once, and goes on", { timeout: 20_000 }, async () => {
  const s = scratch();
  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5996, log: (line) => lines.push(line), onExit: () => {}, hid: async () => new FakeHid() });
  const inner = sup as unknown as { world: World; keepLastGame(): void; saveSettings(next: World['settings']): void };
  const game = (songsCounted: number): ShowGame => ({ scene: 'play', status: 'idle', round: { number: 1, kind: 'normal' }, intro: null, songsCounted, paused: false, held: false, audioStalled: false });
  try {
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    fs.chmodSync(s.home, 0o555);

    // last-game.json (the relay's messages call this): in memory, said once for two refused writes.
    inner.world.show.game = game(3);
    inner.keepLastGame();
    inner.world.show.game = game(4);
    inner.keepLastGame();
    assert.equal(inner.world.lastGame?.songsCounted, 4);
    const refused = lines.filter((l) => l.startsWith("last-game.json can't be written"));
    assert.equal(refused.length, 1, lines.join('\n'));
    assert.match(refused[0]!, /^last-game\.json can't be written \(EACCES: permission denied, open '.*last-game\.json'\): the Game's place is kept in memory only$/);

    // settings.json (the show's 'devices' calls this when the output's id changed): the new settings apply.
    inner.saveSettings({ ...inner.world.settings, port: 5995 });
    assert.equal(inner.world.settings.port, 5995);
    assert.ok(lines.some((l) => /^the settings can't be written \(EACCES: .*\): they apply until the supervisor stops$/.test(l)), lines.join('\n'));

    // The disk has room again: the next place is written, and said.
    fs.chmodSync(s.home, 0o755);
    inner.world.show.game = game(5);
    inner.keepLastGame();
    assert.ok(lines.includes('last-game.json is written again'));
    assert.equal((JSON.parse(fs.readFileSync(path.join(s.home, 'last-game.json'), 'utf8')) as { songsCounted: number }).songsCounted, 5);
  } finally {
    fs.chmodSync(s.home, 0o755);
    await sup.shutdown('replaced');
    s.done();
  }
});

test("the show starts when show.log's first line can't be written (E1's restart on a full disk)", { timeout: 20_000 }, async (t) => {
  const s = scratch();
  try {
    // show.log opens (it is there from the night's first start); the write is refused, as on a full disk.
    t.mock.method(fs, 'writeSync', () => {
      throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    });
    const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port: 5996, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
    t.mock.restoreAll();
    assert.ok(await show.waitReady(10_000), 'the show is up');
  } finally {
    t.mock.restoreAll();
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    s.done();
  }
});
