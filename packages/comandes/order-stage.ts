/**
 * Where each line of an order stands (comandes ADR 0010: orders are handed over in parts; ADR 0012: members take lines,
 * not orders): the same functions as @comandes/domain's order.ts at the contract's commit (6aebd48), for orders as
 * quina reads them (a line of a kind this client doesn't know has no stage). Only what actually left the bar reads
 * «De camí»: a line's own `taken`, never the order's copy. A line handed over keeps `taken` as who brought it, so read
 * `lineStage`, never `line.taken` alone. Pure.
 */
import type { Handover, Order, OrderLine, Taken } from './schemas.ts';

type KnownLine = Exclude<OrderLine, { readonly kind: 'unknown' }>;
type Lines = Pick<Order, 'status'> & { readonly lines: readonly OrderLine[] };

const isKnown = (line: OrderLine): line is KnownLine => line.kind !== 'unknown';

/** Ready: its station marked it (`readyAt`), it's handed over, or it's a custom amount (nobody prepares it). */
export function isLineReady(line: KnownLine): boolean {
  return line.kind === 'customAmount' || line.readyAt !== undefined || line.handedOver !== undefined;
}

/**
 * Handed over: on its own (ADR 0010), or with the whole order (orders handed over before lines carried the mark, and
 * those the event's closing closed).
 */
export function isLineHandedOver(order: Pick<Order, 'status'>, line: KnownLine): boolean {
  return line.handedOver !== undefined || order.status === 'handedOver';
}

/** The lines still on the order (not removed), of a kind this client knows. */
export function activeLines(order: { readonly lines: readonly OrderLine[] }): readonly KnownLine[] {
  return order.lines.filter(isKnown).filter((line) => line.removed === undefined);
}

/** What's still to hand over: the active lines not handed over yet. The order stays open while there are some. */
export function linesToHandOver(order: Lines): readonly KnownLine[] {
  return activeLines(order).filter((line) => !isLineHandedOver(order, line));
}

/** «Per portar»: what's ready and not handed over yet, to bring or to collect. */
export function linesToBring(order: Lines): readonly KnownLine[] {
  return linesToHandOver(order).filter(isLineReady);
}

/** «Per agafar» (ADR 0012): what's ready to bring that nobody carries yet. A take marks these. */
export function linesToTake(order: Lines): readonly KnownLine[] {
  return linesToBring(order).filter((line) => line.taken === undefined);
}

/** What one member carries (ADR 0012): the lines to bring that they took. What they hand over by default. */
export function linesTakenBy(order: Lines, memberId: string): readonly KnownLine[] {
  return linesToBring(order).filter((line) => line.taken?.memberId === memberId);
}

/** Where one line stands, for the apps (ADR 0012). Only what actually left the bar reads «De camí» (`taken`). */
export type LineStage = 'preparing' | 'ready' | 'taken' | 'handedOver';

/**
 * Where one line stands: handed over (on its own, or with the whole order), on its way (a member carries it), ready
 * (waiting at the bar), or still being prepared. Undefined for a removed line, which no longer counts, and for a line
 * of a kind this client doesn't know.
 */
export function lineStage(order: Pick<Order, 'status'>, line: OrderLine): LineStage | undefined {
  if (!isKnown(line) || line.removed !== undefined) return undefined;
  if (isLineHandedOver(order, line)) return 'handedOver';
  if (!isLineReady(line)) return 'preparing';
  return line.taken === undefined ? 'ready' : 'taken';
}

/**
 * The order's copy of its lines' `taken` (ADR 0012): the latest among the lines still to hand over. Undefined when
 * nobody carries anything of it.
 */
export function latestTaken(order: Lines): Taken | undefined {
  let last: Taken | undefined;
  for (const line of linesToHandOver(order)) {
    if (line.taken !== undefined && (last === undefined || line.taken.at >= last.at)) last = line.taken;
  }
  return last;
}

/**
 * Lines of orders stored before lines carried `taken` (ADR 0012, comandes's `withTakenLines`): the order's taken mark
 * goes on the lines that were to bring then. The same lines back when there's nothing to do: no order-level mark, or a
 * line already carries its own (the order is in the new shape). comandes upgrades its own orders on read; this is for
 * an order from a comandes still on an older build.
 */
export function withTakenLines<L extends OrderLine>(
  order: Pick<Order, 'status' | 'taken'> & { readonly lines: readonly L[] },
): readonly L[] {
  const { taken } = order;
  if (taken === undefined || order.lines.some((line) => isKnown(line) && line.taken !== undefined)) return order.lines;
  return order.lines.map((line) =>
    isKnown(line) && line.removed === undefined && !isLineHandedOver(order, line) && isLineReady(line) ? { ...line, taken } : line,
  );
}

/** How long a line must have waited ready before a brought pickup reads «No t'hem vist» (comandes's `MISSED_AFTER_MS`). */
export const MISSED_AFTER_MS = 60 * 1000;

/**
 * Whether a pickup was brought after something of it had waited ready to be collected (comandes ADR 0014, its
 * `broughtAfterWaiting` at 18b3e12): «No t'hem vist: te la portem a …». At least a minute, so a pickup brought
 * straight away isn't blamed on the customer, even with a line that was ready the moment it was placed (a card). A part
 * they did collect doesn't count. False for any order that wasn't a pickup brought.
 */
export function broughtAfterWaiting(order: { readonly handover: Handover; readonly lines: readonly OrderLine[] }): boolean {
  if (order.handover.kind !== 'delivery' || order.handover.fromPickup === undefined) return false;
  const switchedAt = Date.parse(order.handover.fromPickup.at);
  return order.lines.some(
    (line) =>
      isKnown(line) &&
      line.removed === undefined &&
      line.readyAt !== undefined &&
      (line.handedOver === undefined || Date.parse(line.handedOver.at) >= switchedAt) &&
      switchedAt - Date.parse(line.readyAt) >= MISSED_AFTER_MS,
  );
}
