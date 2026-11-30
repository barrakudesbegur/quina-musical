// The claim pad (D110, D126; boards Consola-Comprovacio-Ritme ①, -Casos ⑤): the presenter types a number, and
// «+ Candidat» turns it into a chip; «Comprovar» claims every chip (and the number still typed), in that order, for one
// prize, of the kind the show is at (show-data.ts claimKind: the pad never asks, F13). A number that isn't a printed card is refused here, in private: it stays
// typed, in red, and nothing reaches the engine. The console knows the printed numbers from the cards catalogue when
// it has one; without it the engine checks, and its `unknownCard` rejection names the chips to mark. Pure.
import type { CommandFields, ShowState } from '@quina/protocol';
import { padPress, padValue, type PadKey, type PadLimits } from './numpad.ts';
import type { ClaimKind } from './show-data.ts';

/** A claimed number on the pad. */
export interface PadChip {
  cardId: number;
  /** The engine refused it: no printed card has this number (D126). */
  unknown: boolean;
}

export interface ClaimPadState {
  digits: string;
  chips: readonly PadChip[];
  /** The typed number was refused («Aquest cartró no existeix»): it stays typed, in red, until it's edited. */
  refused: boolean;
}

export interface ClaimPadRules extends PadLimits {
  /** Whether a number is a printed card; null when the console has no catalogue (the engine checks). */
  known: (cardId: number) => boolean | null;
  /** The most cards one claim takes (the `claim` command's `cardIds`). */
  maxCards: number;
}

export const openPad = (): ClaimPadState => ({ digits: '', chips: [], refused: false });

/** A key on the pad: the typed number changes, and a refusal's red goes. */
export const padKey = (pad: ClaimPadState, key: PadKey, rules: ClaimPadRules): ClaimPadState => ({ ...pad, digits: padPress(pad.digits, key, rules), refused: false });

/** What adding the typed number does: nothing typed, a chip, already a chip, the pad is full, or refused. */
export type AddOutcome = 'empty' | 'added' | 'duplicate' | 'full' | 'unknown';

/** «+ Un altre»: the typed number becomes a chip (and the field empties), unless no printed card has it. */
export function addTyped(pad: ClaimPadState, rules: ClaimPadRules): { pad: ClaimPadState; outcome: AddOutcome } {
  const value = padValue(pad.digits, rules);
  if (value === null) return { pad, outcome: 'empty' };
  if (rules.known(value) === false) return { pad: { ...pad, refused: true }, outcome: 'unknown' };
  if (pad.chips.some((c) => c.cardId === value)) return { pad: { ...pad, digits: '', refused: false }, outcome: 'duplicate' };
  if (pad.chips.length >= rules.maxCards) return { pad, outcome: 'full' };
  return { pad: { ...pad, digits: '', refused: false, chips: [...pad.chips, { cardId: value, unknown: false }] }, outcome: 'added' };
}

export const removeChip = (pad: ClaimPadState, cardId: number): ClaimPadState => ({ ...pad, chips: pad.chips.filter((c) => c.cardId !== cardId) });

/** The claim «Comprovar» sends, of `kind`: every chip, then the number still typed; null when there's nothing to claim,
 * or a number is refused (typed, or a chip the engine named). */
export function padClaim(pad: ClaimPadState, rules: ClaimPadRules, kind: ClaimKind): CommandFields['claim'] | null {
  const added = addTyped(pad, rules);
  if (added.outcome === 'unknown' || added.outcome === 'full' || pad.refused) return null;
  const chips = added.pad.chips;
  if (chips.length === 0 || chips.some((c) => c.unknown)) return null;
  const cardIds = chips.map((c) => c.cardId);
  return cardIds.length === 1 ? { cardId: cardIds[0], kind } : { cardIds, kind };
}

/** The cards a claim names, in order. */
export const claimedCards = (claim: CommandFields['claim']): number[] => claim.cardIds ?? (claim.cardId === undefined ? [] : [claim.cardId]);

/**
 * The engine refused the claim as `unknownCard` (D126): its `detail` lists the numbers ("999,1204"). The pad comes
 * back with the claim's cards as chips, those marked; the presenter removes or retypes them.
 */
export function padAfterUnknown(claim: CommandFields['claim'], detail: string | null | undefined): ClaimPadState {
  const unknown = new Set((detail ?? '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0));
  return { digits: '', refused: false, chips: claimedCards(claim).map((cardId) => ({ cardId, unknown: unknown.has(cardId) })) };
}

// ---- F8: no song lands while the pad is open ------------------------------------------------------------------
// The pad keeps the round in Aguanta, the Stay (`hold {duck: false}`: the song plays on at full volume and nothing
// lands, as the presenters' Aguanta does; opening the pad still never turns Parlem on, D363): as it opens over a round
// in play, and again whenever the round is let go while it's still open (Parlem tapped off on the pad, the remote's B
// let go, another console's Aguanta tapped off). Already held (Parlem, Aguanta, Pausa) it asks for nothing, and in a
// Check or a Celebration nothing lands by itself. Closing the pad without a claim lets its Aguanta go; a claim's Check
// takes the round over from it. F74: the finalists' pad («Final a l'escenari», «+ Finalista») holds the round the same
// way, and sending the finalists lets its Aguanta go as closing it does (the finale changes nothing about the Hold).

/** The pad's Aguanta. */
export const PAD_HOLD: CommandFields['hold'] = { on: true, duck: false };

/** What the pad did about the round's Hold. */
export interface PadHold {
  /** The pad put the round in Aguanta: closing it without a claim lets that go. */
  held: boolean;
  /** Its Aguanta was asked for and no Hold has shown since: it isn't asked for again until one has. */
  asked: boolean;
}

export const NO_PAD_HOLD: PadHold = Object.freeze({ held: false, asked: false });

/**
 * A snapshot (or the pad opening): whether to ask for the pad's Aguanta now, and what the pad remembers after.
 * `open`: a pad is open on this console (the claim pad, or the finalists' pad).
 */
export function padHoldAfter(state: ShowState, memory: PadHold, open: boolean): { ask: boolean; memory: PadHold } {
  // A claim's Check took over, or another scene: the pad holds nothing any more.
  if (state.scene !== 'play') return { ask: false, memory: NO_PAD_HOLD };
  // Held (the pad's Aguanta, Parlem, Pausa): nothing to ask; a later let-go asks again.
  if (state.status === 'hold' || state.pause !== null) return { ask: false, memory: memory.asked ? { ...memory, asked: false } : memory };
  const wouldPlay = state.status === 'playing' || state.status === 'transition';
  if (!open || memory.asked || !wouldPlay) return { ask: false, memory };
  return { ask: true, memory: { held: true, asked: true } };
}

/**
 * Closing the pad without a claim (or the claim refused): what lets its Aguanta go, so the round plays on as before; a
 * Hold the presenters chose since (Parlem) stays. One asked for and not seen yet goes too: the engine takes the two in
 * order.
 */
export function padReleaseCommand(state: ShowState | null, memory: PadHold): CommandFields['hold'] | null {
  if (!memory.held || !state || state.scene !== 'play' || state.pause !== null) return null;
  if (memory.asked) return { on: false };
  return state.status === 'hold' && state.hold?.ducked === false ? { on: false } : null;
}
