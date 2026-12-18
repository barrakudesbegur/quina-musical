// What the cloud does with one of comandes's webhooks: which of comandes's environments signed it (verifyFromEither),
// which order changes need a push decided (changeRoute), and whether a push is still worth sending for a change made then
// (stillWorthPushing). Pure. Which push an order's change sends is order-parts.ts's (orders arrive in parts, comandes
// ADR 0010), by the webhook's `change.type` (the event log entry behind it, webhooks.md › data.change):
// - order.ready → «ready» (pickup: come to the bar; delivery: a waiter will bring it, no sooner than order.taken says);
// - order.ticket_ready (an order.updated) → a pickup's part ready: «passa a recollir», naming its lines;
// - order.taken → «on its way»: the lines a member took (ADR 0012, each line's own `taken`), the part's push while
//   other lines are still to come;
// - order.lines_handed_over (an order.updated) → a quiet update «ja en tens una part», when the phone was told of it;
// - order.ticket_unready, order.unready (order.updated) → «preparing», or a quiet update to what's still true;
// - order.line_removed, order.line_given_away (order.updated) → a quiet update when the words change;
// - order.handover_changed (an order.updated, comandes 18b3e12) → a pickup a member brings instead (D497): «La 23: te la
//   portem», where to, and «No t'hem vist» when it had waited ready; what was taken with it says no «de camí»;
// - order.cancelled → «cancelled» (the bar's reason stays in the app);
// - order.handed_over (the last part), order.expired → nothing (recorded, so an older change arriving late is stale);
// - order.payment_updated → nothing, and not recorded: money moves no line, and one command's payment webhook (seq N+1)
//   arriving before its part's (seq N) must not make that one stale;
// - order.held (comandes ADR 0018, 18 Dec) → «La 23: ara passem a cobrar-te» when a member held it; order.released (let
//   through, or paid), order.handover_payment_changed (how they'll pay at handover) and the members-only
//   order.hold_claimed, order.hold_reminded → nothing, and not recorded, as money: no line moves;
// - a first order.placed → nothing, unless it's ready at once (cards only: «ready»).
// The push itself is decided on the order as comandes has it now (comandes.ts readOrder, with the secret key: its lines
// and their names), not on the change: one command sends several webhooks, and a retried one can come late. A webhook
// from a comandes before `change` (6aebd48) goes by its type as before: each order type is decided.
import type { OrderChange } from '../../../../packages/comandes/index.ts';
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

/**
 * What an order webhook's change needs (webhooks.md › data.change): `decide`, record it and decide its push on the
 * order (order-parts.ts); `record`, record it (it orders the webhooks after it) but no push can follow, so the order
 * isn't read nor its push decided; `skip`, neither (money only). A webhook without `change` (a comandes before it), and
 * a change type this cloud doesn't know, are decided.
 */
export type ChangeRoute = 'decide' | 'record' | 'skip';

export function changeRoute(change: OrderChange | null): ChangeRoute {
  if (change === null) return 'decide';
  if (SKIPPED_CHANGES.has(change.type)) return 'skip';
  return RECORDED_CHANGES.has(change.type) ? 'record' : 'decide';
}

/** Money only: no line moves. */
const SKIPPED_CHANGES: ReadonlySet<OrderChange['type']> = new Set([
  'order.payment_updated',
  'order.released',
  'order.handover_payment_changed',
  'order.hold_claimed',
  'order.hold_reminded',
]);
/** The order closed with nothing to tell: the last part handed over, or never paid. */
const RECORDED_CHANGES: ReadonlySet<OrderChange['type']> = new Set(['order.handed_over', 'order.expired']);
