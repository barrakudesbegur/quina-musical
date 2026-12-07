// The GameRoom's write circuit breaker. On 30 Nov the usage counter's midnight loop wrote 514,324 rows in 15 minutes, past
// the Free plan's 100,000 a day, and the GameRoom then refused every request until the next reset (on Workers Paid the
// same loop costs money instead). Pure: it counts the rows the GameRoom's SQL writes, in memory only (never saved, so it
// can't feed itself the way the usage counter did), and says which writes may run.
//
// Every write is of one kind, from the table its statement writes (statementOf):
// - `journal`: the show's entries. Always written, and not counted towards a trip: each is a new entry the show wrote
//   (ingest drops what the cloud has), so they can't loop inside the cloud, and a takeover laptop's whole-night backlog
//   (about 1,000 entries for 12 rounds of 45 songs) arrives in seconds.
// - `snapshot`: the room's one snapshot row. Always written with the journal's entries, a Game switch or a plan; a save
//   that only carries feed changes (a live event, the link coming and going, a notice) is spaced out while tripped, at
//   most one every `snapshotEveryMs`, the latest kept in memory meanwhile (the broadcasts to phones carry on).
// - `optional`: what the room can do without: today's usage row, and the projector pages' rows (the latest drum
//   snapshot and screens, for a page that arrives after a hibernation). Skipped while tripped.
// - `activity`: the activity log's rows (tools/activity/README.md: the laptop's uploads and the cloud's own rows). Never
//   needed for the night: skipped while tripped, and held to its own budget (`activityRowsPerMin`) so a laptop's backlog
//   can't crowd the rest; not counted towards a trip either (a skipped batch comes again, and must not keep it tripped).
//   The GameRoom also skips them once the day's usage reaches its warning share (domain/usage.ts WARN_SHARE).
// - `essential`: everything else (the plan and its history, media, the schema, an alarm), always written.
import { SlidingCount } from './sliding-count.ts';

/**
 * Measured in workerd (test/worker/write-budget.test.ts, 30 Nov): a whole night of 12 rounds × 45 songs writes about
 * 4,500 rows over four hours, at most 26 in any minute (a landing's entry and snapshot, two drum snapshots and the live
 * events' snapshots per Spin, the usage row once a minute, an alarm every 50 s). Tripping at 1,000 rows a minute (all
 * but the journal's) is nearly 40 times the night's busiest minute, so a normal night never comes near it, while a loop
 * trips it within its first minute: at that rate the Free plan's 100,000 rows would last 100 minutes (on Workers Paid,
 * 1.4 million rows a day). Tripped, the loop's optional writes are skipped and the snapshot written at most every 5 s.
 * It clears once the last minute's count, writes skipped or put off included, falls under a quarter of the threshold,
 * at least a minute after the trip: a loop still going keeps it tripped.
 */
export const WRITE_GUARD = Object.freeze({
  windowMs: 60_000,
  tripRows: 1_000,
  clearRows: 250,
  quietMs: 60_000,
  snapshotEveryMs: 5_000,
  logEveryMs: 60_000,
  topStatements: 5,
  /**
   * The activity log's rows the GameRoom writes in any minute, at most (mayWriteActivity): the link sends a batch of up
   * to 200 at most every 15 s (LINK.activityEveryMs), 800 a minute while it catches up with a backlog; a night's normal
   * flow is some 40 a minute.
   */
  activityRowsPerMin: 1_000,
});

export type WriteGuardLimits = typeof WRITE_GUARD;

export type WriteKind = 'journal' | 'snapshot' | 'optional' | 'activity' | 'essential';

/** A SQL statement as the breaker sees it: its verb and table ("INSERT journal"), and the kind of write (null: a read). */
export interface Statement {
  key: string;
  kind: WriteKind | null;
}

const TABLE_KINDS: Readonly<Record<string, WriteKind>> = { journal: 'journal', snapshot: 'snapshot', usage: 'optional', projector: 'optional', activity: 'activity' };

const WRITE_RE = /^\s*(INSERT\s+(?:OR\s+\w+\s+)?INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:TABLE|INDEX)(?:\s+IF\s+NOT\s+EXISTS)?|ALTER\s+TABLE|DROP\s+(?:TABLE|INDEX)(?:\s+IF\s+EXISTS)?)\s+["`]?(\w+)/i;

/** The breaker's view of a SQL statement. */
export function statementOf(sql: string): Statement {
  const match = WRITE_RE.exec(sql);
  if (!match) return { key: (/^\s*(\w+)/.exec(sql)?.[1] ?? 'SQL').toUpperCase(), kind: null };
  const verb = (match[1] ?? '').split(/\s+/)[0]?.toUpperCase() ?? '';
  const table = (match[2] ?? '').toLowerCase();
  const schema = verb === 'CREATE' || verb === 'ALTER' || verb === 'DROP';
  return { key: `${verb} ${table}`, kind: schema ? 'essential' : (TABLE_KINDS[table] ?? 'essential') };
}

export interface WriteGuardState {
  tripped: boolean;
  /** When it last tripped (the GameRoom's clock), or null since it woke. */
  trippedAtMs: number | null;
  /** Trips since the GameRoom woke. */
  trips: number;
  /** The last minute: rows written, and what counts towards a trip (all but the journal's, plus writes skipped or put off). */
  lastMinute: { rowsWritten: number; counted: number };
  /** Since the GameRoom woke: rows written, optional writes skipped and snapshot saves put off. */
  sinceWake: { sinceMs: number; rowsWritten: number; skipped: number; deferred: number };
  /** The activity log's rows: written in the last minute, and rows not written since the GameRoom woke (tripped, or over budget). */
  activity: { lastMinute: number; skippedSinceWake: number };
  /** The statements that wrote (or tried to) most in the last minute, most first. */
  top: { statement: string; rows: number; skipped: number }[];
  limits: { tripRows: number; clearRows: number; windowMs: number; quietMs: number; snapshotEveryMs: number };
}

interface PerStatement {
  rows: SlidingCount;
  skipped: SlidingCount;
}


export interface WriteGuardLog {
  /** The trip, and a reminder at most every `logEveryMs` while tripped (the GameRoom: console.error). */
  error: (line: string) => void;
  /** It cleared (console.log). */
  info: (line: string) => void;
  /** It tripped: the last minute's count and top statements, for the activity log's `breaker.tripped` row. */
  tripped?: (trip: { counted: number; top: WriteGuardState['top'] }) => void;
}

const SILENT: WriteGuardLog = { error: () => {}, info: () => {} };

export class WriteGuard {
  private readonly limits: WriteGuardLimits;
  private readonly log: WriteGuardLog;
  private readonly sinceMs: number;
  private readonly written: SlidingCount;
  private readonly counted: SlidingCount;
  private readonly activity: SlidingCount;
  private activitySkipped = 0;
  private readonly statements = new Map<string, PerStatement>();
  private trippedAtMs: number | null = null;
  private lastTripAtMs: number | null = null;
  private trips = 0;
  private loggedAtMs = Number.NEGATIVE_INFINITY;
  private snapshotSavedAtMs = Number.NEGATIVE_INFINITY;
  private rowsWritten = 0;
  private skipped = 0;
  private deferred = 0;

  constructor(nowMs: number, log: WriteGuardLog = SILENT, limits: WriteGuardLimits = WRITE_GUARD) {
    this.limits = limits;
    this.log = log;
    this.sinceMs = nowMs;
    this.written = new SlidingCount(limits.windowMs);
    this.counted = new SlidingCount(limits.windowMs);
    this.activity = new SlidingCount(limits.windowMs);
  }

  isTripped(nowMs: number): boolean {
    this.update(nowMs);
    return this.trippedAtMs !== null;
  }

  /** May an optional write run now? Not while tripped: it's counted as if written, so a loop of them keeps it tripped. */
  mayWriteOptional(statement: Statement, nowMs: number): boolean {
    if (!this.isTripped(nowMs)) return true;
    this.skipped += 1;
    this.attempted(statement, nowMs);
    return false;
  }

  /**
   * May `rows` of the activity log be written now? Not while tripped, nor past `activityRowsPerMin` in the last minute.
   * Those not written are counted apart, never towards a trip: the link sends them again later.
   */
  mayWriteActivity(rows: number, nowMs: number): boolean {
    if (rows <= 0) return true;
    if (!this.isTripped(nowMs) && this.activity.sum(nowMs) + rows <= this.limits.activityRowsPerMin) return true;
    this.activitySkipped += rows;
    this.perStatement('INSERT activity').skipped.add(nowMs, rows);
    return false;
  }

  /**
   * May a snapshot save that only carries feed changes run now? While tripped, one every `snapshotEveryMs`; one put off
   * is counted as if written. The journal's, a Game switch's and a plan's saves don't ask.
   */
  maySaveFeedSnapshot(nowMs: number): boolean {
    if (!this.isTripped(nowMs) || nowMs - this.snapshotSavedAtMs >= this.limits.snapshotEveryMs) return true;
    this.deferred += 1;
    this.attempted({ key: 'INSERT snapshot', kind: 'snapshot' }, nowMs);
    return false;
  }

  /** A statement ran and wrote `rows`. */
  wrote(statement: Statement, rows: number, nowMs: number): void {
    if (rows <= 0) return;
    this.rowsWritten += rows;
    this.written.add(nowMs, rows);
    if (statement.kind === 'snapshot') this.snapshotSavedAtMs = nowMs;
    this.perStatement(statement.key).rows.add(nowMs, rows);
    if (statement.kind === 'activity') this.activity.add(nowMs, rows);
    else if (statement.kind !== 'journal') this.counted.add(nowMs, rows);
    this.update(nowMs);
  }

  state(nowMs: number): WriteGuardState {
    this.update(nowMs);
    const { tripRows, clearRows, windowMs, quietMs, snapshotEveryMs } = this.limits;
    return {
      tripped: this.trippedAtMs !== null,
      trippedAtMs: this.trippedAtMs ?? this.lastTripAtMs,
      trips: this.trips,
      lastMinute: { rowsWritten: this.written.sum(nowMs), counted: this.counted.sum(nowMs) },
      sinceWake: { sinceMs: this.sinceMs, rowsWritten: this.rowsWritten, skipped: this.skipped, deferred: this.deferred },
      activity: { lastMinute: this.activity.sum(nowMs), skippedSinceWake: this.activitySkipped },
      top: this.top(nowMs),
      limits: { tripRows, clearRows, windowMs, quietMs, snapshotEveryMs },
    };
  }

  private attempted(statement: Statement, nowMs: number): void {
    this.perStatement(statement.key).skipped.add(nowMs, 1);
    this.counted.add(nowMs, 1);
    this.update(nowMs);
  }

  private perStatement(key: string): PerStatement {
    let entry = this.statements.get(key);
    if (!entry) {
      entry = { rows: new SlidingCount(this.limits.windowMs), skipped: new SlidingCount(this.limits.windowMs) };
      this.statements.set(key, entry);
    }
    return entry;
  }

  private top(nowMs: number): WriteGuardState['top'] {
    return [...this.statements]
      .map(([statement, c]) => ({ statement, rows: c.rows.sum(nowMs), skipped: c.skipped.sum(nowMs) }))
      .filter((s) => s.rows + s.skipped > 0)
      .sort((a, b) => b.rows + b.skipped - (a.rows + a.skipped) || a.statement.localeCompare(b.statement))
      .slice(0, this.limits.topStatements);
  }

  private update(nowMs: number): void {
    const counted = this.counted.sum(nowMs);
    if (this.trippedAtMs === null) {
      if (counted < this.limits.tripRows) return;
      this.trippedAtMs = nowMs;
      this.lastTripAtMs = nowMs;
      this.trips += 1;
      this.loggedAtMs = nowMs;
      this.log.error(
        `write breaker TRIPPED: ${counted} rows written or tried in the last minute, past ${this.limits.tripRows} (the journal's not counted). ` +
          `Top: ${this.topText(nowMs)}. Until a quiet minute: optional writes (usage, projector) and the activity log skipped, feed snapshots at most one every ` +
          `${this.limits.snapshotEveryMs / 1000} s, the journal, plans and media written as usual.`,
      );
      this.log.tripped?.({ counted, top: this.top(nowMs) });
      return;
    }
    if (nowMs - this.trippedAtMs >= this.limits.quietMs && counted < this.limits.clearRows) {
      const since = Math.round((nowMs - this.trippedAtMs) / 1000);
      this.trippedAtMs = null;
      this.log.info(`write breaker cleared after ${since} s: ${counted} rows in the last minute, under ${this.limits.clearRows}`);
      return;
    }
    if (nowMs - this.loggedAtMs >= this.limits.logEveryMs) {
      this.loggedAtMs = nowMs;
      this.log.error(`write breaker still TRIPPED: ${counted} rows written or tried in the last minute. Top: ${this.topText(nowMs)}.`);
    }
  }

  private topText(nowMs: number): string {
    return this.top(nowMs).map((s) => `${s.statement} ×${s.rows}${s.skipped ? ` (+${s.skipped} skipped or put off)` : ''}`).join(', ') || 'none';
  }
}
