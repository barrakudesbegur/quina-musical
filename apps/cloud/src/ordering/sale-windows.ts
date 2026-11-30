// The card sale windows (D403): when each printed card type may be sold, and at what price, from the Game plan, the card
// types' price rules (card-types.json) and where the Game stands (its journal's record). Pure, and the cloud's only
// reading of the rule: room.ts sends what it gives to comandes's card entries (D401), so cards ordered from a phone, sold
// at the bar and sold between the tables all follow it (D403: "it covers every sale").
//
// The rule (D403, the user's "cards cannot be sold during rounds, except if the card type is from a different round"):
// - while a round is being played, the card type it plays is `unavailable` («Durant la quina»); another type sells;
// - otherwise a type sells at the coming round's price (D61, protocol roundCardPrice); before the night, Quina 1's;
// - a type no round from the coming one on plays is off sale: normal cards after Quina 10, the especial card once the
//   Especial has started (D192's order: Quines 1–5, the Desgraciat, the Descans, Quines 6–10, the Especial);
// - after the night (the end screen), both are off sale.
import { defaultCardType, roundCardPrice, roundCardType, type CardTypePrice, type GamePlan, type GameRecord, type RoundKind } from '@quina/protocol';
import { SALE_REASONS } from './strings.ts';

/**
 * Where the Game stands for card sales: a round being played, between rounds with the coming round's number, or after the
 * night.
 */
export type SaleMoment =
  | { kind: 'playing'; round: number; roundKind: RoundKind; cardType: string }
  | { kind: 'between'; comingRound: number }
  | { kind: 'over' };

/**
 * THE boundary of "a round being played" (D403), the one place it is decided. A round is being played from its Intro until
 * its Bingo (or the Desgraciat's last card standing) is confirmed:
 *
 * - **Start: the Intro**, when the presenters press «Comença la quina» (GLOSSARY › Intro). The engine's `roundIntro`
 *   (apps/show/engine/src/show/show.ts) sets the scene `roundStart` and journals `scene.changed` with that round, which
 *   the record keeps as `intro` (packages/protocol/journal.ts applyEntry › 'scene.changed'). The round's public Shuffle
 *   comes next (`newRound` → `round.started`, which ends the intro and makes it `record.round` while the scene stays
 *   `roundStart`), and it avoids Ties among the cards in play (GLOSSARY › Tie), so a card of its type must not be sold
 *   from the Intro on: the last cards sold are entered as cards in play (D234) before the Shuffle. A manual resume
 *   (`round.resumed`, plan B) puts the round straight in `play`.
 * - **End: the confirmed Bingo** (GLOSSARY › Round: "from its first song until a Bingo is confirmed"). The engine's
 *   `celebrate` takes "a valid Bingo (the round is over)" (show.ts), journalled as `claim.decided` with verdict `valid`
 *   for a `bingo` claim, or a `standing` one in the Desgraciat (show.ts `finaleCue` opens and decides it), which the record
 *   adds to `winners`. No song lands after it: the scene rules (packages/protocol/scenes.ts) allow Next only in a Line's
 *   Celebration. A late Claim in its Celebration (its Check, `checkFromCelebration`) changes nothing: the round is over.
 * - **Undo:** Enrere at an Intro that came out of a Break goes back to it (show.ts `backToBreak`, scene `interval`), so
 *   the type is on sale again. Enrere in play undoes a landing (`landing.undone`): the round goes on. Nothing undoes a
 *   Bingo once it is confirmed.
 * - Between rounds: the doors (`before`; the engine may already have drawn round 1's Queue there at boot, which doesn't
 *   start it), a Break (`interval`, the Descans included), and a won round's Celebration. After the night: `after`
 *   (`endGame`; `roundIntro` from there, an `endGame` by mistake undone, introduces a round again).
 */
export function saleMoment(record: GameRecord | null): SaleMoment {
  if (!record) return { kind: 'between', comingRound: 1 };
  const round = record.round;
  switch (record.scene) {
    case 'before':
      return { kind: 'between', comingRound: 1 };
    case 'after':
      return { kind: 'over' };
    case 'interval':
      return { kind: 'between', comingRound: (round?.number ?? 0) + 1 };
    case 'roundStart': {
      const intro = record.intro;
      if (intro) return { kind: 'playing', round: intro.round, roundKind: intro.kind, cardType: intro.cardType ?? defaultCardType(intro.kind) };
      // After its Shuffle, until the first Spin: the round just drawn.
      if (round) return playing(round);
      return { kind: 'between', comingRound: 1 };
    }
    case 'play':
    case 'check':
    case 'celebration':
      if (!round) return { kind: 'between', comingRound: 1 };
      return roundWon(record, round.number) ? { kind: 'between', comingRound: round.number + 1 } : playing(round);
    default:
      return record.scene satisfies never;
  }
}

function playing(round: NonNullable<GameRecord['round']>): SaleMoment {
  return { kind: 'playing', round: round.number, roundKind: round.kind, cardType: round.cardType ?? defaultCardType(round.kind) };
}

/** The round's end is confirmed: a Bingo, or the Desgraciat's last card standing. */
function roundWon(record: GameRecord, round: number): boolean {
  return record.winners.some((w) => w.round === round && (w.kind === 'bingo' || w.kind === 'standing'));
}

/** How a type stands: on sale; `playing`, a round of it is being played; `noRoundsLeft`, no round from the coming one on plays it; `over`, after the night. */
export type SaleWhy = 'onSale' | 'playing' | 'noRoundsLeft' | 'over';

/** comandes's availability for a card entry (its domain.md › Menu entry), as far as quina sets it. */
export type SaleAvailability = { kind: 'available' } | { kind: 'unavailable'; reason: string };

export interface SaleWindow {
  /** The card type (a card-types.json id). */
  cardType: string;
  why: SaleWhy;
  availability: SaleAvailability;
  /**
   * The round its price is for (D61: the coming round): while it sells, the coming round; while a round of it is being
   * played, the one after (what it sells at once the round is over). null when none is left.
   */
  priceRound: number | null;
  /** What a card costs then, in cents (protocol roundCardPrice). null with no round left, or no price in card-types.json. */
  priceCents: number | null;
}

export interface SaleWindowsInput {
  plan: Pick<GamePlan, 'rounds'>;
  record: GameRecord | null;
  /** The card types to give windows for, in order. */
  cardTypes: readonly string[];
  /** Each card type's price rule, from card-types.json; a type missing here has no price (priceCents null). */
  prices: ReadonlyMap<string, CardTypePrice>;
}

export interface SaleWindows {
  moment: SaleMoment;
  windows: SaleWindow[];
}

/** Every card type's window now. */
export function saleWindows({ plan, record, cardTypes, prices }: SaleWindowsInput): SaleWindows {
  const moment = saleMoment(record);
  return { moment, windows: cardTypes.map((cardType) => windowOf(cardType, moment, plan, prices.get(cardType) ?? null)) };
}

function windowOf(cardType: string, moment: SaleMoment, plan: Pick<GamePlan, 'rounds'>, price: CardTypePrice | null): SaleWindow {
  if (moment.kind === 'over') return { cardType, why: 'over', availability: unavailable(SALE_REASONS.offSale), priceRound: null, priceCents: null };
  const from = moment.kind === 'playing' ? moment.round + 1 : moment.comingRound;
  const left = plan.rounds.some((r) => r.number >= from && roundCardType(r) === cardType);
  const priceRound = left ? from : null;
  const priceCents = priceRound !== null && price ? roundCardPrice(plan, priceRound, price) : null;
  if (moment.kind === 'playing' && moment.cardType === cardType) {
    return { cardType, why: 'playing', availability: unavailable(SALE_REASONS.playing), priceRound, priceCents };
  }
  if (!left) return { cardType, why: 'noRoundsLeft', availability: unavailable(SALE_REASONS.offSale), priceRound: null, priceCents: null };
  return { cardType, why: 'onSale', availability: { kind: 'available' }, priceRound, priceCents };
}

const unavailable = (reason: string): SaleAvailability => ({ kind: 'unavailable', reason });
