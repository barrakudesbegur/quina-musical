// Where each line of an order is (comandes ADR 0010, 3 Dec: orders are handed over line by line). A member hands over
// exactly what they carry, so one order can have a beer in the player's hand, a bikini on its way and a coffee still
// being made, while its status stays `placed` or `ready` until the last part is handed over. The status alone never
// says what the player has: these do, from each line's own marks (`readyAt`, `handedOver`, `taken`). Members take
// lines, not orders (comandes ADR 0012, 3 Dec): only a line a member actually carries reads «De camí»; a line that got
// ready after the take waits at the bar, «Llest». The screens group the lines by stage (with you, on its way, ready,
// being made) from `orderProgress` without re-deriving any rule. comandes's own reading is @comandes/domain's
// `lineStage` (mirrored in packages/comandes/order-stage.ts) and its customer app's lineProgress; this is the same
// rule, with the times the screens show. Pure.
import type { Order, OrderLine } from '../../../../packages/comandes/index.ts';

/** A line of a kind this client knows (a kind it doesn't know reads as `{ kind: 'unknown' }`, with nothing to show). */
export type KnownLine = Exclude<OrderLine, { readonly kind: 'unknown' }>;

/**
 * Where a line still on its way to the player is, in the order the screens list them:
 * - `withYou`: handed over («Ja ho tens»);
 * - `onItsWay`: ready, and a member carries it (the line's own `taken`), not handed over yet;
 * - `ready`: ready and not handed over: at the bar to collect (pickup), or waiting for a member to bring it (delivery);
 * - `making`: still being made (its station hasn't marked it ready).
 */
export type LineStage = 'withYou' | 'onItsWay' | 'ready' | 'making';

/** The stages in the order the screens show their groups. */
export const LINE_STAGES: readonly LineStage[] = Object.freeze(['withYou', 'onItsWay', 'ready', 'making']);

/**
 * A line's state: its stage, or why it has none:
 * - `notStarted`: the order is awaiting payment, so nothing is made yet;
 * - `stopped`: the order was cancelled or expired before this line was handed over (a line handed over before a
 *   manager cancelled the rest stays `withYou`);
 * - `removed`: taken off the order (an ID check, a member), struck through.
 */
export type LineState = LineStage | 'notStarted' | 'stopped' | 'removed';

export interface LineProgress {
  readonly lineId: string;
  readonly line: KnownLine;
  /** Units, for counts: «2 × Cervesa» is 2. */
  readonly quantity: number;
  readonly state: LineState;
  /**
   * When it reached its state (ISO 8601, as comandes writes them): handed over (the line's `handedOver.at`, or the
   * order's `handedOverAt` for an order handed over whole before lines had marks), taken (its `taken.at`), ready
   * (`readyAt`, else its ticket's or the order's); null while being made, or not known.
   */
  readonly since: string | null;
}

export interface StageCount {
  readonly lines: number;
  readonly units: number;
}

export interface LineGroup {
  readonly stage: LineStage;
  readonly lines: readonly LineProgress[];
  readonly units: number;
}

export interface OrderProgress {
  /** Every line of a known kind, in the order's own order (removed ones and those with no stage included). */
  readonly lines: readonly LineProgress[];
  /** The lines with a stage, grouped in LINE_STAGES' order; only groups with lines. */
  readonly groups: readonly LineGroup[];
  readonly counts: Readonly<Record<LineStage, StageCount>>;
  /** Something is in the player's hands (handed over, not removed). */
  readonly withPlayer: boolean;
  /** An open order (placed or ready) whose lines aren't all at the same stage: the screens show each line's stage. */
  readonly partial: boolean;
  /** An open order handed over in part: something with the player and something still to come. */
  readonly inParts: boolean;
  /** The most recent move of any part (ready, taken, handed over), or null while nothing has moved. */
  readonly latestPartAt: string | null;
  /** Lines of a kind this client doesn't know: not shown, not counted. */
  readonly unknownLines: number;
}

const isKnown = (line: OrderLine): line is KnownLine => line.kind !== 'unknown';

/** The latest of some timestamps (ISO 8601 in UTC sorts as text), or null. */
function latest(times: readonly (string | null | undefined)[]): string | null {
  let last: string | null = null;
  for (const at of times) if (at !== undefined && at !== null && (last === null || at > last)) last = at;
  return last;
}

/** The ticket holding the line, if any (tickets list only the lines still to hand over). */
function ticketOf(order: Pick<Order, 'tickets'>, lineId: string): Order['tickets'][number] | undefined {
  return order.tickets.find((ticket) => ticket.lineIds.includes(lineId));
}

/**
 * When the line became ready, or null while it's being made. comandes marks each line (`readyAt`); a custom amount is
 * ready from the start (nobody prepares it). An order whose status is `ready` has everything still to hand over ready,
 * and a line's `ready` ticket says it too, so a line without its own mark (an order read before lines carried marks)
 * still reads right.
 */
function readySince(order: Pick<Order, 'status' | 'tickets' | 'readyAt' | 'placedAt' | 'createdAt'>, line: KnownLine): string | null | undefined {
  if (line.readyAt !== undefined) return line.readyAt;
  const ticket = ticketOf(order, line.id);
  if (ticket?.status === 'ready') return ticket.readyAt ?? order.readyAt ?? null;
  if (order.status === 'ready') return order.readyAt ?? null;
  if (line.kind === 'customAmount') return order.placedAt ?? order.createdAt;
  return undefined;
}

/** Whether a line is in the player's hands: its own mark, or the order handed over whole (lines then may have none). */
export function isHandedOver(order: Pick<Order, 'status'>, line: OrderLine): boolean {
  return line.kind !== 'unknown' && line.removed === undefined && (line.handedOver !== undefined || order.status === 'handedOver');
}

/** The newest take of a line still to come (on its way), or null: a new take moves it forward. */
export function latestTakenAt(order: Order): string | null {
  return latest(orderProgress(order).lines.filter((progress) => progress.state === 'onItsWay').map((progress) => progress.since));
}

/** Whether any part of the order is in the player's hands. */
export function anyHandedOver(order: Pick<Order, 'status' | 'lines'>): boolean {
  return order.lines.some((line) => isHandedOver(order, line));
}

/**
 * The member carrying a ready line («De camí»): its own `taken` (comandes ADR 0012). An order from a comandes before
 * lines carried it has only the order's `taken`, which then stands for every line that was to bring (comandes's own
 * upgrade, `withTakenLines`), as it did before.
 */
function takenOf(order: Order, line: KnownLine): KnownLine['taken'] {
  if (line.taken !== undefined || order.taken === undefined) return line.taken;
  return order.lines.some((other) => other.kind !== 'unknown' && other.taken !== undefined) ? undefined : order.taken;
}

/** One line's state and since when. */
export function lineProgress(order: Order, line: KnownLine): LineProgress {
  const at = (state: LineState, since: string | null | undefined): LineProgress => ({
    lineId: line.id,
    line,
    quantity: line.quantity,
    state,
    since: since ?? null,
  });
  if (line.removed !== undefined) return at('removed', line.removed.at);
  if (line.handedOver !== undefined) return at('withYou', line.handedOver.at);
  switch (order.status) {
    case 'handedOver':
      return at('withYou', order.handedOverAt ?? order.closedAt);
    case 'cancelled':
    case 'expired':
      return at('stopped', order.closedAt);
    case 'awaitingPayment':
      return at('notStarted', null);
    case 'placed':
    case 'ready':
    case 'unknown': {
      // A status this client doesn't know: the line's own marks still say where it is.
      const ready = readySince(order, line);
      if (ready === undefined) return at('making', null);
      const taken = takenOf(order, line);
      if (taken !== undefined) return at('onItsWay', taken.at);
      return at('ready', ready);
    }
    default:
      return order.status satisfies never;
  }
}

const isStage = (state: LineState): state is LineStage => state !== 'notStarted' && state !== 'stopped' && state !== 'removed';

/** Where every line of the order is, grouped for the screens, with the counts the corner and the lists need. */
export function orderProgress(order: Order): OrderProgress {
  const known = order.lines.filter(isKnown);
  const lines = known.map((line) => lineProgress(order, line));
  const staged = lines.filter((progress): progress is LineProgress & { readonly state: LineStage } => isStage(progress.state));
  const groups = LINE_STAGES.flatMap((stage): LineGroup[] => {
    const inStage = staged.filter((progress) => progress.state === stage);
    return inStage.length === 0 ? [] : [{ stage, lines: inStage, units: inStage.reduce((sum, progress) => sum + progress.quantity, 0) }];
  });
  const countOf = (stage: LineStage): StageCount => {
    const group = groups.find((candidate) => candidate.stage === stage);
    return { lines: group?.lines.length ?? 0, units: group?.units ?? 0 };
  };
  const counts = { withYou: countOf('withYou'), onItsWay: countOf('onItsWay'), ready: countOf('ready'), making: countOf('making') };
  const open = order.status === 'placed' || order.status === 'ready';
  const withPlayer = counts.withYou.lines > 0;
  const toCome = counts.onItsWay.lines + counts.ready.lines + counts.making.lines > 0;
  return {
    lines,
    groups,
    counts,
    withPlayer,
    partial: open && groups.length > 1,
    inParts: open && withPlayer && toCome,
    latestPartAt: latest(staged.filter((progress) => progress.state !== 'making').map((progress) => progress.since)),
    unknownLines: order.lines.length - known.length,
  };
}

/**
 * The newest «ready» among the lines ready and not handed over yet (on their way included): when the last part to
 * collect or bring got ready, or null when nothing is. A part newly ready moves it forward; a part handed over doesn't.
 */
export function readyPartAt(order: Order): string | null {
  return latest(
    order.lines
      .filter(isKnown)
      .map((line) => lineProgress(order, line))
      .filter((progress) => progress.state === 'ready' || progress.state === 'onItsWay')
      .map((progress) => (progress.state === 'onItsWay' ? (readySince(order, progress.line) ?? null) : progress.since)),
  );
}

/**
 * Whether a part a station made is ready to collect or bring while the order is `placed`: a line ready after the order
 * was placed. Lines ready from the start (a station that prepares nothing, such as «Cartrons»: comandes makes them
 * ready as the order is placed) come with the rest, as they did before parts (the cards' ticket started ready and the
 * order stayed «Rebuda»): they make no «ready» on their own. comandes's ready board does list such a pickup as ready.
 */
export function madePartReady(order: Order): boolean {
  const placedAt = order.placedAt ?? order.createdAt;
  return order.lines
    .filter(isKnown)
    .some((line) => {
      if (lineProgress(order, line).state !== 'ready') return false;
      const since = readySince(order, line);
      return since === null || (since !== undefined && since > placedAt);
    });
}

/** The first card line (`cardEntryIds`: «Cartró normal», «Cartró especial») in the player's hands, or null. */
export function cardLineWithPlayer(order: Order, cardEntryIds: readonly string[]): string | null {
  for (const line of order.lines) {
    if (line.kind === 'menuEntry' && cardEntryIds.includes(line.menuEntryId) && isHandedOver(order, line)) return line.id;
  }
  return null;
}

/** Whether a card line is in the player's hands. */
export function cardWithPlayer(order: Order, cardEntryIds: readonly string[]): boolean {
  return cardLineWithPlayer(order, cardEntryIds) !== null;
}
