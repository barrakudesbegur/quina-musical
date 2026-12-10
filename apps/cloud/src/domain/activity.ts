// The cloud's side of the activity log (tools/activity/README.md): what the GameRoom takes from the laptop's
// `link.activity` uploads, the rows it writes itself (src 'cloud'), the minute's phone gauge, and the pages of
// GET /api/activity. Pure: the GameRoom does the SQL (its `activity` table) and decides when.
//
// The table: (src, session_id, seq) is a row's id, so an upload sent twice is stored once (INSERT OR IGNORE); `row`
// is the row's JSON as it came. No other index: each one would be a row written more per row.
import { ACTIVITY_BATCH_MAX, PHONE_MESSAGES, checkActivityRow, checkPhoneMessage, type ActivityRow, type ActivitySource, type PhoneMessageCheck, type PhoneQrOpened, type PublicState } from '@quina/protocol';

/** The highest seq stored for one writer's session (the link's per-file progress). */
export interface ActivityAcked {
  src: ActivitySource;
  sessionId: string;
  seq: number;
}

/** A `link.activity` upload, checked: the rows to store, as their JSON, and those skipped. */
export interface ActivityBatch {
  rows: { row: ActivityRow; json: string }[];
  /** Rows that failed checkActivityRow: skipped and counted, never a reason to refuse the rest. */
  bad: number;
  /** The first bad row's reason, for the log. */
  firstError: string | null;
  /** Per session, the highest seq in the batch. */
  acked: ActivityAcked[];
}

/** Check an upload's rows (at most ACTIVITY_BATCH_MAX: link-protocol.ts refuses more). Never throws. */
export function readActivityBatch(values: readonly unknown[]): ActivityBatch {
  const rows: ActivityBatch['rows'] = [];
  const highest = new Map<string, ActivityAcked>();
  let bad = 0;
  let firstError: string | null = null;
  for (const value of values.slice(0, ACTIVITY_BATCH_MAX)) {
    const check = checkActivityRow(value);
    if (!check.ok) {
      bad += 1;
      firstError ??= check.error;
      continue;
    }
    const row = check.row;
    rows.push({ row, json: JSON.stringify(row) });
    const key = sessionKey(row.src, row.sessionId);
    const known = highest.get(key);
    if (!known || row.seq > known.seq) highest.set(key, { src: row.src, sessionId: row.sessionId, seq: row.seq });
  }
  return { rows, bad, firstError, acked: [...highest.values()] };
}

const sessionKey = (src: string, sessionId: string): string => `${src}\u0000${sessionId}`;

/** A row's columns, in the order of ACTIVITY_INSERT. */
export function activityColumns(row: ActivityRow, json: string): [string, string, number, number, string, string | null, string] {
  const gameId = typeof row.gameId === 'string' && row.gameId.length > 0 && row.gameId.length <= 100 ? row.gameId : null;
  return [row.src, row.sessionId, row.seq, row.atMs, row.kind, gameId, json];
}

export const ACTIVITY_INSERT = 'INSERT OR IGNORE INTO activity (src, session_id, seq, at_ms, kind, game_id, row) VALUES (?, ?, ?, ?, ?, ?, ?)';

/** A cloud row's own fields: everything but the envelope (ActivityLog's ActivityFields, for the cloud). */
export type CloudActivityFields = { kind: string } & Record<string, unknown>;

/**
 * The cloud's own rows (src 'cloud'): a session per GameRoom wake, its rows 1, 2, 3… A row's seq is taken only once it
 * is written (`wrote`), so a row the breaker skipped leaves no hole.
 */
export class CloudActivityLog {
  readonly sessionId: string;
  private seq = 0;
  private readonly wokeAtMs: number;

  constructor(sessionId: string, wokeAtMs: number) {
    this.sessionId = sessionId;
    this.wokeAtMs = wokeAtMs;
  }

  /** The next row, not yet taken. `monoMs` is the time since the wake (a Worker's clock doesn't step). */
  next(fields: CloudActivityFields, nowMs: number, gameId: string | null): ActivityRow {
    return { ...fields, v: 1, src: 'cloud', sessionId: this.sessionId, seq: this.seq + 1, atMs: nowMs, monoMs: Math.max(0, nowMs - this.wokeAtMs), gameId };
  }

  wrote(row: ActivityRow): void {
    if (row.seq === this.seq + 1) this.seq = row.seq;
  }
}

/** A session id for a GameRoom's wake: 12 of [A-Za-z0-9_-]. */
export function newActivitySessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Who did an Admin action, as a role: never the email (access.ts identityLabel's `person:<email>`). */
export type ActivityActor = 'organizer' | 'laptop' | 'dev' | 'console' | 'link';

export function actorOf(identity: string): ActivityActor {
  if (identity.startsWith('person:')) return 'organizer';
  if (identity.startsWith('service:')) return 'laptop';
  return 'dev';
}

/** A console's label: its clientId's part before the first dash ('Tauleta-3f2a' → 'Tauleta'), as the engine names a client. */
export function consoleLabel(clientId: string | null): string | null {
  if (!clientId) return null;
  const label = clientId.split('-')[0] ?? '';
  return label.slice(0, 40) || null;
}

/** The phones' gauge, written once a minute (`phones.sampled`): counts only, never a phone's cards or anything about it. */
export const PHONE_GAUGE_EVERY_MS = 60_000;

/**
 * The gauge's rows are one session, `gauge`, numbered by the minute (epoch ms / 60,000): a GameRoom that wakes in a minute
 * already sampled can't write it twice (INSERT OR IGNORE), with nothing kept between wakes. Its seq has gaps (the minutes
 * with nothing connected); every other session's seq has none.
 */
export const PHONE_GAUGE_SESSION = 'gauge';

/**
 * The minute's phone counts: connects and disconnects since the last sample (memory only, so since the wake when the
 * GameRoom slept meanwhile: `countedFromMs` says from when), and on `sample` the phones connected now.
 */
export class PhoneGauge {
  private connects = 0;
  private disconnects = 0;
  private countedFromMs: number;
  /** The last minute a sample was tried in. */
  private minute: number | null = null;

  constructor(nowMs: number) {
    this.countedFromMs = nowMs;
  }

  connected(): void {
    this.connects += 1;
  }

  disconnected(): void {
    this.disconnects += 1;
  }

  /** A new minute since the last try: the caller samples now if anything is connected (and tries once a minute at most). */
  newMinute(nowMs: number): boolean {
    const minute = Math.floor(nowMs / PHONE_GAUGE_EVERY_MS);
    if (minute === this.minute) return false;
    this.minute = minute;
    return true;
  }

  /** The row's fields, from each connected phone's cards; the counts start again once `taken` says it was written. */
  sample(nowMs: number, phoneCards: readonly (readonly number[])[], others: { consoles: number; projectors: number; linkOnline: boolean }): CloudActivityFields {
    const distinct = new Set<number>();
    let followed = 0;
    for (const cards of phoneCards) {
      followed += cards.length;
      for (const card of cards) distinct.add(card);
    }
    return {
      kind: 'phones.sampled',
      phones: phoneCards.length,
      // Phones following at least one card (an empty ?cards= follows the Game only).
      phonesWithCards: phoneCards.filter((cards) => cards.length > 0).length,
      cardsFollowed: followed,
      distinctCards: distinct.size,
      connects: this.connects,
      disconnects: this.disconnects,
      countedFromMs: this.countedFromMs,
      windowMs: nowMs - this.countedFromMs,
      consoles: others.consoles,
      projectors: others.projectors,
      linkOnline: others.linkOnline,
    };
  }

  /** The sample's row: the `gauge` session, its seq the minute. */
  row(fields: CloudActivityFields, nowMs: number, wokeAtMs: number, gameId: string | null): ActivityRow {
    return { ...fields, v: 1, src: 'cloud', sessionId: PHONE_GAUGE_SESSION, seq: Math.floor(nowMs / PHONE_GAUGE_EVERY_MS), atMs: nowMs, monoMs: Math.max(0, nowMs - wokeAtMs), gameId };
  }

  taken(nowMs: number): void {
    this.connects = 0;
    this.disconnects = 0;
    this.countedFromMs = nowMs;
  }
}

/**
 * A phone's message on the feed (@quina/protocol phone.ts), read: JSON text of at most PHONE_MESSAGES.maxBytes, then
 * checked field by field. Anything else is not ok (the GameRoom only counts it). Never throws.
 */
export function readPhoneMessage(message: string | ArrayBuffer): PhoneMessageCheck {
  if (typeof message !== 'string') return { ok: false, error: 'not text' };
  if (message.length > PHONE_MESSAGES.maxBytes) return { ok: false, error: `longer than ${PHONE_MESSAGES.maxBytes} characters` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch {
    return { ok: false, error: 'not JSON' };
  }
  return checkPhoneMessage(parsed);
}

/**
 * A `phone.qrOpened` row's fields (U303): the phone's checked fields, when it opened the QR on the cloud's clock
 * (`openedAtMs`: now less the time the phone held it), and where the show was (the public scene, the round in play).
 * Never the socket's cards or anything else about the phone.
 */
export function qrOpenedFields(message: PhoneQrOpened, nowMs: number, show: Pick<PublicState, 'scene' | 'rounds'>): CloudActivityFields {
  const { v: _v, type: _type, ...fields } = message;
  return { kind: 'phone.qrOpened', ...fields, openedAtMs: nowMs - message.agoMs, scene: show.scene, round: show.rounds.at(-1)?.number ?? null };
}

/** GET /api/activity's page size: by default, and at most. */
export const ACTIVITY_PAGE = Object.freeze({ default: 1_000, max: 5_000 });

/** Where a page starts: after this row id (the table's primary key order). */
export interface ActivityCursor {
  src: string;
  sessionId: string;
  seq: number;
}

export interface ActivityQuery {
  /** Rows at or after this time (the writer's clock, epoch ms). */
  sinceMs: number | null;
  gameId: string | null;
  src: ActivitySource | null;
  after: ActivityCursor | null;
  limit: number;
}

const SOURCES: ReadonlySet<string> = new Set(['engine', 'relay', 'mac', 'link', 'cloud']);

/** GET /api/activity's query string, or the reason it is refused. */
export function readActivityQuery(params: URLSearchParams): { ok: true; query: ActivityQuery } | { ok: false; error: string } {
  const since = params.get('since');
  const sinceMs = since === null || since === '' ? null : Number(since);
  if (sinceMs !== null && !(Number.isFinite(sinceMs) && sinceMs >= 0)) return { ok: false, error: 'since must be a time (epoch ms)' };
  const gameId = params.get('game') || null;
  if (gameId !== null && gameId.length > 100) return { ok: false, error: 'game must be a Game id' };
  const src = params.get('src') || null;
  if (src !== null && !SOURCES.has(src)) return { ok: false, error: `src must be one of ${[...SOURCES].join(', ')}` };
  const cursor = params.get('cursor') || null;
  const after = cursor === null ? null : parseActivityCursor(cursor);
  if (cursor !== null && !after) return { ok: false, error: 'cursor must be the x-activity-next header of the page before' };
  const limitText = params.get('limit');
  const limit = limitText === null || limitText === '' ? ACTIVITY_PAGE.default : Number(limitText);
  if (!Number.isInteger(limit) || limit < 1 || limit > ACTIVITY_PAGE.max) return { ok: false, error: `limit must be 1 to ${ACTIVITY_PAGE.max}` };
  return { ok: true, query: { sinceMs, gameId, src: src as ActivitySource | null, after, limit } };
}

/** A page's cursor: `<src>.<sessionId>.<seq>` (a session id has no dot). */
export function formatActivityCursor(cursor: ActivityCursor): string {
  return `${cursor.src}.${cursor.sessionId}.${cursor.seq}`;
}

export function parseActivityCursor(text: string): ActivityCursor | null {
  const match = /^([a-z]{1,16})\.([A-Za-z0-9_-]{1,64})\.(\d{1,15})$/.exec(text);
  return match ? { src: match[1] as string, sessionId: match[2] as string, seq: Number(match[3]) } : null;
}

/** The page's SQL and bindings: in primary key order, after the cursor, so each page reads only up to its rows. */
export function activityPageSql(query: ActivityQuery): { sql: string; bindings: (string | number)[] } {
  const where: string[] = [];
  const bindings: (string | number)[] = [];
  if (query.after) {
    where.push('(src, session_id, seq) > (?, ?, ?)');
    bindings.push(query.after.src, query.after.sessionId, query.after.seq);
  }
  if (query.src) {
    where.push('src = ?');
    bindings.push(query.src);
  }
  if (query.sinceMs !== null) {
    where.push('at_ms >= ?');
    bindings.push(query.sinceMs);
  }
  if (query.gameId) {
    where.push('game_id = ?');
    bindings.push(query.gameId);
  }
  // One more than asked, to know whether another page follows.
  bindings.push(query.limit + 1);
  const sql = `SELECT src, session_id, seq, row FROM activity${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY src, session_id, seq LIMIT ?`;
  return { sql, bindings };
}

/** A page of GET /api/activity: the rows' JSON, and where the next page starts (null: the last). */
export interface ActivityPage {
  rows: string[];
  next: string | null;
}
