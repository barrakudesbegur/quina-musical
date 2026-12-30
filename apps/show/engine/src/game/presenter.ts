import { cardSongIds, type Card, type CompletionKind } from './cards.ts';

/** Use the actual counted landings and every valid face. A Phase estimate, the capped console
 * list and a card completed on an older landing are all insufficient to stop the next Spin. */
export function freshPossibleWin(game: {
  phaseModel: { kind: CompletionKind | 'standing'; start: number; valid: readonly Card[] };
  landings: readonly { songId: number; undone: boolean; position: number }[];
  /** A game that records when a numbered card was issued may rule out its pre-existing Lines. */
  lineEligible?: (cardId: number, row: number) => boolean;
}): CompletionKind | null {
  const { kind, start, valid } = game.phaseModel;
  if (kind === 'standing' || !valid.length) return null;
  const counted = game.landings.filter((l) => !l.undone);
  const last = counted.at(-1);
  if (!last || last.position < start) return null;
  const played = new Set(counted.map((l) => l.songId));
  const complete = (row: number[]) => row.every((id) => played.has(id));
  for (const card of valid) {
    const rows = cardSongIds(card);
    if (kind === 'bingo') {
      if (rows.some((row) => row.includes(last.songId)) && rows.every(complete)) return kind;
    } else {
      // As in the Check, the first eligible Line is the card's winning Line.
      const done = rows.filter((row, i) => complete(row) && (game.lineEligible?.(card.id, i) ?? true));
      if (done.length && done.every((row) => row.includes(last.songId))) return kind;
    }
  }
  return null;
}
