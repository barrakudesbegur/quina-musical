// The laptop link's own copy of the Game journal, on disk: one append-only JSON-lines file per Game, plus a
// pointer to the current Game. Entries can arrive twice or out of order (live `journal.entry` events and
// `journal.entries` backfills), so they are kept by `seq`; only the contiguous prefix (1..n with no hole) is
// uploaded. The show page's own LocalJournal stays the source; this copy survives the page, the browser and
// the link restarting, and is what goes to the cloud after an offline stretch.
//
// Memory first: an entry is kept (and uploaded) even when the disk refuses it (full, or the folder's permissions).
// The copy is the offline fallback, not the source, so a disk problem must never stop the uploads or crash the link;
// what the disk refused is written again, in order, with the next entry, and `writeError` says why until then.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { goesOn, type JournalEntry } from '@quina/protocol';
import { canonicalJson, checkJournalEntry } from '../src/domain/journal-check.ts';

export type AddResult = 'new' | 'duplicate' | 'conflict' | 'invalid';

interface GameCopy {
  entries: Map<number, JournalEntry>;
  /** The highest n with entries 1..n all present. */
  contiguous: number;
}

export class JournalCopy {
  readonly dir: string;
  private readonly games = new Map<string, GameCopy>();
  currentGameId: string | null = null;
  /** Lines kept in memory that the disk refused: appended first, in order, with the next entry. */
  private readonly unwritten: { file: string; line: string }[] = [];
  /** The `current` pointer still to be written (the disk refused it). */
  private currentUnwritten = false;
  /** Why the last write to disk failed, or null while everything kept is on disk. */
  writeError: string | null = null;

  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(path.join(dir, 'journal'), { recursive: true });
    const current = readText(path.join(dir, 'current'));
    if (current) {
      this.currentGameId = current;
      this.game(current);
    }
  }

  /**
   * Keep an entry. A new Game id becomes the current Game (the show page started or resumed it). A known
   * `seq` with different content is a conflict: it is reported and not kept.
   */
  add(value: unknown): AddResult {
    const check = checkJournalEntry(value);
    if (!check.ok) return 'invalid';
    const entry = check.entry;
    const game = this.game(entry.gameId);
    if (entry.gameId !== this.currentGameId) {
      this.currentGameId = entry.gameId;
      this.currentUnwritten = true;
    }
    const known = game.entries.get(entry.seq);
    if (known) {
      this.writeToDisk();
      return canonicalJson(known) === canonicalJson(entry) ? 'duplicate' : 'conflict';
    }
    game.entries.set(entry.seq, entry);
    while (game.entries.has(game.contiguous + 1)) game.contiguous += 1;
    this.unwritten.push({ file: this.file(entry.gameId), line: `${JSON.stringify(entry)}\n` });
    this.writeToDisk();
    return 'new';
  }

  /**
   * The cloud's copy of a Game, before a start that continues it (link.ts fetchCloudGame): `entries` is the Game from its
   * first entry, kept whole in place of this copy's if it has more of them (another laptop went on with it: entries this
   * one had that the cloud never got can't be mixed in), and dropped if not. The Game then becomes the current one, unless
   * this copy's current Game was played later (protocol goesOn). Throws when the disk refuses.
   */
  adopt(gameId: string, entries: readonly unknown[]): void {
    const theirs = entries.map((value) => checkJournalEntry(value)).map((check) => (check.ok ? check.entry : null));
    if (theirs.length > this.contiguous(gameId) && theirs.every((e, i) => e !== null && e.gameId === gameId && e.seq === i + 1)) {
      writeAtomic(this.file(gameId), theirs.map((e) => `${JSON.stringify(e)}\n`).join(''));
      this.games.delete(gameId); // read again from the file
    }
    if (gameId === this.currentGameId) return;
    const last = (id: string | null) => (id === null ? undefined : this.game(id).entries.get(this.contiguous(id)));
    if (!goesOn(last(gameId), last(this.currentGameId))) return;
    writeAtomic(path.join(this.dir, 'current'), gameId);
    this.currentGameId = gameId;
  }

  /** Entries kept in memory only (the disk refused them), waiting to be written. */
  get unwrittenCount(): number {
    return this.unwritten.length;
  }

  /**
   * Write what the disk still lacks: the `current` pointer, then the refused lines in order. It stops at the first
   * failure and keeps the rest. After a failure each line starts on a line of its own (a refused append may have left
   * half a line, which the reader skips).
   */
  private writeToDisk(): void {
    try {
      if (this.currentUnwritten && this.currentGameId !== null) {
        try {
          writeAtomic(path.join(this.dir, 'current'), this.currentGameId);
        } catch (error) {
          this.dropStalePointer();
          throw error;
        }
        this.currentUnwritten = false;
      }
      while (this.unwritten.length > 0) {
        const next = this.unwritten[0] as { file: string; line: string };
        fs.appendFileSync(next.file, this.writeError === null ? next.line : `\n${next.line}`, { flush: true });
        this.unwritten.shift();
      }
      this.writeError = null;
    } catch (error) {
      this.writeError = error instanceof Error ? error.message : String(error);
    }
  }

  /**
   * The `current` on disk still names the previous Game: a link restarted now would say hello with it, and the cloud
   * would switch every phone back to that Game until the show's entries came. So it is removed (or emptied, where the
   * folder refuses a removal but the file takes a write), and a restart starts with no Game, as a new laptop does: it
   * asks the show's journal from 1 and takes the cloud's current Game. Written again with the next entry the disk takes.
   */
  private dropStalePointer(): void {
    const file = path.join(this.dir, 'current');
    try {
      fs.rmSync(file, { force: true });
      return;
    } catch {
      // a folder that refuses changes: empty the file in place instead
    }
    try {
      fs.truncateSync(file, 0);
    } catch {
      // nothing more to try: the disk refuses everything (the warning says so)
    }
  }

  /** The last `seq` of the unbroken run 1..n for a Game (0 if none). */
  contiguous(gameId: string): number {
    return this.game(gameId).contiguous;
  }

  /** The first missing `seq` when later entries are already here (a hole to fill), else null. */
  firstMissing(gameId: string): number | null {
    const game = this.game(gameId);
    const highest = Math.max(0, ...game.entries.keys());
    return highest > game.contiguous ? game.contiguous + 1 : null;
  }

  /** Entries fromSeq..toSeq of a Game (only from the contiguous run). */
  slice(gameId: string, fromSeq: number, toSeq: number): JournalEntry[] {
    const game = this.game(gameId);
    const out: JournalEntry[] = [];
    for (let seq = fromSeq; seq <= Math.min(toSeq, game.contiguous); seq++) out.push(game.entries.get(seq) as JournalEntry);
    return out;
  }

  private game(gameId: string): GameCopy {
    let game = this.games.get(gameId);
    if (!game) {
      game = { entries: new Map(), contiguous: 0 };
      for (const line of (readText(this.file(gameId)) ?? '').split('\n')) {
        if (!line.trim()) continue;
        try {
          const check = checkJournalEntry(JSON.parse(line));
          if (check.ok && check.entry.gameId === gameId && !game.entries.has(check.entry.seq)) game.entries.set(check.entry.seq, check.entry);
        } catch {
          // a torn last line after a crash: the entry comes again from the show page
        }
      }
      while (game.entries.has(game.contiguous + 1)) game.contiguous += 1;
      this.games.set(gameId, game);
    }
    return game;
  }

  /** The file of a Game: its id when it is filename-safe, else a hash of it. */
  private file(gameId: string): string {
    const safe = /^[A-Za-z0-9._-]{1,100}$/.test(gameId) && !gameId.startsWith('.') ? gameId : createHash('sha256').update(gameId).digest('hex').slice(0, 32);
    return path.join(this.dir, 'journal', `${safe}.jsonl`);
  }
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function writeAtomic(file: string, text: string): void {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, text, { flush: true });
  fs.renameSync(temp, file);
}
