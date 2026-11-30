// The round Admin names in «Estat del show» and in the cards in play (F73): the round in play, «Quina actual»; while no
// round is in play (the doors, a Break, a round's intro, after the night) the round after, «Propera quina», the one the
// cards sold now count for (the engine's `cards.validCount` is that round's then). Pure.
import { outOfPlayOf, type OutOfPlayFields, type PlannedRounds, type RoundRef } from '@quina/protocol';

export interface GameRound {
  /** No round is in play: the round named is the one to come. */
  coming: boolean;
  /** The round named; null after the night's last round (none to come). */
  round: Pick<RoundRef, 'number' | 'kind'> | null;
}

export function gameRound(state: OutOfPlayFields, plan?: PlannedRounds | null): GameRound {
  const out = outOfPlayOf(state, plan);
  if (!out) return { coming: false, round: { number: state.round.number, kind: state.round.kind } };
  return { coming: true, round: out.next ? { number: out.next.number, kind: out.next.kind } : null };
}
