// The mock's comandes event: its menu, tables, customers and orders, and the rules comandes applies to them
// (domain.md and the contract): prices and stock through packages/comandes's own rules, the shared stock items and the
// quick picks as comandes d31d68b has them (stock.ts), order numbers 1–99 skipping
// open ones, the unpaid limits, the order states and who may move them, orders handed over in parts (comandes ADR 0010:
// each line's `readyAt` and `handedOver`, the status from the lines), lines taken by members (ADR 0012: each line's
// `taken`, the order's the latest), line names and price labels kept on the lines (ADR 0011, 0013), pickups with where
// the customer will be and a member bringing one instead (ADR 0014: it becomes a delivery `fromPickup`), entries off
// sale to customers only (`audience`), payments and refunds, paying on Redsys's page and Bizum from the app's own page
// (comandes ADR 0017, docs/plan-bizum-rtp.md: the tries, the fake bank, bank.ts), the cards Redsys keeps for later payments
// (pay-by-reference, comandes 18 Dec: `saveCard`, the card kept by customer, a payment with it), and expiry. Every change appends to the event log (seq) with what changed (the event-log type and the lines
// whose marks moved), which the streams and the webhooks send out. No HTTP here: server.ts maps it.
import {
  canPayAtHandover,
  isLineReady,
  latestTaken,
  linesToBring,
  linesToHandOver,
  openUnpaidBalances,
  startsOnHold,
  priceCart,
  problemType,
  PROBLEM_STATUS,
  showsVariants,
  bizumPhone,
  type AvailabilityInput,
  type BizumRequest,
  type CATEGORY_TONES,
  type Category,
  type DeliveryDestination,
  type EventLogType,
  type EventState,
  type KnownProblemCode,
  type Menu,
  type MenuEntry,
  type MenuEntryPatch,
  type Order,
  type OrderCreateInput,
  type OrderLine,
  type OrderMoney,
  type Payment,
  type PaymentRedirect,
  type PricedLine,
  type PublicEvent,
  type ReadyBoard,
  type Refund,
  type CardForm,
  type CardFormPayment,
  type CardFormPaymentInput,
  type SavedCard,
  type SavedCardPayment,
  type SentHandoverPayment,
  type Tables,
  type Taken,
} from '../../packages/comandes/index.ts';
import {
  BIZUM_ORDER_LIMITS,
  bizumFakeOutcome,
  isAllowedReturnUrl,
  redsysOrderNumber,
  returnLocation,
  MOCK_SAVED_CARD,
  type BankPageView,
  type BankTiming,
  type ProviderSetting,
  type SavedCardOutcome,
} from './bank.ts';
import { typedCardOutcome } from './card-frame.ts';
import { newId, newToken } from './ids.ts';
import { iconAt, SEED, seedEvent, seedMenu, seedStock, seedTables, type MockStockItem, type MockStripePublic } from './seed.ts';
import { reserveItems, shownEntry, type ItemQuantity } from './stock.ts';

/** A problem as comandes answers it: its HTTP status and its problem+json body. */
export interface Problem {
  readonly status: number;
  readonly body: Readonly<Record<string, unknown>>;
}

export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: Problem };

const TITLES: Partial<Record<KnownProblemCode, string>> = {
  validation: 'The request is not valid',
  unauthorized: 'Not signed in, or the credentials are not valid',
  forbidden: 'Not allowed',
  notFound: 'Not found',
  versionConflict: 'Somebody changed it first',
  preconditionRequired: '`If-Match` is required',
  eventNotOpen: 'The event is not open',
  orderingPaused: 'Customer ordering is paused',
  unpaidLimitReached: 'Too much left to pay at handover',
  invalidTransition: 'The order can’t do that now',
  cancelNeedsBar: 'Part of it was paid at the bar: ask there to cancel it',
  unknownTable: 'No such table at this event',
  paymentProviderUnavailable: 'The payment provider can’t be reached right now',
  amountTooLow: 'Below the minimum for card payments',
  amountChanged: 'What the order owes changed meanwhile',
  conflict: 'Conflict',
  paymentProviderChanged: 'Pay with the other provider',
  rateLimited: 'Too many requests',
};

/** Stripe's minimum charge in EUR (comandes's STRIPE_MINIMUM_CENTS): a card payment under it is `amountTooLow`. */
export const STRIPE_MINIMUM_CENTS = 50;

export function problem(code: KnownProblemCode, extra: Readonly<Record<string, unknown>> = {}, detail?: string): Problem {
  const status = PROBLEM_STATUS[code];
  return {
    status,
    body: {
      type: problemType(code),
      title: TITLES[code] ?? code,
      status,
      ...(detail === undefined ? {} : { detail }),
      code,
      ...extra,
    },
  };
}

const fail = (code: KnownProblemCode, extra?: Readonly<Record<string, unknown>>, detail?: string): Outcome<never> => ({
  ok: false,
  problem: problem(code, extra, detail),
});

/** How payments happen: in `fake` mode the control API pays; in `stripe` mode real test-mode PaymentIntents. */
export interface Payments {
  readonly mode: 'fake' | 'stripe';
  /** A PaymentIntent for the amount; `null` when the provider can't be reached. */
  create(intent: { readonly orderId: string; readonly paymentId: string; readonly amountCents: number }): Promise<{
    readonly clientSecret: string;
    readonly intentId: string;
  } | null>;
  cancel(intentId: string): Promise<void>;
  /** Refunds the whole PaymentIntent; `pending` until Stripe settles it. */
  refund(intentId: string, amountCents: number): Promise<{ readonly status: RefundStatus; readonly refundId: string } | null>;
}

type RefundStatus = 'succeeded' | 'pending' | 'failed';

/** A PaymentIntent's or its refunds' state as Stripe has it now (stripe.ts reads it back for each Stripe event). */
export type StripeUpdate =
  | { readonly kind: 'intent'; readonly intentId: string; readonly status: 'succeeded' | 'canceled' }
  | { readonly kind: 'intent'; readonly intentId: string; readonly status: 'failed'; readonly failureMessage: string }
  | {
      readonly kind: 'refunds';
      readonly intentId: string;
      readonly refunds: readonly { readonly refundId: string; readonly status: RefundStatus }[];
    };

/** One entry of the event log, for the streams and the webhooks. */
export type LogEntry =
  | {
      readonly seq: number;
      readonly at: string;
      readonly kind: 'order';
      /** The webhook type (or the customer stream's `order.created`). */
      readonly type:
        | 'order.created'
        | 'order.placed'
        | 'order.ready'
        | 'order.taken'
        | 'order.handed_over'
        | 'order.cancelled'
        | 'order.payment_updated'
        | 'order.expired'
        | 'order.updated';
      readonly order: Order;
      /** What changed (comandes's `change`): the event-log entry behind it, and the lines whose marks moved. */
      readonly change: OrderLogChange;
    }
  | { readonly seq: number; readonly at: string; readonly kind: 'menu'; readonly entry: MenuEntry }
  | { readonly seq: number; readonly at: string; readonly kind: 'event'; readonly event: EventState }
  | {
      readonly seq: number;
      readonly at: string;
      readonly kind: 'readyBoard';
      readonly readyBoard: ReadyBoard;
      readonly change: { readonly kind: 'preparing' | 'ready' | 'gone'; readonly number: number };
    }
  /** The venue map changed: the public stream's `venue_map.updated` (no webhook). */
  | { readonly seq: number; readonly at: string; readonly kind: 'venueMap'; readonly version: number }
  /**
   * A category changed in the catalog: the public stream's `menu.category_updated` while customers see an entry in it
   * (`customersSee`, as it was then), no webhook (comandes 9aa17bc).
   */
  | { readonly seq: number; readonly at: string; readonly kind: 'category'; readonly category: Category; readonly customersSee: boolean }
  /**
   * A payment try made or moved without the order's payment state moving (a try on the bank's page, a Bizum request, a
   * try refused or lapsed): members only in comandes (`payment.*`), so neither stream nor the webhooks carry it. The
   * order turning paid is an order entry as ever.
   */
  | { readonly seq: number; readonly at: string; readonly kind: 'payment'; readonly order: Order; readonly change: 'payment.created' | 'payment.updated' };
type Distribute<T> = T extends unknown ? Omit<T, 'seq' | 'at'> : never;
export type NewLogEntry = Distribute<LogEntry>;
type OrderLogType = Extract<LogEntry, { kind: 'order' }>['type'];

/** An order webhook's `data.change`: the event-log type behind it, and the lines it touched. */
export interface OrderLogChange {
  readonly type: EventLogType;
  readonly lineIds: readonly string[];
}

interface Customer {
  readonly id: string;
  readonly token: string;
}

/** The member and device the control API acts as. */
const MOCK_MEMBER = { memberId: 'mem_01kdgc5m0000000000000mock0', deviceId: 'dev_01kdgc5m0000000000000mock0' };
const MOCK_CASH_BOX = 'box_01kdgc5m0000000000000mock0';

export interface MockEventOptions {
  /** Where the mock serves its illustrations and icons. */
  readonly origin: string;
  readonly payments: Payments;
  readonly stripe: MockStripePublic | null;
  /** How long an order paid now waits for its payment (comandes: 15 minutes). */
  readonly expireAfterMs: number;
  readonly now: () => number;
  /** Called with every new log entry. */
  readonly onLog: (entry: LogEntry) => void;
  /** Who takes «Pagar ara» at the start (and after a reset). */
  readonly provider: ProviderSetting;
  /** Where a customer paying cash is asked which notes and coins, at the start and after a reset; left out: `always`. */
  readonly askCashAmount?: 'always' | 'afterOrdering' | 'never';
  /** Orders to pay at the handover held until they're paid, at the start and after a reset; left out: comandes's default, above 50 €. */
  readonly payFirst?: NonNullable<EventChange['payFirst']>;
  /** The fake bank's and Bizum's timings. */
  readonly bank: BankTiming;
  /** What a payment with the card kept answers, at the start and after a reset; left out: `paid`. */
  readonly savedCardOutcome?: SavedCardOutcome;
}

function vatBreakdown(lines: readonly OrderLine[]): OrderMoney['vat'] {
  const byRate = new Map<number, number>();
  for (const line of lines) {
    if (line.kind !== 'menuEntry' || line.removed !== undefined) continue;
    byRate.set(line.vatRate, (byRate.get(line.vatRate) ?? 0) + line.totalCents);
  }
  return [...byRate.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([vatRate, grossCents]) => {
      const baseCents = Math.round((grossCents * 10_000) / (10_000 + Math.round(vatRate * 100)));
      return { vatRate, grossCents, baseCents, vatCents: grossCents - baseCents };
    });
}

/** An order's money and payment state from its lines, payments and refunds (domain.md › What an order owes). */
function settle(order: Order): Order {
  const closedUnpaid = order.status === 'cancelled' || order.status === 'expired';
  const items = order.lines.reduce((sum, line) => sum + (line.kind === 'menuEntry' && line.removed === undefined ? line.totalCents : 0), 0);
  const paid = order.payments.reduce((sum, payment) => sum + (payment.status === 'succeeded' ? payment.amountCents : 0), 0);
  const refunded = order.refunds.reduce((sum, refund) => sum + (refund.status === 'succeeded' ? refund.amountCents : 0), 0);
  const pending = order.payments.reduce((sum, payment) => sum + (payment.status === 'pending' ? payment.amountCents : 0), 0);
  const due = closedUnpaid ? 0 : items;
  const paidCents = paid - refunded;
  const money: OrderMoney = {
    itemsCents: items,
    giveAwayCents: 0,
    dueCents: due,
    paidCents,
    balanceCents: Math.max(0, due - paidCents),
    refundedCents: refunded,
    pendingCents: pending,
    vat: closedUnpaid ? [] : vatBreakdown(order.lines),
  };
  const paymentState = due === 0 ? 'nothingDue' : paidCents <= 0 ? 'unpaid' : paidCents < due ? 'partlyPaid' : 'paid';
  return { ...order, money, paymentState, refunded: order.refunds.length > 0 };
}

/**
 * A hold goes by itself once there's nothing left to pay, or the order is no longer waiting at the bar. Paid, it was let
 * through by its payment: `releasedAt` (comandes 4e997f2, `release.paid`).
 */
function withoutOldHold(order: Order, at: string): Order {
  if (order.hold === undefined || (order.status === 'placed' && order.money.balanceCents > 0)) return order;
  const { hold: _hold, ...rest } = order;
  const paid = (order.status === 'placed' || order.status === 'ready') && order.money.balanceCents === 0;
  return paid ? { ...rest, releasedAt: at } : rest;
}

/** comandes's HOLD_UNDO_MS: a member letting an order go this soon after holding it undoes a slip, leaving no trace. */
const HOLD_UNDO_MS = 60_000;

/** domain.md › Order numbers: the first after the last issued that no open order holds; past 99 held, from 100. */
export function allocateNumber(lastIssued: number | undefined, held: ReadonlySet<number>): number {
  const start = lastIssued === undefined || lastIssued >= 99 ? 1 : lastIssued + 1;
  for (let step = 0; step < 99; step += 1) {
    const candidate = ((start - 1 + step) % 99) + 1;
    if (!held.has(candidate)) return candidate;
  }
  let overflow = 100;
  while (held.has(overflow)) overflow += 1;
  return overflow;
}

function takeStock(availability: MenuEntry['availability'], quantity: number): MenuEntry['availability'] {
  if (availability.kind !== 'limited') return availability;
  const left = availability.remaining - quantity;
  return left <= 0 ? { kind: 'soldOut', cause: 'stock' } : { kind: 'limited', remaining: left };
}

function restoreStock(availability: MenuEntry['availability'], quantity: number): MenuEntry['availability'] {
  if (availability.kind === 'limited') return { kind: 'limited', remaining: availability.remaining + quantity };
  if (availability.kind === 'soldOut' && availability.cause === 'stock') return { kind: 'limited', remaining: quantity };
  return availability;
}

function availabilityOf(input: AvailabilityInput): MenuEntry['availability'] {
  switch (input.kind) {
    case 'available':
      return { kind: 'available' };
    case 'soldOut':
      return { kind: 'soldOut', cause: 'manual' };
    case 'limited':
      return input.remaining === 0 ? { kind: 'soldOut', cause: 'stock' } : { kind: 'limited', remaining: input.remaining };
    case 'unavailable':
      // `audience: 'customers'` (D496): off sale to customers only, members still sell it; kept as sent.
      return {
        kind: 'unavailable',
        ...(input.reason === undefined ? {} : { reason: input.reason }),
        ...(input.audience === undefined ? {} : { audience: input.audience }),
      };
    default:
      return input satisfies never;
  }
}

/** The stations that prepare nothing (comandes's `prepares: false`): their lines start ready, as the order is placed. */
const NON_PREPARING: ReadonlySet<string> = new Set([SEED.stations.cartrons]);

type KnownLine = Exclude<OrderLine, { readonly kind: 'unknown' }>;
const knownLines = (lines: readonly OrderLine[]): KnownLine[] => lines.filter((line): line is KnownLine => line.kind !== 'unknown');

/** Ready to hand over: its station marked it, nobody prepares it (a custom amount), or it's handed over already. */
const lineReady = isLineReady;
/** What's still to hand over: the lines not removed and not handed over (an order handed over whole has none). */
const toHandOver = linesToHandOver;
/** «Per portar»: what's ready and not handed over yet, to bring or to collect. */
const toBring = linesToBring;

/**
 * What a take with no lines named marks (ADR 0012): the ready lines nobody carries, or, when others carry them all,
 * theirs (the order was stuck). None when nothing is ready to bring.
 */
function toTake(order: Order, memberId: string): readonly KnownLine[] {
  const bring = toBring(order);
  const untaken = bring.filter((line) => line.taken === undefined);
  return untaken.length > 0 ? untaken : bring.filter((line) => line.taken?.memberId !== memberId);
}

/** The marks a line gathers after it's placed: what a change to it can move (comandes's LINE_MARKS). */
const LINE_MARKS = ['readyAt', 'handedOver', 'taken', 'removed', 'giveAway'] as const;

/** A mark as text, whatever the order of its fields. */
function markKey(mark: KnownLine[(typeof LINE_MARKS)[number]]): string {
  if (mark === undefined) return '';
  if (typeof mark === 'string') return mark;
  return JSON.stringify(Object.entries(mark).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * The lines a change touched (comandes's changedLineIds, the `lineIds` of a webhook's `change`): those whose marks
 * differ between the order before and after. Every line, for a new order.
 */
export function changedLineIds(before: Pick<Order, 'lines'> | undefined, after: Pick<Order, 'lines'>): readonly string[] {
  const known = knownLines(after.lines);
  if (before === undefined) return known.map((line) => line.id);
  const was = new Map(knownLines(before.lines).map((line) => [line.id, line]));
  return known
    .filter((line) => {
      const old = was.get(line.id);
      return old === undefined || LINE_MARKS.some((mark) => markKey(old[mark]) !== markKey(line[mark]));
    })
    .map((line) => line.id);
}

/** The latest of some timestamps (ISO 8601 in UTC sorts as text). */
function latest(times: readonly (string | undefined)[]): string | undefined {
  return times.reduce<string | undefined>((last, at) => (at !== undefined && (last === undefined || at > last) ? at : last), undefined);
}

/** One ticket per station with lines still to hand over (comandes's stationTickets): ready once all its lines are. */
function ticketsOf(order: Pick<Order, 'status' | 'lines'>): Order['tickets'] {
  const byStation = new Map<string, KnownLine[]>();
  for (const line of toHandOver(order)) {
    if (line.kind !== 'menuEntry') continue;
    byStation.set(line.stationId, [...(byStation.get(line.stationId) ?? []), line]);
  }
  return [...byStation].map(([stationId, lines]) => {
    const lineIds = lines.map((line) => line.id);
    if (!lines.every(lineReady)) return { stationId, status: 'preparing', lineIds };
    const readyAt = latest(lines.map((line) => line.readyAt ?? line.handedOver?.at));
    return { stationId, status: 'ready', ...(readyAt === undefined ? {} : { readyAt }), lineIds };
  });
}

function withoutTaken(order: Order): Order {
  const { taken: _taken, ...rest } = order;
  return rest;
}

/** A move of the whole order that a change to its lines makes (comandes's settle adds its entry). */
type WholeMove = 'order.ready' | 'order.unready' | 'order.handed_over';

/**
 * The order after a change to its lines (comandes's settle): handed over once nothing is left to hand over, ready
 * once everything left is ready, placed otherwise; the order's `taken` is its lines' latest (ADR 0012); the tickets
 * follow the lines. `move` is the whole order's move, if any: it's what the change is sent as (comandes sends a part's
 * entry to members only then).
 */
function progressed(changed: Order, at: string): { readonly order: Order; readonly move?: WholeMove } {
  const left = toHandOver(changed);
  let order: Order;
  let move: WholeMove | undefined;
  if (left.length === 0) {
    const handedOverAt = latest(knownLines(changed.lines).map((line) => line.handedOver?.at)) ?? at;
    order = { ...changed, status: 'handedOver', readyAt: changed.readyAt ?? handedOverAt, handedOverAt, closedAt: at };
    move = 'order.handed_over';
  } else if (left.every(lineReady)) {
    order = changed.status === 'ready' ? changed : { ...changed, status: 'ready', readyAt: at };
    if (changed.status !== 'ready') move = 'order.ready';
  } else {
    const { readyAt: _readyAt, ...rest } = changed;
    order = changed.status === 'placed' ? changed : { ...rest, status: 'placed' };
    if (changed.status === 'ready') move = 'order.unready';
  }
  const taken = latestTaken(order);
  order = taken === undefined ? withoutTaken(order) : { ...order, taken };
  return { order: { ...order, tickets: ticketsOf(order) }, ...(move === undefined ? {} : { move }) };
}

/** Where a pickup's number is on the ready board (comandes's boardPlace): ready while any part waits to be collected. */
function boardPlace(order: Order): 'preparing' | 'ready' | 'gone' {
  // Held: on no board until it's paid or let through (comandes b7981dc).
  if (order.handover.kind !== 'pickup' || order.number === undefined || order.hold !== undefined) return 'gone';
  if (order.status !== 'placed' && order.status !== 'ready') return 'gone';
  return toBring(order).length > 0 ? 'ready' : 'preparing';
}

/** When a pickup's part waiting at the bar got ready: the latest of its lines to collect. */
const readyToCollectAt = (order: Order): string => latest(toBring(order).map((line) => line.readyAt ?? line.handedOver?.at)) ?? order.readyAt ?? order.updatedAt;

/** Where the customer is, as an order or a member says it: a table id or a place typed in. */
type DestinationInput = Extract<OrderCreateInput['handover'], { readonly kind: 'delivery' }>['destination'];

/** A move on the ready board: a number shown as preparing or ready, or gone from it. */
type BoardChange = Extract<LogEntry, { kind: 'readyBoard' }>['change'];

/** One thing a change to an order did: its log type (the webhook's) and the event-log entry behind it. */
interface OrderStep {
  readonly type: OrderLogType;
  readonly change: EventLogType;
}

/** A manager's change of the venue map: tables removed (from the list and the map), tables renamed (id → label). */
export interface VenueMapChange {
  readonly remove?: readonly string[];
  readonly rename?: Readonly<Record<string, string>>;
}

/**
 * A manager's change of a category in comandes's catalog: its name, order, tone, or icon (a name in comandes's design
 * folder, `icon-cervesa`, served at `/icons/<name>.svg`); `null` takes the tone or the icon off.
 */
export interface CategoryChange {
  readonly name?: string;
  readonly sortOrder?: number;
  readonly tone?: (typeof CATEGORY_TONES)[number] | null;
  readonly icon?: string | null;
}

/** A manager's menu change: the PATCH's fields a secret key may send, and whether the entry takes a note. */
export type ManagerPatch = MenuEntryPatch & { readonly allowNotes?: boolean };

export interface MockEvent {
  readonly payments: Payments;
  publicEvent(): PublicEvent;
  eventState(): EventState;
  menu(): Menu;
  tables(): Tables;
  readyBoard(): ReadyBoard;
  /** The log's head. */
  seq(): number;
  customerByToken(token: string): Customer | undefined;
  createCustomer(): Customer;
  ordersOf(customerId: string): readonly Order[];
  order(orderId: string): Order | undefined;
  allOrders(): readonly Order[];
  createOrder(
    input: OrderCreateInput,
    customer: Customer | undefined,
  ): Promise<
    Outcome<{ readonly order: Order; readonly customer?: Customer; readonly payment?: OnlinePaymentStart; readonly redirect?: PaymentRedirect }>
  >;
  cancelByCustomer(orderId: string, customerId: string, version: number): Promise<Outcome<Order>>;
  onlinePayment(orderId: string, customerId: string): Promise<Outcome<OnlinePaymentStart>>;
  /**
   * `POST …/pay-at-handover` (17 Dec 2026, ahead of comandes's contract): an order awaiting its payment is placed, to pay
   * at the handover, held if the event's `payFirst` says so; its open try is cancelled, and if its money comes anyway
   * the order ends paid. One placed, or paid, meanwhile comes back as it is. Works while ordering is paused.
   */
  payAtHandover(orderId: string, customerId: string, handoverPayment: SentHandoverPayment | undefined): Outcome<Order>;
  /** `PUT …/handover-payment` (ahead of the contract): how the customer means to pay, until it's paid. */
  setHandoverPayment(orderId: string, customerId: string, handoverPayment: SentHandoverPayment | null): Outcome<Order>;
  /** Who takes «Pagar ara» now. */
  provider(): ProviderSetting;
  /** A manager switching the event's provider: `event.updated` on the public stream; the answer is the public event. */
  setProvider(setting: ProviderSetting): PublicEvent;
  /**
   * `POST …/payment-redirect`: another try on Redsys's page for what the order owes, reusing a pending one for the same
   * amount and return address, else superseding every pending phone payment.
   */
  paymentRedirect(orderId: string, customerId: string, returnUrl: string | undefined, saveCard?: boolean): Outcome<PaymentRedirect>;
  /** `GET …/customers/me/saved-card`: the card kept for the customer, or null; `featureDisabled` while cards aren't kept. */
  savedCard(customerId: string): Outcome<SavedCard | null>;
  /** `DELETE …/customers/me/saved-card`: gone, whether there was one or not. */
  forgetSavedCard(customerId: string): void;
  /** `POST …/saved-card-payment`: what the order owes, with the card kept; the answer as the switch says (bank.ts). */
  savedCardPayment(orderId: string, customerId: string, returnUrl: string | undefined): Outcome<SavedCardPayment>;
  /** `POST …/card-form`: a form for Redsys's card frame, good for one payment. */
  cardForm(): Outcome<CardForm>;
  /** `POST …/card-form-payment`: what the order owes, with the card typed; the answer by its last digit (card-frame.ts). */
  cardFormPayment(orderId: string, customerId: string, input: CardFormPaymentInput): Outcome<CardFormPayment>;
  /** The switch: what the next payments with the card kept answer. */
  setSavedCardOutcome(outcome: SavedCardOutcome): SavedCardOutcome;
  /** A card kept (or dropped, null) for a customer straight away, as if a payment had asked to keep it. */
  keepCard(customerId: string, card: SavedCard | null): Outcome<SavedCard | null>;
  /** `POST …/bizum-request`: the fake Bizum answers by the number's last digit (bank.ts), within the order's limits. */
  requestBizum(orderId: string, customerId: string, phone: string, returnUrl: string | undefined): Outcome<BizumRequest>;
  /** The fake bank page's view of a try, by the reference in its address; undefined for none. */
  bankPage(ref: string): BankPageView | undefined;
  /**
   * A button on the fake bank page: `ok` pays now, `ko` fails the try, `later` pays after `payLaterMs`; the answer is
   * where the customer goes (the return address with `payment` and `orderId`), or null to show the page again (the try
   * isn't open any more).
   */
  bankAnswer(ref: string, action: 'ok' | 'ko' | 'later'): Outcome<{ readonly location: string | null }>;
  /** Whether the PaymentIntent is one this event made (`stripe listen` hears the whole sandbox). */
  hasIntent(intentId: string): boolean;
  /** Stripe's state of one of the mock's PaymentIntents, or of its refunds (others are ignored). */
  stripeUpdate(update: StripeUpdate): void;
  /** A menu entry's PATCH: the integration's fields, or a manager's (the control API), which may also allow notes. */
  patchEntry(entryId: string, patch: ManagerPatch): Outcome<MenuEntry>;
  /** A manager counting a stock item (`remaining`: the units left now); every entry linked to it shows the change. */
  setStock(stockItemId: string, remaining: number): Outcome<MockStockItem>;
  // The control API (a member's actions, and the manager's switches).
  control(orderId: string, action: ControlAction, body?: ControlBody): Promise<Outcome<Order>>;
  /**
   * «Portar-la» (comandes ADR 0014): a member brings an open pickup instead, so it becomes a delivery to the table or
   * place given (which replaces the pickup's own) or else the pickup's own, `fromPickup` the member and now; with
   * `take`, they take what's ready in the same step. Brought already: nothing changes.
   */
  bring(orderId: string, body: BringBody): Outcome<Order>;
  setEvent(change: EventChange): EventState;
  /**
   * A manager's change of the venue map: its version goes up by one (with no change too) and the public stream sends
   * `venue_map.updated`. Every id must be a table's, and labels stay unique (comandes's rule).
   */
  changeVenueMap(change: VenueMapChange): Outcome<Tables>;
  /**
   * A manager's change of a category (comandes's catalog, followed by the menu): the category as it is now, sent on the
   * public stream as `menu.category_updated` while customers see an entry in it. The same values again change nothing
   * and send nothing (comandes's rule); an id the menu doesn't hold is `notFound`.
   */
  changeCategory(categoryId: string, change: CategoryChange): Outcome<Category>;
  /** The event goes (a reset, the mock stopping): its timers stop, and the intents still waiting are cancelled. */
  close(): Promise<void>;
}

export interface OnlinePaymentStart {
  readonly paymentId: string;
  readonly clientSecret: string;
  readonly amountCents: number;
  readonly currency: 'eur';
}

/**
 * A manager's switches: open or closed, customer ordering paused (with its message), the orders to pay at the handover
 * held until they're paid (`payFirst`; null: the event says nothing, as an older comandes), and the unpaid ceiling.
 */
/** `PublicEvent.payFirst` as a manager sets it; `aboveCents` is kept with every mode. */
export interface PayFirstChange {
  readonly mode: 'never' | 'above' | 'always';
  readonly aboveCents: number;
}
export interface EventChange {
  readonly open?: boolean;
  readonly paused?: boolean;
  readonly message?: string;
  readonly payFirst?: PayFirstChange | null;
  readonly unpaidOrderLimits?: { readonly maxOpenOrders: number; readonly maxTotalCents: number };
  /** Where a customer paying cash is asked which notes and coins (comandes 21f4993). */
  readonly askCashAmount?: 'always' | 'afterOrdering' | 'never';
}

export const CONTROL_ACTIONS = ['ready', 'unready', 'taken', 'handed-over', 'cancel', 'reject', 'pay', 'expire', 'hold', 'release'] as const;
export type ControlAction = (typeof CONTROL_ACTIONS)[number];

/**
 * A control step's body: a rejection's reason; the lines a part is about (`ready`, `unready`, `taken`, `handed-over`);
 * the member who takes or hands over (`taken`, `handed-over`; the mock's member when left out).
 */
export interface ControlBody {
  readonly reason?: string;
  readonly lineIds?: readonly string[];
  readonly memberId?: string;
}

/**
 * A bring's body: where to (a table id or a place, not both; neither, the pickup's own), whether the member takes
 * what's ready at once, and who (the mock's member when left out).
 */
export interface BringBody {
  readonly tableId?: string;
  readonly place?: string;
  readonly take?: boolean;
  readonly memberId?: string;
}

/** The member the control API acts as. */
export const MOCK_MEMBER_ID = MOCK_MEMBER.memberId;

/** A try on the bank's page (Redsys's, or Redsys's on Bizum), by the reference in the fake page's address. */
interface BankTry {
  readonly ref: string;
  readonly paymentId: string;
  readonly orderId: string;
  readonly amountCents: number;
  readonly returnUrl?: string;
  readonly expiresAt: string;
  /** Redsys's page straight on Bizum, with the customer's number (E.164). */
  readonly bizumPhone?: string;
  /** «Paga més tard»: paid on the page, waiting for the bank's word. */
  confirming: boolean;
  /** The card used on this try is kept for the order's customer once it's paid (`saveCard`). */
  readonly saveCard?: boolean;
  /** The bank's 3-D Secure for a payment with the card kept (`confirm`). */
  readonly confirmKept?: boolean;
  /** The same for a card typed on the app's own page. */
  readonly confirmTyped?: boolean;
}

/** What else a try on the page is for. */
interface TryExtra {
  readonly bizum?: string;
  readonly saveCard?: boolean;
  readonly confirmKept?: boolean;
  /** The same for a card typed on the app's own page. */
  readonly confirmTyped?: boolean;
}

/** How long a try's page is handed out (comandes's ATTEMPT_TTL_MS): about 15 minutes, never past the order's expiry. */
const ATTEMPT_TTL_MS = 15 * 60_000;

export function createMockEvent(options: MockEventOptions): MockEvent {
  const { payments } = options;
  let event: Omit<PublicEvent, 'seq'> = {
    ...seedEvent(options.stripe),
    ...(options.payFirst === undefined ? {} : { payFirst: options.payFirst }),
    ...(options.askCashAmount === undefined ? {} : { askCashAmount: options.askCashAmount }),
  };
  let provider = options.provider;
  const bankTries = new Map<string, BankTry>();
  /** The Bizum requests each order sent (the limits): how many, and when the last one Bizum took went out. */
  const bizumSent = new Map<string, { readonly count: number; readonly lastSentMs?: number }>();
  /** The tries cancelled by a switch to the handover: their money can still come (the bank's page was open already). */
  const leftOpen = new Set<string>();
  const bankTimers = new Set<ReturnType<typeof setTimeout>>();
  let redsysOrders = 0;
  /** The cards Redsys keeps, by customer id (comandes keeps only the reference). */
  const savedCards = new Map<string, SavedCard>();
  let savedCardOutcome: SavedCardOutcome = options.savedCardOutcome ?? 'paid';
  /** The card forms handed out and not used yet: each one's order number. */
  const cardForms = new Map<string, string>();
  /** The menu as stored: the variants' and options' stock links, not what they show from them (stock.ts). */
  let menu = seedMenu(options.origin);
  const stock = new Map(seedStock().map((item) => [item.id, item]));
  /**
   * What each order's lines took from the stock items, by line id: given back when it's cancelled or expires, but for
   * the lines already handed over (the customer has them).
   */
  const stockTaken = new Map<string, ReadonlyMap<string, readonly ItemQuantity[]>>();
  let tables = seedTables();
  const customers = new Map<string, Customer>();
  const orders = new Map<string, Order>();
  /** Each payment's PaymentIntent and its client secret, by payment id. */
  const intents = new Map<string, string>();
  const secrets = new Map<string, string>();
  const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let lastNumber: number | undefined;
  let seq = 0;
  let board: ReadyBoard = { ready: [], preparing: [] };

  const iso = (): string => new Date(options.now()).toISOString();

  function log(entry: NewLogEntry): number {
    seq += 1;
    const full: LogEntry = { ...entry, seq, at: iso() };
    options.onLog(full);
    return seq;
  }

  const itemOf = (stockItemId: string): MockStockItem | undefined => stock.get(stockItemId);

  /** An entry as stored. */
  function storedById(id: string): MenuEntry | undefined {
    return menu.entries.find((entry) => entry.id === id);
  }

  /** An entry as the menu shows it (its stock, its quick picks): what orders are priced against. */
  function entryById(id: string): MenuEntry | undefined {
    const entry = storedById(id);
    return entry === undefined ? undefined : shownEntry(entry, itemOf);
  }

  function replaceEntry(next: MenuEntry): void {
    menu = { ...menu, entries: menu.entries.map((entry) => (entry.id === next.id ? next : entry)) };
    log({ kind: 'menu', entry: shownEntry(next, itemOf) });
  }

  /** Stock items' counts changed: each entry linked to one shows it (`menu.entry_updated`, as comandes sends). */
  function stockMoved(changed: ReadonlySet<string>): void {
    for (const entry of menu.entries) {
      const links = [...entry.variants, ...entry.optionGroups.flatMap((group) => group.options)].map((item) => item.stockLink?.stockItemId);
      if (links.some((id) => id !== undefined && changed.has(id))) log({ kind: 'menu', entry: shownEntry(entry, itemOf) });
    }
  }

  /** An order's stock items, taken or given back. Items with no count change nothing. */
  function moveItems(quantities: readonly ItemQuantity[], direction: 'take' | 'restore'): void {
    const changed = new Set<string>();
    for (const { stockItemId, quantity } of quantities) {
      const item = stock.get(stockItemId);
      if (item?.remaining === undefined) continue;
      const remaining = direction === 'take' ? item.remaining - quantity : item.remaining + quantity;
      stock.set(stockItemId, { ...item, remaining: Math.max(0, remaining) });
      changed.add(stockItemId);
    }
    if (changed.size > 0) stockMoved(changed);
  }

  /** An order closed without being handed over (all of it, or the rest): those lines' stock and stock items back. */
  function restoreAll(order: Order): void {
    const back = toHandOver(order);
    changeStock(back, 'restore');
    const taken = stockTaken.get(order.id);
    moveItems(back.flatMap((line) => taken?.get(line.id) ?? []), 'restore');
    stockTaken.delete(order.id);
  }

  /** Each line's claims on the stock items (the order as a whole fits, so each line alone does). */
  function claimsByLine(input: OrderCreateInput, lines: readonly OrderLine[]): ReadonlyMap<string, readonly ItemQuantity[]> {
    return new Map(
      lines.flatMap((line, index) => {
        const lineInput = input.lines[index];
        if (line.kind === 'unknown' || lineInput === undefined) return [];
        const claims = reserveItems(storedById, itemOf, [lineInput]);
        return [[line.id, claims.ok ? claims.taken : []] as const];
      }),
    );
  }

  function changeStock(lines: readonly OrderLine[], direction: 'take' | 'restore'): void {
    const totals = new Map<string, number>();
    for (const line of lines) {
      if (line.kind === 'menuEntry') totals.set(line.menuEntryId, (totals.get(line.menuEntryId) ?? 0) + line.quantity);
    }
    for (const [entryId, quantity] of totals) {
      const entry = storedById(entryId);
      if (entry === undefined) continue;
      const next = direction === 'take' ? takeStock(entry.availability, quantity) : restoreStock(entry.availability, quantity);
      if (JSON.stringify(next) !== JSON.stringify(entry.availability)) replaceEntry({ ...entry, availability: next, updatedAt: iso() });
    }
  }

  /**
   * The ready board as the orders make it now (comandes's): a pickup's number is ready while any part of it waits at
   * the bar, oldest first; and how it moved from the board as sent.
   */
  function boardMoves(): { readonly next: ReadyBoard; readonly changes: readonly BoardChange[] } {
    const all = [...orders.values()];
    const numbers = (place: 'preparing' | 'ready', at: (order: Order) => string): number[] =>
      all
        .filter((order) => boardPlace(order) === place)
        .toSorted((a, b) => at(a).localeCompare(at(b)))
        .map((order) => order.number ?? 0);
    const next: ReadyBoard = {
      ready: numbers('ready', readyToCollectAt),
      preparing: numbers('preparing', (order) => order.placedAt ?? order.createdAt),
    };
    const was = new Set([...board.ready, ...board.preparing]);
    const changes: BoardChange[] = [];
    for (const number of next.ready) if (!board.ready.includes(number)) changes.push({ kind: 'ready', number });
    for (const number of next.preparing) if (!board.preparing.includes(number)) changes.push({ kind: 'preparing', number });
    for (const number of was) if (!next.ready.includes(number) && !next.preparing.includes(number)) changes.push({ kind: 'gone', number });
    return { next, changes };
  }

  /**
   * Saves a changed order (its money recomputed, its version up) and logs it as `type` (the webhook's, or the customer
   * stream's `order.created`), with its change: `change`, the event-log entry behind it, and the lines whose marks
   * moved since the order as stored (every line for a new order).
   */
  function save(order: Order, type: OrderLogType, change: EventLogType, first = false): Order {
    return saveSteps(order, [{ type, change }], first);
  }

  /**
   * Saves a change that did more than one thing (comandes's commitOrder: one row, its version up once, one log entry
   * per thing in order, each with the order as saved and the same lines whose marks moved). The ready board's moves
   * come right after the first, as comandes sends them with the first entry the public stream hears. The order's `seq`
   * is its last entry's. `at` is the change's moment, for a change that stamps its own marks with it (bring's
   * `fromPickup.at`), as comandes stamps a command's row and its marks with one clock read: two reads here differed by
   * a millisecond on a busy machine (4 Dec).
   */
  function saveSteps(order: Order, steps: readonly [OrderStep, ...OrderStep[]], first = false, at = iso()): Order {
    const before = first ? undefined : orders.get(order.id);
    const settled = withoutOldHold(settle({ ...order, updatedAt: at, version: first ? 1 : order.version + 1 }), at);
    orders.set(settled.id, settled);
    const moves = boardMoves();
    const [head, ...rest] = steps;
    const withSeq = { ...settled, seq: seq + 1 + (rest.length === 0 ? 0 : moves.changes.length + rest.length) };
    orders.set(withSeq.id, withSeq);
    const lineIds = changedLineIds(before, withSeq);
    const entry = (step: OrderStep): NewLogEntry => ({ kind: 'order', type: step.type, order: withSeq, change: { type: step.change, lineIds } });
    log(entry(head));
    board = moves.next;
    for (const change of moves.changes) log({ kind: 'readyBoard', readyBoard: board, change });
    for (const step of rest) log(entry(step));
    return withSeq;
  }

  /**
   * Where to bring an order (comandes's resolveDestination): a table must be on the venue map, and the order keeps its
   * label as it is now (`unknownTable` otherwise); a place as typed, trimmed.
   */
  function destinationOf(input: DestinationInput): Outcome<DeliveryDestination> {
    if (input.kind === 'place') return { ok: true, value: { kind: 'place', place: input.place.trim() } };
    const table = tables.tables.find((candidate) => candidate.id === input.tableId);
    if (table === undefined) return fail('unknownTable', { tableId: input.tableId });
    return { ok: true, value: { kind: 'table', tableId: table.id, tableLabel: table.label } };
  }

  function heldNumbers(): Set<number> {
    return new Set(
      [...orders.values()].flatMap((order) => (order.status === 'placed' || order.status === 'ready' ? [order.number ?? 0] : [])),
    );
  }

  function place(order: Order, at = iso()): Order {
    const number = allocateNumber(lastNumber, heldNumbers());
    lastNumber = number;
    return { ...order, number, status: 'placed', placedAt: at };
  }

  /**
   * An order to pay at the handover, on hold from the start when the event says it's paid first (comandes's startsOnHold:
   * with what the customer's other orders owe), unless nothing on it is prepared (only cards).
   */
  function heldIfPaidFirst(order: Order, totalCents: number, openUnpaidBalances: readonly number[], at: string): Order {
    const prepares = order.lines.some((line) => line.kind === 'menuEntry' && !NON_PREPARING.has(line.stationId));
    return prepares && startsOnHold(event.payFirst, { totalCents, openUnpaidBalances }) ? { ...order, hold: { at } } : order;
  }

  /** The unpaid ceiling, or why another order to pay at the handover doesn't fit under it. */
  function overUnpaidCeiling(balances: readonly number[], totalCents: number): Outcome<never> | null {
    if (canPayAtHandover(event.unpaidOrderLimits, balances, totalCents)) return null;
    return fail('unpaidLimitReached', {
      ...event.unpaidOrderLimits,
      openOrders: balances.length,
      openTotalCents: balances.reduce((sum, cents) => sum + cents, 0),
    });
  }

  function clearExpiry(orderId: string): void {
    clearTimeout(expiryTimers.get(orderId));
    expiryTimers.delete(orderId);
  }

  function expire(orderId: string): void {
    expiryTimers.delete(orderId);
    const order = orders.get(orderId);
    if (order?.status !== 'awaitingPayment') return;
    for (const payment of order.payments) {
      const intentId = intents.get(payment.id);
      if (payment.status === 'pending' && intentId !== undefined) void payments.cancel(intentId);
    }
    restoreAll(order);
    save(
      {
        ...order,
        status: 'expired',
        closedAt: iso(),
        payments: order.payments.map((payment) => (payment.status === 'pending' ? { ...payment, status: 'cancelled' } : payment)),
      },
      'order.expired',
      'order.expired',
    );
  }

  /** A pending customerPhone payment for what the order owes now, with its PaymentIntent. */
  async function startPayment(order: Order, amountCents: number): Promise<{ payment: Payment; start: OnlinePaymentStart } | null> {
    const paymentId = newId('pay', options.now());
    const intent = await payments.create({ orderId: order.id, paymentId, amountCents });
    if (intent === null) return null;
    intents.set(paymentId, intent.intentId);
    secrets.set(paymentId, intent.clientSecret);
    const payment: Payment = {
      id: paymentId,
      orderId: order.id,
      amountCents,
      status: 'pending',
      createdAt: iso(),
      method: 'customerPhone',
      stripePaymentIntentId: intent.intentId,
    };
    return { payment, start: { paymentId, clientSecret: intent.clientSecret, amountCents, currency: 'eur' } };
  }

  function succeed(orderId: string, paymentId: string): void {
    const order = orders.get(orderId);
    const payment = order?.payments.find((candidate) => candidate.id === paymentId);
    if (order === undefined || payment === undefined) return;
    if (payment.status !== 'pending' && !(payment.status === 'cancelled' && leftOpen.has(paymentId) && order.money.balanceCents > 0)) return;
    leftOpen.delete(paymentId);
    // Paid on a try that asked to keep the card: Redsys keeps it for the customer (the newest one wins).
    const keeping = [...bankTries.values()].find((candidate) => candidate.paymentId === paymentId && candidate.saveCard === true);
    if (keeping !== undefined && order.customerId !== undefined) savedCards.set(order.customerId, MOCK_SAVED_CARD);
    const paid = order.payments.map((candidate) =>
      candidate.id === paymentId ? { ...settled(candidate), status: 'succeeded' as const, succeededAt: iso() } : candidate,
    );
    if (order.status === 'awaitingPayment') {
      clearExpiry(orderId);
      save(place({ ...order, payments: paid }), 'order.placed', 'order.placed');
    } else {
      save({ ...order, payments: paid }, 'order.payment_updated', 'order.payment_updated');
    }
  }

  /** Refunds every succeeded payment taken on the customer's phone. */
  async function refundPhonePayments(order: Order): Promise<readonly Refund[]> {
    const refunds: Refund[] = [];
    for (const payment of order.payments) {
      if (payment.method !== 'customerPhone' || payment.status !== 'succeeded') continue;
      if (payment.provider === 'redsys') {
        // Redsys refunds at once (a REST refund in comandes): the fake bank always takes it.
        refunds.push({
          id: newId('ref', options.now()),
          orderId: order.id,
          paymentId: payment.id,
          method: 'customerPhone',
          route: 'redsys',
          amountCents: payment.amountCents,
          status: 'succeeded',
          lineIds: [],
          reason: 'orderCancelled',
          createdAt: iso(),
          succeededAt: iso(),
        });
        continue;
      }
      const intentId = intents.get(payment.id);
      const refund = intentId === undefined ? null : await payments.refund(intentId, payment.amountCents);
      refunds.push({
        id: newId('ref', options.now()),
        orderId: order.id,
        paymentId: payment.id,
        method: 'customerPhone',
        route: 'stripe',
        amountCents: payment.amountCents,
        status: refund?.status ?? 'failed',
        lineIds: [],
        reason: 'orderCancelled',
        ...(refund === null ? {} : { stripeRefundId: refund.refundId }),
        createdAt: iso(),
        ...(refund?.status === 'succeeded' ? { succeededAt: iso() } : {}),
      });
    }
    return refunds;
  }

  async function cancel(
    order: Order,
    cancellation: NonNullable<Order['cancellation']>,
  ): Promise<Order> {
    clearExpiry(order.id);
    for (const payment of order.payments) {
      const intentId = intents.get(payment.id);
      if (payment.status === 'pending' && intentId !== undefined) await payments.cancel(intentId);
    }
    const refunds = await refundPhonePayments(order);
    restoreAll(order);
    const cancelled = save(
      {
        ...order,
        status: 'cancelled',
        cancellation,
        closedAt: iso(),
        payments: order.payments.map((payment) => (payment.status === 'pending' ? { ...payment, status: 'cancelled' } : payment)),
      },
      'order.cancelled',
      'order.cancelled',
    );
    if (refunds.length === 0) return cancelled;
    return save({ ...cancelled, refunds: [...cancelled.refunds, ...refunds] }, 'order.payment_updated', 'order.payment_updated');
  }

  /**
   * Saves a payment try that leaves the order's payment state as it was (members only in comandes): its version up, and
   * a `payment` log entry that neither stream nor the webhooks carry, so the order's seq stays its last entry's.
   */
  function saveQuietly(order: Order, change: 'payment.created' | 'payment.updated'): Order {
    const settled = settle({ ...order, updatedAt: iso(), version: order.version + 1, seq: seq + 1 });
    orders.set(settled.id, settled);
    log({ kind: 'payment', order: settled, change });
    return settled;
  }

  /** A timer of the fake bank's, stopped with the event. */
  function later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      bankTimers.delete(timer);
      run();
    }, ms);
    timer.unref();
    bankTimers.add(timer);
  }

  /** A pending phone payment fails (refused at the bank or in the bank's app, or lapsed): the order still waits. */
  /** A payment Redsys has answered for: no longer `confirming`. */
  function settled(payment: Payment): Payment {
    if (payment.method !== 'customerPhone') return payment;
    const { confirming: _confirming, ...rest } = payment;
    return rest;
  }

  function failPayment(orderId: string, paymentId: string, failureReason: string): void {
    const order = orders.get(orderId);
    const payment = order?.payments.find((candidate) => candidate.id === paymentId);
    if (order === undefined || payment?.status !== 'pending') return;
    const failed = order.payments.map((candidate) => (candidate.id === paymentId ? { ...settled(candidate), status: 'failed' as const, failureReason } : candidate));
    saveQuietly({ ...order, payments: failed }, 'payment.updated');
  }

  /** The pending phone payments cancelled: a new try supersedes them (comandes's supersedePending). */
  function superseded(order: Order): Payment[] {
    return order.payments.map((payment) => {
      if (payment.method !== 'customerPhone' || payment.status !== 'pending') return payment;
      const intentId = intents.get(payment.id);
      if (intentId !== undefined) void payments.cancel(intentId);
      return { ...payment, status: 'cancelled' as const };
    });
  }

  /** What an online payment would be for now (comandes's onlineAmount): what the order owes, or why not. */
  function onlineAmount(order: Order, command: string): Outcome<number> {
    if (order.status === 'cancelled' || order.status === 'expired') return fail('invalidTransition', { orderId: order.id, orderStatus: order.status, command });
    if (event.status !== 'open' && order.status !== 'awaitingPayment') return fail('eventNotOpen', { eventStatus: event.status });
    const amountCents = order.money.balanceCents;
    if (amountCents === 0) return fail('invalidTransition', { orderId: order.id, orderStatus: order.status, command });
    if (amountCents < STRIPE_MINIMUM_CENTS) return fail('amountTooLow', { minimumCents: STRIPE_MINIMUM_CENTS });
    // A card is being charged for it, and nobody knows yet (comandes ADR 0021).
    if (order.payments.some((payment) => payment.method === 'customerPhone' && payment.confirming === true)) return fail('conflict');
    return { ok: true, value: amountCents };
  }

  /** The event pays on Redsys; otherwise pay with Stripe (`switched`), or, with Stripe off too, nobody can. */
  function requireRedsys(): Outcome<Extract<ProviderSetting, { kind: 'redsys' }>> {
    if (provider.kind === 'redsys') return { ok: true, value: provider };
    if (provider.kind === 'none') return fail('paymentProviderUnavailable');
    return fail('paymentProviderChanged', { provider: 'stripe', reason: 'switched' });
  }

  /** Redsys keeps cards for later payments at this event now. */
  function keepsCards(): boolean {
    return provider.kind === 'redsys' && provider.savedCards;
  }

  /** A return address on one of quina's origins, or `validation` (comandes checks the API client's allowed origins). */
  function checkReturnUrl(returnUrl: string | undefined, path: readonly (string | number)[]): Outcome<undefined> {
    if (returnUrl === undefined || isAllowedReturnUrl(returnUrl)) return { ok: true, value: undefined };
    return fail('validation', { issues: [{ path: [...path, 'returnUrl'], message: 'Not one of the app’s allowed origins' }] });
  }

  /** A pending Redsys payment with a new order number, or its card form's. */
  function redsysPayment(orderId: string, amountCents: number, bizumRequest: boolean, formOrder?: string): Extract<Payment, { method: 'customerPhone' }> {
    if (formOrder === undefined) redsysOrders += 1;
    return {
      id: newId('pay', options.now()),
      orderId,
      amountCents,
      status: 'pending',
      createdAt: iso(),
      method: 'customerPhone',
      provider: 'redsys',
      redsysOrder: formOrder ?? redsysOrderNumber(redsysOrders),
      ...(bizumRequest ? { bizumRequest: true } : {}),
    };
  }

  /** Until when a try's page is handed out: 15 minutes, never past an order's expiry while it awaits payment. */
  function attemptExpiry(order: Pick<Order, 'status' | 'expiresAt'>): string {
    const ttl = options.now() + ATTEMPT_TTL_MS;
    const until = order.status === 'awaitingPayment' && order.expiresAt !== undefined ? Math.min(ttl, Date.parse(order.expiresAt)) : ttl;
    return new Date(until).toISOString();
  }

  /** A new try on the fake bank page, with its pending payment (not yet on the order). */
  function newBankTry(
    order: Pick<Order, 'id' | 'status' | 'expiresAt'>,
    amountCents: number,
    returnUrl: string | undefined,
    extra: TryExtra = {},
  ): { readonly payment: Payment; readonly redirect: PaymentRedirect } {
    const { bizum } = extra;
    const payment = redsysPayment(order.id, amountCents, false);
    const bankTry: BankTry = {
      ref: newToken('rsp'),
      paymentId: payment.id,
      orderId: order.id,
      amountCents,
      ...(returnUrl === undefined ? {} : { returnUrl }),
      expiresAt: attemptExpiry(order),
      ...(bizum === undefined ? {} : { bizumPhone: bizum }),
      ...(extra.saveCard === true ? { saveCard: true } : {}),
      ...(extra.confirmKept === true ? { confirmKept: true } : {}),
      ...(extra.confirmTyped === true ? { confirmTyped: true } : {}),
      confirming: false,
    };
    bankTries.set(bankTry.ref, bankTry);
    return { payment, redirect: redirectOf(bankTry) };
  }

  function redirectOf(bankTry: BankTry): PaymentRedirect {
    return {
      provider: 'redsys',
      paymentId: bankTry.paymentId,
      url: `${options.origin}/bank/pay/${bankTry.ref}`,
      amountCents: bankTry.amountCents,
      currency: 'eur',
      expiresAt: bankTry.expiresAt,
    };
  }

  /** A new page try for the order, superseding its pending phone payments, saved quietly. */
  function pageTry(order: Order, amountCents: number, returnUrl: string | undefined, extra: TryExtra = {}): PaymentRedirect {
    const made = newBankTry(order, amountCents, returnUrl, extra);
    saveQuietly({ ...order, payments: [...superseded(order), made.payment] }, 'payment.created');
    return made.redirect;
  }

  /** The order's own payment by id and the try on the page, as they are now. */
  function tryState(bankTry: BankTry): BankPageView['state'] {
    const payment = orders.get(bankTry.orderId)?.payments.find((candidate) => candidate.id === bankTry.paymentId);
    if (payment === undefined) return 'failed';
    if (payment.status === 'succeeded') return 'paid';
    if (payment.status !== 'pending' && !leftOpen.has(payment.id)) return 'failed';
    if (bankTry.confirming) return 'confirming';
    return Date.parse(bankTry.expiresAt) <= options.now() ? 'expired' : 'open';
  }

  /** The order's lines as placed: a line at a station that prepares nothing («Cartrons») is ready at once (`at`). */
  function linesOf(input: OrderCreateInput, priced: readonly PricedLine[], at: string): OrderLine[] {
    return input.lines.map((line, index) => {
      const entry = entryById(line.menuEntryId);
      const price = priced[index];
      if (entry === undefined || price === undefined) throw new Error('priced lines and entries out of step');
      const variant = entry.variants.find((candidate) => candidate.id === line.variantId);
      const picked = new Set(line.optionIds);
      const pickedOptions = entry.optionGroups.flatMap((group) =>
        group.options
          .filter((option) => picked.has(option.id))
          .map((option) => ({ optionId: option.id, optionGroupId: group.id, name: option.name, priceDeltaCents: option.priceDeltaCents })),
      );
      const { illustration, lineName, otherPicks, priceLabel } = price;
      const note = line.note?.trim();
      return {
        id: newId('lin', options.now()),
        kind: 'menuEntry',
        menuEntryId: entry.id,
        productId: entry.productId,
        productName: entry.name,
        variantId: line.variantId,
        ...(variant !== undefined && showsVariants(entry) ? { variantName: variant.name } : {}),
        options: pickedOptions,
        lineName,
        otherPicks: [...otherPicks],
        unitPriceCents: price.unitPriceCents,
        ...(priceLabel === undefined ? {} : { priceLabel }),
        quantity: line.quantity,
        totalCents: price.totalCents,
        vatRate: entry.vatRate,
        alcohol: entry.alcohol,
        stationId: entry.stationId,
        ...(note === undefined || note === '' ? {} : { note }),
        ...(illustration.level === 'placeholder' ? {} : { illustration: illustration.illustration }),
        ...(NON_PREPARING.has(entry.stationId) ? { readyAt: at } : {}),
      };
    });
  }

  return {
    payments,
    publicEvent: () => {
      const { stripe, ...rest } = event;
      return {
        ...rest,
        ...(provider.kind === 'none' || stripe === undefined ? {} : { stripe }),
        ...(provider.kind === 'redsys' ? { redsys: { livemode: false, bizumRequest: provider.bizumRequest, savedCards: provider.savedCards, cardForm: (provider.cardForm ?? false) !== false } } : {}),
        seq: seq === 0 ? 1 : seq,
      };
    },
    eventState: () => ({ status: event.status, customerOrdering: event.customerOrdering }),
    menu: () => ({ ...menu, entries: menu.entries.map((entry) => shownEntry(entry, itemOf)), ...(seq === 0 ? {} : { seq }) }),
    tables: () => tables,
    readyBoard: () => board,
    seq: () => seq,
    customerByToken: (token) => customers.get(token),
    createCustomer() {
      const customer = { id: newId('cus', options.now()), token: newToken('ct') };
      customers.set(customer.token, customer);
      return customer;
    },
    ordersOf: (customerId) =>
      [...orders.values()].filter((order) => order.customerId === customerId).toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)),
    order: (orderId) => orders.get(orderId),
    allOrders: () => [...orders.values()],

    async createOrder(input, known) {
      if (event.status !== 'open') return fail('eventNotOpen', { eventStatus: event.status });
      if (event.customerOrdering.paused) return fail('orderingPaused');
      // Where it goes: a delivery's destination, and a pickup's when the customer said where they'll be (ADR 0014).
      const { handover } = input;
      const where = handover.destination === undefined ? undefined : destinationOf(handover.destination);
      if (where !== undefined && !where.ok) return where;
      const destination = where?.value;
      const priced = priceCart(entryById, input.lines, input.expectedTotalCents);
      if (!priced.ok) return fail(priced.problem.code, priced.problem);
      // Then the exact counts of the stock items (the phone only sees them from 5 down).
      const items = reserveItems(storedById, itemOf, input.lines);
      if (!items.ok) return fail(items.shortage.code, items.shortage);
      const totalCents = priced.value.totalCents;
      const customer = known ?? null;
      const balances = customer === null ? [] : openUnpaidBalances(this.ordersOf(customer.id));
      if (input.paymentChoice === 'atHandover') {
        const over = overUnpaidCeiling(balances, totalCents);
        if (over !== null) return over;
      }
      if (input.paymentChoice === 'payNow' && totalCents > 0 && totalCents < STRIPE_MINIMUM_CENTS) {
        return fail('amountTooLow', { minimumCents: STRIPE_MINIMUM_CENTS });
      }
      // Who takes it (paying now only): Stripe unless the order names a bank's page, which the event must be on.
      const onBank = input.paymentChoice === 'payNow' && input.paymentProvider !== undefined && input.paymentProvider !== 'stripe';
      if (input.paymentChoice === 'payNow' && !onBank && provider.kind === 'none') return fail('paymentProviderUnavailable');
      if (onBank) {
        if (input.paymentProvider !== 'redsys') return provider.kind === 'none' ? fail('paymentProviderUnavailable') : fail('paymentProviderChanged', { provider: 'stripe', reason: 'switched' });
        const redsys = requireRedsys();
        if (!redsys.ok) return redsys;
        const back = checkReturnUrl(input.returnUrl, ['body']);
        if (!back.ok) return back;
      }
      const issued = customer ?? this.createCustomer();
      // One moment for the order, its first marks and (paying at handover) its placing.
      const at = iso();
      const lines = linesOf(input, priced.value.lines, at);
      const claims = claimsByLine(input, lines);
      const draft: Order = settle({
        id: newId('ord', options.now()),
        eventId: event.id,
        status: input.paymentChoice === 'payNow' ? 'awaitingPayment' : 'placed',
        channel: 'customer',
        apiClientId: 'cli_01kdgc5m0000000000000quina',
        customerId: issued.id,
        ...(input.customerName === undefined ? {} : { customerName: input.customerName.trim() }),
        handover:
          destination === undefined
            ? { kind: 'pickup' }
            : handover.kind === 'pickup'
              ? { kind: 'pickup', destination }
              : { kind: 'delivery', destination },
        paymentChoice: input.paymentChoice,
        ...(input.paymentChoice === 'atHandover' && input.handoverPayment !== undefined ? { handoverPayment: input.handoverPayment } : {}),
        lines,
        // An order whose only lines were ready from the start stays placed here until `/ready` (comandes makes it
        // ready at once), as the e2e expects; its lines still carry their marks.
        tickets: ticketsOf({ status: 'placed', lines }),
        paymentState: 'unpaid',
        refunded: false,
        money: { itemsCents: 0, giveAwayCents: 0, dueCents: 0, paidCents: 0, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] },
        payments: [],
        refunds: [],
        createdAt: at,
        autoClosed: false,
        updatedAt: at,
        seq: 1,
        version: 1,
      });

      if (input.paymentChoice === 'atHandover') {
        changeStock(lines, 'take');
        moveItems(items.taken, 'take');
        stockTaken.set(draft.id, claims);
        const order = save(heldIfPaidFirst(place(draft, at), totalCents, balances, at), 'order.placed', 'order.placed', true);
        return { ok: true, value: { order, ...(known === undefined ? { customer: issued } : {}) } };
      }
      const expiresAt = new Date(options.now() + options.expireAfterMs).toISOString();
      let first: { readonly payment: Payment; readonly start?: OnlinePaymentStart; readonly redirect?: PaymentRedirect };
      if (onBank) {
        first = newBankTry({ id: draft.id, status: 'awaitingPayment', expiresAt }, totalCents, input.returnUrl, { saveCard: keepsCards() && input.saveCard === true });
      } else {
        const started = await startPayment(draft, totalCents);
        if (started === null) return fail('paymentProviderUnavailable');
        first = { payment: started.payment, start: started.start };
      }
      changeStock(lines, 'take');
      moveItems(items.taken, 'take');
      stockTaken.set(draft.id, claims);
      const order = save({ ...draft, payments: [first.payment], expiresAt }, 'order.created', 'order.created', true);
      const timer = setTimeout(() => {
        expire(order.id);
      }, options.expireAfterMs);
      timer.unref();
      expiryTimers.set(order.id, timer);
      return {
        ok: true,
        value: {
          order,
          ...(first.start === undefined ? {} : { payment: first.start }),
          ...(first.redirect === undefined ? {} : { redirect: first.redirect }),
          ...(known === undefined ? { customer: issued } : {}),
        },
      };
    },

    async cancelByCustomer(orderId, customerId, version) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      if (order.version !== version) return fail('versionConflict', { currentVersion: order.version });
      // comandes: a customer cancels until it's ready, and only while nothing is handed over yet; otherwise it's a
      // manager's, and the customer is told `forbidden` (no more detail: the phone reads the order again).
      const partHandedOver = knownLines(order.lines).some((line) => line.handedOver !== undefined);
      if ((order.status !== 'awaitingPayment' && order.status !== 'placed') || partHandedOver) {
        return fail('forbidden', { action: 'order.cancel' });
      }
      const atTheBar = order.payments.some((payment) => payment.status === 'succeeded' && payment.method !== 'customerPhone');
      if (atTheBar) return fail('cancelNeedsBar', { orderId });
      return { ok: true, value: await cancel(order, { kind: 'cancelled', by: 'customer' }) };
    },

    payAtHandover(orderId, customerId, handoverPayment) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      if (order.status === 'cancelled' || order.status === 'expired') return fail('invalidTransition', { orderId, orderStatus: order.status, command: 'order.pay_at_handover' });
      // Placed already (or paid, or handed over) meanwhile: as it is.
      if (order.status !== 'awaitingPayment') return { ok: true, value: order };
      if (event.status !== 'open') return fail('eventNotOpen', { eventStatus: event.status });
      const balances = openUnpaidBalances(this.ordersOf(customerId));
      const over = overUnpaidCeiling(balances, order.money.balanceCents);
      if (over !== null) return over;
      clearExpiry(orderId);
      for (const payment of order.payments) if (payment.method === 'customerPhone' && payment.status === 'pending') leftOpen.add(payment.id);
      const at = iso();
      const { expiresAt: _expiresAt, ...rest } = order;
      const switched: Order = {
        ...rest,
        paymentChoice: 'atHandover',
        payments: superseded(order),
        ...(handoverPayment === undefined ? {} : { handoverPayment }),
      };
      return { ok: true, value: save(heldIfPaidFirst(place(switched, at), order.money.balanceCents, balances, at), 'order.placed', 'order.placed') };
    },

    setHandoverPayment(orderId, customerId, handoverPayment) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      const open = order.status === 'placed' || order.status === 'ready';
      if (event.status !== 'open') return fail('eventNotOpen', { eventStatus: event.status });
      if (!open || order.money.balanceCents === 0) return fail('invalidTransition', { orderId, orderStatus: order.status, command: 'order.set_handover_payment' });
      const { handoverPayment: was, ...rest } = order;
      if (JSON.stringify(was ?? null) === JSON.stringify(handoverPayment)) return { ok: true, value: order };
      return { ok: true, value: save(handoverPayment === null ? rest : { ...rest, handoverPayment }, 'order.updated', 'order.handover_payment_changed') };
    },

    async onlinePayment(orderId, customerId) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      if (order.status !== 'awaitingPayment' && order.status !== 'placed' && order.status !== 'ready') {
        return fail('invalidTransition', { orderId, orderStatus: order.status, command: 'pay' });
      }
      // comandes reuses the PaymentIntent still pending for what's owed.
      const pending = order.payments.find((payment) => payment.status === 'pending' && payment.method === 'customerPhone');
      const secret = pending === undefined ? undefined : secrets.get(pending.id);
      if (pending !== undefined && secret !== undefined) {
        return { ok: true, value: { paymentId: pending.id, clientSecret: secret, amountCents: pending.amountCents, currency: 'eur' } };
      }
      if (order.money.balanceCents <= 0) return fail('invalidTransition', { orderId, orderStatus: order.status, command: 'pay' });
      if (order.money.balanceCents < STRIPE_MINIMUM_CENTS) return fail('amountTooLow', { minimumCents: STRIPE_MINIMUM_CENTS });
      const started = await startPayment(order, order.money.balanceCents);
      if (started === null) return fail('paymentProviderUnavailable');
      save({ ...order, payments: [...order.payments, started.payment] }, 'order.payment_updated', 'order.payment_updated');
      return { ok: true, value: started.start };
    },

    provider: () => provider,

    setProvider(setting) {
      provider = setting;
      // comandes sends the event's change; the phone reads the event again for its provider.
      log({ kind: 'event', event: { status: event.status, customerOrdering: event.customerOrdering } });
      return this.publicEvent();
    },

    paymentRedirect(orderId, customerId, returnUrl, saveCard = false) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      const amount = onlineAmount(order, 'payment.redirect');
      if (!amount.ok) return amount;
      const redsys = requireRedsys();
      if (!redsys.ok) return redsys;
      const back = checkReturnUrl(returnUrl, ['body']);
      if (!back.ok) return back;
      // A pending try on the page for the same amount and return address is handed out again (comandes's prepare).
      const pending = new Set(order.payments.filter((payment) => payment.status === 'pending').map((payment) => payment.id));
      const reuse = [...bankTries.values()].find(
        (candidate) =>
          candidate.orderId === order.id &&
          pending.has(candidate.paymentId) &&
          candidate.amountCents === amount.value &&
          candidate.returnUrl === returnUrl &&
          candidate.bizumPhone === undefined &&
          candidate.confirmKept !== true &&
          candidate.confirmTyped !== true &&
          (candidate.saveCard === true) === (keepsCards() && saveCard) &&
          tryState(candidate) === 'open',
      );
      if (reuse !== undefined) return { ok: true, value: redirectOf(reuse) };
      return { ok: true, value: pageTry(order, amount.value, returnUrl, { saveCard: keepsCards() && saveCard }) };
    },

    savedCard(customerId) {
      if (!keepsCards()) return fail('featureDisabled', { feature: 'savedCards' });
      return { ok: true, value: savedCards.get(customerId) ?? null };
    },

    forgetSavedCard(customerId) {
      savedCards.delete(customerId);
    },

    savedCardPayment(orderId, customerId, returnUrl) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      const amount = onlineAmount(order, 'payment.savedCard');
      if (!amount.ok) return amount;
      const redsys = requireRedsys();
      if (!redsys.ok) return redsys;
      if (!redsys.value.savedCards) return fail('featureDisabled', { feature: 'savedCards' });
      if (!savedCards.has(customerId)) return fail('notFound');
      const back = checkReturnUrl(returnUrl, ['body']);
      if (!back.ok) return back;
      if (savedCardOutcome === 'confirm') {
        return { ok: true, value: { outcome: 'confirm', redirect: pageTry(order, amount.value, returnUrl, { confirmKept: true }) } };
      }
      const payment = { ...redsysPayment(order.id, amount.value, false), confirming: true };
      saveQuietly({ ...order, payments: [...superseded(order), payment] }, 'payment.created');
      const { id: paymentId, amountCents } = payment;
      switch (savedCardOutcome) {
        case 'paid':
          succeed(order.id, payment.id);
          return { ok: true, value: { outcome: 'paid', paymentId, amountCents, currency: 'eur' } };
        case 'pending':
          later(options.bank.bizumAnswerMs, () => {
            succeed(order.id, payment.id);
          });
          return { ok: true, value: { outcome: 'pending', paymentId, amountCents, currency: 'eur' } };
        case 'refused':
        case 'forgotten':
          failPayment(order.id, payment.id, 'Targeta desada: rebutjada pel banc');
          if (savedCardOutcome === 'forgotten') savedCards.delete(customerId);
          return { ok: true, value: { outcome: 'refused', forgotten: savedCardOutcome === 'forgotten' } };
        default:
          return savedCardOutcome satisfies never;
      }
    },

    cardForm() {
      if (provider.kind !== 'redsys' || (provider.cardForm ?? false) === false) return fail('featureDisabled', { feature: 'cardForm' });
      redsysOrders += 1;
      const order = redsysOrderNumber(redsysOrders);
      const form = newToken('form');
      cardForms.set(form, order);
      return { ok: true, value: { frameUrl: `${options.origin}/bank/card-frame`, merchantCode: '999008881', terminal: '1', order, form } };
    },

    cardFormPayment(orderId, customerId, input) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      const amount = onlineAmount(order, 'payment.cardForm');
      if (!amount.ok) return amount;
      const redsys = requireRedsys();
      if (!redsys.ok) return redsys;
      if ((redsys.value.cardForm ?? false) === false) return fail('featureDisabled', { feature: 'cardForm' });
      const back = checkReturnUrl(input.returnUrl, ['body']);
      if (!back.ok) return back;
      const redsysOrder = cardForms.get(input.form);
      if (redsysOrder === undefined) return fail('validation', { issues: [{ path: ['body', 'form'], message: 'This card form was used already' }] });
      cardForms.delete(input.form);
      const outcome = typedCardOutcome(input.operationId);
      // Keeping a card always takes the bank's check, as Redsys does.
      const saveCard = keepsCards() && input.saveCard === true;
      if (outcome === 'confirm' || (saveCard && outcome === 'paid')) {
        return { ok: true, value: { outcome: 'confirm', redirect: pageTry(order, amount.value, input.returnUrl, { confirmTyped: true, saveCard }) } };
      }
      const payment = { ...redsysPayment(order.id, amount.value, false, redsysOrder), confirming: true };
      saveQuietly({ ...order, payments: [...superseded(order), payment] }, 'payment.created');
      const { id: paymentId, amountCents } = payment;
      switch (outcome) {
        case 'paid':
          succeed(order.id, payment.id);
          return { ok: true, value: { outcome: 'paid', paymentId, amountCents, currency: 'eur' } };
        case 'pending':
          later(options.bank.bizumAnswerMs, () => {
            succeed(order.id, payment.id);
          });
          return { ok: true, value: { outcome: 'pending', paymentId, amountCents, currency: 'eur' } };
        case 'letGo':
          later(options.bank.bizumAnswerMs, () => {
            const now = orders.get(order.id);
            if (now !== undefined) saveQuietly({ ...now, payments: now.payments.map((one) => (one.id === paymentId ? settled(one) : one)) }, 'payment.updated');
          });
          return { ok: true, value: { outcome: 'pending', paymentId, amountCents, currency: 'eur' } };
        case 'lost':
          later(options.bank.bizumAnswerMs, () => {
            failPayment(order.id, payment.id, 'Redsys no ha arribat a fer el cobrament');
          });
          return { ok: true, value: { outcome: 'pending', paymentId, amountCents, currency: 'eur' } };
        case 'refused':
          failPayment(order.id, payment.id, 'Targeta: rebutjada pel banc');
          return { ok: true, value: { outcome: 'refused' } };
        default:
          return outcome satisfies never;
      }
    },

    setSavedCardOutcome(outcome) {
      savedCardOutcome = outcome;
      return savedCardOutcome;
    },

    keepCard(customerId, card) {
      if (![...customers.values()].some((customer) => customer.id === customerId)) return fail('notFound');
      if (card === null) savedCards.delete(customerId);
      else savedCards.set(customerId, card);
      return { ok: true, value: card };
    },

    requestBizum(orderId, customerId, phone, returnUrl) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      // comandes's order: what it owes, then Redsys, the number, whether requests are on, the limits.
      const amount = onlineAmount(order, 'payment.bizum');
      if (!amount.ok) return amount;
      const redsys = requireRedsys();
      if (!redsys.ok) return redsys;
      const back = checkReturnUrl(returnUrl, ['body']);
      if (!back.ok) return back;
      const e164 = bizumPhone(phone);
      if (e164 === undefined) return fail('validation', { issues: [{ path: ['phone'], message: 'Not a mobile number Bizum takes.' }] });
      // Requests switched off: Redsys's page on Bizum, no request sent (nothing counted).
      if (!redsys.value.bizumRequest) {
        return { ok: true, value: { outcome: 'redirect', reason: 'unavailable', redirect: pageTry(order, amount.value, returnUrl, { bizum: e164 }) } };
      }
      const nowMs = options.now();
      const sent = bizumSent.get(order.id) ?? { count: 0 };
      if (sent.count >= BIZUM_ORDER_LIMITS.perOrder) {
        return fail('rateLimited', { retryAfterSeconds: BIZUM_ORDER_LIMITS.orderQuotaRetryMs / 1000 }, 'Too many Bizum requests (order).');
      }
      const waiting = order.payments.some((payment) => payment.method === 'customerPhone' && payment.bizumRequest === true && payment.status === 'pending');
      if (waiting && sent.lastSentMs !== undefined && nowMs - sent.lastSentMs < BIZUM_ORDER_LIMITS.resendAfterMs) {
        const seconds = Math.max(1, Math.ceil((sent.lastSentMs + BIZUM_ORDER_LIMITS.resendAfterMs - nowMs) / 1000));
        return fail('rateLimited', { retryAfterSeconds: seconds }, 'Too many Bizum requests (resend).');
      }
      const outcome = bizumFakeOutcome(e164);
      const isSent = outcome === 'approved' || outcome === 'rejected' || outcome === 'unanswered';
      // Every request counts, whatever came of it; only one Bizum took starts the resend wait.
      bizumSent.set(order.id, { count: sent.count + 1, ...(isSent ? { lastSentMs: nowMs } : sent.lastSentMs === undefined ? {} : { lastSentMs: sent.lastSentMs }) });
      switch (outcome) {
        case 'notBizum':
          return { ok: true, value: { outcome: 'notBizum' } };
        case 'noRequestToPay':
        case 'backup':
          return { ok: true, value: { outcome: 'redirect', reason: outcome, redirect: pageTry(order, amount.value, returnUrl, { bizum: e164 }) } };
        case 'approved':
        case 'rejected':
        case 'unanswered': {
          const payment = redsysPayment(order.id, amount.value, true);
          saveQuietly({ ...order, payments: [...superseded(order), payment] }, 'payment.created');
          const { bank } = options;
          if (outcome === 'approved') {
            later(bank.bizumAnswerMs, () => {
              succeed(order.id, payment.id);
            });
          } else if (outcome === 'rejected') {
            later(bank.bizumAnswerMs, () => {
              failPayment(order.id, payment.id, 'Bizum: rebutjat a l’app del banc');
            });
          } else {
            later(bank.bizumLapseMs, () => {
              failPayment(order.id, payment.id, "Bizum: no s'ha acceptat a temps");
            });
          }
          return {
            ok: true,
            value: { outcome: 'sent', paymentId: payment.id, amountCents: payment.amountCents, currency: 'eur', expiresAt: new Date(nowMs + bank.bizumTtlMs).toISOString() },
          };
        }
        default:
          return outcome satisfies never;
      }
    },

    bankPage(ref) {
      const bankTry = bankTries.get(ref);
      if (bankTry === undefined) return undefined;
      const order = orders.get(bankTry.orderId);
      return {
        amountCents: bankTry.amountCents,
        description: `${event.name} · comanda${order?.number === undefined ? '' : ` ${String(order.number)}`}`,
        ...(bankTry.bizumPhone === undefined ? {} : { bizumPhone: bankTry.bizumPhone }),
        ...(bankTry.saveCard === true ? { saveCard: true } : {}),
        ...(bankTry.confirmKept === true ? { confirmKept: true } : {}),
        ...(bankTry.confirmTyped === true ? { confirmTyped: true } : {}),
        state: tryState(bankTry),
        payLaterSeconds: options.bank.payLaterMs / 1000,
      };
    },

    bankAnswer(ref, action) {
      const bankTry = bankTries.get(ref);
      if (bankTry === undefined) return fail('notFound');
      if (tryState(bankTry) !== 'open') return { ok: true, value: { location: null } };
      const back = (payment: 'ok' | 'ko'): string => returnLocation(bankTry.returnUrl ?? `${options.origin}/bank/returned`, payment, bankTry.orderId);
      switch (action) {
        case 'ok':
          succeed(bankTry.orderId, bankTry.paymentId);
          return { ok: true, value: { location: back('ok') } };
        case 'ko':
          failPayment(bankTry.orderId, bankTry.paymentId, 'Cancel·lat a la pàgina del banc');
          return { ok: true, value: { location: back('ko') } };
        case 'later':
          bankTry.confirming = true;
          later(options.bank.payLaterMs, () => {
            succeed(bankTry.orderId, bankTry.paymentId);
          });
          return { ok: true, value: { location: back('ok') } };
        default:
          return action satisfies never;
      }
    },

    hasIntent(intentId) {
      return [...intents.values()].includes(intentId);
    },

    stripeUpdate(update) {
      const paymentId = [...intents.entries()].find(([, intent]) => intent === update.intentId)?.[0];
      const order = [...orders.values()].find((candidate) => candidate.payments.some((payment) => payment.id === paymentId));
      if (paymentId === undefined || order === undefined) return;
      switch (update.kind) {
        case 'intent':
          switch (update.status) {
            case 'succeeded':
              succeed(order.id, paymentId);
              return;
            case 'failed': {
              const payment = order.payments.find((candidate) => candidate.id === paymentId);
              if (payment?.status !== 'pending' || payment.failureReason === update.failureMessage) return;
              const failed = order.payments.map((candidate) =>
                candidate.id === paymentId ? { ...candidate, failureReason: update.failureMessage } : candidate,
              );
              save({ ...order, payments: failed }, 'order.payment_updated', 'order.payment_updated');
              return;
            }
            case 'canceled':
              if (order.status === 'awaitingPayment') void cancel(order, { kind: 'cancelled', by: 'system' });
              return;
            default:
              update satisfies never;
              return;
          }
        case 'refunds': {
          const stripeStatus = new Map(update.refunds.map((refund) => [refund.refundId, refund.status]));
          const settled = order.refunds.map((refund) => {
            const status = refund.stripeRefundId === undefined ? undefined : stripeStatus.get(refund.stripeRefundId);
            if (status === undefined || status === refund.status) return refund;
            return { ...refund, status, ...(status === 'succeeded' ? { succeededAt: iso() } : {}) };
          });
          if (settled.every((refund, index) => refund === order.refunds[index])) return;
          save({ ...order, refunds: settled }, 'order.payment_updated', 'order.payment_updated');
          return;
        }
        default:
          update satisfies never;
      }
    },

    patchEntry(entryId, patch) {
      const entry = storedById(entryId);
      if (entry === undefined) return fail('notFound');
      const variantPrices = new Map((patch.prices?.variants ?? []).map((price) => [price.variantId, price.priceCents]));
      const optionPrices = new Map((patch.prices?.options ?? []).map((price) => [price.optionId, price.priceDeltaCents]));
      const soldOut = patch.soldOutOptionIds === undefined ? null : new Set(patch.soldOutOptionIds);
      // The price label (ADR 0013): a text sets it, null takes it off, left out keeps it; in the same change.
      const { priceLabel: label, ...unlabelled } = entry;
      const priceLabel = patch.priceLabel === undefined ? label : (patch.priceLabel ?? undefined);
      const next: MenuEntry = {
        ...unlabelled,
        variants: entry.variants.map((variant) => ({ ...variant, priceCents: variantPrices.get(variant.id) ?? variant.priceCents })),
        optionGroups: entry.optionGroups.map((group) => ({
          ...group,
          options: group.options.map((option) => ({
            ...option,
            priceDeltaCents: optionPrices.get(option.id) ?? option.priceDeltaCents,
            soldOut: soldOut === null ? option.soldOut : soldOut.has(option.id),
          })),
        })),
        availability: patch.availability === undefined ? entry.availability : availabilityOf(patch.availability),
        allowNotes: patch.allowNotes ?? entry.allowNotes,
        ...(priceLabel === undefined ? {} : { priceLabel }),
      };
      // Sending the same values again is harmless: nothing changes, nothing is logged.
      if (JSON.stringify({ ...next, updatedAt: '' }) === JSON.stringify({ ...entry, updatedAt: '' })) return { ok: true, value: shownEntry(entry, itemOf) };
      const updated = { ...next, updatedAt: iso() };
      replaceEntry(updated);
      return { ok: true, value: shownEntry(updated, itemOf) };
    },

    setStock(stockItemId, remaining) {
      const item = stock.get(stockItemId);
      if (item === undefined) return fail('notFound');
      const next = { ...item, remaining };
      stock.set(stockItemId, next);
      if (item.remaining !== remaining) stockMoved(new Set([stockItemId]));
      return { ok: true, value: next };
    },

    async control(orderId, action, body = {}) {
      const order = orders.get(orderId);
      if (order === undefined) return fail('notFound');
      const { reason } = body;
      const refuse = (lineId?: string): Outcome<never> =>
        fail('invalidTransition', { orderId, orderStatus: order.status, command: action, ...(lineId === undefined ? {} : { lineId }) });
      const open = order.status === 'placed' || order.status === 'ready';
      /** The lines named, each still on the order and not handed over; or the first id that isn't. */
      const named = (lineIds: readonly string[]): { readonly lines: KnownLine[] } | { readonly refused: string } => {
        const left = toHandOver(order);
        const lines: KnownLine[] = [];
        for (const lineId of new Set(lineIds)) {
          const line = left.find((candidate) => candidate.id === lineId);
          if (line === undefined) return { refused: lineId };
          lines.push(line);
        }
        return { lines };
      };
      const at = iso();
      /** Who acts: the member named, else the mock's. */
      const memberId = body.memberId ?? MOCK_MEMBER.memberId;
      /**
       * Saves the order with its lines changed, its status and `taken` from its lines; unchanged, nothing is saved or
       * sent. A move of the whole order is sent as itself (`order.unready` as `order.updated`), else as the part's
       * `type` with its event-log `change`.
       */
      const commit = (lines: readonly OrderLine[], part: { readonly type: OrderLogType; readonly change: EventLogType }): Outcome<Order> => {
        const next = progressed({ ...order, lines: [...lines] }, at);
        if (JSON.stringify(next.order) === JSON.stringify(order)) return { ok: true, value: order };
        if (next.move === undefined) return { ok: true, value: save(next.order, part.type, part.change) };
        return { ok: true, value: save(next.order, next.move === 'order.unready' ? 'order.updated' : next.move, next.move) };
      };
      /** The order's lines with those in `ids` changed. */
      const marked = (ids: ReadonlySet<string>, change: (line: KnownLine) => KnownLine): OrderLine[] =>
        order.lines.map((line) => (line.kind !== 'unknown' && ids.has(line.id) ? change(line) : line));
      switch (action) {
        case 'ready': {
          // «Llest»: the lines named, or every line still to hand over (any station). Ready already: harmless.
          // Held: nobody prepares it.
          if (!open || order.hold !== undefined) return refuse();
          const picked = body.lineIds === undefined ? { lines: toHandOver(order) } : named(body.lineIds);
          if ('refused' in picked) return refuse(picked.refused);
          const ids = new Set(picked.lines.filter((line) => !lineReady(line)).map((line) => line.id));
          return commit(marked(ids, (line) => ({ ...line, readyAt: at })), { type: 'order.updated', change: 'order.ticket_ready' });
        }
        case 'unready': {
          // «Desfer»: the lines named, or every ready line still to hand over but those ready from the start (a card).
          // A line ready no more is carried by nobody either (ADR 0012).
          if (!open) return refuse();
          const picked =
            body.lineIds === undefined
              ? { lines: toHandOver(order).filter((line) => line.kind === 'menuEntry' && !NON_PREPARING.has(line.stationId)) }
              : named(body.lineIds);
          if ('refused' in picked) return refuse(picked.refused);
          const ids = new Set(picked.lines.filter((line) => line.readyAt !== undefined).map((line) => line.id));
          const lines = marked(ids, ({ readyAt: _readyAt, taken: _taken, ...line }) => line);
          return commit(lines, { type: 'order.updated', change: 'order.ticket_unready' });
        }
        case 'taken': {
          // «M'ho emporto» (ADR 0012): the member carries the lines named (each ready and to bring), or else the ready
          // lines nobody carries; with none, those other members carry (the order was stuck). What they carry stays.
          // Held: nobody brings it yet either (comandes b7981dc).
          if (!open || order.handover.kind !== 'delivery' || order.hold !== undefined) return refuse();
          const bring = toBring(order);
          let taking: readonly KnownLine[];
          if (body.lineIds === undefined) {
            if (bring.length === 0) return refuse();
            taking = toTake(order, memberId);
          } else {
            const named: KnownLine[] = [];
            for (const lineId of new Set(body.lineIds)) {
              const line = bring.find((candidate) => candidate.id === lineId);
              if (line === undefined) return refuse(lineId);
              named.push(line);
            }
            taking = named.filter((line) => line.taken?.memberId !== memberId);
          }
          const taken: Taken = { memberId, at };
          const ids = new Set(taking.map((line) => line.id));
          return commit(marked(ids, (line) => ({ ...line, taken })), { type: 'order.taken', change: 'order.taken' });
        }
        case 'handed-over': {
          // «Recollida», «Lliurat»: the lines named (what the member carries), or everything that's ready. Handed-over
          // lines keep `taken` as who brought them; what the member carried and didn't hand over is to bring again,
          // and what other members carry stays theirs (ADR 0012).
          if (!open) return refuse();
          const picked = body.lineIds === undefined ? { lines: toBring(order) } : named(body.lineIds);
          if ('refused' in picked) return refuse(picked.refused);
          if (picked.lines.length === 0) return refuse();
          const by = { memberId, deviceId: MOCK_MEMBER.deviceId, at };
          const ids = new Set(picked.lines.map((line) => line.id));
          const lines = order.lines.map((line): OrderLine => {
            if (line.kind === 'unknown') return line;
            if (ids.has(line.id)) return { ...line, handedOver: by };
            if (line.taken?.memberId !== memberId || line.handedOver !== undefined) return line;
            const { taken: _taken, ...rest } = line;
            return rest;
          });
          return commit(lines, { type: 'order.updated', change: 'order.lines_handed_over' });
        }
        case 'cancel':
        case 'reject': {
          if (order.status !== 'awaitingPayment' && order.status !== 'placed' && order.status !== 'ready') return refuse();
          const kind = action === 'reject' ? 'rejected' : 'cancelled';
          const cancellation = {
            kind,
            by: 'member',
            memberId: MOCK_MEMBER.memberId,
            ...(reason === undefined ? {} : { reason }),
          } as const;
          return { ok: true, value: await cancel(order, cancellation) };
        }
        case 'pay': {
          const pending = order.payments.find((payment) => payment.status === 'pending');
          if (order.status === 'awaitingPayment') {
            // The customer's phone paying, in fake mode only: in Stripe mode it's Stripe's webhook.
            if (payments.mode !== 'fake' || pending === undefined) return refuse();
            succeed(order.id, pending.id);
            const paid = orders.get(order.id);
            return paid === undefined ? refuse() : { ok: true, value: paid };
          }
          if (order.status !== 'placed' && order.status !== 'ready') return refuse();
          if (order.money.balanceCents <= 0) return refuse();
          // Cash at the bar or at the table: a member takes it.
          const cash: Payment = {
            id: newId('pay', options.now()),
            orderId: order.id,
            amountCents: order.money.balanceCents,
            status: 'succeeded',
            createdAt: iso(),
            succeededAt: iso(),
            method: 'cash',
            tenderedCents: order.money.balanceCents,
            changeCents: 0,
            cashBoxId: MOCK_CASH_BOX,
            takenBy: MOCK_MEMBER,
          };
          return { ok: true, value: save({ ...order, payments: [...order.payments, cash] }, 'order.payment_updated', 'order.payment_updated') };
        }
        case 'hold': {
          // A member holds an order left to pay: nobody prepares it until it's paid, or let through.
          if (order.status !== 'placed' || order.money.balanceCents <= 0) return refuse();
          if (order.hold !== undefined) return { ok: true, value: order };
          return { ok: true, value: save({ ...order, hold: { at, memberId } }, 'order.updated', 'order.held') };
        }
        case 'release': {
          // «Deixa-la passar»: prepared as any other, still to pay. Within a minute of holding it, a slip undone: no trace.
          if (order.hold === undefined) return refuse();
          const { hold, ...rest } = order;
          const slip = Date.parse(at) - Date.parse(hold.at) < HOLD_UNDO_MS;
          return { ok: true, value: save(slip ? rest : { ...rest, releasedAt: at }, 'order.updated', 'order.released') };
        }
        case 'expire': {
          // Its time to pay runs out now, as the timer would (tests that can't wait 15 minutes).
          if (order.status !== 'awaitingPayment') return refuse();
          clearExpiry(order.id);
          expire(order.id);
          const expired = orders.get(order.id);
          return expired === undefined ? refuse() : { ok: true, value: expired };
        }
        default:
          return action satisfies never;
      }
    },

    bring(orderId, body) {
      const order = orders.get(orderId);
      if (order === undefined) return fail('notFound');
      if (body.tableId !== undefined && body.place !== undefined) {
        return fail('validation', { issues: [{ path: ['body', 'place'], message: 'A table or a place, not both' }] });
      }
      const input: DestinationInput | undefined =
        body.tableId !== undefined ? { kind: 'table', tableId: body.tableId } : body.place === undefined ? undefined : { kind: 'place', place: body.place };
      const given = input === undefined ? undefined : destinationOf(input);
      if (given !== undefined && !given.ok) return given;
      const refuse = (): Outcome<never> => fail('invalidTransition', { orderId, orderStatus: order.status, command: 'bring' });
      if (order.status !== 'placed' && order.status !== 'ready') return refuse();
      const { handover } = order;
      // Brought already: asking again changes nothing (a retry, or two members tapping at once).
      if (handover.kind === 'delivery' && handover.fromPickup !== undefined) return { ok: true, value: order };
      // A delivery from the start, or on the spot: there's no pickup to bring.
      if (handover.kind !== 'pickup') return refuse();
      const destination = given?.value ?? handover.destination;
      if (destination === undefined) {
        return fail('validation', { issues: [{ path: ['destination'], message: 'Say where to bring it: a table or a place' }] });
      }
      const memberId = body.memberId ?? MOCK_MEMBER.memberId;
      const at = iso();
      const brought: Order = { ...order, handover: { kind: 'delivery', destination, fromPickup: { memberId, at } } };
      // With `take`, what's ready goes with the member at once, by the take's rules; with nothing ready, it's only
      // switched, and taken once it's ready. The status stays: only the handover and the taken marks move.
      const taking = new Set(body.take === true ? toTake(brought, memberId).map((line) => line.id) : []);
      const lines = brought.lines.map((line) => (line.kind !== 'unknown' && taking.has(line.id) ? { ...line, taken: { memberId, at } } : line));
      const withLines = { ...brought, lines };
      const taken = latestTaken(withLines);
      const next = taken === undefined ? withoutTaken(withLines) : { ...withLines, taken };
      const switched: OrderStep = { type: 'order.updated', change: 'order.handover_changed' };
      const steps: [OrderStep, ...OrderStep[]] = taking.size === 0 ? [switched] : [switched, { type: 'order.taken', change: 'order.taken' }];
      return { ok: true, value: saveSteps(next, steps, false, at) };
    },

    setEvent(change) {
      const status = change.open === undefined ? event.status : change.open ? 'open' : 'closed';
      const paused = change.paused ?? event.customerOrdering.paused;
      const customerOrdering = paused && change.message !== undefined ? { paused, message: change.message } : { paused };
      const { payFirst: was, ...rest } = event;
      const payFirst = change.payFirst === undefined ? was : (change.payFirst ?? undefined);
      event = { ...rest, status, customerOrdering, ...(payFirst === undefined ? {} : { payFirst }), unpaidOrderLimits: change.unpaidOrderLimits ?? event.unpaidOrderLimits, ...(change.askCashAmount === undefined ? {} : { askCashAmount: change.askCashAmount }) };
      const state = { status, customerOrdering };
      log({ kind: 'event', event: state });
      return state;
    },

    changeVenueMap(change) {
      const known = new Set(tables.tables.map((table) => table.id));
      const removed = new Set(change.remove ?? []);
      const renamed = new Map(Object.entries(change.rename ?? {}));
      const issues: { path: (string | number)[]; message: string }[] = [];
      for (const [index, id] of (change.remove ?? []).entries()) {
        if (!known.has(id)) issues.push({ path: ['body', 'remove', index], message: 'No such table' });
      }
      for (const id of renamed.keys()) {
        if (!known.has(id) || removed.has(id)) issues.push({ path: ['body', 'rename', id], message: 'No such table' });
      }
      const kept = tables.tables.filter((table) => !removed.has(table.id)).map((table) => ({ ...table, label: renamed.get(table.id) ?? table.label }));
      for (const [id, label] of renamed) {
        if (kept.some((table) => table.label === label && table.id !== id)) issues.push({ path: ['body', 'rename', id], message: 'Another table has this label' });
      }
      if (issues.length > 0) return fail('validation', { issues });
      const map = { ...tables.map, tables: tables.map.tables.filter((table) => !removed.has(table.id)) };
      tables = {
        ...tables,
        tables: kept.toSorted((a, b) => a.label.localeCompare(b.label, 'ca')),
        version: tables.version + 1,
        map,
      };
      log({ kind: 'venueMap', version: tables.version });
      return { ok: true, value: tables };
    },

    changeCategory(categoryId, change) {
      const index = menu.categories.findIndex((category) => category.id === categoryId);
      const held = menu.categories[index];
      if (held === undefined) return fail('notFound');
      const tone = change.tone === undefined ? held.tone : (change.tone ?? undefined);
      const icon = change.icon === undefined ? held.icon : change.icon === null ? undefined : iconAt(options.origin, change.icon);
      const next: Category = {
        id: held.id,
        name: change.name ?? held.name,
        sortOrder: change.sortOrder ?? held.sortOrder,
        ...(tone === undefined ? {} : { tone }),
        ...(icon === undefined ? {} : { icon }),
      };
      const same = next.name === held.name && next.sortOrder === held.sortOrder && next.tone === held.tone && next.icon?.url === held.icon?.url;
      if (same) return { ok: true, value: held };
      // comandes keeps the menu's categories in their display order.
      const categories = menu.categories.with(index, next).toSorted((a, b) => a.sortOrder - b.sortOrder);
      menu = { ...menu, categories };
      const customersSee = menu.entries.some((entry) => entry.customerVisible && entry.categoryId === categoryId);
      log({ kind: 'category', category: next, customersSee });
      return { ok: true, value: next };
    },

    async close() {
      for (const timer of expiryTimers.values()) clearTimeout(timer);
      expiryTimers.clear();
      for (const timer of bankTimers) clearTimeout(timer);
      bankTimers.clear();
      // An order still awaiting its payment leaves no PaymentIntent open behind it (Stripe mode: the sandbox).
      const waiting = [...orders.values()]
        .filter((order) => order.status === 'awaitingPayment')
        .flatMap((order) => order.payments.filter((payment) => payment.status === 'pending').map((payment) => intents.get(payment.id)))
        .filter((intentId) => intentId !== undefined);
      await Promise.all(waiting.map((intentId) => payments.cancel(intentId)));
    },
  };
}
