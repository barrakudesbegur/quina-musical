// This phone's orders at a comandes event (UX.md § 4.6, § 5, § 6): read with `GET /orders`, then kept live by the
// customer stream, every event carrying the whole order. An order's `version` goes up by one on every change, so the
// phone keeps the newest version of each (a replay or a late answer never takes it back), and a version that skips one
// means the phone missed a change: it reads its orders again (one GET). comandes's own `seq` is the event log's,
// across every customer, so a customer stream's seqs have gaps by design; the version is what's continuous per order.
// Which open order the corner shows, and what it says, are here too; where each line is, logic/line-progress.ts. Pure.
import type { Order, OrderStatus } from '../../../../packages/comandes/index.ts';
import { anyHandedOver, latestTakenAt, madePartReady, orderProgress, readyPartAt } from './line-progress.ts';

/** Newest first (comandes's `GET /orders` order, and Comandes's lists). */
export function sortOrders(orders: readonly Order[]): Order[] {
  return orders.toSorted((a, b) => (a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)));
}

export interface Upserted {
  readonly orders: readonly Order[];
  /** The order is newer than the one kept (or new): the screens follow it. */
  readonly changed: boolean;
  /** Its version skipped at least one: the phone missed a change. */
  readonly gap: boolean;
  /** The order as it was before, if the phone had it. */
  readonly previous: Order | null;
}

/** A card is being charged for the order, or was and nobody knows yet (comandes ADR 0021): no other way to pay meanwhile. */
export function beingCharged(order: Pick<Order, 'payments'>): boolean {
  return order.payments.some((payment) => payment.method === 'customerPhone' && payment.status === 'pending' && payment.confirming === true);
}

/**
 * A charge nobody could tell about stops locking its order by the clock, with no change of the order to say so: the same
 * version, no longer `confirming`.
 */
const lockEnded = (previous: Order, incoming: Order): boolean =>
  incoming.version === previous.version && beingCharged(previous) && !beingCharged(incoming);

/** One order as an event (or an answer) has it: kept only if it's newer than the one the phone has. */
export function upsertOrder(orders: readonly Order[], incoming: Order): Upserted {
  const previous = orders.find((order) => order.id === incoming.id) ?? null;
  if (previous !== null && incoming.version <= previous.version && !lockEnded(previous, incoming)) return { orders, changed: false, gap: false, previous };
  const gap = previous === null ? incoming.version > 1 : incoming.version > previous.version + 1;
  const rest = orders.filter((order) => order.id !== incoming.id);
  return { orders: sortOrders([...rest, incoming]), changed: true, gap, previous };
}

/**
 * The orders a snapshot or a `GET /orders` gives, merged with what the phone has: the newer version of each wins (an
 * order placed a moment ago may be newer here than in a list read before it), and the ones the answer doesn't name
 * are kept only if they're newer than the answer itself (`since`: when it was asked).
 */
export function mergeOrders(kept: readonly Order[], answer: readonly Order[], since: string | null = null): Order[] {
  const byId = new Map(answer.map((order) => [order.id, order]));
  for (const order of kept) {
    const other = byId.get(order.id);
    if (other === undefined) {
      if (since !== null && order.createdAt > since) byId.set(order.id, order);
      continue;
    }
    if (order.version > other.version) byId.set(order.id, order);
  }
  return sortOrders([...byId.values()]);
}

const OPEN: ReadonlySet<OrderStatus> = new Set<OrderStatus>(['awaitingPayment', 'placed', 'ready']);

/** Still on its way to the player: awaiting payment, placed or ready. */
export const isOpen = (order: Pick<Order, 'status'>): boolean => OPEN.has(order.status);

/** «Ara» in Comandes: the open orders, newest first; `cancelling` ones are already out (the cancel shows at once). */
export function openOrders(orders: readonly Order[], cancelling: ReadonlySet<string>): Order[] {
  return orders.filter((order) => isOpen(order) && !cancelling.has(order.id));
}

/** «Abans»: tonight's handed-over, cancelled and expired orders (and any status this client doesn't know). */
export function pastOrders(orders: readonly Order[], cancelling: ReadonlySet<string>): Order[] {
  return orders.filter((order) => !isOpen(order) || cancelling.has(order.id));
}

/** Left to pay once placed (to pay at the handover, or held until it's paid): it can be paid from the phone meanwhile. */
export const owesPlaced = (order: Pick<Order, 'status' | 'money'>): boolean => (order.status === 'placed' || order.status === 'ready') && order.money.balanceCents > 0;

/**
 * Held (comandes's `hold`, 17 Dec 2026): placed and left to pay, and nobody prepares it until it's paid or a member lets
 * it through. The status stays `placed`, so every «the bar is on it» asks this first. Who held it is never said.
 */
export const isHeld = (order: Pick<Order, 'status' | 'money' | 'hold'>): boolean => order.hold !== undefined && order.status === 'placed' && order.money.balanceCents > 0;

/**
 * A held order the page saw held is now paid and let through (a member collected it, or a payment came): the usual
 * paid moment, as comandes's customer app plays it (4e997f2). One let through unpaid isn't.
 */
export const paidOffHold = (wasHeld: boolean, order: Pick<Order, 'status' | 'money' | 'hold'>): boolean =>
  wasHeld && order.hold === undefined && (order.status === 'placed' || order.status === 'ready') && order.money.balanceCents === 0;

/**
 * What an open order is, as the corner and the pill show it: «ready» splits in two once a member has taken it. An
 * order is handed over in parts (comandes ADR 0010), so this reads its lines, not only its status: a `placed` order
 * with a part a station made ready to collect or bring is `ready` (comandes's ready board lists that pickup's number as
 * ready too), and a delivery taken while only a part is ready is `onItsWay`. One with part handed over and nothing
 * ready is `placed`, and so is one whose only ready lines were ready from the start (a card: `madePartReady`).
 * `held`: placed, but waiting to be paid before it's prepared (`isHeld`).
 */
export type LiveState = 'toPay' | 'held' | 'placed' | 'ready' | 'onItsWay';

export function liveStateOf(order: Order): LiveState | null {
  switch (order.status) {
    case 'awaitingPayment':
      return 'toPay';
    case 'placed':
    case 'ready': {
      const { counts } = orderProgress(order);
      if (counts.onItsWay.lines > 0) return 'onItsWay';
      if (order.status === 'ready') return counts.ready.lines > 0 ? 'ready' : 'placed';
      if (madePartReady(order)) return 'ready';
      return isHeld(order) ? 'held' : 'placed';
    }
    case 'handedOver':
    case 'cancelled':
    case 'expired':
    case 'unknown':
      return null;
    default:
      return order.status satisfies never;
  }
}

/**
 * How soon the player has to act on an open order (UX.md § 3.3, § 5.1), lower first: a pickup ready (they must walk to
 * the bar) over one on its way (look up) over a delivery ready (a member will bring it) over one held (it waits to be
 * paid; after an ending: logic/pill.ts ENDING_RANK) over placed over awaiting payment. A part counts as its order's live state (comandes ADR 0010). The live order pill shows the lowest
 * (logic/pill.ts pickPill).
 */
const RANK: Readonly<Record<LiveState | 'readyPickup', number>> = { readyPickup: 0, onItsWay: 1, ready: 2, held: 2.9, placed: 3, toPay: 4 };

/** An open order's rank (RANK), or null for one that isn't open. */
export function actRank(order: Order): number | null {
  const state = liveStateOf(order);
  if (state === null) return null;
  return RANK[state === 'ready' && order.handover.kind === 'pickup' ? 'readyPickup' : state];
}

/**
 * The home's moment for an order's change (UX.md § 5.3), or null: `ready` when something new is ready to collect or
 * bring (the order turning ready, or another part getting ready while one already was), `onItsWay` when a member takes
 * it (again, after a part was brought). A part handed over while the rest stays ready is no new moment.
 */
export function orderMoment(order: Order, previous: Order | null): 'ready' | 'onItsWay' | null {
  const now = liveStateOf(order);
  const before = previous === null ? null : liveStateOf(previous);
  if (now === 'onItsWay') return before !== 'onItsWay' || latestTakenAt(order) !== (previous === null ? null : latestTakenAt(previous)) ? 'onItsWay' : null;
  if (now !== 'ready') return null;
  if (before !== 'ready' && before !== 'onItsWay') return 'ready';
  const at = readyPartAt(order);
  const was = previous === null ? null : readyPartAt(previous);
  return at !== null && (was === null || at > was) ? 'ready' : null;
}

/**
 * What the ready pill tells about an open order, as a key the player marks seen by opening it (`seen`): its live state
 * and the moment it reached it (the newest part ready, or when it was taken), so a later part ready shows the pill
 * again. Null when the pill has nothing to say (not ready, not on its way).
 */
export function noticeKey(order: Order): string | null {
  const state = liveStateOf(order);
  if (state === 'onItsWay') return `${order.id}:onItsWay:${latestTakenAt(order) ?? ''}`;
  if (state === 'ready') return `${order.id}:ready:${latestReadyAt(order) ?? ''}`;
  return null;
}

/**
 * The newest «ready» of any line made ready so far, handed over ones included: a part newly ready moves it forward,
 * and a part handed over never moves it back (so the pill doesn't come back for a part the player already saw).
 */
function latestReadyAt(order: Order): string | null {
  let last: string | null = null;
  for (const progress of orderProgress(order).lines) {
    if (progress.state !== 'ready' && progress.state !== 'onItsWay' && progress.state !== 'withYou') continue;
    const at = progress.line.readyAt ?? (progress.state === 'ready' ? progress.since : null);
    if (at !== null && (last === null || at > last)) last = at;
  }
  return last ?? readyPartAt(order);
}

/**
 * A part handed over while more is still to come (comandes ADR 0010): the soft `cue` blip, the member standing there.
 * The last part (the order handed over whole) has no sound, as a whole order's handover never had.
 */
export function partHandedOver(order: Order, previous: Order | null): boolean {
  if (previous === null || !isOpen(order)) return false;
  return orderProgress(order).counts.withYou.lines > orderProgress(previous).counts.withYou.lines;
}

/**
 * Whether something of the order is still being made: a «ready» moment then is a part's (UX.md § 5.3: a pickup part's
 * shorter doorbell; a delivery part's is motion only).
 */
export const stillMaking = (order: Order): boolean => orderProgress(order).counts.making.lines > 0;

/**
 * Whether a customer may cancel it now: comandes lets them until it's ready, and only while nothing is in their hands
 * (once part is handed over only a manager can call the rest off).
 */
export const canCancel = (order: Pick<Order, 'status' | 'lines'>): boolean =>
  (order.status === 'awaitingPayment' || order.status === 'placed') && !anyHandedOver(order);

/** Why the player can't cancel this order (store.cancelOrder's refusal), when `canCancel` says no. */
export function cancelBlockedBy(order: Pick<Order, 'status' | 'lines'>): 'partlyHandedOver' | 'ready' | 'failed' {
  if (anyHandedOver(order) && (order.status === 'placed' || order.status === 'ready')) return 'partlyHandedOver';
  return order.status === 'ready' ? 'ready' : 'failed';
}

/** The customer's id as comandes names it on their orders (any order of theirs carries it). */
export function customerIdOf(orders: readonly Order[]): string | null {
  return orders.find((order) => order.customerId !== undefined)?.customerId ?? null;
}

/** The highest event-log position the orders were read at: a customer stream resumes from it. */
export function ordersSeq(orders: readonly Order[]): number | null {
  return orders.reduce<number | null>((max, order) => (max === null || order.seq > max ? order.seq : max), null);
}

/** A moment as comandes writes them (ISO 8601 UTC), for `mergeOrders`'s `since`. */
export function isoAt(ms: number): string {
  return new Date(ms).toISOString();
}
