// How the player pays when it's handed over (18 Dec, comandes's final design for both apps; UX.md § 4.5, § 4.7), pure.
// «Efectiu» or «Datàfon» in «Com pagues?» say it as the order is placed (`handoverPayment` `cash` or `card`). Under
// «Efectiu», «Amb què pagaràs?» (optional): a tile per note and coin, a tap adds one, «−» takes one back, or «Ho tinc
// just»; a live line says the change. Only the total goes (`cashCents`, the contract has no breakdown), too little sent
// as it is. The order page shows the same cards until it's paid (PayOrder), what they said picked.
import type { AskCashAmount, HandoverPayment, SentHandoverPayment } from '../../../../packages/comandes/index.ts';
import { O } from '../strings.ts';
import type { LaterChoice } from './pay-method.ts';
import { euro } from './money.ts';

/**
 * Whether «Amb què pagaràs?» shows (comandes 21f4993, the event's `askCashAmount`, changing live): `always` before
 * ordering (the Cistella, and «Falta pagar-la» before «Pagar quan me la portin») and on the order's page until it's
 * paid; `afterOrdering` only on the order's page; `never` not at all («Efectiu» and «Datàfon» are still asked and saved).
 * Absent (an older comandes) or a value this client doesn't know: `always`.
 */
export function asksCash(ask: AskCashAmount | undefined, where: 'beforeOrdering' | 'orderPage'): boolean {
  switch (ask) {
    case 'never':
      return false;
    case 'afterOrdering':
      return where === 'orderPage';
    case 'always':
    case 'unknown':
    case undefined:
      return true;
    default:
      return ask satisfies never;
  }
}

/** The notes, then the coins, as the tiles show them. */
export const CASH_PIECES = [500, 1000, 2000, 5000, 50, 100, 200] as const;
export type CashPiece = (typeof CASH_PIECES)[number];
/** A note (a long tile) or a coin (a round one). */
export const isNote = (piece: CashPiece): boolean => piece >= 500;
/** At most this many of one piece. */
export const MAX_PIECES = 20;

/** What the player said they'll pay with: «Ho tinc just», or so many of each piece (none: not said). */
export interface CashCount {
  readonly exact: boolean;
  readonly counts: Readonly<Partial<Record<CashPiece, number>>>;
}
export const NO_CASH: CashCount = Object.freeze({ exact: false, counts: Object.freeze({}) });

/** An amount said as a note: «20 €», «0,50 €», «12,50 €» (no cents when there are none). */
export const cashAmount = (cents: number): string => euro(cents).replace(',00', '');

/** Nothing said yet. */
export const cashEmpty = (count: CashCount): boolean => !count.exact && cashTotal(count, 0) === 0;

/** What the player brings: the amount owed for «Ho tinc just», else the pieces' sum. */
export function cashTotal(count: CashCount, amountCents: number): number {
  if (count.exact) return amountCents;
  return CASH_PIECES.reduce((sum, piece) => sum + piece * (count.counts[piece] ?? 0), 0);
}

/** One more of a piece (a tap on its tile): «Ho tinc just» goes. */
export function addPiece(count: CashCount, piece: CashPiece): CashCount {
  const now = count.exact ? 0 : (count.counts[piece] ?? 0);
  return { exact: false, counts: { ...(count.exact ? {} : count.counts), [piece]: Math.min(MAX_PIECES, now + 1) } };
}

/** One fewer (the tile's «−»). */
export function removePiece(count: CashCount, piece: CashPiece): CashCount {
  const now = count.counts[piece] ?? 0;
  if (count.exact || now === 0) return count;
  const { [piece]: _gone, ...rest } = count.counts;
  return { exact: false, counts: now === 1 ? rest : { ...rest, [piece]: now - 1 } };
}

/** «Ho tinc just»: on (the pieces go), or off again. */
export const toggleExact = (count: CashCount): CashCount => (count.exact ? NO_CASH : { exact: true, counts: {} });

/** The live line: «Portes 40 €: et tornem 7,50 €», «Falten 2,50 €», «Just, sense canvi»; null while nothing is said. */
export function cashLine(count: CashCount, amountCents: number): string | null {
  if (cashEmpty(count)) return null;
  const total = cashTotal(count, amountCents);
  if (total === amountCents) return O.cashJust;
  return total > amountCents ? O.cashChange(cashAmount(total), euro(total - amountCents)) : O.cashShort(euro(amountCents - total));
}

/** What comandes keeps: cash, with the total when one was said (too little goes as it is). */
export function cashPayment(count: CashCount, amountCents: number): SentHandoverPayment {
  const total = cashTotal(count, amountCents);
  return total > 0 ? { method: 'cash', cashCents: total } : { method: 'cash' };
}

/** How a handover card is placed: «Efectiu» with what was said, «Datàfon» as the card on the terminal. */
export function handoverPaymentOf(choice: LaterChoice, count: CashCount, amountCents: number): SentHandoverPayment {
  return choice === 'terminal' ? { method: 'card' } : cashPayment(count, amountCents);
}

/**
 * The tiles from what an order says (comandes keeps only the total): «Ho tinc just» when it's what's owed, else the
 * fewest pieces that make it, the biggest first; nothing when nothing was said.
 */
export function cashFrom(payment: HandoverPayment | undefined, amountCents: number): CashCount {
  if (payment?.method !== 'cash' || payment.cashCents === undefined) return NO_CASH;
  if (payment.cashCents === amountCents) return { exact: true, counts: {} };
  let left = payment.cashCents;
  const counts: Partial<Record<CashPiece, number>> = {};
  for (const piece of [...CASH_PIECES].sort((a, b) => b - a)) {
    const n = Math.floor(left / piece);
    if (n > 0) {
      counts[piece] = n;
      left -= n * piece;
    }
  }
  return { exact: false, counts };
}
