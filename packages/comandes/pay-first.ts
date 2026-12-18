/**
 * Orders collected before they're prepared, and the cash a customer is likely to pay with (comandes's ADR 0018): the same
 * functions as @comandes/domain's pay-first.ts (`startsOnHold`, `changeToBring`) and change.ts (`likelyCash`) at the
 * pin (b7981dc), and where a held order is collected (its customer app's rule). Check them against its source at each
 * re-sync. Pure.
 */
import type { Handover, HandoverPayment, Order, PayFirst } from './schemas.ts';

/**
 * Where a held order's money is collected: where the customer is when the order says it (a delivery, or a pickup with
 * a `destination`: «Ara passem a cobrar-te»), else at the bar («Paga-la a la barra»). comandes's customer app says
 * the same, its Cistella included.
 */
/**
 * Whether the order waits, or waited, for its money before it's prepared: on hold, or let through by its payment
 * (`releasedAt`, and paid). Then «Pagada» is a step of its own. One the bar let through unpaid has no such step.
 * comandes's customer app `paidFirst` (apps/customer/src/lib/orders.ts, 4e997f2).
 */
export function paidFirst(order: Pick<Order, 'hold' | 'releasedAt' | 'paymentState'>): boolean {
  if (order.hold !== undefined) return true;
  return order.releasedAt !== undefined && (order.paymentState === 'paid' || order.paymentState === 'nothingDue');
}

export function collectedWhereTheyAre(handover: Handover): boolean {
  return handover.kind === 'delivery' || (handover.kind === 'pickup' && handover.destination !== undefined);
}

/**
 * Whether a customer's order paid at handover starts on hold. What their other open orders still owe counts too
 * (availability.ts `openUnpaidBalances`), so a big order split into small ones waits like a big one. Asked before
 * ordering, to say so. Comandes holds no order with nothing to prepare (only bingo cards): the caller knows that.
 * No policy (an older comandes), or a mode this client doesn't know: no.
 */
export function startsOnHold(policy: PayFirst | undefined, order: { readonly totalCents: number; readonly openUnpaidBalances: readonly number[] }): boolean {
  if (policy === undefined || order.totalCents <= 0) return false;
  switch (policy.mode) {
    case 'never':
    case 'unknown':
      return false;
    case 'always':
      return true;
    case 'above':
      return order.openUnpaidBalances.reduce((sum, cents) => sum + cents, 0) + order.totalCents > policy.aboveCents;
    default:
      return policy.mode satisfies never;
  }
}

/**
 * The change to bring, when they said what they'll pay with: 0 for the exact amount. Undefined when they didn't say, or
 * when it no longer covers what's owed (a line was added): the member asks.
 */
export function changeToBring(payment: HandoverPayment | undefined, balanceCents: number): number | undefined {
  if (payment?.method !== 'cash' || payment.cashCents === undefined || payment.cashCents < balanceCents) return undefined;
  return payment.cashCents - balanceCents;
}

/** The notes people pay a bar with. A 5 € note is left out: with one, the change is coins any member has. */
const WALLET_NOTES = [1000, 2000, 5000] as const;

/**
 * What a customer who pays cash at handover is likely to pay with, besides the exact amount: one note or two that cover
 * it, with neither to spare (22 € → 30, 40 or 50). At most three, smallest first; none above 100 €, where the member
 * asks.
 */
export function likelyCash(amountCents: number): readonly number[] {
  const sums = new Set<number>();
  for (const note of WALLET_NOTES) {
    if (note > amountCents) sums.add(note);
    for (const other of WALLET_NOTES) {
      const sum = note + other;
      if (other <= note && sum > amountCents && note <= amountCents && other <= amountCents) sums.add(sum);
    }
  }
  return [...sums].toSorted((a, b) => a - b).slice(0, 3);
}
