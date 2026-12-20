// `npm run activity -- export`'s parts (tools/activity/README.md › Analysis): the laptop's rows, the cloud's (GET
// /api/activity), merged by row id; the Game journal from the laptop's own copies; and the folder they are written to.
import fs from 'node:fs';
import path from 'node:path';
import { checkActivityRow, type ActivityRow, type JournalEntry } from '@quina/protocol';

/** A row's id. */
export const rowId = (row: Pick<ActivityRow, 'src' | 'sessionId' | 'seq'>): string => `${row.src}/${row.sessionId}/${row.seq}`;

export interface ReadRows {
  rows: ActivityRow[];
  /** Lines that weren't rows (not JSON, or failing checkActivityRow), with the first reason. */
  bad: number;
  firstError: string | null;
}

/** Rows from NDJSON text: a bad line (and a partial last one) is counted and skipped. */
export function parseRows(text: string, into: ReadRows = { rows: [], bad: 0, firstError: null }): ReadRows {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      into.bad += 1;
      into.firstError ??= 'a line is not JSON';
      continue;
    }
    const check = checkActivityRow(value);
    if (check.ok) into.rows.push(check.row);
    else {
      into.bad += 1;
      into.firstError ??= check.error;
    }
  }
  return into;
}

/** Every row in a folder's `*.ndjson` files (`<home>/activity/`); none when there is no folder. */
export function readLaptopRows(dir: string): ReadRows & { files: number } {
  const read: ReadRows = { rows: [], bad: 0, firstError: null };
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir).filter((name) => name.endsWith('.ndjson')).sort();
  } catch {
    return { ...read, files: 0 };
  }
  for (const name of files) parseRows(fs.readFileSync(path.join(dir, name), 'utf8'), read);
  return { ...read, files: files.length };
}

/** Every page of the cloud's GET /api/activity, following `x-activity-next`. */
export async function fetchCloudRows(
  cloud: string,
  headers: Record<string, string>,
  { sinceMs = null, fetcher = fetch, pageSize = 5_000 }: { sinceMs?: number | null; fetcher?: typeof fetch; pageSize?: number } = {},
): Promise<ReadRows & { pages: number }> {
  const read: ReadRows = { rows: [], bad: 0, firstError: null };
  let cursor: string | null = null;
  let pages = 0;
  do {
    const url = new URL('/api/activity', cloud);
    url.searchParams.set('limit', String(pageSize));
    if (sinceMs !== null) url.searchParams.set('since', String(sinceMs));
    if (cursor) url.searchParams.set('cursor', cursor);
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`GET ${url.pathname}${url.search}: HTTP ${response.status} ${(await response.text()).trim().slice(0, 200)}`);
    parseRows(await response.text(), read);
    pages += 1;
    cursor = response.headers.get('x-activity-next');
  } while (cursor && pages < 10_000);
  return { ...read, pages };
}

/** The rows of every source, each once (by its id; the first copy wins), in time order (then by id). */
export function mergeRows(...sources: readonly (readonly ActivityRow[])[]): ActivityRow[] {
  const byId = new Map<string, ActivityRow>();
  for (const rows of sources) for (const row of rows) if (!byId.has(rowId(row))) byId.set(rowId(row), row);
  return [...byId.values()].sort((a, b) => a.atMs - b.atMs || a.src.localeCompare(b.src) || a.sessionId.localeCompare(b.sessionId) || a.seq - b.seq);
}

/**
 * One Game's rows: those naming it, and those with no Game of a session that names it (a process's rows before it knew
 * the Game: the engine's start, the Mac app's, the link's first connection).
 */
export function rowsOfGame(rows: readonly ActivityRow[], gameId: string): ActivityRow[] {
  const sessions = new Set(rows.filter((r) => r.gameId === gameId).map((r) => `${r.src}/${r.sessionId}`));
  return rows.filter((r) => r.gameId === gameId || ((r.gameId === null || r.gameId === undefined) && sessions.has(`${r.src}/${r.sessionId}`)));
}

/**
 * The Game journal as the laptop keeps it: the link's copy (`<home>/data/link/journal/*.jsonl`, one entry a line) and
 * the show process's (`<home>/engine/<repertoire>/mixer.<repertoire>.journal.<gameId>`, a JSON array), each entry once by
 * (gameId, seq), each Game's in order. PRIVATE as the journal is: winners' names and notes are left out.
 */
export function readJournal(home: string, gameId: string | null = null): { entries: JournalEntry[]; files: number } {
  const byId = new Map<string, JournalEntry>();
  let files = 0;
  const keep = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    const e = value as JournalEntry;
    if (typeof e.gameId !== 'string' || !Number.isSafeInteger(e.seq) || typeof e.kind !== 'string' || typeof e.atMs !== 'number') return;
    if (gameId !== null && e.gameId !== gameId) return;
    const id = `${e.gameId}/${e.seq}`;
    if (!byId.has(id)) byId.set(id, withoutNames(e));
  };
  const linkDir = path.join(home, 'data', 'link', 'journal');
  for (const name of list(linkDir).filter((n) => n.endsWith('.jsonl'))) {
    files += 1;
    for (const line of fs.readFileSync(path.join(linkDir, name), 'utf8').split('\n')) {
      try {
        if (line.trim()) keep(JSON.parse(line));
      } catch {
        // a torn line: the show's copy has it
      }
    }
  }
  const engineDir = path.join(home, 'engine');
  for (const repertoire of list(engineDir)) {
    const dir = path.join(engineDir, repertoire);
    for (const name of list(dir).filter((n) => ENGINE_JOURNAL.test(n) && !n.endsWith('.journal.current') && !n.endsWith('.tmp'))) {
      try {
        const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (!Array.isArray(parsed)) continue;
        files += 1;
        for (const entry of parsed) keep(entry);
      } catch {
        // not a journal
      }
    }
  }
  const entries = [...byId.values()].sort((a, b) => a.gameId.localeCompare(b.gameId) || a.seq - b.seq);
  return { entries, files };
}

/** The show process's journal keys (engine.ts: `mixer[.<repertoire>].journal.<gameId>`), as FileStore names its files. */
const ENGINE_JOURNAL = /^mixer\.(?:[A-Za-z0-9_-]+\.)?journal\./;

/** An entry without a person's name: winner.noted's name and notes (the activity log's own rule). */
function withoutNames(entry: JournalEntry): JournalEntry {
  if (entry.kind !== 'winner.noted' && entry.kind !== 'winner.added') return entry;
  const e = { ...entry } as Record<string, unknown>;
  for (const key of ['name', 'notes']) if (typeof e[key] === 'string' && e[key] !== '') e[key] = '(kept out)';
  return e as unknown as JournalEntry;
}

function list(dir: string): string[] {
  try {
    return fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** The export's folder name: the night's local date (its first row's), or today's with no rows. */
export function exportDate(rows: readonly ActivityRow[], nowMs: number): string {
  const first = rows[0]?.atMs ?? nowMs;
  const d = new Date(first);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Write the three files: activity.ndjson, journal.ndjson, queries.sql (the tracked starting queries). */
export function writeExport(dir: string, rows: readonly ActivityRow[], journal: readonly JournalEntry[], queriesSql: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const ndjson = (values: readonly unknown[]) => values.map((v) => JSON.stringify(v)).join('\n') + (values.length ? '\n' : '');
  fs.writeFileSync(path.join(dir, 'activity.ndjson'), ndjson(rows));
  fs.writeFileSync(path.join(dir, 'journal.ndjson'), ndjson(journal));
  fs.writeFileSync(path.join(dir, 'queries.sql'), queriesSql);
}
