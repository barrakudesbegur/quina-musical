// The Web Push message the cloud sends a player's phone about one of its bar orders (D401): built by the cloud from
// comandes's webhooks (apps/cloud/src/ordering/), shown by the phone. A phone follows a customer at a comandes event
// (comandes names the customer of each order), so whoever registered a customer id gets these: a push says the order's
// number, its status and, once ready, whether to collect it or wait for it, and nothing else (no reason, no table, no
// lines, no amounts, no name). The ids in `data` only route the tap; they open nothing without that customer's token.
// The phone shows the rest from comandes itself. Its words are the UX spec's (apps/player/ordering/UX.md § 13.8, and
// § 13.7's in-app texts), short.
//
// It is a Declarative Web Push message (the Push API's «declarative push message», https://w3c.github.io/push-api/;
// WebKit's «Meet Declarative Web Push», Safari 18.4 and later): JSON with `web_push: 8030` and the notification itself.
// - A browser that knows the format (Safari on iOS and macOS) shows it with no JavaScript: no `mutable`, so the
//   service worker isn't woken, and a tap opens `navigate`.
// - Any other browser (Chrome, Firefox) hands the same JSON to the player's service worker's `push` handler, which
//   reads it with readOrderPush and shows `notification` with showNotification(title, the rest); its
//   `notificationclick` opens `notification.navigate`.
// One `tag` per order, with `renotify`, so a newer status replaces the order's last notification and still alerts.

/** What the push says about the order, as its customer sees it. */
export type OrderPushStatus =
  /** Ready: waiting at the bar for its customer (pickup) or for a waiter to take it (delivery). */
  | 'ready'
  /** A member has taken a ready delivery: on its way. */
  | 'onItsWay'
  /** Cancelled or rejected (the reason is in the app). */
  | 'cancelled'
  /** It was ready, and a station undid that: not ready after all. */
  | 'preparing';

export const ORDER_PUSH_STATUSES: readonly OrderPushStatus[] = Object.freeze(['ready', 'onItsWay', 'cancelled', 'preparing']);

/** «La 12», or «La teva comanda» (UX.md's `orderTitlePending`) while it has no number. */
function theOrder(number: number | null): string {
  return number === null ? 'La teva comanda' : `La ${String(number)}`;
}

/**
 * Every string a push shows, named as UX.md § 13.8 names them (the last four are this builder's, in the same words as
 * § 13.7's). A delivery's «ready» promises no more than comandes knows: it waits for a waiter, and «on its way» comes
 * with order.taken.
 */
export const ORDER_PUSH_STRINGS = Object.freeze({
  pushReadyTitle: (number: number | null) => `${theOrder(number)} és llesta!`,
  pushReadyPickup: 'Passa a la barra',
  pushReadyDelivery: 'Te la portaran',
  pushTakenTitle: (number: number | null) => `${theOrder(number)} és de camí`,
  /** § 13.7's `statusTaken`. */
  pushTakenBody: 'Arriba ara',
  pushCancelledTitle: (number: number | null) => `${theOrder(number)} s'ha cancel·lat`,
  /** The reason (§ 13.7's `statusRejected`) stays in the app, behind the customer's token. */
  pushCancelledBody: 'Obre-la per veure-ho',
  pushPreparingTitle: (number: number | null) => `${theOrder(number)} encara no és llesta`,
  /** § 13.8's `notifyOn`, said again. */
  pushPreparingBody: "T'avisarem quan ho sigui",
});

/** How the customer gets the order (comandes's handover kind): what a «ready» push tells them to do. */
export type OrderPushHandover = 'pickup' | 'delivery' | 'onTheSpot';

/** What the phone's service worker gets, besides the notification's text. */
export interface OrderPushData {
  v: 1;
  status: OrderPushStatus;
  eventId: string;
  orderId: string;
  number: number | null;
  /** The page to open, on the player's origin: `/26/?order=<orderId>`. */
  url: string;
}

export interface OrderPushNotification {
  title: string;
  body: string;
  /** The absolute URL a tap opens (required by the declarative format). */
  navigate: string;
  lang: 'ca';
  /** One per order: a newer status replaces the order's notification. */
  tag: string;
  renotify: true;
  /** When comandes made the change (ms since the epoch). */
  timestamp: number;
  data: OrderPushData;
}

/** The push message's JSON. */
export interface OrderPushMessage {
  web_push: 8030;
  notification: OrderPushNotification;
}

export interface OrderPushInput {
  status: OrderPushStatus;
  eventId: string;
  orderId: string;
  /** Null while it has none (comandes leaves it out). */
  number: number | null;
  handover: OrderPushHandover;
  /** When comandes made the change (ms since the epoch). */
  atMs: number;
}

/** The player's page for one order: `/<edition>/?order=<orderId>`. */
export function orderPushPath(edition: string, orderId: string): string {
  return `/${encodeURIComponent(edition)}/?order=${encodeURIComponent(orderId)}`;
}

/** The order's notification tag. */
export function orderPushTag(orderId: string): string {
  return `order-${orderId}`;
}

/** The push for one order's change. `origin` is the player's (https://quina.barrakudesbegur.org), `edition` its year tag. */
export function buildOrderPush(input: OrderPushInput, origin: string, edition: string): OrderPushMessage {
  const { title, body } = orderPushText(input);
  const url = orderPushPath(edition, input.orderId);
  return {
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: new URL(url, origin).href,
      lang: 'ca',
      tag: orderPushTag(input.orderId),
      renotify: true,
      timestamp: input.atMs,
      data: { v: 1, status: input.status, eventId: input.eventId, orderId: input.orderId, number: input.number, url },
    },
  };
}

function orderPushText({ status, number, handover }: OrderPushInput): { title: string; body: string } {
  const s = ORDER_PUSH_STRINGS;
  switch (status) {
    case 'ready':
      // An order handed over on the spot never waits to be ready; were it pushed, it would be at the bar.
      return { title: s.pushReadyTitle(number), body: handover === 'delivery' ? s.pushReadyDelivery : s.pushReadyPickup };
    case 'onItsWay':
      return { title: s.pushTakenTitle(number), body: s.pushTakenBody };
    case 'cancelled':
      return { title: s.pushCancelledTitle(number), body: s.pushCancelledBody };
    case 'preparing':
      return { title: s.pushPreparingTitle(number), body: s.pushPreparingBody };
    default: {
      const unknown: never = status;
      throw new Error(`no push text for ${String(unknown)}`);
    }
  }
}

/**
 * A push message read back (the service worker's `event.data.json()`), checked field by field: the message, or null
 * for anything else (an older format, another sender's JSON).
 */
export function readOrderPush(value: unknown): OrderPushMessage | null {
  if (!isRecord(value) || value['web_push'] !== 8030) return null;
  const n = value['notification'];
  if (!isRecord(n)) return null;
  const data = n['data'];
  if (!isRecord(data)) return null;
  const { title, body, navigate, tag, timestamp } = n;
  const { status, eventId, orderId, number, url } = data;
  if (typeof title !== 'string' || typeof body !== 'string' || typeof navigate !== 'string' || typeof tag !== 'string') return null;
  if (typeof timestamp !== 'number' || n['lang'] !== 'ca' || n['renotify'] !== true || data['v'] !== 1) return null;
  if (!isStatus(status) || typeof eventId !== 'string' || typeof orderId !== 'string' || typeof url !== 'string') return null;
  if (number !== null && !(typeof number === 'number' && Number.isInteger(number))) return null;
  return {
    web_push: 8030,
    notification: { title, body, navigate, lang: 'ca', tag, renotify: true, timestamp, data: { v: 1, status, eventId, orderId, number, url } },
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStatus(value: unknown): value is OrderPushStatus {
  return ORDER_PUSH_STATUSES.some((status) => status === value);
}
