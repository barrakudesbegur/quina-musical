// The run's own record: what the robot did, what the watcher measured, and every finding (deduplicated on the screen,
// complete in the files). Appended line by line, so a crash keeps everything up to it.
import fs from 'node:fs';
import path from 'node:path';

export type Severity = 'bug' | 'warn' | 'info';

export class SoakLog {
  readonly dir: string;
  private readonly counts = new Map<string, number>();
  private readonly startedAtMs = Date.now();

  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  }

  /** Hours:minutes since the run began, for the lines a person reads. */
  at(): string {
    const min = Math.floor((Date.now() - this.startedAtMs) / 60_000);
    return `${String(Math.floor(min / 60))}h${String(min % 60).padStart(2, '0')}`;
  }

  write(file: string, row: Record<string, unknown>): void {
    fs.appendFileSync(path.join(this.dir, `${file}.ndjson`), `${JSON.stringify({ atMs: Date.now(), ...row })}\n`);
  }

  action(what: string, more: Record<string, unknown> = {}): void {
    this.write('actions', { what, ...more });
  }

  say(line: string): void {
    console.log(`[${this.at()}] ${line}`);
    this.write('actions', { what: 'say', line });
  }

  /** `key` groups the same finding: printed the 1st, 2nd, 5th, 10th, 50th… time, always written. */
  finding(severity: Severity, key: string, detail: Record<string, unknown> = {}): void {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    this.write('findings', { severity, key, n, ...detail });
    if (n <= 2 || [5, 10, 50, 100, 500, 1000].includes(n)) console.log(`[${this.at()}] ${severity.toUpperCase()} ${key}${n > 1 ? ` (${String(n)} times)` : ''} ${JSON.stringify(detail).slice(0, 400)}`);
  }

  summary(): Record<string, number> {
    return Object.fromEntries([...this.counts].sort((a, b) => b[1] - a[1]));
  }
}
