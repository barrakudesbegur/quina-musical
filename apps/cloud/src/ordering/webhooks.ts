// What the cloud does with one of comandes's webhooks: which of comandes's environments signed it (verifyFromEither),
// and, for an order webhook verified, new and in order, which push it sends the phones that follow the order's
// customer, if any. Pure.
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
// Orders are handed over in parts (comandes ADR 0010, 3 Dec): a part ready, ready no more or handed over while more is
// to come is order.updated with the order still placed or ready, and pushes nothing (placed after placed, ready after
// ready); a delivery taken while only a part is ready is order.taken on a placed order, and pushes nothing either. Only
// the whole order's moves push, each once: comandes sends order.ready / order.handed_over alone when a part's change
// moves the whole order. A delivery taken again for the rest after a part was brought pushes «on its way» again.
import type { OrderStatus, OrderSummary, OrderWebhookType } from '../../../../packages/comandes/index.ts';
import { verifyWebhook, type WebhookHeaders, type WebhookRefusal } from '../../../../packages/comandes/webhooks.ts';
import type { OrderPushStatus } from '../../../../packages/protocol/order-push.ts';
import { ORDER_PUSHES } from './push-config.ts';
import type { ComandesEnvironment } from './secrets.ts';

export interface VerifyFromEitherInput {
  headers: WebhookHeaders;
  body: Uint8Array;
  /** The webhook secrets the Worker has, each with its environment (none missing; production's first). */
  secrets: readonly { environment: ComandesEnvironment; secret: string }[];
  nowSec: number;
}

export type EnvironmentVerification = { ok: true; environment: ComandesEnvironment } | { ok: false; reason: WebhookRefusal };

/**
 * Verifies a webhook with each environment's secret in turn: the environment whose secret it was signed with, or why
 * none took it. The refusal is the one every secret gave (a stale timestamp, missing headers), else `badSignature`:
 * the webhook wasn't signed by either environment.
 */
export async function verifyFromEither({ headers, body, secrets, nowSec }: VerifyFromEitherInput): Promise<EnvironmentVerification> {
  const reasons = new Set<WebhookRefusal>();
  for (const { environment, secret } of secrets) {
    const verified = await verifyWebhook({ headers, body, secret, nowSec });
    if (verified.ok) return { ok: true, environment };
    reasons.add(verified.reason);
  }
  const [only] = reasons;
  return { ok: false, reason: reasons.size === 1 && only !== undefined ? only : 'badSignature' };
}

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
