// Every tunable of comandes's webhooks and the players' order pushes (D401). The free tier sets most of them: ordering's
// rows live in their own D1 database (quina-ordering, 100,000 rows written a day on Workers Free, reset at 00:00 UTC),
// never in the GameRoom's Durable Object, and each request here is one of the Worker's 100,000 a day.
import type { OrderPushStatus } from '../../../../packages/protocol/order-push.ts';

/** RFC 8030 §5.3: how soon the push service may deliver it. */
export type PushUrgency = 'very-low' | 'low' | 'normal' | 'high';

export const ORDER_PUSHES = Object.freeze({
  /**
   * How long a push service keeps each push for a phone that is offline (RFC 8030 §5.2 TTL), and also the oldest
   * change worth pushing at all: a webhook comandes retried for longer than this (an outage) updates the cloud's
   * record but pushes nothing stale. «Ready» stays worth knowing for an hour; «on its way» is soon past.
   */
  ttlSec: Object.freeze({ ready: 60 * 60, onItsWay: 15 * 60, cancelled: 60 * 60, preparing: 15 * 60 } satisfies Record<OrderPushStatus, number>),
  /** «Ready» and «on its way» are what the customer waits for; the rest can wait for a phone's next wake. */
  urgency: Object.freeze({ ready: 'high', onItsWay: 'high', cancelled: 'normal', preparing: 'normal' } satisfies Record<OrderPushStatus, PushUrgency>),
  /** How long each VAPID token is valid (RFC 8292: at most 24 h). One is signed per push service per send. */
  vapidLifetimeSec: 12 * 60 * 60,
  /** One push service request, before it counts as failed. */
  sendTimeoutMs: 10_000,
  /** A push service that answered 429 or 5xx (or didn't answer) gets one more try, after its Retry-After up to the max. */
  retryDelayMs: 1_000,
  retryDelayMaxMs: 5_000,
  /** The largest webhook body the receiver reads (comandes's are well under 2 KB). */
  maxHookBytes: 64 * 1024,
  /** The largest subscribe or unsubscribe body (a PushSubscription's JSON is under 1 KB). */
  maxSubscribeBytes: 4 * 1024,
  /** Phones that may follow one customer at an event (theirs, a re-subscribed one, a second device). */
  maxSubscriptionsPerCustomer: 3,
  /**
   * Customers one phone may follow at once: one per comandes event normally (the Assaig's and the night's), one more
   * when the phone lost its customer token and got a new one.
   */
  maxCustomersPerSubscription: 3,
  /** A link goes this long after its last use: made or renewed by the phone, or a push the service took. */
  linkIdleMs: 24 * 60 * 60 * 1000,
  /** A link's last use is written at most this often (each write is a row): its 24 h are counted to within this. */
  touchEveryMs: 60 * 60 * 1000,
  /**
   * How long the cloud remembers an order's last update (its seq, the webhook ids at that seq, its status): longer than
   * comandes retries a webhook (24 h), so a late retry is still known as a duplicate or stale.
   */
  orderMemoryMs: 48 * 60 * 60 * 1000,
  /** Expired links and forgotten orders are deleted at most this often per Worker isolate, after a request. */
  pruneEveryMs: 10 * 60 * 1000,
  /**
   * The subscribe and unsubscribe routes' rate limits, per Worker isolate over a sliding minute: a net for a looping
   * client, not a quota. Per IP generously, because a whole square of phones can share one carrier's or the venue's
   * address: 400 orders in a night peak at a few dozen a minute. Per subscription tighter: one phone subscribes once
   * per customer, and renews now and then. At most `maxKeys` addresses and subscriptions are tracked; the oldest are
   * forgotten first.
   */
  rate: Object.freeze({ windowMs: 60_000, perIp: 120, perSubscription: 20, maxKeys: 5_000 }),
});
