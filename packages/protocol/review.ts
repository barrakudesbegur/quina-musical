// The hooks' review and the transition notes, as the cloud keeps them (D630): the checks every side shares (the pages,
// the relay, the Mac app's review server, the cloud, the agents' pull), and the rows the cloud answers with.
// The store is append-only (the user, 18 Dec: "be careful a bug cannot lose hours of work"): every hook decision and
// every note is a new row with its time, who sent it, the device and the app's version; a song's decision now is its
// newest row, and undo or a restore is one more row. Nothing writes a whole state at once.

/** A song's hand fixes, as data/repertoires/<name>/overrides/<id>.json holds them (the audition pages' Override):
 * the known fields checked, unknown ones kept. */
export function isOverrideShape(x: unknown): x is Record<string, unknown> {
  if (!isObject(x)) return false;
  const optional = (v: unknown, check: (v: unknown) => boolean) => v == null || check(v);
  const isStrings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string');
  const isNumberMap = (v: unknown) => isObject(v) && Object.values(v).every((n) => typeof n === 'number');
  return optional(x.note, (v) => typeof v === 'string') &&
    optional(x.downbeatShiftBeats, (v) => typeof v === 'number') &&
    optional(x.tempoFactor, (v) => typeof v === 'number') &&
    optional(x.exclude, (v) => typeof v === 'boolean') &&
    optional(x.disableHooks, isStrings) &&
    optional(x.hookDownbeats, isNumberMap) &&
    optional(x.hookPickupBeats, isNumberMap) &&
    optional(x.signatures, (v) => isObject(v) && Object.values(v).every((d) => typeof d === 'boolean')) &&
    optional(x.signaturesOff, (v) => typeof v === 'boolean') &&
    optional(x.autoHooks, (v) => isObject(v) && Object.values(v).every((d) => isObject(d) && typeof d.tag === 'string' && typeof d.downbeatSec === 'number' &&
      optional(d.leadInSec, (n) => isNumber(n) && n >= 0) && optional(d.avoid, isStrings))) &&
    optional(x.marks, (v) => Array.isArray(v) && v.every((m) => isObject(m) && isNumber(m.sec) && m.sec >= 0)) &&
    optional(x.autoHooksRejected, isStrings) &&
    optional(x.hookShiftDeclined, isStrings) &&
    optional(x.reviewLater, (v) => typeof v === 'boolean');
}

// ---------------------------------------------------------------------------------------------- the notes
export type Verdict = 'good' | 'bad';
export const VERDICTS: readonly Verdict[] = ['good', 'bad'];
export const MAX_COMMENT = 2000;
const TYPE_ID = /^[A-Z]+\d*$/;
const PHASES: readonly string[] = ['early', 'mid', 'late', 'final'];

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
const isText = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length <= max;
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function songErrors(x: unknown, side: string): string[] {
  if (!isObject(x)) return [`${side}: not a song`];
  const out: string[] = [];
  if (!Number.isInteger(x.id) || (x.id as number) < 1) out.push(`${side}.id`);
  if (!isText(x.title) || !isText(x.artist)) out.push(`${side}.title, ${side}.artist`);
  const h = x.hook;
  if (!isObject(h) || !isNumber(h.sec) || !isCount(h.beat) || !isNumber(h.pickupBeats) || h.pickupBeats < 0 || (h.voiceSec != null && !isNumber(h.voiceSec)) || !isText(h.is)) out.push(`${side}.hook`);
  return out;
}

/** What is wrong with a transition note the page sent (engine/src/transitions/notes.ts NoteInput), field by field;
 * empty when it can be saved. */
export function noteErrors(x: unknown): string[] {
  if (!isObject(x)) return ['not a note'];
  const out = [...songErrors(x.a, 'a'), ...songErrors(x.b, 'b')];
  if (!VERDICTS.includes(x.verdict as Verdict)) out.push('verdict: good or bad');
  if (!isText(x.comment, MAX_COMMENT)) out.push(`comment: text, at most ${MAX_COMMENT} characters`);
  if (x.askedType !== null && !(isText(x.askedType, 8) && TYPE_ID.test(x.askedType))) out.push('askedType');
  if (x.askedName !== null && !isText(x.askedName)) out.push('askedName');
  if (!isText(x.playedType, 8) || !TYPE_ID.test(x.playedType) || !isText(x.playedName)) out.push('playedType, playedName');
  if (x.whyNotAsked !== null && !isText(x.whyNotAsked, 1000)) out.push('whyNotAsked');
  if (!Array.isArray(x.plan) || x.plan.length > 20 || !x.plan.every((w) => isObject(w) && isText(w.label) && isText(w.value, 400))) out.push('plan');
  if (!PHASES.includes(x.phase as string)) out.push('phase');
  if (!isNumber(x.paceSec) || x.paceSec <= 0 || x.paceSec > 120) out.push('paceSec');
  if (x.heard !== 'short' && x.heard !== 'whole') out.push('heard');
  if (typeof x.ticks !== 'boolean') out.push('ticks');
  if (!Number.isInteger(x.seed) || (x.seed as number) < 0 || (x.seed as number) >= 2 ** 32) out.push('seed');
  if (!Array.isArray(x.history) || x.history.length > 16 || !x.history.every((s) => isObject(s) && Number.isInteger(s.songId) && typeof s.hookId === 'string' && typeof s.recipe === 'string')) out.push('history');
  return out;
}

/** A note's line: the note the page sent, stamped, its fields in a fixed order so the file reads the same from line to
 * line (engine/src/transitions/notes.ts types it). Call it with a note noteErrors passed. */
export function stampNote(input: Record<string, unknown>, stamp: { at: string; repertoire: string; code: string | null }): Record<string, unknown> {
  type Song = { id: unknown; title: unknown; artist: unknown; hook: { sec: unknown; beat: unknown; pickupBeats: unknown; voiceSec?: unknown; is: unknown } };
  const x = input as Record<string, unknown> & { a: Song; b: Song; plan: { label: unknown; value: unknown }[] };
  const song = (s: Song) => ({ id: s.id, title: s.title, artist: s.artist, hook: { sec: s.hook.sec, beat: s.hook.beat, pickupBeats: s.hook.pickupBeats, ...(s.hook.voiceSec == null ? {} : { voiceSec: s.hook.voiceSec }), is: s.hook.is } });
  return {
    at: stamp.at, repertoire: stamp.repertoire, code: stamp.code, verdict: x.verdict, comment: String(x.comment).trim(),
    a: song(x.a), b: song(x.b),
    askedType: x.askedType, askedName: x.askedName, playedType: x.playedType, playedName: x.playedName, whyNotAsked: x.whyNotAsked,
    plan: (x.plan as { label: string; value: string }[]).map(({ label, value }) => ({ label, value })),
    phase: x.phase, paceSec: x.paceSec, heard: x.heard, ticks: x.ticks, seed: x.seed, history: x.history,
  };
}

/** transition-notes.jsonl's notes, newest first; a line that isn't a note is left out. */
export function parseNoteLines(text: string): (Record<string, unknown> & { at: string })[] {
  const out: (Record<string, unknown> & { at: string })[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const x: unknown = JSON.parse(line);
      if (isObject(x) && typeof x.at === 'string' && noteErrors(x).length === 0) out.push(x as Record<string, unknown> & { at: string });
    } catch {
      // Not a note.
    }
  }
  return out.reverse();
}

/** What is wrong with a line of transition-notes.jsonl: a note, stamped with when, the repertoire and the code. */
export function noteLineErrors(x: unknown, repertoire: string): string[] {
  if (!isObject(x)) return ['not a note'];
  const out = noteErrors(x);
  if (typeof x.at !== 'string' || Number.isNaN(Date.parse(x.at))) out.push('at: an ISO time');
  if (x.repertoire !== repertoire) out.push(`repertoire: ${repertoire}`);
  if (x.code !== null && !isText(x.code, 80)) out.push('code');
  return out;
}

// ---------------------------------------------------------------------------------------------- the store's rows
export const REVIEW_REPERTOIRE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** A row's id: made by the device that saved it, so a resend (the queue, a replay of the Mac's journal) is the same row. */
export const REVIEW_ROW_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** An override this big is a bug, not a decision. */
export const MAX_OVERRIDE_BYTES = 16 * 1024;
export const MAX_NOTE_BYTES = 48 * 1024;

/** Where a row came from: the device's own id (made once per install) and the app's or the relay's version. */
export interface ReviewSource {
  device: string;
  version: string;
}

/** A hook decision as sent: the song's whole override as the page saved it, or a restore of one of its earlier rows. */
export type ReviewHookWrite = ReviewSource & {
  id: string;
  /** When it was decided (the device's clock): a song's decision now is its newest by this time. */
  atMs: number;
} & ({ override: Record<string, unknown>; restore?: undefined; clear?: boolean } | { restore: string; override?: undefined; clear?: undefined });

/** A transition note as sent: one line of transition-notes.jsonl. */
export interface ReviewNoteWrite extends ReviewSource {
  id: string;
  note: Record<string, unknown>;
}

/** A hook decision as the cloud keeps it. */
export interface ReviewHookRow extends ReviewSource {
  id: string;
  songId: number;
  atMs: number;
  /** When the cloud took it. */
  savedAtMs: number;
  override: Record<string, unknown>;
  /** The row it restored, or null. */
  restoredFrom: string | null;
  /** Who saved it (the cloud's Access identity: an organizer, the laptop's key, or dev). */
  by: string;
}

export interface ReviewNoteRow extends ReviewSource {
  id: string;
  savedAtMs: number;
  note: Record<string, unknown>;
  by: string;
}

/** GET /api/review/<repertoire>: each song's decision now (its newest row), every note (oldest first), and counts. */
export interface ReviewState {
  repertoire: string;
  hooks: Record<string, ReviewHookRow>;
  notes: ReviewNoteRow[];
  /** Rows kept in all, and when the newest arrived (null when none). */
  rows: number;
  lastSavedAtMs: number | null;
}

/** The answer to a write: the row, or why it was refused. `duplicate`: that id was already kept (a resend). */
export type ReviewWriteResult = { ok: true; duplicate: boolean; savedAtMs: number } | { ok: false; error: string };

/** The paths, under the cloud's origin. */
export const reviewPaths = {
  state: (repertoire: string) => `/api/review/${repertoire}`,
  hook: (repertoire: string, songId: number) => `/api/review/${repertoire}/hooks/${songId}`,
  notes: (repertoire: string) => `/api/review/${repertoire}/notes`,
};

/** What is wrong with a hook decision as sent; empty when the cloud may keep it. A missing or malformed override is
 * refused, and an empty one too unless it says `clear: true` (undoing a song's first decision), so a bug can't blank a
 * song. Each write is one song's: nothing writes the whole review at once. */
export function hookWriteErrors(x: unknown): string[] {
  if (!isObject(x)) return ['not a decision'];
  const out = sourceErrors(x);
  if (typeof x.id !== 'string' || !REVIEW_ROW_ID.test(x.id)) out.push('id');
  if (!isNumber(x.atMs) || x.atMs <= 0) out.push('atMs');
  if (x.restore !== undefined) {
    if (x.override !== undefined) out.push('override or restore, not both');
    if (typeof x.restore !== 'string' || !REVIEW_ROW_ID.test(x.restore)) out.push('restore: a row id');
  } else if (!isOverrideShape(x.override)) out.push('override: the song’s whole override, as its file holds it');
  else if (JSON.stringify(x.override).length > MAX_OVERRIDE_BYTES) out.push(`override: at most ${MAX_OVERRIDE_BYTES} bytes`);
  else if (Object.keys(x.override).length === 0 && x.clear !== true) out.push('override: empty (send clear: true to clear the song)');
  else if (Object.keys(x.override).length > 0 && x.clear !== undefined) out.push('clear: only with an empty override');
  return out;
}

export function noteWriteErrors(x: unknown, repertoire: string): string[] {
  if (!isObject(x)) return ['not a note'];
  const out = sourceErrors(x);
  if (typeof x.id !== 'string' || !REVIEW_ROW_ID.test(x.id)) out.push('id');
  out.push(...noteLineErrors(x.note, repertoire).map((e) => `note: ${e}`));
  if (JSON.stringify(x.note ?? null).length > MAX_NOTE_BYTES) out.push(`note: at most ${MAX_NOTE_BYTES} bytes`);
  return out;
}

function sourceErrors(x: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (!isText(x.device, 64) || !x.device) out.push('device');
  if (!isText(x.version, 80) || !x.version) out.push('version');
  return out;
}

/** Each song's newest row (by its decision time, then by when the cloud took it). */
export function currentHooks(rows: readonly ReviewHookRow[]): Record<string, ReviewHookRow> {
  const out: Record<string, ReviewHookRow> = {};
  for (const row of rows) {
    const now = out[row.songId];
    if (!now || row.atMs > now.atMs || (row.atMs === now.atMs && row.savedAtMs >= now.savedAtMs)) out[row.songId] = row;
  }
  return out;
}
