// What the cloud does with one of comandes's webhooks: which of comandes's environments signed it (verifyFromEither),
// and whether a push is still worth sending for a change made then (stillWorthPushing). Pure. Which push an order's
// change sends is order-parts.ts's (orders arrive in parts, comandes ADR 0010):
// - order.ready → «ready» (pickup: come to the bar; delivery: a waiter will bring it, no sooner than order.taken says);
// - order.taken → «on its way» (a member took a ready delivery);
// - order.cancelled → «cancelled» (the bar's reason stays in the app);
// - a pickup's part ready, a delivery's part taken → the part's push, naming the products; a part handed over with more
//   to come → a quiet update; something made not ready again → «preparing» (or a quiet update to what's still true);
// - order.handed_over (the last part), order.payment_updated, order.expired, a first order.placed → nothing.
// A part's moves come as order.updated (placed after placed, ready after ready) or order.taken on a placed order, whose
// summary has no lines: the cloud reads the order (comandes.ts readOrder) to tell them apart.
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

/** Whether a change made at `atMs` is still worth pushing at `nowMs`: within its push's TTL (an hour for «ready»). */
export function stillWorthPushing(status: OrderPushStatus, atMs: number, nowMs: number): boolean {
  return nowMs - atMs <= ORDER_PUSHES.ttlSec[status] * 1000;
}
