// The e2e's teardown always ends (support/teardown.ts): a crashed relay, a process that ignores SIGTERM, a step that
// hangs or throws.
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import { bounded, stopChild } from './teardown.ts';

/** A node process running `code`, once it has said it is ready. */
async function child(code: string): Promise<ChildProcess> {
  const c = spawn(process.execPath, ['-e', `${code}; console.log('ready'); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  await once(c.stdout as NonNullable<typeof c.stdout>, 'data');
  return c;
}

async function timed(step: () => Promise<unknown>): Promise<number> {
  const started = Date.now();
  await step();
  return Date.now() - started;
}

test('a process a signal already ended (a crashed relay) is stopped at once: its exitCode is null and its exit has passed', async () => {
  const c = await child('');
  c.kill('SIGKILL');
  await once(c, 'exit');
  assert.deepEqual([c.exitCode, c.signalCode], [null, 'SIGKILL'], 'what the old check (exitCode only) took for a running relay');
  assert.ok((await timed(() => stopChild(c))) < 500);
});

test('a process that already exited with a code is stopped at once', async () => {
  const c = spawn(process.execPath, ['-e', 'process.exit(1)'], { stdio: 'ignore' });
  await once(c, 'exit');
  assert.ok((await timed(() => stopChild(c))) < 500);
});

test('a running process gets SIGTERM; one that ignores it gets SIGKILL after the grace', async () => {
  const polite = await child('');
  await stopChild(polite, 5000);
  assert.equal(polite.signalCode, 'SIGTERM');
  const stubborn = await child("process.on('SIGTERM', () => {})");
  const ms = await timed(() => stopChild(stubborn, 300));
  assert.equal(stubborn.signalCode, 'SIGKILL');
  assert.ok(ms >= 250 && ms < 3000, `${ms} ms`);
});

test('a teardown step that hangs is left behind after its time, one that throws is named, and the next step runs', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const ran: string[] = [];
  const ms = await timed(async () => {
    await bounded('a hang', () => new Promise(() => {}), 100);
    ran.push('after the hang');
    await bounded('a throw', () => {
      throw new Error('boom');
    });
    ran.push('after the throw');
    await bounded('a rejection', () => Promise.reject(new Error('gone')));
    await bounded('a quick step', () => ran.push('quick'));
  });
  assert.deepEqual(ran, ['after the hang', 'after the throw', 'quick']);
  assert.ok(ms < 2000, `${ms} ms`);
  assert.deepEqual(
    warn.mock.calls.map((c) => c.arguments[0]),
    ['teardown: a hang still not done after 100 ms; going on', 'teardown: a throw failed: boom', 'teardown: a rejection failed: gone'],
  );
});
