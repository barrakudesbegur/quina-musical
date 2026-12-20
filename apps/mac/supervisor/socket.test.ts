// The app's socket, end to end against a real supervisor process (main.ts --home <tmp>): the view on connect, a
// command and its ack, a line that isn't a message, a second supervisor refused by the lock, a reconnect, and a lock
// left by a killed supervisor taken over.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { AppCommand } from '@quina/protocol';
import { connectApp } from '../tools/app-client.ts';

const MAIN = path.join(import.meta.dirname, 'main.ts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-sv-'));
const children: ChildProcess[] = [];
after(() => {
  for (const c of children) c.kill('SIGKILL');
});

function supervisor(): ChildProcess {
  const child = spawn(process.execPath, [MAIN, '--home', home, '--port', '5339'], { stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  return child;
}

/** Until a supervisor accepts connections (a killed one's socket file can still be there). */
async function socketUp(timeoutMs = 20_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await new Promise<boolean>((resolve) => {
      const s = net.connect(path.join(home, 'supervisor.sock'));
      s.once('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.once('error', () => resolve(false));
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('no socket');
}

const exitOf = (c: ChildProcess) => new Promise<number | null>((r) => c.once('exit', (code) => r(code)));

test('the socket: view on connect, cmd → ack, a reconnect, the lock', async () => {
  const first = supervisor();
  await socketUp();
  assert.equal(fs.statSync(path.join(home, 'supervisor.sock')).mode & 0o777, 0o600, 'private to this user');

  const app = await connectApp(home, { app: 'test' });
  const v = await app.untilView(() => true);
  assert.ok(['S1', 'S2', 'S11'].includes(v.code), `stopped at launch, ${v.code}`);
  assert.equal(v.testMode, false, 'the test mode is off at every launch');

  const ack = await app.cmd({ cmd: 'setSetting', key: 'laptopOnly', value: true });
  assert.deepEqual(ack, { type: 'ack', id: 'c1', ok: true, message: null });
  const after = await app.untilView((x) => x.settings.toggles.find((t) => t.id === 'laptopOnly')!.value);
  assert.ok(after.settings.toggles.find((t) => t.id === 'laptopOnly')!.value);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')).laptopOnly, true);

  assert.equal(after.settings.toggles.find(t => t.id === 'openConsoleAtStart')?.value, true);
  assert.equal((await app.cmd({ cmd: 'setSetting', key: 'openConsoleAtStart', value: false })).ok, true);

  const refused = await app.cmd({ cmd: 'stop', force: false });
  assert.equal(refused.ok, false);
  assert.equal(typeof refused.message, 'string');

  // A command this supervisor doesn't know (an app newer than it), or a known one with an unknown key or op, gets a
  // refusing ack; the supervisor stays up and answers the next one.
  const odd = [
    { cmd: 'teleport' }, { cmd: 'setSetting', key: 'colour', value: 'red' }, { cmd: 'calibrate', op: 'dance', screen: 1 },
    { cmd: 'screen', op: 'paint', screen: 1 }, { cmd: 'setOutput', uid: 7 },
  ];
  for (const c of odd) {
    const r = await app.cmd(c as unknown as AppCommand);
    assert.equal(r.ok, false, JSON.stringify(c));
    assert.equal(typeof r.message, 'string', JSON.stringify(c));
  }
  assert.equal((await app.cmd({ cmd: 'teleport' } as unknown as AppCommand)).message, 'Encara no funciona en aquesta versió de l\'app.');
  // A message whose list isn't one is dropped too.
  const odder = net.connect(path.join(home, 'supervisor.sock'));
  await new Promise((r) => odder.once('connect', r));
  odder.write('{"type":"hello","app":"odd","windowOpen":false}\n{"type":"displays","displays":3}\n{"type":"audioDevices"}\n');
  odder.end();

  // A line that isn't a message is dropped; the connection goes on.
  const raw = net.connect(path.join(home, 'supervisor.sock'));
  await new Promise((r) => raw.once('connect', r));
  raw.write('not json\n{"type":"nope"}\n');
  raw.end();
  assert.equal((await app.cmd({ cmd: 'setSetting', key: 'laptopOnly', value: false })).ok, true);

  // A second supervisor for the same home is refused.
  assert.equal(await exitOf(supervisor()), 3);

  // Reconnecting: a whole view again.
  app.close();
  await app.closed;
  const again = await connectApp(home, { app: 'test' });
  const v2 = await again.untilView(() => true);
  assert.equal(v2.settings.toggles.find((t) => t.id === 'laptopOnly')!.value, false);
  again.close();

  // Killed hard: its lock is left behind, and the next supervisor takes it over.
  first.kill('SIGKILL');
  await exitOf(first);
  assert.ok(fs.existsSync(path.join(home, 'supervisor.lock')));
  const next = supervisor();
  await socketUp();
  const app3 = await connectApp(home, { app: 'test' });
  const restored = await app3.untilView(() => true);
  assert.equal(restored.settings.toggles.find(t => t.id === 'openConsoleAtStart')?.value, false);
  assert.equal((await app3.cmd({ cmd: 'setSetting', key: 'openConsoleAtStart', value: true })).ok, true);
  await app3.untilView(x => x.settings.toggles.some(t => t.id === 'openConsoleAtStart' && t.value));
  assert.equal((await app3.cmd({ cmd: 'quit' })).ok, true);
  assert.equal(await exitOf(next), 0);
  assert.ok(!fs.existsSync(path.join(home, 'supervisor.lock')), 'a quit releases the lock');
});
