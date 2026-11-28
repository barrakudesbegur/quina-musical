// The Check's ribbon (ANIMATIONS.md `check`; D315, D316, D334, D340): the one place a phone shows a Check and its
// result, the same on every phone, the winner's included (there is no Celebration screen on the phones). Pure.
// - While the card is checked: «Comprovant», the card's number on the right.
// - A failed Check: red, «Línia incorrecta!» or «Quina incorrecta!»; it stays until the next Spin starts.
// - A correct Line: green, «Línia correcta!»; it stays until the next Spin starts.
// - A correct Quina: green, «Quina correcta!»; the Desgraciat's end: green, «Tenim desgraciat!»; both stay until the
//   screen changes (the Break, or whatever comes after the Celebration).
// The public Check goes as its scene ends, so the phone keeps the decided ribbon itself (`prev`): a reload while it
// shows brings it back only in the Celebration (from the round's winners), not in play after it.
import { celebrationOf, currentRound } from './view.ts';
import type { PublicState, PublicWinKind } from '../feed/public.ts';

export interface Ribbon {
  round: number;
  cardId: number;
  kind: PublicWinKind;
  result: 'pending' | 'valid' | 'invalid';
  /** When the phone first saw this result, on the cloud's clock: only a Spin starting after it ends the ribbon. */
  sinceMs: number;
}

/** The scenes a round's ribbon lives in: any other one (the Break, the next round's intro, the end) ends it. */
const ROUND_SCENES: ReadonlySet<PublicState['scene']> = new Set(['play', 'check', 'celebration']);

const same = (a: Ribbon, b: Omit<Ribbon, 'sinceMs'>) =>
  a.round === b.round && a.cardId === b.cardId && a.kind === b.kind && a.result === b.result;

/**
 * The ribbon to show now, from the one shown before (`prev`, or null), the public state and the cloud's clock.
 * Returns `prev` itself while nothing changes, so a caller can assign only on a change.
 */
export function nextRibbon(prev: Ribbon | null, state: PublicState | null, nowMs: number): Ribbon | null {
  if (!state) return null;
  const check = state.check;
  if (check) {
    const next = { round: check.round, cardId: check.cardId, kind: check.kind, result: check.result };
    return prev && same(prev, next) ? prev : { ...next, sinceMs: nowMs };
  }
  if (prev && prev.result !== 'pending' && lasts(prev, state, nowMs)) return prev;
  // The Celebration's prize (a phone that opens in it, or a Check it didn't see decided): the winner's card, green.
  const won = celebrationOf(state);
  if (won) {
    const next = { round: won.round, cardId: won.cardIds[won.cardIds.length - 1], kind: won.kind, result: 'valid' as const };
    return prev && same(prev, next) ? prev : { ...next, sinceMs: nowMs };
  }
  return null;
}

/** A decided ribbon stays: in its round's scenes; a failed Check's and a Line's only until the next Spin starts. */
function lasts(ribbon: Ribbon, state: PublicState, nowMs: number): boolean {
  if (!ROUND_SCENES.has(state.scene) || currentRound(state)?.number !== ribbon.round) return false;
  const untilSpin = ribbon.result === 'invalid' || ribbon.kind === 'line';
  const spin = state.spin;
  return !(untilSpin && spin && spin.startAtMs > ribbon.sinceMs && nowMs >= spin.startAtMs);
}
