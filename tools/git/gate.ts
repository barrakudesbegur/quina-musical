// Every check a release needs, at once where they can run together, then a summary (the user, 4 Dec 2026: "i think it
// is too much time what we have to wait every time we want to push a change"):
//
//   npm run gate                    everything: the root tests, the Mac app's, the pipeline's (pytest) and the e2e
//   npm run gate -- --no-e2e        all but the e2e (it needs the prepared pool: data/out, data/cache, data/media)
//   npm run gate -- --only mac,lint just those steps (and the steps they wait for); --skip pytest leaves them out
//
// Each step is the command it is on its own (`npm test -w @quina/show`, …), its output in a log file of its own,
// with a line when it starts and when it ends; at the end, each step's result line and time, and the logs of those
// that failed. Exits 1 if any failed (or ran out of STEP_TIMEOUT_MS, which ends its whole process group).
//
// The cloud's and the Mac app's tests run first, on their own (`timed`): on 26 Dec 2026, on a Mac busy with other builds,
// two releases stopped on their time limits while GitHub passed them. About 3 minutes more, against a gate run again.
//
// What can't run together (each `after` below says why): the e2e builds apps/show/dist (vite empties it first), and the
// cloud's `npm test` copies it into apps/cloud/dist first (`scripts/assets.ts --quick`). So the gate runs that copy
// as a step of its own (cloud-assets), then the cloud's tests on it (`npm run test:checks`, the rest of its `npm test`)
// and the e2e side by side. Everything else was run side by side many times (4 Dec): no shared port, file or folder;
// the Mac app's tests take their fixed relay ports (57xx, 599x) that nothing else here binds.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Step {
  name: string;
  /** What it runs, as a person would type it (for the summary and the log's first line). */
  title: string;
  command: string;
  args: string[];
  /** Relative to the repo. */
  cwd?: string;
  env?: Record<string, string>;
  /** Steps that must have ended (passed or not) before this one starts. */
  after?: string[];
  /** Its tests wait on real clocks (a poll's seconds, a killed show coming back): it runs before the steps that load the
   * computer, or they time out with nothing wrong. */
  timed?: boolean;
  /** A file or folder the step needs (relative to the repo): without it, the step fails at once, saying so. */
  needs?: { path: string; why: string }[];
}

export const STEPS: Step[] = [
  { name: 'show', title: 'npm test -w @quina/show', command: 'npm', args: ['test', '-w', '@quina/show'] },
  // The cloud's `npm test`, in two: its dist/ from apps/show/dist, then the checks on it.
  { name: 'cloud-assets', title: 'npm run assets -w @quina/cloud -- --quick', command: 'npm', args: ['run', 'assets', '-w', '@quina/cloud', '--', '--quick'], timed: true },
  { name: 'cloud', title: 'npm run test:checks -w @quina/cloud', command: 'npm', args: ['run', 'test:checks', '-w', '@quina/cloud'], after: ['cloud-assets'], timed: true },
  { name: 'tools', title: 'npm run test:tools', command: 'npm', args: ['run', 'test:tools'] },
  { name: 'ordering', title: 'npm run test:ordering', command: 'npm', args: ['run', 'test:ordering'] },
  { name: 'lint', title: 'npm run lint', command: 'npm', args: ['run', 'lint'] },
  { name: 'mac', title: 'npm test -w @quina/mac', command: 'npm', args: ['test', '-w', '@quina/mac'], timed: true },
  {
    name: 'pytest',
    title: 'tools/prep/.venv/bin/python -m pytest -q tools/prep/tests',
    command: 'tools/prep/.venv/bin/python',
    args: ['-m', 'pytest', '-q', 'tools/prep/tests'],
    env: { PYTHONDONTWRITEBYTECODE: '1' },
    needs: [{ path: 'tools/prep/.venv/bin/python', why: 'the pipeline\'s venv (tools/prep/README.md)' }],
  },
  {
    name: 'e2e',
    title: 'cd tools/e2e && npx playwright test --reporter=line',
    command: 'npx',
    args: ['playwright', 'test', '--reporter=line'],
    cwd: 'tools/e2e',
    // Its build (global-setup.ts) empties apps/show/dist, which cloud-assets copies from.
    after: ['cloud-assets'],
    needs: [
      { path: 'data/out', why: 'the prepared pool (npm run prep in apps/show)' },
      { path: 'data/cache', why: 'the prepared pool\'s audio' },
    ],
  },
];

/** Beyond this, a step is stopped (its whole process group) and fails: a hang never holds the gate for good. Above the
 * e2e's own worst case (3 tests of at most 6 min each, playwright.config.ts) and every step's normal time. */
export const STEP_TIMEOUT_MS = 20 * 60_000;

export interface Outcome {
  name: string;
  ok: boolean;
  ms: number;
  /** Why it failed without a non-zero exit of its own: a missing file, the timeout. */
  note: string | null;
  log: string;
}

/** The lines of a step's output that say what it ran: node --test's counts summed, vitest's, pytest's, Playwright's,
 * the lint's; else its last line. */
export function resultLine(output: string): string {
  const parts: string[] = [];
  const sum = (label: string) => [...output.matchAll(new RegExp(`^ℹ ${label} (\\d+)$`, 'gm'))].reduce((n, m) => n + Number(m[1]), 0);
  const runs = [...output.matchAll(/^ℹ tests (\d+)$/gm)].length;
  if (runs > 0) {
    const fail = sum('fail');
    parts.push(`node --test ×${runs}: ${sum('pass')} passed${fail ? `, ${fail} failed` : ''}${sum('skipped') ? `, ${sum('skipped')} skipped` : ''}${sum('cancelled') ? `, ${sum('cancelled')} cancelled` : ''}`);
  }
  const vitest = /^\s+Tests\s+(.+?)\s*$/m.exec(output);
  if (vitest) parts.push(`vitest: ${vitest[1]}`);
  const pytest = /^=*\s*(\d+ (?:passed|failed)[^\n]*? in [\d.]+s)(?: \([\d:]+\))?\s*=*$/m.exec(output);
  if (pytest) parts.push(`pytest: ${pytest[1]}`);
  const playwright = [...output.matchAll(/^\s+(\d+ (?:passed|failed|skipped|flaky)(?: \([\d.]+m?s?\))?)$/gm)].map((m) => m[1]);
  if (playwright.length) parts.push(`playwright: ${playwright.join(', ')}`);
  const lint = /^lint: .*$/m.exec(output);
  if (lint) parts.push(lint[0]);
  // Anything else: its last line.
  if (!parts.length) parts.push(output.trimEnd().split('\n').at(-1)?.trim().slice(0, 120) ?? '');
  return parts.join('; ');
}

/** The part of a failed step's log worth reading first: node --test's list of failing tests, else its last lines. */
export function failureExcerpt(output: string, lines = 40): string {
  const at = output.lastIndexOf('✖ failing tests:');
  const text = at >= 0 ? output.slice(at) : output;
  return text.trimEnd().split('\n').slice(at >= 0 ? 0 : -lines).slice(0, 120).join('\n');
}

export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/** The steps to run: `only` (all if null) with the steps they wait for, less `skip`. */
export function chosen(steps: Step[], only: string[] | null, skip: string[]): Step[] {
  const keep = new Set(only ?? steps.map((s) => s.name));
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of steps) {
      if (!keep.has(s.name)) continue;
      for (const a of s.after ?? []) {
        if (keep.has(a)) continue;
        keep.add(a);
        grew = true;
      }
    }
  }
  return steps.filter((s) => keep.has(s.name) && !skip.includes(s.name));
}

/** Which steps start once `done` have ended and `started` are under way: the timed ones first, then the rest together. */
export function ready(steps: Step[], started: ReadonlySet<string>, done: ReadonlySet<string>): Step[] {
  const names = new Set(steps.map((s) => s.name));
  const timing = steps.some((s) => s.timed && !done.has(s.name));
  return steps.filter((s) => !started.has(s.name) && (s.timed || !timing) && (s.after ?? []).every((a) => done.has(a) || !names.has(a)));
}

function runStep(step: Step, repo: string, logDir: string, timeoutMs: number): Promise<Outcome> {
  const log = path.join(logDir, `${step.name}.log`);
  const t0 = Date.now();
  const missing = (step.needs ?? []).filter((n) => !fs.existsSync(path.join(repo, n.path)));
  if (missing.length) {
    const note = missing.map((n) => `${n.path} is missing: ${n.why}`).join('; ');
    fs.writeFileSync(log, `${note}\n`);
    return Promise.resolve({ name: step.name, ok: false, ms: 0, note, log });
  }
  const fd = fs.openSync(log, 'w');
  fs.writeSync(fd, `$ ${step.title}\n`);
  // Its own process group: a timeout or Ctrl-C ends everything it started (npm's children, the test runners' children).
  const child = spawn(step.command, step.args, {
    cwd: path.join(repo, step.cwd ?? '.'),
    // pytest's retention policy clears its temp tree. Never share that tree across concurrent gates.
    env: { ...process.env, ...step.env, ...(step.name === 'pytest' ? { PYTEST_DEBUG_TEMPROOT: logDir } : {}),
      FORCE_COLOR: '0', NO_COLOR: '1' },
    stdio: ['ignore', fd, fd],
    detached: true,
  });
  fs.closeSync(fd);
  running.add(child.pid ?? -1);
  return new Promise((resolve) => {
    let note: string | null = null;
    const timer = setTimeout(() => {
      note = `stopped after ${duration(timeoutMs)} (STEP_TIMEOUT_MS)`;
      killGroup(child.pid);
    }, timeoutMs);
    const end = (code: number | null, error?: Error) => {
      clearTimeout(timer);
      running.delete(child.pid ?? -1);
      // Whatever it left behind (a test's server, a browser) goes with it.
      killGroup(child.pid);
      resolve({ name: step.name, ok: code === 0 && note === null && !error, ms: Date.now() - t0, note: note ?? (error ? error.message : null), log });
    };
    child.once('error', (error) => end(null, error));
    child.once('exit', (code) => end(code));
  });
}

const running = new Set<number>();

function killGroup(pid: number | undefined): void {
  if (!pid || pid < 0) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // already gone
  }
}

export async function gate(o: { repo: string; steps: Step[]; logDir: string; timeoutMs?: number; say?: (line: string) => void }): Promise<Outcome[]> {
  const say = o.say ?? ((line: string) => console.log(line));
  const t0 = Date.now();
  const started = new Set<string>();
  const done = new Set<string>();
  const outcomes: Outcome[] = [];
  const at = () => `[${duration(Date.now() - t0).padStart(9)}]`;
  await new Promise<void>((resolve) => {
    const next = () => {
      if (done.size === o.steps.length) return resolve();
      for (const step of ready(o.steps, started, done)) {
        started.add(step.name);
        say(`${at()} ▶ ${step.name}: ${step.title}`);
        void runStep(step, o.repo, o.logDir, o.timeoutMs ?? STEP_TIMEOUT_MS).then((outcome) => {
          outcomes.push(outcome);
          done.add(step.name);
          say(`${at()} ${outcome.ok ? '✔' : '✖'} ${step.name} (${duration(outcome.ms)})${outcome.note ? `: ${outcome.note}` : ''}`);
          next();
        });
      }
    };
    next();
  });
  return o.steps.map((s) => outcomes.find((x) => x.name === s.name)!);
}

function summary(outcomes: Outcome[], wallMs: number): string {
  const width = Math.max(...outcomes.map((x) => x.name.length));
  const rows = outcomes.map((x) => {
    const output = fs.existsSync(x.log) ? fs.readFileSync(x.log, 'utf8') : '';
    return `${x.ok ? '✔' : '✖'} ${x.name.padEnd(width)}  ${duration(x.ms).padStart(10)}  ${x.note ?? resultLine(output)}`;
  });
  const failed = outcomes.filter((x) => !x.ok);
  return [
    '',
    ...rows,
    '',
    failed.length ? `✖ ${failed.length} of ${outcomes.length} failed (${failed.map((x) => x.name).join(', ')}) in ${duration(wallMs)}` : `✔ all ${outcomes.length} passed in ${duration(wallMs)}`,
  ].join('\n');
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const list = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? (argv[i + 1] ?? '').split(',').filter(Boolean) : null;
  };
  const unknown = argv.filter((a, i) => a.startsWith('--') && !['--no-e2e', '--only', '--skip'].includes(a) && !['--only', '--skip'].includes(argv[i - 1] ?? ''));
  const only = list('--only');
  const skip = [...(list('--skip') ?? []), ...(argv.includes('--no-e2e') ? ['e2e'] : [])];
  const names = STEPS.map((s) => s.name);
  const bad = [...(only ?? []), ...skip].filter((n) => !names.includes(n));
  if (unknown.length || bad.length) {
    console.error(`npm run gate [-- --no-e2e] [--only ${names.join(',')}] [--skip …]${bad.length ? `\nno step ${bad.join(', ')}` : ''}`);
    process.exit(2);
  }
  const steps = chosen(STEPS, only, skip);
  const repo = path.resolve(import.meta.dirname, '../..');
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-gate-'));
  console.log(`gate: ${steps.map((s) => s.name).join(', ')}; logs in ${logDir}`);
  const stop = () => {
    for (const pid of running) killGroup(pid);
    process.exit(130);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const t0 = Date.now();
  const outcomes = await gate({ repo, steps, logDir });
  for (const x of outcomes.filter((o) => !o.ok)) {
    const output = fs.existsSync(x.log) ? fs.readFileSync(x.log, 'utf8') : '';
    console.log(`\n──── ${x.name} failed (${x.log}) ────\n${failureExcerpt(output)}`);
  }
  console.log(summary(outcomes, Date.now() - t0));
  process.exit(outcomes.every((x) => x.ok) ? 0 : 1);
}

if (import.meta.main) await main();
