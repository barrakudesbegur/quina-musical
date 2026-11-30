// A teardown that always ends. The specs' afterAll runs each step through `bounded`, and the processes they start (the
// relay, wrangler dev) stop through `stopChild`, so a relay that crashed mid-show never holds the run until Playwright's
// hook timeout (6 minutes) and every later step still runs.
import type { ChildProcess } from 'node:child_process';

/**
 * One teardown step, at most `ms`: a step that hangs is named in the output and left behind, and one that throws is
 * named too; either way the next step runs.
 */
export async function bounded(what: string, step: () => unknown, ms = 15_000): Promise<void> {
  const started = Date.now();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), ms)));
  const done = Promise.resolve()
    .then(step)
    .then(
      () => 'done' as const,
      (error: unknown) => ({ error }),
    );
  const result = await Promise.race([done, late]);
  clearTimeout(timer);
  if (result === 'late') console.warn(`teardown: ${what} still not done after ${ms} ms; going on`);
  else if (result !== 'done') console.warn(`teardown: ${what} failed: ${(result.error as Error)?.message ?? String(result.error)}`);
  else if (Date.now() - started > 2000) console.warn(`teardown: ${what} took ${Date.now() - started} ms`);
}

/**
 * Stop a child process and wait until it is gone: SIGTERM, then SIGKILL after `graceMs` if it is still there (a relay
 * waiting on a page left open). A process that has already ended is gone at once: one that exited with a code, and one
 * a signal ended (a crash, the OOM killer), whose `exitCode` is null and whose 'exit' event has already passed, so
 * waiting for it would never end.
 */
export async function stopChild(child: ChildProcess, graceMs = 5000): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const killer = setTimeout(() => child.kill('SIGKILL'), graceMs);
  child.kill('SIGTERM');
  await exited;
  clearTimeout(killer);
}
