// The round everyone turns their card over for (D102, D193, D610): the projector says it in that round's Intro, the
// phones in it and in the Break before it. Worked out from the plan, never a fixed round: the first normal round that
// plays another side of its card than the normal round before it. Sides are named by their printed headings
// (card-types.json: «QUINES 1–5», «QUINES 6–10»); the card never says «cara 1» or «cara 2». Pure.
import { roundCardType, roundSide, type RoundKind } from '@quina/protocol';
import type { PrintedCardType } from './card-types.ts';

export interface CardTurn {
  /** The card type's pastel, for the drawing. */
  color: string;
  /** The heading printed on the side played until now, as a screen's sentence writes it: «Quines 1–5». */
  from: string;
  /** The one printed on the side to turn to: «Quines 6–10». */
  to: string;
}

/** A printed heading as words in a sentence: "QUINES 6–10" → "Quines 6–10". */
const inWords = (heading: string): string => heading.charAt(0).toLocaleUpperCase('ca') + heading.slice(1).toLocaleLowerCase('ca');

/**
 * The turn of the card for round `number`, or null when its card stays as it was: another round, a special one (its card
 * is another type), or a side whose heading card-types.json doesn't have.
 */
export function cardTurn(rounds: readonly { number: number; kind: RoundKind; cardType?: string; side?: number }[], number: number, types: readonly PrintedCardType[]): CardTurn | null {
  const normal = rounds.filter((r) => r.kind === 'normal').sort((a, b) => a.number - b.number);
  const at = normal.findIndex((r) => r.number === number);
  if (at < 1) return null;
  const round = normal[at];
  const before = normal[at - 1];
  if (roundCardType(round) !== roundCardType(before) || roundSide(round) === roundSide(before)) return null;
  const type = types.find((t) => t.type === roundCardType(round));
  const heading = (side: number) => type?.sides.find((s) => s.side === side)?.heading;
  const from = heading(roundSide(before));
  const to = heading(roundSide(round));
  return type && from && to ? { color: type.color, from: inWords(from), to: inWords(to) } : null;
}
