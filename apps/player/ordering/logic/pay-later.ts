// «Efectiu» or «Datàfon» for an order left unpaid (17 Dec 2026, the user: "i couldnt mark edit the order to pay later or change
// payment method"; UX.md § 3.5, § 4.5, § 4.7), pure: what comandes's answer to `POST …/pay-at-handover` means here. The
// order goes to the bar now, with its number, to pay when it's handed over; the store does the I/O (`payAtHandover`),
// pay/flow.svelte.ts the button. Repeating it is safe, so a lost answer is simply sent again.
import type { ComandesError, Order } from '../../../../packages/comandes/index.ts';
import type { PayFailure } from './checkout.ts';

export type HandoverSwitch =
  /** Placed, to pay at the handover: the number's reveal, the steps, the pill, as any order placed so. */
  | { readonly kind: 'placed' }
  /** Its payment had come through meanwhile: the paid moment. */
  | { readonly kind: 'paid' }
  /** It isn't waiting any more (expired, cancelled): read it again, its page says it. */
  | { readonly kind: 'changed' }
  /** It still waits to be paid; `failure` says why. */
  | { readonly kind: 'refused'; readonly failure: PayFailure };

const refused = (kind: 'notSent' | 'failed' | 'closed' | 'blocked' | 'unpaidLimit'): HandoverSwitch => ({ kind: 'refused', failure: { kind } });

/** The order as comandes gave it back: placed now, or as it was already. */
export function switchedTo(order: Pick<Order, 'status' | 'paymentState'>): HandoverSwitch {
  switch (order.status) {
    case 'placed':
    case 'ready':
    case 'handedOver':
      return { kind: order.paymentState === 'paid' ? 'paid' : 'placed' };
    case 'cancelled':
    case 'expired':
      return { kind: 'changed' };
    case 'awaitingPayment':
    case 'unknown':
      return refused('failed');
    default:
      return order.status satisfies never;
  }
}

/** A refusal, or no answer. */
export function switchRefused(error: ComandesError): HandoverSwitch {
  switch (error.kind) {
    case 'network':
      return refused('notSent');
    case 'aborted':
    case 'badResponse':
      return refused('failed');
    case 'problem': {
      const { code } = error.problem;
      if (code === 'invalidTransition' || code === 'notFound') return { kind: 'changed' };
      if (code === 'eventNotOpen') return refused('closed');
      if (code === 'customerBlocked' || code === 'forbidden') return refused('blocked');
      return refused(code === 'unpaidLimitReached' ? 'unpaidLimit' : 'failed');
    }
    default:
      return error satisfies never;
  }
}
