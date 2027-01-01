// The activity log: what happened on the night and who or what did it, for the analysis afterwards (how the app was
// used, to decide next year's). It is NOT the journal: the journal is the Game's source of truth and is replayed to
// resume; the activity log is never replayed, never read by the show, and losing a row never matters to the night.
// tools/activity/README.md is the design (what is recorded, where, and why); this file is its shape.
//
// - Each process that writes rows (the engine's process, the relay, the Mac app's supervisor, the cloud) has a
//   `sessionId` per start, and numbers its rows 1, 2, 3… with no gaps (`seq`): (src, sessionId, seq) is a row's id,
//   so an upload sent twice is stored once.
// - `atMs` is the writer's wall clock (epoch ms); `monoMs` its monotonic clock since its start: durations come from
//   `monoMs`, never from `atMs` differences (the wall clock can step).
// - Readers are lenient: a kind or a field they don't know is kept, never refused, so writers can add both freely
//   (a new meaning gets a new kind; a field is never renamed).
// - Privacy: anonymous only. No winners' names or notes, no emails, IPs, user agents, phone ids, the coming songs, or
//   anything that ties a card to a person.

/** Who wrote a row. */
export const ACTIVITY_SOURCES = ['engine', 'relay', 'mac', 'link', 'cloud'] as const;
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

/** How a person's command was given, when the sender knows it (newReqId's `via`, read back with reqIdVia). */
export const COMMAND_VIAS = ['tap', 'key', 'wii', 'mediaKey', 'app'] as const;
export type CommandVia = (typeof COMMAND_VIAS)[number];

/** The show's place when an engine row was written: what the analysis groups by. */
export interface ActivityShowContext {
  scene: string;
  status: string;
  /** The round in play (or the last one), null before the first. */
  round: number | null;
  roundKind: string | null;
  /** Songs counted in the round so far. */
  songsCounted: number;
  pace: number | null;
  autoAdvance: boolean | null;
  held: boolean;
  paused: boolean;
}

/** One row. Fields beyond these depend on `kind` (tools/activity/README.md lists them). */
export interface ActivityRow {
  v: 1;
  src: ActivitySource;
  sessionId: string;
  seq: number;
  atMs: number;
  monoMs: number;
  kind: string;
  /** The Game the show was on, when the writer knows it. */
  gameId?: string | null;
  /** The journal's last seq when the row was written (engine rows): joins a row to the Game's facts. */
  journalSeq?: number | null;
  ctx?: ActivityShowContext | null;
  [field: string]: unknown;
}

/** The longest row, as JSON, a reader takes (a bigger one is a writer's bug: refused, so one row can't bloat a file). */
export const ACTIVITY_ROW_MAX_BYTES = 16_384;
/** The most rows one upload (the link's `link.activity`) carries. */
export const ACTIVITY_BATCH_MAX = 200;

const SOURCE_SET: ReadonlySet<string> = new Set(ACTIVITY_SOURCES);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export type ActivityCheck = { ok: true; row: ActivityRow } | { ok: false; error: string };

/**
 * Check a row as a reader takes it: the envelope only (v, src, sessionId, seq, atMs, monoMs, kind) and the size.
 * Unknown kinds and fields pass. Never throws.
 */
export function checkActivityRow(value: unknown): ActivityCheck {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'not an object' };
  const row = value as Record<string, unknown>;
  if (row.v !== 1) return { ok: false, error: `v must be 1 (got ${String(row.v)})` };
  if (typeof row.src !== 'string' || !SOURCE_SET.has(row.src)) return { ok: false, error: `unknown src ${String(row.src)}` };
  if (typeof row.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(row.sessionId)) return { ok: false, error: 'sessionId must be 1–64 of [A-Za-z0-9_-]' };
  if (!Number.isSafeInteger(row.seq) || (row.seq as number) < 1) return { ok: false, error: 'seq must be a positive integer' };
  if (!isTime(row.atMs)) return { ok: false, error: 'atMs must be a time' };
  if (!isTime(row.monoMs)) return { ok: false, error: 'monoMs must be a time' };
  if (typeof row.kind !== 'string' || !/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/.test(row.kind) || row.kind.length > 64) {
    return { ok: false, error: `kind must be object.action (got ${String(row.kind)})` };
  }
  let bytes: number;
  try {
    bytes = new TextEncoder().encode(JSON.stringify(row)).length;
  } catch {
    return { ok: false, error: 'not JSON' };
  }
  if (bytes > ACTIVITY_ROW_MAX_BYTES) return { ok: false, error: `row is ${bytes} bytes (at most ${ACTIVITY_ROW_MAX_BYTES})` };
  return { ok: true, row: row as ActivityRow };
}

/** Command fields never copied into a row (winner.noted's name and notes: a person's name). */
export const ACTIVITY_PRIVATE_FIELDS: ReadonlySet<string> = new Set(['name', 'notes']);

/**
 * A command's own fields as a row keeps them: the envelope and private fields left out. `privateFields` defaults to
 * the show's (winners' names and notes); the Mac app's commands hold no person's name (a screen's or a preset's
 * name), so it passes an empty set.
 */
export function activityCommandFields(command: Readonly<Record<string, unknown>>, privateFields: ReadonlySet<string> = ACTIVITY_PRIVATE_FIELDS): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(command)) {
    if (key === 'press' || key === 'ifPadHold') continue;
    if (key === 'v' || key === 'type' || key === 'cmd' || key === 'reqId' || key === 'from') continue;
    // The Mac start sheet and the engine's resume command can both carry private card ranges.
    const recovery = key === 'recovery' || (command.cmd === 'start' && key === 'code' && typeof value === 'string' && value.includes('|'));
    out[key] = recovery || privateFields.has(key) ? (value === null || value === undefined || value === '' ? value : '(kept out)') : value;
  }
  return out;
}
