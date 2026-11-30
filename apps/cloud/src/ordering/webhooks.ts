// What the cloud does with one of comandes's order webhooks, once it is verified, new and in order: which push it sends
// the phones that follow the order's customer, if any. Pure.
//
// Pushes (comandes's domain.md › Notifications: the customer hears «ready», «on its way» and a cancellation):
// - order.ready → «ready» (pickup: come to the bar; delivery: a waiter will bring it, no sooner than order.taken says);
// - order.taken → «on its way» (a member took a ready delivery);
// - order.cancelled → «cancelled» (the bar's reason stays in the app);
// - an order back to placed after it was ready (a station undid «ready»; comandes sends it as order.updated, «any other
//   change», or order.placed) → «preparing», so the ready notification is replaced and nobody walks to the bar for
//   nothing. A first order.placed pushes nothing: the phone placed it and shows it.
// - order.handed_over, order.payment_updated, order.expired and any other order.updated push nothing: the customer is
//   at the bar, it's money, or nothing the customer waits for.
import type { OrderStatus, OrderSummary, OrderWebhookType } from '../../../../packages/comandes/index.ts';
import type { OrderPushStatus } from '../../../../packages/protocol/order-push.ts';
import { ORDER_PUSHES } from './push-config.ts';

/** The push a new webhook sends, given the order's status before it (null: the cloud hadn't heard of the order). */
export function pushFor(type: OrderWebhookType, order: OrderSummary, before: OrderStatus | null): OrderPushStatus | null {
  switch (type) {
    case 'order.ready':
      return order.status === 'ready' ? 'ready' : null;
    case 'order.taken':
      return order.status === 'ready' ? 'onItsWay' : null;
    case 'order.cancelled':
      return order.status === 'cancelled' ? 'cancelled' : null;
    case 'order.placed':
    case 'order.updated':
      return order.status === 'placed' && before === 'ready' ? 'preparing' : null;
    case 'order.handed_over':
    case 'order.payment_updated':
    case 'order.expired':
      return null;
    default: {
      const unknown: never = type;
      throw new Error(`no push rule for ${String(unknown)}`);
    }
  }
}

/** Whether a change made at `atMs` is still worth pushing at `nowMs`: within its push's TTL (an hour for «ready»). */
export function stillWorthPushing(status: OrderPushStatus, atMs: number, nowMs: number): boolean {
  return nowMs - atMs <= ORDER_PUSHES.ttlSec[status] * 1000;
}
