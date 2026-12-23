// The saves: every edit is written at once, in order, one append-only row each (relay/review.ts), and the song is then
// derived again from its file where there is a Python to do it. What isn't safe yet is always on the page.
import { analysisProblems } from '../analysis.ts';
import { fetchJson, isRecord } from '../audio/loader.ts';
import { isSaveReply, type Override, type SaveReply } from './override.ts';
import type { AuditionAnalysis } from './song-data.ts';

/** A save this recent may not be in what the server reads back from the cloud yet. */
const QUIET_MS = 8000;
/** How often the server is asked whether the cloud has everything, while it hasn't. */
const PENDING_MS = 5000;

export class Saver {
  /** Saves on their way to the server. */
  private writing = $state(0);
  /** Saves the server still has to send to the cloud (D630). */
  private pending = $state(0);
  /** The newest file of each song whose save failed. */
  private failed = $state.raw<ReadonlyMap<number, { override: Override; why: string }>>(new Map());
  readonly state: 'saved' | 'saving' | 'waiting' | 'failed' = $derived(this.failed.size ? 'failed' : this.writing ? 'saving' : this.pending ? 'waiting' : 'saved');
  readonly why: string = $derived([...this.failed.values()][0]?.why ?? '');
  /** Something the user decided is only in this page. */
  readonly unsafe: boolean = $derived(this.failed.size > 0 || this.writing > 0);
  /** The saves asked for so far, and when the last one was done. */
  count = 0;
  private lastAt = -Infinity;
  /** Every decision made here is at the server, and has been for a moment. */
  get quiet(): boolean {
    return !this.unsafe && performance.now() - this.lastAt > QUIET_MS;
  }
  /** Each song's newest save: an older one doesn't derive, and doesn't report. */
  private readonly newest = new Map<number, number>();
  private last: Promise<unknown> = Promise.resolve();
  private asking = false;
  private readonly onDerived: (songId: number, analysis: AuditionAnalysis) => void;

  constructor(onDerived: (songId: number, analysis: AuditionAnalysis) => void) {
    this.onDerived = onDerived;
  }

  /** An empty file (the undo of a song's first edit) goes as `{}`: the server marks it as cleared on purpose. */
  save(songId: number, override: Override): void {
    const turn = (this.newest.get(songId) ?? 0) + 1;
    this.newest.set(songId, turn);
    const isNewest = () => this.newest.get(songId) === turn;
    this.writing++;
    this.count++;
    this.last = this.last.then(async () => {
      try {
        this.notePending(await post(`/api/override/${songId}?derive=0`, override));
        if (isNewest()) this.noteFailed(songId, null);
      } catch (error) {
        if (isNewest()) this.noteFailed(songId, { override, why: error instanceof Error ? error.message : String(error) });
        return;
      } finally {
        this.writing--;
        this.lastAt = performance.now();
      }
      if (isNewest()) void this.derive(songId, isNewest);
    });
  }

  retry = (): void => {
    for (const [songId, { override }] of this.failed) this.save(songId, override);
  };

  private noteFailed(songId: number, problem: { override: Override; why: string } | null): void {
    const failed = new Map(this.failed);
    if (problem) failed.set(songId, problem);
    else failed.delete(songId);
    this.failed = failed;
  }

  /** The decision is saved already, whatever happens here: without Python the prep derives the song later. */
  private async derive(songId: number, isNewest: () => boolean): Promise<void> {
    try {
      const { analysis } = await post(`/api/derive/${songId}`);
      if (isNewest() && !analysisProblems(analysis).length) this.onDerived(songId, analysis as AuditionAnalysis);
    } catch (error) {
      console.warn('derive', songId, error);
    }
  }

  private notePending({ pending }: SaveReply): void {
    if (pending === undefined) return;
    this.pending = pending;
    if (!pending || this.asking) return;
    this.asking = true;
    setTimeout(async () => {
      this.asking = false;
      const now = await fetchJson('/api/review-pending').catch(() => null);
      this.notePending({ ok: true, pending: isRecord(now) && typeof now.pending === 'number' ? now.pending : this.pending });
    }, PENDING_MS);
  }
}

async function post(url: string, body?: Override): Promise<SaveReply> {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const reply: unknown = await response.json();
  if (!isSaveReply(reply)) throw new Error('unexpected reply');
  if (!reply.ok) throw new Error(reply.error ?? reply.log ?? 'the server refused it');
  return reply;
}
