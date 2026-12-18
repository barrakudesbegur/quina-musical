// The hooks' review and the transition notes, saved (D630): the relay's (development) and the Mac app's review server's
// /api/overrides, /api/override/<id>, /api/transition-notes and /api/review-pending, on one store.
//
// Every save, in this order (the user, 18 Dec: "be careful a bug cannot lose hours of work"):
// 1. the files as before: data/repertoires/<name>/overrides/<id>.json and transition-notes.jsonl under the data root
//    (the prep and a re-derive read them; offline, the pages read them back);
// 2. one line appended to the local journal, <data>/review/<name>/journal.jsonl, with the row's own id, time, device and
//    version: the Mac's copy of every save, never rewritten;
// 3. with the cloud (the Mac app's key, or the relay's --review-cloud), the journal's unsent lines go to the cloud's
//    append-only store (packages/protocol/review.ts), oldest first, and each one sent is listed in sent.txt. Offline,
//    they wait («Pendent de desar») and go with the next save or the next flush; `replay` sends the whole journal again
//    (a row the cloud has is a duplicate, harmless), so a cloud that lost them gets them back from the Mac.
// Reading: the files, then each song's newest decision in the cloud, then the journal's unsent lines on top.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import {
  isOverrideShape, noteErrors, parseNoteLines, reviewPaths, stampNote,
  type ReviewHookWrite, type ReviewNoteWrite, type ReviewSource, type ReviewState, type ReviewWriteResult,
} from '@quina/protocol';

/** A line of transition-notes.jsonl (engine/src/transitions/notes.ts TransitionNote, kept untyped here so the Mac app's
 * code needs nothing of the pages'). */
type TransitionNote = Record<string, unknown> & { at: string };

/** The cloud's origin and the Access headers (the laptop's service token). */
export interface ReviewCloud {
  origin: string;
  headers: Record<string, string>;
}

/** One line of the local journal. */
export type JournalLine =
  | { kind: 'hook'; songId: number; write: ReviewHookWrite }
  | { kind: 'note'; write: ReviewNoteWrite };

export interface ReviewStoreOptions {
  repertoire: { name: string; overridesDir: string };
  /** transition-notes.jsonl. */
  notesFile: string;
  /** <data>/review: the journal goes in <dir>/<repertoire>/, the device's id in <dir>/device-id. */
  dir: string;
  /** The cloud now (the key may come or go), or null: then the saves stay in the journal. */
  cloud: () => ReviewCloud | null;
  /** Whether the saves are meant for the cloud: the replies then say how many still wait (the Mac app: always). */
  forCloud: boolean;
  /** What wrote the rows: «app 0.1.31 (ab12cd34)», «relay ab12cd34-dirty». */
  version: () => Promise<string> | string;
  /** The code a note was made on (the note's `code`), or null. */
  code: () => Promise<string | null>;
  log?: (line: string) => void;
  fetch?: typeof fetch;
  /** A request to the cloud gives up after this long. */
  timeoutMs?: number;
}

/** The cloud's last answer, for the Mac app's «Cançons». */
export interface ReviewSent {
  /** Rows the cloud has from this device's journal. */
  sent: number;
  /** Lines it refused (a bug's: kept in the journal, listed in refused.txt). */
  refused: number;
  /** Lines still to send. */
  pending: number;
  /** When a line last reached the cloud (this server's clock), or null. */
  lastSentAtMs: number | null;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const rowId = (): string => crypto.randomBytes(12).toString('base64url');

export class ReviewStore {
  private readonly o: ReviewStoreOptions;
  private readonly journal: string;
  private readonly sentFile: string;
  private readonly refusedFile: string;
  private readonly fetch: typeof fetch;
  private flushing: Promise<void> | null = null;
  /** Journal writes, one at a time, so two saves never interleave. */
  private writes: Promise<unknown> = Promise.resolve();
  private device: string | null = null;

  constructor(o: ReviewStoreOptions) {
    this.o = o;
    const dir = path.join(o.dir, o.repertoire.name);
    this.journal = path.join(dir, 'journal.jsonl');
    this.sentFile = path.join(dir, 'sent.txt');
    this.refusedFile = path.join(dir, 'refused.txt');
    this.fetch = o.fetch ?? fetch;
  }

  get forCloud(): boolean {
    return this.o.forCloud;
  }

  /** This install's id, made once (rows say which device saved them). */
  deviceId(): string {
    if (this.device) return this.device;
    const file = path.join(this.o.dir, 'device-id');
    try {
      const stored = fs.readFileSync(file, 'utf8').trim();
      if (/^[A-Za-z0-9_-]{8,64}$/.test(stored)) return (this.device = stored);
    } catch {
      // Made below.
    }
    const made = rowId();
    fs.mkdirSync(this.o.dir, { recursive: true });
    fs.writeFileSync(file, `${made}\n`);
    return (this.device = made);
  }

  private async source(): Promise<ReviewSource> {
    return { device: this.deviceId(), version: (await this.o.version()).slice(0, 80) };
  }

  // ---- the journal ----------------------------------------------------------------------------------------
  readJournal(): JournalLine[] {
    let text = '';
    try {
      text = fs.readFileSync(this.journal, 'utf8');
    } catch {
      return [];
    }
    const out: JournalLine[] = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const x = JSON.parse(line) as JournalLine;
        if (isRecord(x) && (x.kind === 'hook' || x.kind === 'note') && isRecord(x.write) && typeof x.write.id === 'string') out.push(x);
      } catch {
        // A torn last line (a crash mid-write): the lines before it stand.
      }
    }
    return out;
  }

  private idsIn(file: string): Set<string> {
    try {
      return new Set(fs.readFileSync(file, 'utf8').split('\n').map((l) => l.split('\t')[0] ?? '').filter(Boolean));
    } catch {
      return new Set();
    }
  }

  private lastSentAtMs(): number | null {
    try {
      const lines = fs.readFileSync(this.sentFile, 'utf8').trim().split('\n');
      const ms = Number(lines.at(-1)?.split('\t')[1]);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    } catch {
      return null;
    }
  }

  /** The journal's lines the cloud hasn't taken yet, oldest first (refused ones aside). */
  unsent(): JournalLine[] {
    const done = this.idsIn(this.sentFile);
    for (const id of this.idsIn(this.refusedFile)) done.add(id);
    return this.readJournal().filter((l) => !done.has(l.write.id));
  }

  status(): ReviewSent {
    const ids = new Set(this.readJournal().map((l) => l.write.id));
    const sent = [...this.idsIn(this.sentFile)].filter((id) => ids.has(id)).length;
    return { sent, refused: this.idsIn(this.refusedFile).size, pending: this.unsent().length, lastSentAtMs: this.lastSentAtMs() };
  }

  /** How many saves wait for the cloud, for a reply: only when the saves are meant for it. */
  pending(): number | undefined {
    return this.o.forCloud ? this.unsent().length : undefined;
  }

  private append(line: JournalLine): Promise<void> {
    const job = this.writes.then(async () => {
      await fsp.mkdir(path.dirname(this.journal), { recursive: true });
      await fsp.appendFile(this.journal, `${JSON.stringify(line)}\n`);
    });
    this.writes = job.catch(() => {});
    return job;
  }

  // ---- reading --------------------------------------------------------------------------------------------
  /** The cloud's state now, or null (no cloud, offline, refused). */
  async cloudState(): Promise<ReviewState | null> {
    const cloud = this.o.cloud();
    if (!cloud) return null;
    try {
      const res = await this.fetch(`${cloud.origin}${reviewPaths.state(this.o.repertoire.name)}`, {
        headers: cloud.headers, redirect: 'manual', signal: AbortSignal.timeout(this.o.timeoutMs ?? 5000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        this.o.log?.(`review: the cloud answered ${res.status} to the review's state`);
        return null;
      }
      const state = (await res.json()) as ReviewState;
      return isRecord(state) && isRecord(state.hooks) && Array.isArray(state.notes) ? state : null;
    } catch (error) {
      this.o.log?.(`review: the cloud's state couldn't be read (${error instanceof Error ? error.message : String(error)})`);
      return null;
    }
  }

  private async localOverrides(): Promise<Map<string, Record<string, unknown>>> {
    const dir = this.o.repertoire.overridesDir;
    const files = await fsp.readdir(dir).catch((): string[] => []);
    const out = new Map<string, Record<string, unknown>>();
    for (const f of files) {
      const id = f.match(/^(\d+)\.json$/)?.[1];
      if (!id) continue;
      try {
        const x: unknown = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'));
        if (isRecord(x)) out.set(id, x);
      } catch (error) {
        this.o.log?.(`overrides/${f}: ${String(error)}`);
      }
    }
    return out;
  }

  /** Every song's hand fixes by id: the files, the cloud's newest decisions, then the unsent ones. */
  async overrides(): Promise<Record<string, Record<string, unknown>>> {
    const out = await this.localOverrides();
    const state = await this.cloudState();
    const at = new Map<string, number>();
    for (const [id, row] of Object.entries(state?.hooks ?? {})) {
      out.set(id, row.override);
      at.set(id, row.atMs);
    }
    for (const line of this.unsent()) {
      if (line.kind !== 'hook' || !line.write.override) continue;
      const id = String(line.songId);
      if ((at.get(id) ?? 0) <= line.write.atMs) out.set(id, line.write.override);
    }
    return Object.fromEntries([...out].filter(([, o]) => Object.keys(o).length > 0));
  }

  /** The notes, newest first: the file's, the cloud's and the unsent ones, each once. */
  async notes(): Promise<TransitionNote[]> {
    const local = parseNoteLines(await fsp.readFile(this.o.notesFile, 'utf8').catch(() => ''));
    const state = await this.cloudState();
    const lines = [
      ...local,
      ...(state?.notes ?? []).map((r) => r.note as TransitionNote),
      ...this.unsent().flatMap((l) => (l.kind === 'note' ? [l.write.note as TransitionNote] : [])),
    ];
    const seen = new Set<string>();
    const out: TransitionNote[] = [];
    for (const note of lines) {
      const key = JSON.stringify(note);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(note);
    }
    return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }

  // ---- saving ---------------------------------------------------------------------------------------------
  /** A song's whole override, as the page saved it: its file, the journal, then the cloud. Throws when it isn't one. */
  async saveOverride(songId: number, body: unknown): Promise<void> {
    if (!isOverrideShape(body)) throw new Error('not an override');
    const file = path.join(this.o.repertoire.overridesDir, `${songId}.json`);
    if (Object.keys(body).length === 0) await fsp.rm(file, { force: true });
    else {
      await fsp.mkdir(this.o.repertoire.overridesDir, { recursive: true });
      await fsp.writeFile(file, `${JSON.stringify(body, null, 2)}\n`);
    }
    await this.append({ kind: 'hook', songId, write: { id: rowId(), atMs: Date.now(), override: body, ...(Object.keys(body).length ? {} : { clear: true }), ...(await this.source()) } });
    await this.flushSoon();
  }

  /** A verdict on a try: checked, stamped, appended to the file, the journal, then the cloud. */
  async addNote(body: unknown): Promise<{ ok: true; note: TransitionNote } | { ok: false; errors: string[] }> {
    const errors = noteErrors(body);
    if (errors.length) return { ok: false, errors };
    const note = stampNote(body as Record<string, unknown>, { at: new Date().toISOString(), repertoire: this.o.repertoire.name, code: await this.o.code() }) as TransitionNote;
    const job = this.writes.then(async () => {
      await fsp.mkdir(path.dirname(this.o.notesFile), { recursive: true });
      await fsp.appendFile(this.o.notesFile, `${JSON.stringify(note)}\n`);
    });
    this.writes = job.catch(() => {});
    await job;
    await this.append({ kind: 'note', write: { id: rowId(), note, ...(await this.source()) } });
    await this.flushSoon();
    return { ok: true, note };
  }

  /** A flush, waited for a moment: a reply then says 0 pending when the cloud is there. */
  private async flushSoon(): Promise<void> {
    if (!this.o.cloud()) return;
    await Promise.race([this.flush(), new Promise((resolve) => setTimeout(resolve, 3000).unref())]);
  }

  // ---- sending --------------------------------------------------------------------------------------------
  /** Sends the unsent lines, oldest first; stops at the first that can't go now (offline, the key refused). */
  flush(): Promise<void> {
    this.flushing ??= this.send(this.unsent()).then(() => {}).finally(() => (this.flushing = null));
    return this.flushing;
  }

  /** Sends the whole journal again (a cloud that lost rows gets them back; those it has are duplicates). */
  async replay(): Promise<{ sent: number; duplicates: number; refused: number; left: number }> {
    await this.flushing;
    return this.send(this.readJournal());
  }

  private async send(lines: JournalLine[]): Promise<{ sent: number; duplicates: number; refused: number; left: number }> {
    const counts = { sent: 0, duplicates: 0, refused: 0, left: 0 };
    const cloud = this.o.cloud();
    if (!cloud) return { ...counts, left: lines.length };
    const sentIds = this.idsIn(this.sentFile);
    for (const [i, line] of lines.entries()) {
      const answer = await this.sendLine(cloud, line);
      if (answer === 'later') {
        counts.left = lines.length - i;
        break;
      }
      if (answer === 'refused') {
        counts.refused++;
        continue;
      }
      if (answer.duplicate) counts.duplicates++;
      else counts.sent++;
      if (!sentIds.has(line.write.id)) {
        sentIds.add(line.write.id);
        await fsp.appendFile(this.sentFile, `${line.write.id}\t${Date.now()}\n`);
      }
    }
    return counts;
  }

  private async sendLine(cloud: ReviewCloud, line: JournalLine): Promise<{ duplicate: boolean } | 'later' | 'refused'> {
    const name = this.o.repertoire.name;
    const url = cloud.origin + (line.kind === 'hook' ? reviewPaths.hook(name, line.songId) : reviewPaths.notes(name));
    let res: Response;
    try {
      res = await this.fetch(url, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(this.o.timeoutMs ?? 5000),
        headers: { ...cloud.headers, 'content-type': 'application/json' }, body: JSON.stringify(line.write),
      });
    } catch {
      return 'later';
    }
    const reply = (await res.json().catch(() => null)) as ReviewWriteResult | null;
    if (res.ok && reply?.ok) return { duplicate: reply.duplicate };
    // Refused for what it is (400, 404, 413): it never will go. Kept in the journal; listed so it isn't sent again.
    if (res.status === 400 || res.status === 404 || res.status === 413 || res.status === 422) {
      const why = reply && !reply.ok ? reply.error : `HTTP ${res.status}`;
      this.o.log?.(`review: the cloud refused ${line.kind} ${line.write.id}: ${why}`);
      await fsp.appendFile(this.refusedFile, `${line.write.id}\t${Date.now()}\t${why.replace(/\s+/g, ' ')}\n`);
      return 'refused';
    }
    return 'later';
  }
}

// ---- the HTTP routes ----------------------------------------------------------------------------------------
function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) reject(new Error('body too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** The song derived again from its file (the relay's Python), or null where it can't be (the Mac app). */
export type Derive = ((songId: number) => Promise<Record<string, unknown>>) | null;

/**
 * GET /api/overrides, GET and POST /api/override/<id> (`?derive=0` only saves), POST /api/derive/<id>, GET and POST
 * /api/transition-notes, GET /api/review-pending. False when the path is none of them.
 */
export async function handleReviewApi(store: ReviewStore, req: http.IncomingMessage, res: http.ServerResponse, url: URL, derive: Derive): Promise<boolean> {
  const json = (status: number, body: unknown) => void res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  const p = url.pathname;
  const pending = () => store.pending();
  if (p === '/api/review-pending' && req.method === 'GET') {
    json(200, { pending: pending() ?? 0 });
    return true;
  }
  if (p === '/api/overrides' && req.method === 'GET') {
    json(200, await store.overrides());
    return true;
  }
  if (p === '/api/transition-notes' && req.method === 'GET') {
    json(200, await store.notes());
    return true;
  }
  if (p === '/api/transition-notes' && req.method === 'POST') {
    let body: unknown;
    try {
      body = JSON.parse(await readBody(req, 64 * 1024));
    } catch (error) {
      json(400, { ok: false, errors: [`not JSON: ${String(error)}`] });
      return true;
    }
    try {
      const added = await store.addNote(body);
      json(added.ok ? 200 : 400, added.ok ? { ...added, pending: pending() } : added);
    } catch (error) {
      json(500, { ok: false, errors: [String(error)] });
    }
    return true;
  }
  const deriveMatch = p.match(/^\/api\/derive\/(\d+)$/);
  if (deriveMatch && req.method === 'POST') {
    if (!derive) json(200, { ok: true, derived: false, pending: pending() });
    else await derive(Number(deriveMatch[1])).then((r) => json(200, r), (error: unknown) => json(400, { ok: false, error: String(error) }));
    return true;
  }
  const match = p.match(/^\/api\/override\/(\d+)$/);
  if (!match) return false;
  const id = Number(match[1]);
  if (req.method === 'GET') {
    json(200, (await store.overrides())[id] ?? {});
    return true;
  }
  if (req.method !== 'POST') return false;
  try {
    await store.saveOverride(id, JSON.parse(await readBody(req, 1 << 20)));
    if (url.searchParams.get('derive') === '0' || !derive) json(200, { ok: true, ...(derive ? {} : { derived: false }), pending: pending() });
    else json(200, { ...(await derive(id)), pending: pending() });
  } catch (error) {
    json(400, { ok: false, error: String(error) });
  }
  return true;
}

