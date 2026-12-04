// The card sale windows (D403): when each printed card type may be sold, and at what price, from the Game plan, the card
// types' price rules (card-types.json) and where the Game stands (its journal's record). Pure, and the cloud's only
// reading of the rule: room.ts sends what it gives to comandes's card entries (D401), so cards ordered from a phone, sold
// at the bar and sold between the tables all follow it (D403: "it covers every sale").
//
// The rule (D403, the user's "cards cannot be sold during rounds, except if the card type is from a different round",
// amended by D496: "they cannot be purchased when a round of that type is being played and, of course, after the last
// round of its kind … the staff can sell it any moment"):
// - while a round is being played, the card type it plays is `unavailable` («Durant la quina») to customers only
//   (`audience: 'customers'`: the players' phones; comandes's members sell it as available) while a later round of
//   that type remains; in the last round of its kind (Quina 10, the Quina Especial) to everyone, staff included, since a
//   card sold then plays nothing more (the lead's call, 4 Dec); another type sells;
// - otherwise a type sells at the coming round's price (D61, protocol roundCardPrice); before the night, Quina 1's;
// - a type no round from the coming one on plays is off sale: normal cards after Quina 10, the especial card once the
//   Especial has started (D192's order: Quines 1–5, the Desgraciat, the Descans, Quines 6–10, the Especial);
// - after the night (the end screen), both are off sale.
// Off sale for good (no round left, or after the night) is off sale to everyone, staff included: a card is useless then.
// With its price goes its price label (comandes ADR 0013, the user's wording): «Des de la Quina N», N the first regular
// Quina the card plays from the round its price is for, so phones and the bar see why a normal card costs less as the
// night goes on. A fixed price (the especial card, D81: one card plays the Desgraciat and the Quina Especial) names the
// rounds it still plays instead: «Desgraciat i Quina Especial», then «Només la Quina Especial».
import { defaultCardType, roundCardPrice, roundCardType, type CardTypePrice, type GamePlan, type GameRecord, type RoundKind } from '@quina/protocol';
import { PRICE_LABEL, ROUND_NAMES, SALE_REASONS, type RoundName } from './strings.ts';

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

/**
 * comandes's availability for a card entry (its domain.md › Menu entry), as far as quina sets it. `audience: 'customers'`:
 * off sale to the players' phones only (D496); without it, to everyone.
 */
export type SaleAvailability = { kind: 'available' } | { kind: 'unavailable'; reason: string; audience?: 'customers' };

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
  /**
   * The label that goes with the price (comandes ADR 0013): «Des de la Quina N» for a price by the regular rounds still
   * to play (`perRegularRound`), N the first regular Quina of this type from `priceRound` on (regularQuinaFrom); null for
   * a fixed price, and with no price (nothing is sent then: the label goes only with a price).
   */
  priceLabel: string | null;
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
  const none = { priceRound: null, priceCents: null, priceLabel: null };
  if (moment.kind === 'over') return { cardType, why: 'over', availability: unavailable(SALE_REASONS.offSale), ...none };
  const from = moment.kind === 'playing' ? moment.round + 1 : moment.comingRound;
  const left = plan.rounds.some((r) => r.number >= from && roundCardType(r) === cardType);
  const priceRound = left ? from : null;
  const priceCents = priceRound !== null && price ? roundCardPrice(plan, priceRound, price) : null;
  const priceLabel = priceRound !== null && priceCents !== null ? labelOf(plan, priceRound, cardType, price) : null;
  if (moment.kind === 'playing' && moment.cardType === cardType) {
    // The staff sell it while a later round of its type remains; in its last round it plays nothing more.
    const availability: SaleAvailability = left
      ? { kind: 'unavailable', reason: SALE_REASONS.playing, audience: 'customers' }
      : { kind: 'unavailable', reason: SALE_REASONS.playing };
    return { cardType, why: 'playing', availability, priceRound, priceCents, priceLabel };
  }
  if (!left) return { cardType, why: 'noRoundsLeft', availability: unavailable(SALE_REASONS.offSale), ...none };
  return { cardType, why: 'onSale', availability: { kind: 'available' }, priceRound, priceCents, priceLabel };
}

/**
 * A price's label: «Des de la Quina N» for a price by the regular rounds (the default rule); for a fixed one, the rounds
 * the card still plays (fixedLabel). At most 40 characters (comandes's LIMITS.priceLabel): a longer one is none.
 */
function labelOf(plan: Pick<GamePlan, 'rounds'>, priceRound: number, cardType: string, price: CardTypePrice | null): string | null {
  if (price?.priceRule === 'fixed') return fixedLabel(plan, priceRound, cardType);
  const quina = regularQuinaFrom(plan, priceRound, cardType);
  return quina === null ? null : PRICE_LABEL.fromQuina(quina);
}

/** The longest label comandes takes (its LIMITS.priceLabel). */
const MAX_PRICE_LABEL = 40;

/**
 * A fixed-price card's label: the rounds of `cardType` from round `from` on, by their screen names, in the plan's order
 * (D81: the 2026 special card, «Desgraciat i Quina Especial» before the Desgraciat, «Només la Quina Especial» after it).
 * None with no round left, or when the names don't fit.
 */
export function fixedLabel(plan: Pick<GamePlan, 'rounds'>, from: number, cardType: string): string | null {
  const rounds = plan.rounds.filter((r) => r.number >= from && roundCardType(r) === cardType).sort((a, b) => a.number - b.number);
  if (rounds.length === 0) return null;
  const label = PRICE_LABEL.plays(rounds.map((r) => roundName(plan, r)));
  return label.length <= MAX_PRICE_LABEL ? label : null;
}

function roundName(plan: Pick<GamePlan, 'rounds'>, round: Pick<GamePlan['rounds'][number], 'number' | 'kind'>): RoundName {
  switch (round.kind) {
    case 'desgraciat':
      return ROUND_NAMES.desgraciat;
    case 'special':
      return ROUND_NAMES.special;
    case 'normal':
      return ROUND_NAMES.normal(1 + plan.rounds.filter((r) => r.kind === 'normal' && r.number < round.number).length);
    default:
      return round.kind satisfies never;
  }
}

/**
 * The Quina number (screens' «Quina N») of the first regular round of `cardType` from round `from` on, or null when
 * none is left. A Quina number counts the plan's normal rounds only (packages/ui/plan.ts quinaNumber, the same rule: the
 * cloud doesn't import the screens' helpers): in the 2026 plan (D192) round 7, after the Desgraciat, is Quina 6. So
 * during the Desgraciat and the Descans a normal card costs Quina 6's price (D403) and says «Des de la Quina 6».
 */
export function regularQuinaFrom(plan: Pick<GamePlan, 'rounds'>, from: number, cardType: string): number | null {
  const regular = plan.rounds.filter((r) => r.kind === 'normal');
  const first = regular.filter((r) => r.number >= from && roundCardType(r) === cardType).sort((a, b) => a.number - b.number)[0];
  return first === undefined ? null : 1 + regular.filter((r) => r.number < first.number).length;
}

const unavailable = (reason: string): SaleAvailability => ({ kind: 'unavailable', reason });
