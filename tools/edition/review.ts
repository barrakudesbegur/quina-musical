// The hooks' review from the cloud into the repo (D630), for the agents: `npm run edition -- review pull` writes each
// song's newest decision as data/repertoires/<name>/overrides/<id>.json (as the relay writes it) and appends the notes
// the repo hasn't got to transition-notes.jsonl (never rewriting a line it has), then commits just those files, so git
// keeps a history too. `review replay <journal.jsonl>` sends a Mac's local journal (<data>/review/<name>/journal.jsonl)
// to the cloud again, for a cloud that lost rows; the rows it has are duplicates, harmless. `review files <out.jsonl>`
// writes such a journal from the repo's files, one new row per song: hooks decided or drafted here become every song's
// newest decision once replayed, and the older rows stay in the store.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hookWriteErrors, reviewPaths, type ReviewHookWrite, type ReviewSource, type ReviewState } from '@quina/protocol';

/** A line of a review journal (apps/show/relay/review.ts), a hook decision's. */
export interface JournalRow {
  kind: 'hook';
  songId: number;
  write: ReviewHookWrite;
}

export interface PullPlaces {
  repertoire: string;
  overridesDir: string;
  notesFile: string;
}

export interface PullResult {
  /** Files written or removed, absolute. */
  changed: string[];
  written: number;
  removed: number;
  unchanged: number;
  notesAdded: number;
}

/** Writes the cloud's state into the files; touches only what differs. */
export function applyReview(state: ReviewState, p: PullPlaces): PullResult {
  const result: PullResult = { changed: [], written: 0, removed: 0, unchanged: 0, notesAdded: 0 };
  for (const [id, row] of Object.entries(state.hooks).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    if (!/^\d+$/.test(id)) continue;
    const file = path.join(p.overridesDir, `${id}.json`);
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (Object.keys(row.override).length === 0) {
      // Its newest row clears it (the cloud keeps an empty one only when sent as a clear).
      if (before === null) result.unchanged++;
      else {
        fs.rmSync(file);
        result.removed++;
        result.changed.push(file);
      }
      continue;
    }
    const text = `${JSON.stringify(row.override, null, 2)}\n`;
    if (before === text) {
      result.unchanged++;
      continue;
    }
    fs.mkdirSync(p.overridesDir, { recursive: true });
    fs.writeFileSync(file, text);
    result.written++;
    result.changed.push(file);
  }
  const have = new Set<string>();
  try {
    for (const line of fs.readFileSync(p.notesFile, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        have.add(JSON.stringify(JSON.parse(line)));
      } catch {
        // Not a note: left as it is.
      }
    }
  } catch {
    // No file yet.
  }
  const fresh = state.notes.map((n) => n.note).filter((n) => !have.has(JSON.stringify(n)))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (fresh.length) {
    fs.mkdirSync(path.dirname(p.notesFile), { recursive: true });
    const text = fs.existsSync(p.notesFile) ? fs.readFileSync(p.notesFile, 'utf8') : '';
    fs.appendFileSync(p.notesFile, `${text && !text.endsWith('\n') ? '\n' : ''}${fresh.map((n) => JSON.stringify(n)).join('\n')}\n`);
    result.notesAdded = fresh.length;
    result.changed.push(p.notesFile);
  }
  return result;
}

export async function fetchReview(cloud: string, headers: Record<string, string>, repertoire: string, fetchImpl: typeof fetch = fetch): Promise<ReviewState> {
  const res = await fetchImpl(`${cloud}${reviewPaths.state(repertoire)}`, { headers, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${cloud}: the review's state answered HTTP ${res.status}`);
  const state = (await res.json()) as ReviewState;
  if (!state || typeof state.hooks !== 'object' || !Array.isArray(state.notes)) throw new Error(`${cloud}: not a review state`);
  return state;
}

/** Commits exactly these files in the repo (new, changed or removed), with this message. False when none changed. */
export function commitFiles(repo: string, files: readonly string[], message: string): boolean {
  if (!files.length) return false;
  const rel = files.map((f) => path.relative(repo, f));
  execFileSync('git', ['add', '--', ...rel], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('git', ['commit', '-q', '-m', message, '--', ...rel], { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] });
  return true;
}

/** Every song's file now as a journal's lines, one new row each. A file the store would refuse stops it: all or nothing. */
export function filesJournal(overridesDir: string, source: ReviewSource, nowMs: number): JournalRow[] {
  const ids = fs.readdirSync(overridesDir).flatMap((f) => /^(\d+)\.json$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  return ids.map((songId) => {
    const override = JSON.parse(fs.readFileSync(path.join(overridesDir, `${songId}.json`), 'utf8')) as Record<string, unknown>;
    const write = { id: crypto.randomBytes(12).toString('base64url'), atMs: nowMs, override, ...(Object.keys(override).length ? {} : { clear: true }), ...source };
    const errors = hookWriteErrors(write);
    if (errors.length) throw new Error(`song ${songId}: ${errors.join('; ')}`);
    return { kind: 'hook', songId, write };
  });
}

interface FiledHook { tag?: string; downbeatSec?: number; provisional?: boolean }
const chosenHooks = (o: Record<string, unknown>): FiledHook[] => Object.values((o.autoHooks ?? {}) as Record<string, FiledHook>).filter((h) => !h.provisional);

/** The songs whose newest row in the cloud holds a hook somebody chose that the repo's file hasn't: sending the file would
 * put the decision behind it (the row stays in the store). */
export function decidedElsewhere(state: ReviewState, overridesDir: string): { songId: number; hooks: string[]; at: string; version: string }[] {
  return Object.values(state.hooks).flatMap((row) => {
    const file = path.join(overridesDir, `${row.songId}.json`);
    const here = chosenHooks(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> : {});
    const missing = chosenHooks(row.override).filter((h) => !here.some((x) => x.tag === h.tag && Math.abs((x.downbeatSec ?? -1) - (h.downbeatSec ?? 0)) < 0.002));
    return missing.length ? [{ songId: row.songId, hooks: missing.map((h) => `${h.tag} at ${h.downbeatSec} s`), at: new Date(row.atMs).toISOString(), version: row.version }] : [];
  });
}

/** Sends a local journal's lines to the cloud again, oldest first. */
export async function replayJournal(file: string, cloud: string, headers: Record<string, string>, repertoire: string, fetchImpl: typeof fetch = fetch): Promise<{ sent: number; duplicates: number; refused: string[] }> {
  const out = { sent: 0, duplicates: 0, refused: [] as string[] };
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let x: { kind?: string; songId?: number; write?: { id?: string } };
    try {
      x = JSON.parse(line);
    } catch {
      continue;
    }
    const url = cloud + (x.kind === 'hook' ? reviewPaths.hook(repertoire, Number(x.songId)) : reviewPaths.notes(repertoire));
    const res = await fetchImpl(url, { method: 'POST', redirect: 'manual', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(x.write), signal: AbortSignal.timeout(30_000) });
    const reply = (await res.json().catch(() => null)) as { ok?: boolean; duplicate?: boolean; error?: string } | null;
    if (res.ok && reply?.ok) {
      if (reply.duplicate) out.duplicates++;
      else out.sent++;
    } else if (res.status >= 500 || res.status === 401 || res.status === 403 || res.status === 302) {
      throw new Error(`${url}: HTTP ${res.status}: stopped (${out.sent} sent so far); run it again later`);
    } else out.refused.push(`${x.write?.id ?? '?'}: ${reply?.error ?? `HTTP ${res.status}`}`);
  }
  return out;
}
