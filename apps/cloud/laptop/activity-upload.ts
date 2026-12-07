// The laptop's activity log, up to the cloud (tools/activity/README.md): every `<home>/activity/*.ndjson` file the show's
// process, the relay, the Mac app's supervisor and this link write (apps/show/night/activity-log.ts), tailed as they
// grow, each row checked with checkActivityRow (a bad line is skipped and logged once a file), sent as `link.activity`
// in batches and acked by the cloud per session (`cloud.activityAck`).
//
// Journal first, always: the link asks for a batch only when no journal upload waits (CloudLink.pumpActivity), at most
// one batch in flight and one every LINK.activityEveryMs. What the cloud acked is kept in
// `<dataDir>/activity-acks.json` (the highest seq per session, which is per file: a file is one writer's session), so a
// restarted link doesn't send everything again; sending again is harmless anyway (the cloud stores a row once).
// An older cloud refuses the unknown message (cloud.refused, seq null): that is logged once, and nothing more is sent on
// that connection. Nothing here throws into the link: a file that can't be read is tried again at the next scan.
import fs from 'node:fs';
import path from 'node:path';
import { ACTIVITY_BATCH_MAX, checkActivityRow, type ActivityRow } from '@quina/protocol';
import { LINK } from '../src/config.ts';
import type { CloudActivityAck } from '../src/link-protocol.ts';

/** The acks file in the link's folder. */
export const ACTIVITY_ACKS_FILE = 'activity-acks.json';

export interface ActivityUploadOptions {
  /** The folder of rows: `<home>/activity`. */
  dir: string;
  /** Where the acks are kept: `<dataDir>/activity-acks.json`. */
  acksFile: string;
  log: (line: string) => void;
  everyMs?: number;
  laterMs?: number;
  ackTimeoutMs?: number;
  batchMax?: number;
  batchBytes?: number;
}

interface Pending {
  key: string;
  seq: number;
  json: string;
  bytes: number;
}

interface FileState {
  /** Bytes read up to the end of the last whole line. */
  offset: number;
  /** A bad line in it was logged already. */
  badLogged: boolean;
}

const sessionKey = (row: Pick<ActivityRow, 'src' | 'sessionId'>): string => `${row.src}/${row.sessionId}`;

export class ActivityUpload {
  private readonly options: Required<ActivityUploadOptions>;
  private readonly files = new Map<string, FileState>();
  /** Per session (`<src>/<sessionId>`), the highest seq the cloud has. */
  private readonly acked = new Map<string, number>();
  /** Per session, the highest seq read (so a row is queued once). */
  private readonly queued = new Map<string, number>();
  private pending: Pending[] = [];
  private inFlight: { rows: Pending[]; sentAtMs: number } | null = null;
  private nextAtMs = 0;
  /** The cloud refused link.activity on this connection (an older cloud): nothing more until the next one. */
  private refusedHere = false;
  private refusalLogged = false;
  private readErrorLogged = false;
  private acksErrorLogged = false;

  constructor(options: ActivityUploadOptions) {
    this.options = {
      everyMs: LINK.activityEveryMs,
      laterMs: LINK.activityLaterMs,
      ackTimeoutMs: LINK.ackTimeoutMs,
      batchMax: ACTIVITY_BATCH_MAX,
      batchBytes: LINK.activityBatchBytes,
      ...options,
    };
    this.loadAcks();
  }

  /** Rows read and not yet acked. */
  pendingCount(): number {
    return this.pending.length;
  }

  /** The cloud's socket closed: an upload in flight is sent again on the next one; a refusal was this connection's. */
  disconnected(): void {
    this.inFlight = null;
    this.refusedHere = false;
  }

  /**
   * The next batch's rows (as JSON values), or null: not now (one in flight, too soon, refused on this connection), or
   * nothing new. `journalBusy`: a journal upload waits, which always goes first.
   */
  next(nowMs: number, journalBusy: boolean): unknown[] | null {
    if (this.refusedHere || journalBusy) return null;
    if (this.inFlight) {
      if (nowMs - this.inFlight.sentAtMs < this.options.ackTimeoutMs) return null;
      // No answer: the same rows again.
      this.inFlight.sentAtMs = nowMs;
      return this.inFlight.rows.map((p) => JSON.parse(p.json) as unknown);
    }
    if (nowMs < this.nextAtMs) return null;
    this.scan();
    if (this.pending.length === 0) {
      this.nextAtMs = nowMs + this.options.everyMs;
      return null;
    }
    const rows: Pending[] = [];
    let bytes = 0;
    for (const p of this.pending) {
      if (rows.length >= this.options.batchMax || (rows.length > 0 && bytes + p.bytes > this.options.batchBytes)) break;
      rows.push(p);
      bytes += p.bytes;
    }
    this.inFlight = { rows, sentAtMs: nowMs };
    return rows.map((p) => JSON.parse(p.json) as unknown);
  }

  /** The cloud's answer to the batch in flight. */
  ack(message: Pick<CloudActivityAck, 'acked' | 'later'>, nowMs: number): void {
    const batch = this.inFlight;
    this.inFlight = null;
    if (message.later) {
      this.nextAtMs = nowMs + this.options.laterMs;
      return;
    }
    this.nextAtMs = nowMs + this.options.everyMs;
    const highest = new Map<string, number>();
    for (const a of Array.isArray(message.acked) ? message.acked : []) {
      if (a && typeof a.src === 'string' && typeof a.sessionId === 'string' && Number.isSafeInteger(a.seq)) highest.set(sessionKey(a), Math.max(highest.get(sessionKey(a)) ?? 0, a.seq));
    }
    // The cloud took the whole batch (a row it skipped as bad would be skipped again): it's done, acked or not.
    for (const p of batch?.rows ?? []) highest.set(p.key, Math.max(highest.get(p.key) ?? 0, p.seq));
    let changed = false;
    for (const [key, seq] of highest) {
      if (seq > (this.acked.get(key) ?? 0)) {
        this.acked.set(key, seq);
        changed = true;
      }
    }
    this.pending = this.pending.filter((p) => p.seq > (this.acked.get(p.key) ?? 0));
    if (changed) this.saveAcks();
  }

  /**
   * A cloud.refused: when it is about link.activity (an older cloud doesn't know it, or a batch it wouldn't take), nothing
   * more goes up on this connection; said once. True when it was about link.activity (the link logs nothing more).
   */
  refused(detail: string): boolean {
    if (!detail.includes('link.activity')) return false;
    this.refusedHere = true;
    this.inFlight = null;
    if (!this.refusalLogged) {
      this.refusalLogged = true;
      this.options.log(`activity: the cloud refused the activity log (${detail}): not sent on this connection; the rows stay on this laptop (said once)`);
    }
    return true;
  }

  /** Read what the folder's files gained since the last scan. */
  scan(): void {
    let names: string[];
    try {
      names = fs.readdirSync(this.options.dir).filter((name) => name.endsWith('.ndjson')).sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.readError(this.options.dir, error);
      return;
    }
    for (const name of names) this.readFile(name);
  }

  private readFile(name: string): void {
    const file = path.join(this.options.dir, name);
    let state = this.files.get(name);
    if (!state) {
      state = { offset: 0, badLogged: false };
      this.files.set(name, state);
    }
    let fd: number | null = null;
    try {
      const size = fs.statSync(file).size;
      if (size < state.offset) state.offset = 0; // replaced: read it again (acked rows are skipped)
      if (size === state.offset) return;
      fd = fs.openSync(file, 'r');
      const buffer = Buffer.alloc(size - state.offset);
      const read = fs.readSync(fd, buffer, 0, buffer.length, state.offset);
      const end = buffer.subarray(0, read).lastIndexOf(0x0a);
      if (end < 0) return; // only a partial line so far: read again once it's whole
      const text = buffer.subarray(0, end).toString('utf8');
      state.offset += end + 1;
      for (const line of text.split('\n')) this.readLine(line, name, state);
    } catch (error) {
      this.readError(file, error);
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }

  private readLine(line: string, name: string, state: FileState): void {
    if (!line.trim()) return;
    let value: unknown;
    let error: string | null = null;
    try {
      value = JSON.parse(line);
    } catch {
      error = 'not JSON';
    }
    const check = error === null ? checkActivityRow(value) : null;
    if (!check || !check.ok) {
      if (!state.badLogged) {
        state.badLogged = true;
        this.options.log(`activity: skipped a line of ${name} (${check && !check.ok ? check.error : error}); later bad lines in it are skipped silently`);
      }
      return;
    }
    const row = check.row;
    const key = sessionKey(row);
    if (row.seq <= Math.max(this.acked.get(key) ?? 0, this.queued.get(key) ?? 0)) return;
    this.queued.set(key, row.seq);
    const json = JSON.stringify(row);
    this.pending.push({ key, seq: row.seq, json, bytes: Buffer.byteLength(json) });
  }

  private readError(file: string, error: unknown): void {
    if (this.readErrorLogged) return;
    this.readErrorLogged = true;
    this.options.log(`activity: can't read ${file} (${error instanceof Error ? error.message : String(error)}); tried again at each scan (said once)`);
  }

  private loadAcks(): void {
    let text: string;
    try {
      text = fs.readFileSync(this.options.acksFile, 'utf8');
    } catch {
      return; // none yet
    }
    try {
      const parsed = JSON.parse(text) as { sessions?: Record<string, unknown> };
      for (const [key, seq] of Object.entries(parsed.sessions ?? {})) if (Number.isSafeInteger(seq) && (seq as number) > 0) this.acked.set(key, seq as number);
    } catch {
      this.options.log(`activity: ${this.options.acksFile} doesn't read: every row is sent again (the cloud keeps each once)`);
    }
  }

  private saveAcks(): void {
    const file = this.options.acksFile;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const body = { v: 1, sessions: Object.fromEntries([...this.acked].sort(([a], [b]) => (a < b ? -1 : 1))) };
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(body, null, 1)}\n`);
      fs.renameSync(`${file}.tmp`, file);
      this.acksErrorLogged = false;
    } catch (error) {
      if (this.acksErrorLogged) return;
      this.acksErrorLogged = true;
      this.options.log(`activity: can't write ${file} (${error instanceof Error ? error.message : String(error)}): a restart sends the rows again`);
    }
  }
}
