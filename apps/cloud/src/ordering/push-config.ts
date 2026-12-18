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
   * record but pushes nothing stale. «Ready» (a part ready included) stays worth knowing for an hour; «on its way»
   * and a quiet update are soon past.
   */
  ttlSec: Object.freeze({
    ready: 60 * 60,
    onItsWay: 15 * 60,
    cancelled: 60 * 60,
    preparing: 15 * 60,
    partReady: 60 * 60,
    partOnItsWay: 15 * 60,
    partWithYou: 15 * 60,
    /** A pickup brought instead (D497): soon past, as «on its way». */
    brought: 15 * 60,
    /** On hold until it's paid: worth knowing while it waits, an hour. */
    held: 60 * 60,
  } satisfies Record<OrderPushStatus, number>),
  /** «Ready» and «on its way», whole or a part, are what the customer waits for; the rest can wait for a phone's next wake. */
  urgency: Object.freeze({
    ready: 'high',
    onItsWay: 'high',
    cancelled: 'normal',
    preparing: 'normal',
    partReady: 'high',
    partOnItsWay: 'high',
    partWithYou: 'normal',
    brought: 'high',
    held: 'high',
  } satisfies Record<OrderPushStatus, PushUrgency>),
  /**
   * How long the webhook waits for comandes's order (`GET …/orders/{id}` with the secret key, for its lines) before
   * deciding from the webhook's summary alone: comandes wants an answer within 10 s.
   */
  orderReadTimeoutMs: 4_000,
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
  /**
   * Phones that may follow one customer at an event (theirs, a re-subscribed one, a second device). A new phone over the
   * cap frees the one used longest ago, so a customer's real phone is never locked out.
   */
  maxSubscriptionsPerCustomer: 3,
  /**
   * Customers one phone may follow at once: one per comandes event normally (the Assaig's and the night's), one more
   * when the phone lost its customer token and got a new one.
   */
  maxCustomersPerSubscription: 3,
  /**
   * A link goes this long after its last use: made or renewed by the phone, or a push the service took. No push is sent
   * on it after that, and the hourly prune deletes it within the next hour.
   */
  linkIdleMs: 24 * 60 * 60 * 1000,
  /** A link's last use is written at most this often (each write is a row): its 24 h are counted to within this. */
  touchEveryMs: 60 * 60 * 1000,
  /**
   * How long the cloud remembers an order's last update (its seq, the webhook ids at that seq, its status): longer than
   * comandes retries a webhook (24 h), so a late retry is still known as a duplicate or stale.
   */
  orderMemoryMs: 48 * 60 * 60 * 1000,
  /**
   * How long a Worker isolate keeps the current Game's comandes event (D1's ordering_config row), which subscriptions
   * must name: one D1 read per isolate this often, and a new event is taken within it (the phones' own config is
   * cached as long, ORDERING_CONFIG_MAX_AGE_S).
   */
  currentEventTtlMs: 30_000,
  /**
   * The subscribe and unsubscribe routes' rate limits, per Worker isolate over a sliding minute: a net for a looping
   * client, not a quota. Per IP generously, because a whole square of phones can share one carrier's or the venue's
   * address: 400 orders in a night peak at a few dozen a minute. Per subscription tighter: one phone subscribes once
   * per customer, and renews now and then. An IPv6 address counts by its /64 (one phone or home gets a whole /64, and
   * could otherwise take a new address for every request). At most `maxKeys` addresses and subscriptions are tracked;
   * the oldest are forgotten first.
   */
  rate: Object.freeze({ windowMs: 60_000, perIp: 120, perSubscription: 20, maxKeys: 5_000 }),
});
