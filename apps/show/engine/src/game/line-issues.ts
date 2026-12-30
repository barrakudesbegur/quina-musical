// A handover refers to this round's append-only landing log. Queue positions alone would incorrectly
// treat the same song, undone and played again, as a landing from before handover.
import type { LineIssue, RecordedLanding } from '@quina/protocol';
import { cardSongIds, cardStatus, completionIndex, type Card } from './cards.ts';

type History = readonly Pick<RecordedLanding, 'position' | 'songId' | 'undone'>[];

/** When checking the paper later, use the last row known complete at handover. All earlier rows were
 * necessarily complete too. Refuse an incomplete row, even if a stale tablet thought otherwise. */
export function issueLanding(card: Card, history: History, row?: number): number | null {
  if (row === undefined) return history.findLastIndex(l => !l.undone);
  const songs = cardSongIds(card)[row];
  if (!songs?.length) return null;
  const events = songs.map(songId => history.findLastIndex(l => !l.undone && l.songId === songId));
  return events.includes(-1) ? null : Math.max(...events);
}

export function resolveIssue(issue: LineIssue, card: Card, history: History, positions: ReadonlyMap<number, number>) {
  const cutoff = history[issue.landing];
  const counted = history.slice(0, issue.landing + 1).filter(l => !l.undone).map(l => l.songId);
  const excluded = cardStatus(card, counted).lines.flatMap((done, i) => done ? [i] : []);
  const eligibleAt = completionIndex(card, positions, 'line', (_, i) => !excluded.includes(i));
  return { cardId: issue.cardId, position: cutoff?.position ?? -1, paper: issue.row !== undefined,
    changed: cutoff?.undone === true, excluded, eligibleAt };
}
