// This phone's orders at a comandes event (UX.md § 4.6, § 5, § 6): read with `GET /orders`, then kept live by the
// customer stream, every event carrying the whole order. An order's `version` goes up by one on every change, so the
// phone keeps the newest version of each (a replay or a late answer never takes it back), and a version that skips one
// means the phone missed a change: it reads its orders again (one GET). comandes's own `seq` is the event log's,
// across every customer, so a customer stream's seqs have gaps by design; the version is what's continuous per order.
// Which open order the corner shows, and what it says, are here too. Pure.
import type { Order, OrderStatus } from '../../../../packages/comandes/index.ts';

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

/** One order as an event (or an answer) has it: kept only if it's newer than the one the phone has. */
export function upsertOrder(orders: readonly Order[], incoming: Order): Upserted {
  const previous = orders.find((order) => order.id === incoming.id) ?? null;
  if (previous !== null && incoming.version <= previous.version) return { orders, changed: false, gap: false, previous };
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

/** What an open order is, as the corner and the pill show it: «ready» splits in two once a member has taken it. */
export type LiveState = 'toPay' | 'placed' | 'ready' | 'onItsWay';

export function liveStateOf(order: Pick<Order, 'status' | 'taken'>): LiveState | null {
  switch (order.status) {
    case 'awaitingPayment':
      return 'toPay';
    case 'placed':
      return 'placed';
    case 'ready':
      return order.taken === undefined ? 'ready' : 'onItsWay';
    case 'handedOver':
    case 'cancelled':
    case 'expired':
    case 'unknown':
      return null;
    default:
      return order.status satisfies never;
  }
}

/** How close to done, for the corner's pick (UX.md § 3.3: ready over placed over awaiting payment). */
const RANK: Readonly<Record<LiveState, number>> = { ready: 0, onItsWay: 1, placed: 2, toPay: 3 };

/** The open order the corner shows: the one closest to done, the newest among equals. */
export function liveOrder(orders: readonly Order[], cancelling: ReadonlySet<string>): Order | null {
  let best: { order: Order; rank: number } | null = null;
  for (const order of sortOrders(openOrders(orders, cancelling))) {
    const state = liveStateOf(order);
    if (state === null) continue;
    const rank = RANK[state];
    if (best === null || rank < best.rank) best = { order, rank };
  }
  return best?.order ?? null;
}

/** Whether a customer may cancel it now (comandes: until it's ready). */
export const canCancel = (order: Pick<Order, 'status'>): boolean => order.status === 'awaitingPayment' || order.status === 'placed';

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
