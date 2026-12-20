import type { WinnerInfo } from './events.ts';

// The private prize register overlays the engine's immutable claim results.
// Corrections must never drive a celebration, sale window, public feed or game transition.
export interface WinnerBook {
  manual: WinnerInfo[];
  removed: Record<string, number>;
  version: number;
  /** A verified claim can catch up with a manual entry, including while its form is being saved. */
  promoted?: Record<string, string>;
}
export interface PrizeRecords {
  winners: WinnerInfo[];
  winnerBook?: WinnerBook;
}

export function allPrizeRecords(source: PrizeRecords): WinnerInfo[] {
  return [...source.winners, ...(source.winnerBook?.manual ?? [])].sort((a, b) => a.atMs - b.atMs);
}

export function prizeWinners(source: PrizeRecords | null): WinnerInfo[] {
  return source ? allPrizeRecords(source).filter(w => source.winnerBook?.removed[w.claimId] == null) : [];
}

export function samePrize(w: WinnerInfo, other: Pick<WinnerInfo, 'round' | 'cardId' | 'kind'>) {
  return w.round === other.round && w.cardId === other.cardId && w.kind === other.kind;
}

/** Make a later real verdict authoritative without losing a handoff the crew already recorded. */
export function registerVerdict(source: PrizeRecords, winner: WinnerInfo) {
  const book = source.winnerBook;
  const manual = book?.manual.find(w => samePrize(w, winner) && book.removed[w.claimId] == null);
  if (manual && book) {
    (book.promoted ??= {})[manual.claimId] = winner.claimId;
    book.removed[manual.claimId] = winner.atMs;
    winner.name = manual.name;
    winner.notes = manual.notes;
    if (manual.deliveredAtMs !== undefined) winner.deliveredAtMs = manual.deliveredAtMs;
    book.version++;
  }
  source.winners.push(winner);
}

export function addPrizeRecord(source: PrizeRecords, winner: WinnerInfo) {
  if (allPrizeRecords(source).some(w => w.claimId === winner.claimId || samePrize(w, winner))) return false;
  const book = source.winnerBook ??= { manual: [], removed: {}, version: 0 };
  book.manual.push(winner);
  book.version++;
  return true;
}

export function changePrizeVisibility(source: PrizeRecords, claimId: string, remove: boolean, atMs: number) {
  const winner = allPrizeRecords(source).find(w => w.claimId === claimId);
  if (!winner || source.winnerBook?.promoted?.[claimId]) return false;
  const book = source.winnerBook ??= { manual: [], removed: {}, version: 0 };
  if ((book.removed[claimId] != null) === remove) return true;
  if (!remove && prizeWinners(source).some(w => samePrize(w, winner))) return false;
  if (remove) book.removed[claimId] = atMs;
  else delete book.removed[claimId];
  book.version++;
  return true;
}
