// The Desgraciat round's small view on the phone (StandTiles; ANIMATIONS.md › The Desgraciat round › Player app,
// `card-fall`, `card-sort`): with 2+ playing cards, each is a tile with its own nino, the standing ones first and the
// fallen under «Asseguts». Pure and tested (apps/show/tests/ui/player/stand-order.test.ts):
// - `standOrder`: the two lists. Standing cards in the player's own order (they all have the same chances); the fallen
//   the latest to fall first (cards that fell on the same song keep the player's order).
// - `placement`: when a card that just fell leaves for the fallen. It falls where it stands and stays there `holdMs`
//   (the eye sees which one fell), then goes; a card that stands up again («Enrere» undid its landing) goes back at once.
// - `standCount`: which of the count's four sentences the line over the cards says (all, some, one, none).
// - `standPose`: each playing card's nino, as the projector's finalists (packages/rules/finale.ts FINALE_POSES): by the
//   card's place among the phone's playing cards, so it keeps its pose all round long and no two share one up to 8.
import { FINALE_POSES, type FinalePose } from '../../../packages/rules/finale.ts';
import type { StandEntry } from './desgraciat.ts';

export interface StandOrder {
  /** The standing list: those that stand, and those that fell but are still shown where they stood. */
  up: number[];
  /** The fallen list («Asseguts»), the latest first. */
  down: number[];
}

/** The two lists, given the fallen cards already `placed` among the fallen. */
export function standOrder(cards: readonly StandEntry[], placed: ReadonlySet<number>): StandOrder {
  const gone = cards.filter((c) => c.stand?.fall && placed.has(c.cardId));
  const isGone = new Set(gone.map((c) => c.cardId));
  return {
    up: cards.filter((c) => !isGone.has(c.cardId)).map((c) => c.cardId),
    // A stable sort: the same landing keeps the player's order.
    down: gone.toSorted((a, b) => (b.stand?.fall?.position ?? 0) - (a.stand?.fall?.position ?? 0)).map((c) => c.cardId),
  };
}

export interface PlacementInput {
  /** The phone's fallen cards now. */
  fallen: readonly number[];
  /** Those already among the fallen. */
  placed: ReadonlySet<number>;
  /** When the phone first saw each fallen card fall (its show clock, ms); a card missing here is placed at once. */
  seenAtMs: ReadonlyMap<number, number>;
  nowMs: number;
  /** How long a fall stays in place first (0 with reduced motion: the cards re-sort at once). */
  holdMs: number;
}

export interface Placement {
  /** The fallen cards among the fallen now: `placed` itself when nothing changed. */
  placed: ReadonlySet<number>;
  /** When to look again (a fall still held in place), or null. */
  wakeInMs: number | null;
}

/** Which fallen cards are among the fallen now: those placed before and still fallen, and every fall whose hold is
 * over (falls on the same landing go together). A card that stands again leaves at once. */
export function placement({ fallen, placed, seenAtMs, nowMs, holdMs }: PlacementInput): Placement {
  const next = new Set<number>();
  let wake: number | null = null;
  for (const id of fallen) {
    const seen = seenAtMs.get(id);
    const due = placed.has(id) || seen === undefined || nowMs - seen >= holdMs;
    if (due) next.add(id);
    else wake = Math.min(wake ?? Infinity, seen + holdMs - nowMs);
  }
  const same = next.size === placed.size && [...next].every((id) => placed.has(id));
  return { placed: same ? placed : next, wakeInMs: wake };
}

/** Which sentence the count says: every card stands, some do, one does, none does. */
export type StandCountKind = 'all' | 'some' | 'one' | 'none';

export interface StandCount {
  kind: StandCountKind;
  standing: number;
  total: number;
}

export function standCount(standing: number, total: number): StandCount {
  const kind: StandCountKind = standing <= 0 ? 'none' : standing >= total ? 'all' : standing === 1 ? 'one' : 'some';
  return { kind, standing: Math.max(0, standing), total };
}

/** The nino of the card in place `index` (0-based) among the phone's playing cards, in the player's order. */
export const standPose = (index: number): FinalePose => FINALE_POSES[Math.max(0, Math.floor(index)) % FINALE_POSES.length];

/** How many elements one card that changes list animates in `card-sort`: its place, its tile's size, its header, its
 * words, its mark. A card that only moves animates one. */
export const SORT_LEAVING_ELEMENTS = 5;

/** A card that moves in `card-sort`. */
export interface SortMove {
  cardId: number;
  /** It changes list (fell, or stood up again): it changes size too. */
  leaving: boolean;
  /** Where it was or where it goes is on the screen. */
  seen: boolean;
}

/**
 * The moves that glide, within the phone budget (PLAYER_CONFIG.maxAnimated): the cards on the screen that change list
 * first, then those that only move, in order; the others jump (off the screen, nobody sees them go).
 */
export function sortBudget(moves: readonly SortMove[], maxAnimated: number): Set<number> {
  const glide = new Set<number>();
  let room = maxAnimated;
  for (const m of [...moves.filter((m) => m.seen && m.leaving), ...moves.filter((m) => m.seen && !m.leaving)]) {
    const cost = m.leaving ? SORT_LEAVING_ELEMENTS : 1;
    if (cost > room) continue;
    glide.add(m.cardId);
    room -= cost;
  }
  return glide;
}
