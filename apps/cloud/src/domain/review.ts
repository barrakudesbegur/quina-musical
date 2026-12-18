// The hooks' review and the transition notes in the GameRoom (D630): what a write becomes, and the rows as the API
// answers them. Append-only (packages/protocol/review.ts): a write is one new row or nothing (a resend of a row it has, a
// refusal); no statement here updates or deletes, and nothing writes a whole state at once. Pure, so Node tests it.
import {
  currentHooks, hookWriteErrors, noteWriteErrors,
  type ReviewHookRow, type ReviewHookWrite, type ReviewNoteRow, type ReviewNoteWrite, type ReviewState, type ReviewWriteResult,
} from '@quina/protocol';

/** A SQL row of review_hooks or review_notes, as `sql.exec` gives it. */
type SqlRow = Record<string, unknown>;

/** The answer and its HTTP status. */
export interface ReviewAnswer {
  status: 200 | 400 | 404;
  body: ReviewWriteResult;
}

const parse = (text: unknown): Record<string, unknown> => {
  try {
    const x: unknown = JSON.parse(String(text));
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export function hookRowOf(r: SqlRow): ReviewHookRow {
  return {
    id: String(r.id), songId: Number(r.song_id), atMs: Number(r.at_ms), savedAtMs: Number(r.saved_ms), override: parse(r.body),
    restoredFrom: r.restored_from == null ? null : String(r.restored_from), by: String(r.saved_by), device: String(r.device), version: String(r.version),
  };
}

export function noteRowOf(r: SqlRow): ReviewNoteRow {
  return { id: String(r.id), savedAtMs: Number(r.saved_ms), note: parse(r.body), by: String(r.saved_by), device: String(r.device), version: String(r.version) };
}

export function reviewStateOf(repertoire: string, hookRows: readonly SqlRow[], noteRows: readonly SqlRow[]): ReviewState {
  const hooks = hookRows.map(hookRowOf);
  const notes = noteRows.map(noteRowOf);
  const saved = [...hooks.map((h) => h.savedAtMs), ...notes.map((n) => n.savedAtMs)];
  return { repertoire, hooks: currentHooks(hooks), notes, rows: saved.length, lastSavedAtMs: saved.length ? Math.max(...saved) : null };
}

const refused = (status: 400 | 404, error: string): { answer: ReviewAnswer; insert: null } => ({ answer: { status, body: { ok: false, error } }, insert: null });
const kept = (nowMs: number, duplicate: boolean) => ({ status: 200 as const, body: { ok: true as const, duplicate, savedAtMs: nowMs } });

/**
 * A hook decision for `songId`: the row to insert, or the answer alone. A row it has (the same id) is a duplicate, for
 * the same song only; a restore copies one of the song's own rows as a new row.
 */
export function reviewHookWrite(
  write: unknown,
  o: { repertoire: string; songId: number; by: string; nowMs: number; row: (id: string) => SqlRow | null },
): { answer: ReviewAnswer; insert: (Pick<ReviewHookRow, 'id' | 'atMs' | 'override' | 'restoredFrom' | 'device' | 'version'>) | null } {
  const errors = hookWriteErrors(write);
  if (errors.length) return refused(400, errors.join('; '));
  const w = write as ReviewHookWrite;
  const existing = o.row(w.id);
  if (existing) {
    if (Number(existing.song_id) !== o.songId) return refused(400, `row ${w.id} is another song's`);
    return { answer: kept(o.nowMs, true), insert: null };
  }
  let override = w.override ?? null;
  if (w.restore !== undefined) {
    const from = o.row(w.restore);
    if (!from || Number(from.song_id) !== o.songId) return refused(404, `song ${o.songId} has no row ${w.restore}`);
    override = parse(from.body);
  }
  if (!override) return refused(400, 'no override');
  return {
    answer: kept(o.nowMs, false),
    insert: { id: w.id, atMs: w.atMs, override, restoredFrom: w.restore ?? null, device: w.device, version: w.version },
  };
}

export function reviewNoteWrite(
  write: unknown,
  o: { repertoire: string; nowMs: number; has: (id: string) => boolean },
): { answer: ReviewAnswer; insert: ReviewNoteWrite | null } {
  const errors = noteWriteErrors(write, o.repertoire);
  if (errors.length) return refused(400, errors.join('; '));
  const w = write as ReviewNoteWrite;
  if (o.has(w.id)) return { answer: kept(o.nowMs, true), insert: null };
  return { answer: kept(o.nowMs, false), insert: w };
}
