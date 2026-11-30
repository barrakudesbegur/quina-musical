// The supervisor's own children (plan §1.4): the cloud link, forked with IPC and exit-with-parent.ts preloaded, so it
// exits when the supervisor goes, its output appended to <home>/logs/<name>.log, the last line kept for a failure note;
// and the start's keep-awake. The show process is not one of them: it outlives the supervisor (show.ts, D374).
// A log that can't be written (a full disk) loses the child's output there, never the supervisor: a write stream's
// 'error' with no listener ended the supervisor's process, and Swift started a new one at once, which started the link
// and asked the cloud again (30 Nov review, #7).
import { fork, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PRELOAD = path.join(import.meta.dirname, 'exit-with-parent.ts');

export interface Child {
  process: ChildProcess;
  /** The last non-empty line it printed (stderr first), for a start that failed. */
  lastLine(): string | null;
  /** Resolves with the exit code (null when killed by a signal) once it has exited. */
  exited: Promise<number | null>;
  /** SIGTERM, then SIGKILL after `graceMs`; resolves once it's gone. */
  stop(graceMs?: number): Promise<void>;
}

/** `report`: a line for the supervisor's own log when `logFile` can't be written (said once; the output isn't kept). */
function wrap(child: ChildProcess, logFile: string, report: (line: string) => void): Child {
  let log: fs.WriteStream | null = null;
  let said = false;
  const lost = (error: unknown) => {
    log = null;
    if (said) return;
    said = true;
    report(`${path.basename(logFile)} can't be written (${error instanceof Error ? error.message : String(error)}): the output of pid ${child.pid ?? '?'} isn't kept there`);
  };
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    log = fs.createWriteStream(logFile, { flags: 'a' }).on('error', lost);
  } catch (error) {
    lost(error);
  }
  log?.write(`\n---- ${new Date().toISOString()} pid ${child.pid ?? '?'}\n`);
  let lastOut: string | null = null;
  let lastErr: string | null = null;
  const keep = (which: 'out' | 'err') => (chunk: Buffer) => {
    log?.write(chunk);
    const lines = chunk.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);
    const last = lines.at(-1) ?? null;
    if (last) {
      if (which === 'err') lastErr = last;
      else lastOut = last;
    }
  };
  child.stdout?.on('data', keep('out'));
  child.stderr?.on('data', keep('err'));
  let done = false;
  const exited = new Promise<number | null>((resolve) => {
    child.once('exit', (code) => {
      done = true;
      log?.end(`---- exited ${code ?? 'by signal'}\n`);
      resolve(code);
    });
    child.once('error', () => {
      if (!done) resolve(null);
    });
  });
  return {
    process: child,
    lastLine: () => lastErr ?? lastOut,
    exited,
    async stop(graceMs = 5000) {
      if (done || child.exitCode !== null) return;
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), graceMs);
      await exited;
      clearTimeout(timer);
    },
  };
}

/** A TypeScript entry run by this same Node, with IPC. */
export function forkChild(script: string, args: string[], o: { cwd: string; env?: NodeJS.ProcessEnv; logFile: string; report: (line: string) => void }): Child {
  const child = fork(script, args, {
    cwd: o.cwd,
    env: o.env ?? process.env,
    execArgv: ['--import', PRELOAD],
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  return wrap(child, o.logFile, o.report);
}

/** Keep-awake (plan §1.4): `caffeinate -dis -w <supervisor pid>`, so it also ends if the supervisor dies. */
export function keepAwake(logFile: string, report: (line: string) => void): Child {
  return wrap(spawn('caffeinate', ['-dis', '-w', String(process.pid)], { stdio: ['ignore', 'pipe', 'pipe'] }), logFile, report);
}
