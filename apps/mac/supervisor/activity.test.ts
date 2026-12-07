// The supervisor's activity log (tools/activity/README.md, `src: 'mac'`): rows in <home>/activity/, against a running
// fake show it reattaches to (children/fake-show.ts) and a cloud link that crashes at once. The app's start and its
// build, the life's changes, the app's commands (and their refusals), a media key, a crashed show and its restart, the
// link's restarts. The Wii remote's own rows are in wii/remote.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkActivityRow, type AppInbound } from '@quina/protocol';
import { runningShowPid } from '../../show/night/ipc.ts';
import { scratch } from './children/fake-show.ts';
import { ShowProcess } from './children/show.ts';
import { FakeHid } from './wii/fake-hid.ts';

// The link's status.json: repertoire.ts takes QUINA_LINK_DIR when it loads, so the supervisor is imported after it is set.
const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-link-activity-'));
process.env.QUINA_LINK_DIR = LINK_DIR;
const { Supervisor, appBuild } = await import('./supervisor.ts');

const PORT = 5794;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until(f: () => boolean, timeoutMs: number): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return true;
  return f();
}

/** Every row in the home's activity folder, in order, each checked as a reader takes it. */
function rows(home: string): Record<string, unknown>[] {
  const dir = path.join(home, 'activity');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').filter(Boolean).map((line) => {
    const check = checkActivityRow(JSON.parse(line));
    assert.ok(check.ok, `${f}: ${check.ok ? '' : check.error}`);
    return check.row as Record<string, unknown>;
  }));
}

test("appBuild: the version from apps/mac/package.json, the commit from the app's Info.plist, else the checkout's", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-build-'));
  try {
    const repo = path.join(base, 'Contents', 'Resources', 'app');
    fs.mkdirSync(path.join(repo, 'apps/mac'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'apps/mac/package.json'), JSON.stringify({ version: '9.8.7' }));
    fs.writeFileSync(path.join(base, 'Contents', 'Info.plist'), '<dict>\n  <key>QuinaCommit</key>\n  <string>abcd1234</string>\n</dict>');
    assert.deepEqual(appBuild(repo), { version: '9.8.7', sha: 'abcd1234' });
    const checkout = appBuild(path.resolve(import.meta.dirname, '../../..'));
    assert.match(checkout.version ?? '', /^\d+\.\d+\.\d+$/);
    assert.match(checkout.sha ?? '', /^[0-9a-f]{8}$/, 'git rev-parse in a checkout');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('the supervisor writes its activity: start, life, commands and refusals, a media key, a crashed show and its restart, the link', { timeout: 60_000 }, async () => {
  const s = scratch();
  // A link that crashes at once (E2 restarts it), and a cloud named for it (a closed port).
  fs.mkdirSync(path.join(s.repo, 'apps/cloud/laptop'), { recursive: true });
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/laptop/main.ts'), 'process.exit(1);\n');
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), 'QUINA_CLOUD_URL=ws://127.0.0.1:1/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n');
  const show = ShowProcess.start({ repo: s.repo, home: s.home, args: { port: PORT, repertoire: 'fake', test: true, fresh: false, sink: 'none', deviceLatencyMs: 0 } });
  const up = await show.waitReady(10_000);
  show.detach();
  const lines: string[] = [];
  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: PORT, log: (line) => lines.push(line), onExit: () => {}, hid: async () => new FakeHid() });
  const inner = sup as unknown as { show: ShowProcess | null; world: { show: { child: string } }; onMessage: (client: unknown, m: AppInbound) => void };
  const kind = (k: string) => rows(s.home).filter((r) => r.kind === k);
  try {
    assert.ok(up, `the fake show is up: ${show.lastLine()}`);
    await sup.start(async () => ({ clients: () => [], broadcast: () => {}, close: async () => {} }));
    const all = rows(s.home);
    assert.equal(all[0]?.kind, 'app.started', 'the first row');
    assert.equal(all[0]?.src, 'mac');
    assert.ok('version' in all[0]! && 'sha' in all[0]! && typeof all[0]?.node === 'string');
    assert.deepEqual(all.map((r) => r.seq), all.map((_, i) => i + 1), 'numbered with no gaps');
    assert.deepEqual(kind('life.changed').map((r) => [r.from, r.to, r.why]), [['stopped', 'running', 'reattached']]);

    // The app's commands: each one sent, and the refusals with their words.
    assert.equal((await sup.command({ cmd: 'checklist', item: 'nope' as never, done: true })).ok, false);
    assert.equal((await sup.command({ cmd: 'start', game: 'new', takeOver: false })).ok, false, 'already running');
    assert.deepEqual(kind('command.sent').map((r) => [r.cmd, r.fields]), [['checklist', { item: 'nope', done: true }], ['start', { game: 'new', takeOver: false }]]);
    assert.deepEqual(kind('command.refused').map((r) => r.cmd), ['checklist', 'start']);
    assert.equal(typeof kind('command.refused')[0]?.message, 'string');

    // A media key (no relay here: nothing to send, the press kept all the same).
    inner.onMessage(null, { type: 'mediaKey', key: 'next' } as AppInbound);
    assert.deepEqual(kind('mediaKey.pressed').map((r) => [r.key, r.action]), [['next', null]]);

    // The link crashed at once: E2 starts it again, a row each time.
    assert.ok(await until(() => kind('link.restarted').length >= 2, 10_000), lines.join('\n'));
    assert.deepEqual(kind('link.restarted').slice(0, 2).map((r) => [r.why, r.code, r.attempt]), [['exited', 1, 1], ['exited', 1, 2]]);

    // The show crashes: E1 restarts it from its journal.
    process.kill(show.pid, 'SIGKILL');
    assert.ok(await until(() => kind('show.restarted').length > 0, 15_000), lines.join('\n'));
    const [crashed] = kind('show.crashed');
    assert.equal(crashed?.why, 'exited');
    assert.equal(crashed?.restarting, true);
    assert.deepEqual(kind('show.restarted').map((r) => [r.why, r.attempt, r.ok]), [['crashed', 1, true]]);
    assert.equal(inner.world.show.child, 'up');
  } finally {
    await sup.shutdown('replaced');
    const pid = runningShowPid(s.home);
    if (pid) process.kill(pid, 'SIGKILL');
    assert.equal(kind('app.stopped').at(-1)?.reason, 'replaced');
    s.done();
  }
});
