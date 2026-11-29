// The relay's runs of tools/prep's Python scripts (an analysis re-derive, a Blend's stretch render): the venv's
// python on a script, its output, and how it ended. It never throws and never leaves an `error` event unheard: a
// python that can't start (no tools/prep/.venv on this machine: a laptop set up without the preparation tools, a
// fresh checkout or worktree) is an answer like any failed run. Spawn reports that as an `error` event, and one with
// no listener ends the process: the relay's, and with it the show it runs (D348). On 29 Nov that took the e2e's
// relay down as the Chrome show page asked for its first Blend render, from a worktree with no venv.
import { spawn } from 'node:child_process';

export interface PythonRun {
  /** The exit code; null when it couldn't start, or was killed (its time ran out). */
  code: number | null;
  out: string;
  err: string;
}

export function runPython(python: string, argv: readonly string[], { cwd, timeoutMs }: { cwd: string; timeoutMs?: number }): Promise<PythonRun> {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const done = (code: number | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, out, err });
    };
    const child = spawn(python, [...argv], { cwd });
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (error) => {
      err += `${err ? '\n' : ''}${String(error)}`;
      done(null);
    });
    child.on('close', (code) => done(code));
    if (timeoutMs !== undefined) timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
  });
}
