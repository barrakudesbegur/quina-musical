// The body of comandes's webhooks, as the cloud reads it: from comandes's contract draft (barrakudesbegur/comandes
// 044296d, packages/contract/src/realtime/webhooks.ts, resources/order.ts › OrderSummary, and @comandes/domain's
// event-log.ts and ids.ts). Only what the receiver uses is checked; other fields pass unread, so comandes may add some
// (its /v1 only adds things). Fields without a value are left out, never null. At integration this file gives way to
// packages/comandes's shared schemas, which the client and the mock use too.
import { z } from 'zod';

/** comandes's ids: a prefix, then a ULID in lowercase Crockford base32 (@comandes/domain ids.ts › idPattern). */
export const comandesId = (prefix: 'evt' | 'ord' | 'cus'): z.ZodString => z.string().regex(new RegExp(`^${prefix}_[0-7][0-9a-hjkmnp-tv-z]{25}$`, 'u'), `a ${prefix}_ id`);

/** comandes's order statuses (ORDER_STATUSES). */
export const OrderStatus = z.enum(['awaitingPayment', 'placed', 'ready', 'handedOver', 'cancelled', 'expired']);
export type OrderStatus = z.infer<typeof OrderStatus>;

/** The order webhooks (ORDER_WEBHOOK_EVENT_TYPES): the six quina subscribes to, plus order.expired and order.updated. */
export const ORDER_WEBHOOK_TYPES = Object.freeze([
  'order.placed',
  'order.ready',
  'order.taken',
  'order.handed_over',
  'order.cancelled',
  'order.payment_updated',
  'order.expired',
  'order.updated',
] as const);
export type OrderWebhookType = (typeof ORDER_WEBHOOK_TYPES)[number];

export function isOrderWebhookType(type: string): type is OrderWebhookType {
  return ORDER_WEBHOOK_TYPES.some((known) => known === type);
}

/** Every webhook: `{ type, timestamp, eventId, seq, data }`, `timestamp` being when it happened. */
export const WebhookEnvelope = z.object({
  type: z.string().min(1).max(100),
  timestamp: z.iso.datetime(),
  eventId: comandesId('evt'),
  seq: z.int().min(1),
  data: z.unknown(),
});
export type WebhookEnvelope = z.infer<typeof WebhookEnvelope>;

/** What the cloud reads of an order webhook's `data.order` (OrderSummary). */
export const WebhookOrder = z.object({
  id: comandesId('ord'),
  number: z.int().min(1).optional(),
  status: OrderStatus,
  /** pickup, delivery (with its destination, unread) or onTheSpot: a «ready» push says to collect it or to wait. */
  handover: z.object({ kind: z.enum(['pickup', 'delivery', 'onTheSpot']) }),
  /** Which customer placed it: the phones that follow that customer get its pushes. Absent on members' orders. */
  customerId: comandesId('cus').optional(),
});
export type WebhookOrder = z.infer<typeof WebhookOrder>;

export const OrderWebhookData = z.object({ order: WebhookOrder });
