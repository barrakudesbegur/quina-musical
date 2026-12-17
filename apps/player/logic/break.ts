// The phone in a Break (the questions page's Q38, 3 Dec: the user's (b) and note, "While in a break we should not show
// the history/cards tabs. we should show a full screen, well designed, page about the break. show: remaining minutes,
// next round name, time it starts aprox, sponsors logos card price and type (same info as in the projector). dont show
// that the prizes are hidden. you could show what card will play and which not, but all collapsed."). BreakPage draws
// it in Historial | Cartrons' place from what this works out. Pure.
import type { Catalog } from '../../../packages/ui/data/catalog.ts';
import { cardTypeLabel, priceLabel, roundsByCardType, type PrintedCardType } from '../../../packages/ui/data/card-types.ts';
import { cardTurn, type CardTurn } from '../../../packages/ui/data/card-turn.ts';
import { cardPriceOf } from '../../../packages/ui/data/card-prices.ts';
import { roundCardType, type CardPrices } from '@quina/protocol';
import type { PublicPlan } from '../../../packages/ui/plan.ts';
import type { PublicRound, PublicState, RoundKind } from '../feed/public.ts';
import type { SavedCard } from './storage.ts';
import { cardViews, currentRound, roundKindOf, roundNameOf } from './view.ts';

/** The coming round's card, as the projector's Break shows its price (D61): the type's name and colour, the Especial's
 * star (its type plays the Quina Especial), and its price on comandes as the projector writes it («15 €»). */
export interface BreakPrice {
  type: string;
  /** «Cartró normal» (card-types.json). */
  name: string;
  /** The type's pastel, for its MiniCard. */
  color: string;
  star: boolean;
  /** «15 €», «7,50 €». */
  amount: string;
}

export interface BreakPage {
  /** The round after the Break: its number, kind and name («Quina 4», «Quina Especial»). */
  round: { number: number; kind: RoundKind; name: string };
  /** The page stands in for a later round's Intro (introLook), not a Break: an Intro isn't a «Descans», so the page's
   * title is that round's name, and it has no countdown card (no end, and the round already named above). */
  intro: boolean;
  /** The Break's guide end (the console's «Acaba a les», which the presenters move): when the round should start. Null
   * until the Break's data has come with its scene. */
  endAtMs: number | null;
  /** When the Break began: the ring empties from here to `endAtMs`. Null from an older cloud or engine (a full ring). */
  sinceMs: number | null;
  price: BreakPrice | null;
  /** The coming round plays the normal card's other side (Quina 6, from the plan: card-turn.ts): «Gireu el cartró!». Null
   * on every other round, and on a phone whose cards all rest in it (only special cards: none of them turns). */
  turn: CardTurn | null;
  /** The phone's cards that play the coming round (its card type, its side), and those that don't, in the phone's order. */
  playing: SavedCard[];
  resting: SavedCard[];
}

/**
 * The home during a round's Intro, while the presenters present the round and its prizes (the user, 4 Dec: "In the
 * player app homescreen, dont show the prizes. remove that. on the first round you can simply keep showing what was
 * before, with the top part updated. and in the other rounds, same as the break"): the night's first round keeps the
 * doors' welcome (`welcome`), every other round shows the Break page for it (`break`). The header says the presenters
 * are speaking (AppHeader). Null outside an Intro, and once its Shuffle runs (the round's name and the fan of cards).
 */
export function introLook(state: PublicState | null, plan: PublicPlan | null): 'welcome' | 'break' | null {
  if (state?.scene !== 'roundStart' || !state.intro || state.shuffle) return null;
  return state.intro.round === (plan?.rounds[0]?.number ?? 1) ? 'welcome' : 'break';
}

/**
 * What the Break page shows, or null outside a Break (and a round's Intro after the first, introLook). The round after
 * it is the Break's `nextRound` (until the Break's data comes with its scene: the one after the round just played); in
 * an Intro, the round introduced, with no end to count down to. A card plays it as the home's cards view would have it
 * in that round (logic/view.ts cardViews): its printed type is the round's and it has the round's side.
 */
export function breakPage(state: PublicState | null, plan: PublicPlan | null, catalog: Catalog | null, cards: readonly SavedCard[], prices: CardPrices | null): BreakPage | null {
  const intro = introLook(state, plan) === 'break' ? (state?.intro ?? null) : null;
  if (!state || (state.scene !== 'interval' && !intro)) return null;
  const number = intro ? intro.round : (state.interval?.nextRound ?? (currentRound(state)?.number ?? 0) + 1);
  const kind = roundKindOf(number, state, plan);
  const planned = plan?.rounds.find((r) => r.number === number);
  const cardType = intro?.cardType ?? planned?.cardType;
  const side = intro?.side ?? planned?.side;
  const coming: PublicRound = {
    number,
    kind,
    ...(cardType ? { cardType } : {}),
    ...(side ? { side } : {}),
    startedAtMs: 0,
    lineConfirmed: false,
    ended: false,
    landings: [],
  };
  const views = cardViews(cards, catalog, coming);
  const playing = views.filter((v) => v.valid).map((v) => v.saved);
  const interval = intro ? null : state.interval;
  return {
    round: { number, kind, name: roundNameOf(number, state, plan) },
    intro: intro !== null,
    endAtMs: interval?.guideEndMs ?? null,
    sinceMs: interval?.sinceMs ?? null,
    price: breakPrice(plan, number, catalog?.cardTypes ?? [], prices),
    turn: playing.length || !views.length ? cardTurn(plan?.rounds ?? [], number, catalog?.cardTypes ?? []) : null,
    playing,
    resting: views.filter((v) => !v.valid).map((v) => v.saved),
  };
}

/**
 * The coming round's card at its price on comandes now (the user, 4 Dec 2026: "make sure they use the prices from
 * comandes"; packages/ui/data/card-prices.ts, the projector's Break's own), or null: no such round, comandes not read or
 * not linked, or the card off sale there (during its round's Intro, «Durant la quina»). card-types.json gives its name
 * and colour, never its price.
 */
export function breakPrice(plan: PublicPlan | null, number: number, types: readonly PrintedCardType[], prices: CardPrices | null): BreakPrice | null {
  const round = plan?.rounds.find((r) => r.number === number);
  if (!plan || !round) return null;
  const type = roundCardType(round);
  const amount = priceLabel(cardPriceOf(prices, type));
  if (amount === null) return null;
  const label = cardTypeLabel(type, types);
  const star = roundsByCardType(plan.rounds).some((t) => t.type === type && t.special);
  return { type, name: label.name, color: label.color, star, amount };
}

/**
 * The ring's minutes, as the projector's Break ring and the console's (F31, F51): the minutes left, whole and rounded
 * up, so the last minute reads 1, never «<1»; null once the time is up («Ara»; minutes again if the presenters move the
 * end later).
 */
export function breakMinutesLeft(endAtMs: number, nowMs: number): number | null {
  const leftMs = endAtMs - nowMs;
  return leftMs > 0 ? Math.ceil(leftMs / 60_000) : null;
}

/**
 * The ring's share still to go, 1 → 0, from the Break's start to its end, as the projector's (ringLeft) and the
 * console's: rounded to 1/1000, so a clock tick writes only when it moves. Null without the start (a full ring).
 */
export function breakRingLeft(sinceMs: number | null, endAtMs: number, nowMs: number): number | null {
  if (sinceMs === null) return null;
  const span = endAtMs - sinceMs;
  if (span <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, (endAtMs - nowMs) / span)) * 1000) / 1000;
}
