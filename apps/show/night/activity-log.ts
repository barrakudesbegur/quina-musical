// The laptop's activity log writer (tools/activity/README.md): one NDJSON file per process start in
// `<home>/activity/`, named `<src>-<start>-<sessionId>.ndjson`, rows numbered 1, 2, 3… The engine's process, the
// relay and the Mac app's supervisor each make their own; the cloud link uploads every file in the folder.
//
// Writing a row never throws and never waits: the night must never stop for its own log. A failed write is logged
// once (then again only after a write works), and the row is gone; nothing retries, because a missing row only
// costs the analysis a little.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { ACTIVITY_ROW_MAX_BYTES, type ActivityRow, type ActivitySource } from '@quina/protocol';

/** The folder under the app's home. */
export const ACTIVITY_DIR = 'activity';

export interface ActivityLogOptions {
  /** The app's home (`--home`): rows go to `<home>/activity/`. */
  home: string;
  src: ActivitySource;
  /** Where a failed write is told (once). Default: console.error. */
  log?: (line: string) => void;
  /** For tests. */
  now?: () => number;
  mono?: () => number;
  sessionId?: string;
}

/** A row's own fields: everything but the envelope the writer adds. */
export type ActivityFields = { kind: string } & Omit<Partial<ActivityRow>, 'v' | 'src' | 'sessionId' | 'seq' | 'atMs' | 'monoMs'> & Record<string, unknown>;

export class ActivityLog {
  readonly sessionId: string;
  readonly file: string;
  private seq = 0;
  private failing = false;
  private readonly now: () => number;
  private readonly mono: () => number;
  private readonly log: (line: string) => void;
  private readonly options: ActivityLogOptions;

  constructor(options: ActivityLogOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    const start = performance.now();
    this.mono = options.mono ?? (() => performance.now() - start);
    this.log = options.log ?? ((line) => console.error(line));
    this.sessionId = options.sessionId ?? randomBytes(6).toString('base64url');
    const stamp = new Date(this.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const dir = path.join(options.home, ACTIVITY_DIR);
    this.file = path.join(dir, `${options.src}-${stamp}-${this.sessionId}.ndjson`);
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (error) {
      this.fail(error);
    }
  }

  /** Append one row; returns its seq, or null when it wasn't written. Never throws. */
  write(fields: ActivityFields): number | null {
    try {
      const seq = this.seq + 1;
      const row = { v: 1, src: this.options.src, sessionId: this.sessionId, seq, atMs: this.now(), monoMs: Math.round(this.mono() * 10) / 10, ...fields };
      const line = JSON.stringify(row);
      if (Buffer.byteLength(line) > ACTIVITY_ROW_MAX_BYTES) {
        this.log(`activity: a ${fields.kind} row is over ${ACTIVITY_ROW_MAX_BYTES} bytes: not written`);
        return null;
      }
      fs.appendFileSync(this.file, `${line}\n`);
      this.seq = seq;
      if (this.failing) {
        this.failing = false;
        this.log(`activity: writing ${this.file} again`);
      }
      return seq;
    } catch (error) {
      this.fail(error);
      return null;
    }
  }

  private fail(error: unknown): void {
    if (this.failing) return;
    this.failing = true;
    this.log(`activity: can't write ${this.file} (${error instanceof Error ? error.message : String(error)}): rows are lost until it works again`);
  }
}
