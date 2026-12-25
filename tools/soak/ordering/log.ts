// The soak's record: one NDJSON line per action and per finding, the latencies, and the counts the summary is made of.
import { createWriteStream, type WriteStream } from 'node:fs';

/** `error`: an invariant broke. `warn`: worth a look, and it may have a reason outside the soak. */
export type Level = 'error' | 'warn';

export type Fields = Readonly<Record<string, string | number | boolean | null | undefined | readonly string[]>>;

interface FindingCount {
  readonly level: Level;
  count: number;
  readonly examples: Record<string, unknown>[];
}

const EXAMPLES = 8;

export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? null;
}

export class SoakLog {
  readonly #file: WriteStream;
  readonly #startedAt: number;
  readonly actions = new Map<string, number>();
  readonly findings = new Map<string, FindingCount>();
  readonly #latencies = new Map<string, number[]>();
  /** Since the last minute line. */
  minuteFindings = 0;

  constructor(path: string, startedAt: number) {
    this.#file = createWriteStream(path, { flags: 'a' });
    // A full disk must not end the run: the counts and the summary go on.
    this.#file.on('error', (error) => {
      console.error(`Can't write the log: ${error.message}`);
    });
    this.#startedAt = startedAt;
  }

  #write(fields: Record<string, unknown>): Record<string, unknown> {
    const now = Date.now();
    const line = { t: new Date(now).toISOString(), min: Math.round((now - this.#startedAt) / 600) / 100, ...fields };
    if (this.#file.writable) this.#file.write(`${JSON.stringify(line)}\n`);
    return line;
  }

  action(world: string, action: string, fields: Fields = {}): void {
    const key = `${world}.${action}`;
    this.actions.set(key, (this.actions.get(key) ?? 0) + 1);
    this.#write({ world, action, ...fields });
  }

  finding(world: string, finding: string, level: Level, fields: Fields = {}): void {
    const key = `${world}.${finding}`;
    const line = this.#write({ world, finding, level, ...fields });
    const known = this.findings.get(key);
    if (known === undefined) this.findings.set(key, { level, count: 1, examples: [line] });
    else {
      known.count += 1;
      if (known.examples.length < EXAMPLES) known.examples.push(line);
    }
    this.minuteFindings += 1;
  }

  /** One minute's line, or any other record that is neither an action nor a finding. */
  record(fields: Record<string, unknown>): void {
    this.#write(fields);
  }

  latency(name: string, ms: number): void {
    const list = this.#latencies.get(name);
    if (list === undefined) this.#latencies.set(name, [ms]);
    else list.push(ms);
  }

  latencySummary(): Record<string, { n: number; p50: number | null; p95: number | null; max: number | null }> {
    return Object.fromEntries(
      [...this.#latencies].sort(([a], [b]) => a.localeCompare(b)).map(([name, values]) => [
        name,
        { n: values.length, p50: quantile(values, 0.5), p95: quantile(values, 0.95), max: quantile(values, 1) },
      ]),
    );
  }

  count(level: Level): number {
    let total = 0;
    for (const finding of this.findings.values()) if (finding.level === level) total += finding.count;
    return total;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.#file.destroyed) resolve();
      else this.#file.end(resolve);
    });
  }
}
