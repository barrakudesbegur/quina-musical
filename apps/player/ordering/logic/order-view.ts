// One order as the Comandes tab and the Order page show it (UX.md § 3.6–§ 3.8, § 4.6, § 4.7, § 13.7): its steps and
// where it is on them, the status line under them, the payment chip, the stamp, the lines and the total, how it's
// handed over, what the player can do with it (cancel, pay, «Repeteix», «Afegeix el cartró», «Avisa'm»), and a past
// order's word (its row: logic/order-row.ts). comandes decides every state (UX.md § 6); the phone adds only what it knows before
// comandes says it: a cancel it asked for (`cancelling`) and a payment Stripe confirmed (`paidHere`). Pure.
import { collectedWhereTheyAre, paidFirst, type Illustration, type Order } from '../../../../packages/comandes/index.ts';
import { ORDER_PAYMENT_CHIP, ORDER_STEPS, type OrderStepsLook } from '../actions.ts';
import { O } from '../strings.ts';
import { euro } from './money.ts';
import { cardWithPlayer, orderProgress } from './line-progress.ts';
import { countedNameOf, quietPartOf } from './line-name.ts';
import { broughtNote, broughtOf } from './parts-words.ts';
import { canCancel, isHeld, owesPlaced } from './orders.ts';
import { CARD_MINIMUM_CENTS } from './pay-method.ts';

/** What the phone knows of an order besides comandes's copy of it. */
export interface OrderContext {
  /** Its cancel was asked for and isn't answered yet: shown cancelled («Cancel·lant…»). */
  readonly cancelling: boolean;
  /** This phone's Stripe payment succeeded before comandes said so: «Pagada ✓», the number on its way. */
  readonly paidHere: boolean;
  /** A Bizum request waits in the bank's app, or the bank's payment is being confirmed (logic/bank-pay.ts `paysNow`): «Pagant…». */
  readonly paying?: boolean;
  /** The page's clock (ms): the minutes left to pay. */
  readonly nowMs: number;
}

export const NO_CONTEXT: Omit<OrderContext, 'nowMs'> = Object.freeze({ cancelling: false, paidHere: false });

// ---- the steps (StatusSteps) ----------------------------------------------------------------------------------------

export interface OrderStepsView {
  readonly steps: readonly { readonly label: string }[];
  /** The current step's index; `steps.length` once every step is done. */
  readonly current: number;
  readonly look: OrderStepsLook;
}

/** A delivery has «De camí» between «Llesta» and «Lliurada»; a pickup ends at «Recollida». */
/** «Pagada» after «Rebuda» when the order is, or was, collected before it's prepared (packages/comandes `paidFirst`). */
function stepLabels(order: Pick<Order, 'handover' | 'hold' | 'releasedAt' | 'paymentState'>): readonly string[] {
  const paid = paidFirst(order) ? [O.stepPaid] : [];
  return order.handover.kind === 'delivery' ? [O.stepPlaced, ...paid, O.stepReady, O.stepOnTheWay, O.stepDelivered] : [O.stepPlaced, ...paid, O.stepReady, O.stepCollected];
}

/** Paid on its own step: collected first and paid (paid on this phone counts before comandes lets it through). */
const onPaidStep = (order: Order, paidHere: boolean): boolean => paidFirst(order) && (order.hold === undefined || paidHere || order.money.balanceCents === 0);

/**
 * The steps and where the order is on them, or null while it has none (awaiting payment: the number and «Rebuda»
 * come once it's paid). A cancelled or expired order keeps the step it had reached, greyed; one cancelled before it
 * was ever placed has none.
 */
export function orderSteps(order: Order, context: Pick<OrderContext, 'cancelling'> & Partial<Pick<OrderContext, 'paidHere'>>): OrderStepsView | null {
  const labels = stepLabels(order);
  const steps = labels.map((label) => ({ label }));
  // «Pagada», when it's a step, sits between «Rebuda» and «Llesta» (comandes's stepIndex).
  const paid = paidFirst(order) ? 1 : 0;
  const paidStep = onPaidStep(order, context.paidHere === true) ? 1 : 0;
  const reached = order.readyAt === undefined ? paidStep : 1 + paid;
  const stopped = (look: OrderStepsLook): OrderStepsView | null => (order.placedAt === undefined ? null : { steps, current: reached, look });
  if (context.cancelling) return order.status === 'awaitingPayment' ? null : stopped(ORDER_STEPS.cancelled);
  switch (order.status) {
    case 'awaitingPayment':
    case 'unknown':
      return null;
    case 'placed':
      return { steps, current: paidStep, look: isHeld(order) && context.paidHere !== true ? ORDER_STEPS.held : ORDER_STEPS.placed };
    case 'ready':
      return allOnItsWay(order) ? { steps, current: 2 + paid, look: ORDER_STEPS.onItsWay } : { steps, current: 1 + paid, look: ORDER_STEPS.ready };
    case 'handedOver':
      return { steps, current: labels.length, look: ORDER_STEPS.handedOver };
    case 'cancelled':
      return stopped(ORDER_STEPS.cancelled);
    case 'expired':
      return stopped(ORDER_STEPS.expired);
    default:
      return order.status satisfies never;
  }
}

/**
 * Everything still to come is on its way: a member carries every ready line (comandes ADR 0012). A line that got ready
 * after the take waits at the bar, so the order isn't «De camí» as a whole (its parts show each line's stage).
 */
function allOnItsWay(order: Order): boolean {
  const { counts } = orderProgress(order);
  return counts.onItsWay.lines > 0 && counts.ready.lines === 0 && counts.making.lines === 0;
}

// ---- the status line ------------------------------------------------------------------------------------------------

/** Whole minutes left to pay (at least 1 while it hasn't expired), or null when comandes gave no expiry. */
export function minutesLeft(order: Pick<Order, 'expiresAt'>, nowMs: number): number | null {
  if (order.expiresAt === undefined) return null;
  const left = Date.parse(order.expiresAt) - nowMs;
  return Number.isFinite(left) ? Math.max(1, Math.ceil(left / 60_000)) : null;
}

/** The table's label or the place the order goes to, or null for a pickup. */
function destinationOf(order: Pick<Order, 'handover'>): { readonly table: string | null; readonly place: string | null } | null {
  if (order.handover.kind !== 'delivery') return null;
  const to = order.handover.destination;
  switch (to.kind) {
    case 'table':
      return { table: to.tableLabel, place: null };
    case 'place':
      return { table: null, place: to.place };
    case 'unknown':
      return { table: null, place: null };
    default:
      return to satisfies never;
  }
}

/** The sentence under the steps (UX.md § 4.7's table, § 13.7), the Order page's `role="status"`; null for none. */
export function statusLine(order: Order, context: OrderContext): string | null {
  if (context.cancelling) return O.cancelling;
  switch (order.status) {
    case 'awaitingPayment': {
      if (context.paidHere) return O.waitingNumber;
      return O.statusPendingOnly;
    }
    case 'placed':
      if (isHeld(order) && !context.paidHere) return heldWords(order);
      return broughtLine(order) ?? (onPaidStep(order, context.paidHere) ? O.stepPaid : O.statusPlaced);
    case 'ready': {
      const brought = broughtLine(order);
      if (brought !== null) return brought;
      const to = destinationOf(order);
      if (to === null) return order.number === undefined ? O.pillSubPickup : O.statusReadyPickup(order.number);
      if (!allOnItsWay(order)) return O.statusReadyDelivery;
      return to.table === null ? O.statusTaken : O.statusTakenTable(to.table);
    }
    case 'handedOver':
      return order.handover.kind === 'delivery' ? O.statusDelivered : O.statusCollected;
    case 'cancelled':
      return cancelledLine(order.cancellation);
    case 'expired':
      return O.statusExpired;
    case 'unknown':
      return null;
    default:
      return order.status satisfies never;
  }
}

/**
 * The quieter line under the status, or null: an order awaiting its payment, the minutes it has left («Caduca d'aquí a
 * 12 min»); one on hold, what happens once it's paid («Quan estigui pagada, la preparem.»); one collected first and
 * paid, under «Pagada», «La barra ja la prepara.».
 */
export function statusSub(order: Order, context: OrderContext): string | null {
  if (context.cancelling) return null;
  // Collected first and paid: «Pagada», then what happens now (comandes's heading and detail).
  if (order.status === 'placed' && onPaidStep(order, context.paidHere) && broughtLine(order) === null) return O.statusPlaced;
  if (context.paidHere) return null;
  if (order.status === 'awaitingPayment') {
    const minutes = minutesLeft(order, context.nowMs);
    return minutes === null ? null : O.rowExpires(minutes);
  }
  return isHeld(order) ? O.heldThen : null;
}

/**
 * What a held order waits for: somebody comes to collect it where the order says the player is, or they pay at the bar;
 * then it's prepared.
 */
export const heldWords = (order: Pick<Order, 'handover'>): string => (collectedWhereTheyAre(order.handover) ? O.heldThere : O.heldAtBar);

/**
 * A pickup a member brings instead (D497, comandes ADR 0014), while it's open: «Te la portem a la taula B3.», or «No
 * t’hem vist: te la portem a la taula B3.» when something of it had waited ready a minute. Null for any other order.
 */
function broughtLine(order: Order): string | null {
  const brought = broughtOf(order);
  return brought === null ? null : `${broughtNote(brought)}.`;
}

/**
 * Why a cancelled order stopped: the player's own cancel, the bar's words, or a plain «Cancel·lada.» (no reason;
 * comandes's `allLinesRemoved`, every line taken off; a kind this client doesn't know).
 */
function cancelledLine(cancellation: Order['cancellation']): string {
  if (cancellation === undefined) return O.statusCancelled;
  const { reason } = cancellation;
  switch (cancellation.kind) {
    case 'cancelled':
      if (cancellation.by === 'customer') return O.statusCancelledByYou;
      return reason === undefined ? O.statusCancelled : O.statusRejected(reason);
    case 'rejected':
      return reason === undefined ? O.statusCancelled : O.statusRejected(reason);
    case 'allLinesRemoved':
    case 'unknown':
      return O.statusCancelled;
    default:
      return cancellation.kind satisfies never;
  }
}

// ---- the payment chip and the stamp ---------------------------------------------------------------------------------

export interface ChipView {
  readonly label: string;
  readonly color: (typeof ORDER_PAYMENT_CHIP)[keyof typeof ORDER_PAYMENT_CHIP]['color'];
}

/** «Pagada», «Per pagar · 14,00 €» («Pagant…» while `paying`), «Retornada», «Part retornada», or null (nothing owed, nothing paid). */
export function paymentChip(order: Order, context: Pick<OrderContext, 'paidHere' | 'paying'>): ChipView | null {
  if (order.refunded) {
    const whole = order.money.dueCents === 0 || order.status === 'cancelled' || order.status === 'expired';
    return whole ? { label: O.refunded, ...ORDER_PAYMENT_CHIP.refunded } : { label: O.partRefunded, ...ORDER_PAYMENT_CHIP.partRefunded };
  }
  if (context.paidHere && order.paymentState !== 'nothingDue') return { label: O.paid, ...ORDER_PAYMENT_CHIP.paid };
  switch (order.paymentState) {
    case 'paid':
      return { label: O.paid, ...ORDER_PAYMENT_CHIP.paid };
    case 'unpaid':
    case 'partlyPaid':
      if (context.paying === true) return { label: O.statusPaying, ...ORDER_PAYMENT_CHIP.unpaid };
      return order.status === 'cancelled' || order.status === 'expired' ? null : { label: O.toPay(euro(order.money.balanceCents)), ...ORDER_PAYMENT_CHIP.unpaid };
    case 'nothingDue':
    case 'unknown':
      return null;
    default:
      return order.paymentState satisfies never;
  }
}

export interface StampView {
  readonly label: string;
  readonly color: 'red' | 'slate';
}

/** The stamp over a stopped order (`order-cancel`): «CANCEL·LADA» in red, «CADUCADA» in slate; null otherwise. */
export function stampOf(order: Pick<Order, 'status'>, context: Pick<OrderContext, 'cancelling'>): StampView | null {
  if (context.cancelling || order.status === 'cancelled') return { label: O.cancelledStamp, color: 'red' };
  return order.status === 'expired' ? { label: O.expiredStamp, color: 'slate' } : null;
}

/** Shown stopped (dimmed, stamped): cancelled, being cancelled, or expired. */
export const isStopped = (order: Pick<Order, 'status'>, context: Pick<OrderContext, 'cancelling'>): boolean => stampOf(order, context) !== null;

// ---- the lines ------------------------------------------------------------------------------------------------------

export interface LineView {
  readonly id: string;
  /** Its count and line name, one line (comandes ADR 0011): «2 Estrelles», «Bikini de pernil», «2 × Patates xips». */
  readonly text: string;
  /**
   * Quiet after the name, on the same line: a card's price label and the picks the name doesn't say («Des de la Quina
   * 3», «Fanta Taronja»); null when the name says it all.
   */
  readonly quiet: string | null;
  /** The player's note for the bar, in «»; null without one. */
  readonly note: string | null;
  readonly amount: string;
  /** An alcohol entry's line: the menu's «+18» chip beside its name (UX.md § 4.7). */
  readonly alcohol: boolean;
  /** The illustration the line showed when ordered (its snapshot), for its sticker; null: the placeholder. */
  readonly illustration: Illustration | null;
  /** Taken off the order (an ID check, a member): struck through, with why when comandes says it. */
  readonly removed: boolean;
  readonly removedNote: string | null;
}

/** The lines as «Has demanat» lists them (a line kind this client doesn't know is left out). */
export function orderLines(order: Pick<Order, 'lines'>): LineView[] {
  const views: LineView[] = [];
  for (const line of order.lines) {
    if (line.kind === 'unknown') continue;
    const note = line.kind === 'menuEntry' && line.note !== undefined && line.note !== '' ? `«${line.note}»` : null;
    views.push({
      id: line.id,
      text: countedNameOf(line),
      quiet: quietPartOf(line),
      note,
      amount: euro(line.totalCents),
      alcohol: line.kind === 'menuEntry' && line.alcohol,
      illustration: line.kind === 'menuEntry' ? (line.illustration ?? null) : null,
      removed: line.removed !== undefined,
      removedNote: line.removed?.reason === 'idCheckFailed' ? O.removedLine : null,
    });
  }
  return views;
}

/** The order's total as «Has demanat» ends: what it costs, or, once stopped, what it would have. */
export function orderTotal(order: Pick<Order, 'status' | 'money'>): string {
  const stopped = order.status === 'cancelled' || order.status === 'expired';
  return euro(stopped ? order.money.itemsCents - order.money.giveAwayCents : order.money.dueCents);
}

/** «A la taula 🌵 · A nom de Pau», «A la barra», «Al costat de l'escenari». */
export function handoverLine(order: Pick<Order, 'handover' | 'customerName'>): string {
  const to = destinationOf(order);
  const where = to === null ? O.atBar : to.table !== null ? O.atTable(to.table) : to.place;
  const name = order.customerName === undefined || order.customerName === '' ? null : O.forName(order.customerName);
  return [where, name].filter((part) => part !== null).join(' · ');
}

// ---- the title and what can be done --------------------------------------------------------------------------------

/** «Comanda 23», or «La teva comanda» while it has no number. */
export const orderTitle = (order: Pick<Order, 'number'>): string => (order.number === undefined ? O.orderTitlePending : O.orderTitle(order.number));

export type ReorderKind = 'reorder' | 'reorderAgain';

export interface OrderActions {
  /**
   * «Cancel·la la comanda»: awaiting payment or placed, paid or not (comandes refunds a phone's payment), while nothing
   * is in the player's hands yet.
   */
  readonly cancel: boolean;
  /** «Pagar 14,00 €»: awaiting payment and not paid on this phone yet (the pay area, agent G's). */
  readonly pay: boolean;
  /** «Paga-la ara»: placed and left to pay (at the handover, or held), payable from the phone meanwhile. */
  readonly payNow: boolean;
  /** «Repeteix» once handed over; «Torna a demanar» once cancelled or expired. */
  readonly reorder: ReorderKind | null;
  /** «Afegeix el cartró»: a card line is in the player's hands (Q8): the order handed over, or that part of it. */
  readonly addCard: boolean;
  /** «Avisa'm» belongs here: it's on its way to ready (placed, or paid and waiting for its number). */
  readonly notify: boolean;
}

/** What the Order page offers for this order now. `cardEntryIds`: the card entries («Cartró normal», «especial»). */
export function orderActions(order: Order, context: Pick<OrderContext, 'cancelling' | 'paidHere'>, cardEntryIds: readonly string[]): OrderActions {
  const live = !context.cancelling;
  return {
    cancel: live && canCancel(order),
    pay: live && order.status === 'awaitingPayment' && !context.paidHere,
    payNow: live && !context.paidHere && owesPlaced(order) && order.money.balanceCents >= CARD_MINIMUM_CENTS,
    reorder: !live ? null : order.status === 'handedOver' ? 'reorder' : order.status === 'cancelled' || order.status === 'expired' ? 'reorderAgain' : null,
    addCard: cardWithPlayer(order, cardEntryIds),
    notify: live && (order.status === 'placed' || (order.status === 'awaitingPayment' && context.paidHere)),
  };
}

// ---- «Abans» --------------------------------------------------------------------------------------------------------

/** A past order's word: «Lliurada», «Recollida», «Cancel·lada», «Caducada»; null for a state this client doesn't know. */
export function pastWord(order: Pick<Order, 'status' | 'handover'>, context: Pick<OrderContext, 'cancelling'>): string | null {
  if (context.cancelling) return O.pastCancelled;
  switch (order.status) {
    case 'handedOver':
      return order.handover.kind === 'delivery' ? O.pastDelivered : O.pastCollected;
    case 'cancelled':
      return O.pastCancelled;
    case 'expired':
      return O.pastExpired;
    case 'awaitingPayment':
    case 'placed':
    case 'ready':
    case 'unknown':
      return null;
    default:
      return order.status satisfies never;
  }
}
