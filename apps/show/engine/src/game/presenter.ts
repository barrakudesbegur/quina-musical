import { completionIndex, queuePositions, type Card, type CompletionKind } from './cards.ts';

/** Use the actual counted landings and every valid face. A Phase estimate, the capped console
 * list and a card completed on an older landing are all insufficient to stop the next Spin. */
export function freshPossibleWin(game: {
  phaseModel: { kind: CompletionKind | 'standing'; start: number; valid: readonly Card[] };
  landings: readonly { songId: number; undone: boolean; position: number }[];
}): CompletionKind | null {
  const { kind, start, valid } = game.phaseModel;
  if (kind === 'standing' || !valid.length) return null;
  const counted = game.landings.filter((l) => !l.undone);
  const last = counted.at(-1);
  if (!last || last.position < start) return null;
  const positions = queuePositions(counted.map((landing) => landing.songId));
  return valid.some((card) => completionIndex(card, positions, kind) === counted.length - 1) ? kind : null;
}
