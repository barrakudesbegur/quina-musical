// One order as the Comandes tab lists it (UX.md § 4.6; the user, 5 Dec 2026: "in comandes, when i have one, it shows a
// button with > and list of many products: it looks bad, because the text is long and small … maybe just a label is fine
// to let the user know the state or what to do", and "it may not need to look like a button … because the comanda itself
// is already a button"). A row is one tap target to the order's page: its number on the paper disc, its state as a
// label in the live order pill's words and colours («En marxa», «A la barra!», «A punt», «De camí»; «Per pagar · 5,00 €»
// while it's to pay; «Lliurada», «Cancel·lada», «Caducada» once it's over), one short line of what to do or what's
// next («Passa a la barra i digues el 23», «Arriba a la taula B3», «Llest: Birra» for a part), and its lines' stickers,
// three at most and «+2» for the rest. The products' names live on the Order page. Pure.
import type { Illustration, Order } from '../../../../packages/comandes/index.ts';
import { formatClock } from '../../../../packages/rules/time.ts';
import { O } from '../strings.ts';
import { orderProgress } from './line-progress.ts';
import { euro } from './money.ts';
import { heldWords, isStopped, minutesLeft, orderTitle, pastWord, type OrderContext } from './order-view.ts';
import { partsStatus, showsParts } from './parts-view.ts';
import { broughtNote, broughtOf } from './parts-words.ts';
import { pillMoment, PILL_LOOK, type PillMoment } from './pill.ts';

/** The state label's colour: the pill's (orange, green, slate), and the error red of a cancel. */
export type OrderRowColor = 'orange' | 'green' | 'slate' | 'red';

export interface OrderRowState {
  /** The pill's word for the moment, or the past word: «En marxa», «Lliurada». */
  readonly label: string;
  readonly color: OrderRowColor;
  /** Solid while the order is open (the pill's fill); the palette's pale fill once it's over. */
  readonly solid: boolean;
  /** A mark before the word once it's over: ✓ handed over, ✕ cancelled or expired. */
  readonly icon: 'check' | 'close' | null;
}

export interface OrderRowSticker {
  readonly lineId: string;
  /** The illustration the line was ordered with; null: the placeholder sticker. */
  readonly illustration: Illustration | null;
}

/** How many stickers a row shows before «+n». */
export const ROW_STICKERS = 3;

export interface OrderRowView {
  readonly orderId: string;
  /** «Comanda 23», «La teva comanda»: who it is, for screen readers (the disc shows the number). */
  readonly title: string;
  /**
   * The disc: the number on paper; «··» (null) while a payment this phone confirmed waits for it; the bank card on orange
   * while it's to pay (the pill's; never a «!»: the user, 5 Dec 2026); «–» on slate for one that ended without a number.
   */
  readonly disc: { readonly value: string | null; readonly color: 'snow' | 'orange' | 'slate'; readonly icon: 'card-pay' | null };
  readonly state: OrderRowState;
  /** What to do or what's next, one short line; null when the state says it all. */
  readonly hint: string | null;
  readonly stickers: readonly OrderRowSticker[];
  /** Lines beyond the stickers shown («+2»). */
  readonly more: number;
  /** Over before its time (cancelled, being cancelled, expired): the row is muted. */
  readonly stopped: boolean;
  /** Its accessible name: «Comanda 23: En marxa. La barra la prepara. Obre-la». */
  readonly label: string;
}

/** The open moment's state: the pill's word and fill (a payment this phone confirmed is being made as far as it knows). */
function openState(order: Order, moment: PillMoment): OrderRowState {
  const look = PILL_LOOK[moment];
  const label = moment === 'toPay' || moment === 'held' ? O.toPay(euro(order.money.balanceCents)) : look.word;
  return { label, color: look.color, solid: true, icon: null };
}

/** An order that's over: «Lliurada» / «Recollida» green with ✓, «Cancel·lada» red and «Caducada» slate with ✕. */
function pastState(order: Order, context: OrderContext): OrderRowState {
  const word = pastWord(order, context) ?? O.statusPendingOnly;
  if (isStopped(order, context)) return { label: word, color: order.status === 'expired' ? 'slate' : 'red', solid: false, icon: 'close' };
  return { label: word, color: 'green', solid: false, icon: 'check' };
}

/** Where a delivery arrives, or a brought pickup's words (D497): «Arriba a la taula B3», «Te la portem a la taula B3». */
function arrives(order: Order): string {
  const brought = broughtOf(order);
  if (brought !== null) return broughtNote(brought);
  const to = order.handover.kind === 'delivery' ? order.handover.destination : null;
  return to?.kind === 'table' ? O.pillArrivesTable(to.tableLabel) : O.pillArrives;
}

/** The open moment's line: what to do (pay, walk to the bar and say the number) or what's next. */
function openHint(order: Order, moment: PillMoment, context: OrderContext): string | null {
  const progress = orderProgress(order);
  if (moment !== 'toPay' && showsParts(order, progress)) return partsStatus(order, progress, context.nowMs).headline;
  const brought = broughtOf(order);
  switch (moment) {
    case 'toPay': {
      const minutes = minutesLeft(order, context.nowMs);
      return minutes === null ? null : O.rowExpires(minutes);
    }
    case 'held':
      return heldWords(order);
    case 'making':
      return brought === null ? O.rowMaking : broughtNote(brought);
    case 'readyPickup':
      return order.number === undefined ? O.pillSubPickup : O.pillSayNumber(order.number);
    case 'readyDelivery':
      return brought === null ? O.pillBrought : broughtNote(brought);
    case 'onItsWay':
      return arrives(order);
    case 'handedOver':
    case 'cancelled':
      return null;
    default:
      return moment satisfies never;
  }
}

/** Why an order that's over stopped, or when it was handed over: «La barra diu: …», «9:47 pm». */
function pastHint(order: Order, context: OrderContext): string | null {
  if (context.cancelling) return O.cancelling;
  if (order.status === 'expired') return O.pillExpiredSub;
  if (order.status === 'cancelled') {
    const cancellation = order.cancellation;
    if (cancellation?.kind === 'cancelled' && cancellation.by === 'customer') return O.rowCancelledByYou;
    if (cancellation?.reason !== undefined) return O.pillBarSays(cancellation.reason);
  }
  const ms = Date.parse(order.closedAt ?? order.handedOverAt ?? order.updatedAt);
  return Number.isFinite(ms) ? formatClock(ms) : null;
}

function discOf(order: Order, context: OrderContext, open: boolean): OrderRowView['disc'] {
  if (order.number !== undefined) return { value: String(order.number), color: 'snow', icon: null };
  if (!open) return { value: '–', color: 'slate', icon: null };
  return context.paidHere ? { value: null, color: 'snow', icon: null } : { value: '', color: 'orange', icon: 'card-pay' };
}

/** The order as its row in Comandes shows it, open («Ara») or over («Abans»). */
export function orderRow(order: Order, context: OrderContext): OrderRowView {
  const live = context.cancelling ? null : pillMoment(order);
  // A payment confirmed on this phone is being made as far as the player knows (the pill says so too).
  const moment: PillMoment | null = (live === 'toPay' || live === 'held') && context.paidHere ? 'making' : live;
  /** Being paid on the bank's side (P6): «Pagant», with nothing for the player to hurry about. */
  const paying = (moment === 'toPay' || moment === 'held') && context.paying === true;
  const open = moment === null ? null : openState(order, moment);
  const state = open === null ? pastState(order, context) : paying ? { ...open, label: O.pillWordPaying } : open;
  const hint = moment === null ? pastHint(order, context) : context.paidHere && live === 'toPay' ? O.waitingNumber : paying ? null : openHint(order, moment, context);
  const lines = orderProgress(order).lines.filter((line) => line.state !== 'removed');
  const title = orderTitle(order);
  return {
    orderId: order.id,
    title,
    disc: discOf(order, context, moment !== null),
    state,
    hint,
    stickers: lines.slice(0, ROW_STICKERS).map((line) => ({ lineId: line.lineId, illustration: line.line.kind === 'menuEntry' ? (line.line.illustration ?? null) : null })),
    more: Math.max(0, lines.length - ROW_STICKERS),
    stopped: moment === null && isStopped(order, context),
    label: O.orderRowLabel(title, state.label, hint),
  };
}
