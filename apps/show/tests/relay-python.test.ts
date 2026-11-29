// The relay's Python runs (relay/python.ts): a python that can't start is an answer, never an unheard `error` event
// that would end the relay's process (and the show in it, D348); a run's output and exit code come back; a run past its
// time is killed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runPython } from '../relay/python.ts';

test('a python that does not exist (no tools/prep/.venv here) answers with no code and why, and the process goes on', async () => {
  const run = await runPython('/nonexistent/.venv/bin/python', ['stretch.py', '--json'], { cwd: process.cwd(), timeoutMs: 5000 });
  assert.equal(run.code, null);
  assert.match(run.err, /ENOENT/);
  assert.equal(run.out, '');
});

test("a run's output and its exit code come back", async () => {
  const run = await runPython(process.execPath, ['-e', 'process.stdout.write("{}"); process.stderr.write("warn"); process.exit(2)'], { cwd: process.cwd() });
  assert.deepEqual(run, { code: 2, out: '{}', err: 'warn' });
});

test('a run past its time is killed: no code', async () => {
  const started = Date.now();
  const run = await runPython(process.execPath, ['-e', 'setTimeout(() => {}, 30_000)'], { cwd: process.cwd(), timeoutMs: 200 });
  assert.equal(run.code, null);
  assert.ok(Date.now() - started < 10_000);
});
