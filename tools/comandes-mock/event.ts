// The mock's comandes event: its menu, tables, customers and orders, and the rules comandes applies to them
// (domain.md and the contract): prices and stock through packages/comandes's own rules, the shared stock items and the
// quick picks as comandes d31d68b has them (stock.ts), order numbers 1–99 skipping
// open ones, the unpaid limits, the order states and who may move them, payments and refunds, and expiry. Every change
// appends to the event log (seq), which the streams and the webhooks send out. No HTTP here: server.ts maps it.
import {
  canPayAtHandover,
  openUnpaidBalances,
  priceCart,
  problemType,
  PROBLEM_STATUS,
  showsVariants,
  type AvailabilityInput,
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
  type PricedLine,
  type PublicEvent,
  type ReadyBoard,
  type Refund,
  type Tables,
} from '../../packages/comandes/index.ts';
import { newId, newToken } from './ids.ts';
import { SEED, seedEvent, seedMenu, seedStock, seedTables, type MockStockItem, type MockStripePublic } from './seed.ts';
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
  paymentProviderUnavailable: 'Stripe can’t be reached right now',
  amountTooLow: 'Below the minimum for card payments',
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

const fail = (code: KnownProblemCode, extra?: Readonly<Record<string, unknown>>): Outcome<never> => ({
  ok: false,
  problem: problem(code, extra),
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
  | { readonly seq: number; readonly at: string; readonly kind: 'venueMap'; readonly version: number };
type Distribute<T> = T extends unknown ? Omit<T, 'seq' | 'at'> : never;
export type NewLogEntry = Distribute<LogEntry>;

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
      return input.reason === undefined ? { kind: 'unavailable' } : { kind: 'unavailable', reason: input.reason };
    default:
      return input satisfies never;
  }
}

/** One ticket per station with lines: ready from the start at «Cartrons», which prepares nothing (comandes d31d68b). */
function ticketsOf(lines: readonly OrderLine[], at: string): Order['tickets'] {
  const byStation = new Map<string, string[]>();
  for (const line of lines) {
    if (line.kind !== 'menuEntry') continue;
    byStation.set(line.stationId, [...(byStation.get(line.stationId) ?? []), line.id]);
  }
  return [...byStation].map(([stationId, lineIds]) =>
    stationId === SEED.stations.cartrons ? { stationId, status: 'ready', lineIds, readyAt: at } : { stationId, status: 'preparing', lineIds },
  );
}

/** A manager's change of the venue map: tables removed (from the list and the map), tables renamed (id → label). */
export interface VenueMapChange {
  readonly remove?: readonly string[];
  readonly rename?: Readonly<Record<string, string>>;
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
  ): Promise<Outcome<{ readonly order: Order; readonly customer?: Customer; readonly payment?: OnlinePaymentStart }>>;
  cancelByCustomer(orderId: string, customerId: string, version: number): Promise<Outcome<Order>>;
  onlinePayment(orderId: string, customerId: string): Promise<Outcome<OnlinePaymentStart>>;
  /** Whether the PaymentIntent is one this event made (`stripe listen` hears the whole sandbox). */
  hasIntent(intentId: string): boolean;
  /** Stripe's state of one of the mock's PaymentIntents, or of its refunds (others are ignored). */
  stripeUpdate(update: StripeUpdate): void;
  /** A menu entry's PATCH: the integration's fields, or a manager's (the control API), which may also allow notes. */
  patchEntry(entryId: string, patch: ManagerPatch): Outcome<MenuEntry>;
  /** A manager counting a stock item (`remaining`: the units left now); every entry linked to it shows the change. */
  setStock(stockItemId: string, remaining: number): Outcome<MockStockItem>;
  // The control API (a member's actions, and the manager's switches).
  control(orderId: string, action: ControlAction, reason?: string): Promise<Outcome<Order>>;
  setEvent(change: { readonly open?: boolean; readonly paused?: boolean; readonly message?: string }): EventState;
  /**
   * A manager's change of the venue map: its version goes up by one (with no change too) and the public stream sends
   * `venue_map.updated`. Every id must be a table's, and labels stay unique (comandes's rule).
   */
  changeVenueMap(change: VenueMapChange): Outcome<Tables>;
  /** The event goes (a reset, the mock stopping): its timers stop, and the intents still waiting are cancelled. */
  close(): Promise<void>;
}

export interface OnlinePaymentStart {
  readonly paymentId: string;
  readonly clientSecret: string;
  readonly amountCents: number;
  readonly currency: 'eur';
}

export const CONTROL_ACTIONS = ['ready', 'unready', 'taken', 'handed-over', 'cancel', 'reject', 'pay', 'expire'] as const;
export type ControlAction = (typeof CONTROL_ACTIONS)[number];

export function createMockEvent(options: MockEventOptions): MockEvent {
  const { payments } = options;
  let event = seedEvent(options.stripe);
  /** The menu as stored: the variants' and options' stock links, not what they show from them (stock.ts). */
  let menu = seedMenu(options.origin);
  const stock = new Map(seedStock().map((item) => [item.id, item]));
  /** What each order took from the stock items, given back when it's cancelled or expires. */
  const stockTaken = new Map<string, readonly ItemQuantity[]>();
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

  /** An order closed without being handed over: its entries' stock and its stock items back. */
  function restoreAll(order: Order): void {
    changeStock(order.lines, 'restore');
    moveItems(stockTaken.get(order.id) ?? [], 'restore');
    stockTaken.delete(order.id);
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

  function updateBoard(): void {
    const pickups = [...orders.values()].filter((order) => order.handover.kind === 'pickup' && order.number !== undefined);
    const next: ReadyBoard = {
      ready: pickups.filter((order) => order.status === 'ready').map((order) => order.number ?? 0),
      preparing: pickups.filter((order) => order.status === 'placed').map((order) => order.number ?? 0),
    };
    const was = new Set([...board.ready, ...board.preparing]);
    const changes: { kind: 'preparing' | 'ready' | 'gone'; number: number }[] = [];
    for (const number of next.ready) if (!board.ready.includes(number)) changes.push({ kind: 'ready', number });
    for (const number of next.preparing) if (!board.preparing.includes(number)) changes.push({ kind: 'preparing', number });
    for (const number of was) if (!next.ready.includes(number) && !next.preparing.includes(number)) changes.push({ kind: 'gone', number });
    board = next;
    for (const change of changes) log({ kind: 'readyBoard', readyBoard: board, change });
  }

  /** Saves a changed order (its money recomputed, its version up) and logs it as `type`. */
  function save(order: Order, type: Extract<LogEntry, { kind: 'order' }>['type'], first = false): Order {
    const settled = settle({ ...order, updatedAt: iso(), version: first ? 1 : order.version + 1 });
    const withSeq = { ...settled, seq: seq + 1 };
    orders.set(withSeq.id, withSeq);
    log({ kind: 'order', type, order: withSeq });
    updateBoard();
    return withSeq;
  }

  function heldNumbers(): Set<number> {
    return new Set(
      [...orders.values()].flatMap((order) => (order.status === 'placed' || order.status === 'ready' ? [order.number ?? 0] : [])),
    );
  }

  function place(order: Order): Order {
    const number = allocateNumber(lastNumber, heldNumbers());
    lastNumber = number;
    return { ...order, number, status: 'placed', placedAt: iso() };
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
    if (order === undefined || payment?.status !== 'pending') return;
    const paid = order.payments.map((candidate) =>
      candidate.id === paymentId ? { ...candidate, status: 'succeeded' as const, succeededAt: iso() } : candidate,
    );
    if (order.status === 'awaitingPayment') {
      clearExpiry(orderId);
      save(place({ ...order, payments: paid }), 'order.placed');
    } else {
      save({ ...order, payments: paid }, 'order.payment_updated');
    }
  }

  /** Refunds every succeeded payment taken on the customer's phone. */
  async function refundPhonePayments(order: Order): Promise<readonly Refund[]> {
    const refunds: Refund[] = [];
    for (const payment of order.payments) {
      if (payment.method !== 'customerPhone' || payment.status !== 'succeeded') continue;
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
    );
    if (refunds.length === 0) return cancelled;
    return save({ ...cancelled, refunds: [...cancelled.refunds, ...refunds] }, 'order.payment_updated');
  }

  function linesOf(input: OrderCreateInput, priced: readonly PricedLine[]): OrderLine[] {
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
      const { illustration } = price;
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
        unitPriceCents: price.unitPriceCents,
        quantity: line.quantity,
        totalCents: price.totalCents,
        vatRate: entry.vatRate,
        alcohol: entry.alcohol,
        stationId: entry.stationId,
        ...(note === undefined || note === '' ? {} : { note }),
        ...(illustration.level === 'placeholder' ? {} : { illustration: illustration.illustration }),
      };
    });
  }

  return {
    payments,
    publicEvent: () => ({ ...event, seq: seq === 0 ? 1 : seq }),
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
      const { handover } = input;
      let tableLabel: string | undefined;
      if (handover.kind === 'delivery' && handover.destination.kind === 'table') {
        const { tableId } = handover.destination;
        tableLabel = tables.tables.find((table) => table.id === tableId)?.label;
        if (tableLabel === undefined) return fail('unknownTable', { tableId });
      }
      const priced = priceCart(entryById, input.lines, input.expectedTotalCents);
      if (!priced.ok) return fail(priced.problem.code, priced.problem);
      // Then the exact counts of the stock items (the phone only sees them from 5 down).
      const items = reserveItems(storedById, itemOf, input.lines);
      if (!items.ok) return fail(items.shortage.code, items.shortage);
      const totalCents = priced.value.totalCents;
      const customer = known ?? null;
      if (input.paymentChoice === 'atHandover') {
        const balances = customer === null ? [] : openUnpaidBalances(this.ordersOf(customer.id));
        if (!canPayAtHandover(event.unpaidOrderLimits, balances, totalCents)) {
          return fail('unpaidLimitReached', {
            ...event.unpaidOrderLimits,
            openOrders: balances.length,
            openTotalCents: balances.reduce((sum, cents) => sum + cents, 0),
          });
        }
      }
      if (input.paymentChoice === 'payNow' && totalCents > 0 && totalCents < STRIPE_MINIMUM_CENTS) {
        return fail('amountTooLow', { minimumCents: STRIPE_MINIMUM_CENTS });
      }
      const issued = customer ?? this.createCustomer();
      const lines = linesOf(input, priced.value.lines);
      const draft: Order = settle({
        id: newId('ord', options.now()),
        eventId: event.id,
        status: input.paymentChoice === 'payNow' ? 'awaitingPayment' : 'placed',
        channel: 'customer',
        apiClientId: 'cli_01kdgc5m0000000000000quina',
        customerId: issued.id,
        ...(input.customerName === undefined ? {} : { customerName: input.customerName.trim() }),
        handover:
          handover.kind === 'pickup'
            ? { kind: 'pickup' }
            : handover.destination.kind === 'table'
              ? { kind: 'delivery', destination: { kind: 'table', tableId: handover.destination.tableId, tableLabel: tableLabel ?? '' } }
              : { kind: 'delivery', destination: { kind: 'place', place: handover.destination.place.trim() } },
        paymentChoice: input.paymentChoice,
        lines,
        tickets: ticketsOf(lines, iso()),
        paymentState: 'unpaid',
        refunded: false,
        money: { itemsCents: 0, giveAwayCents: 0, dueCents: 0, paidCents: 0, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] },
        payments: [],
        refunds: [],
        createdAt: iso(),
        autoClosed: false,
        updatedAt: iso(),
        seq: 1,
        version: 1,
      });

      if (input.paymentChoice === 'atHandover') {
        changeStock(lines, 'take');
        moveItems(items.taken, 'take');
        stockTaken.set(draft.id, items.taken);
        const order = save(place(draft), 'order.placed', true);
        return { ok: true, value: { order, ...(known === undefined ? { customer: issued } : {}) } };
      }
      const started = await startPayment(draft, totalCents);
      if (started === null) return fail('paymentProviderUnavailable');
      changeStock(lines, 'take');
      moveItems(items.taken, 'take');
      stockTaken.set(draft.id, items.taken);
      const expiresAt = new Date(options.now() + options.expireAfterMs).toISOString();
      const order = save({ ...draft, payments: [started.payment], expiresAt }, 'order.created', true);
      const timer = setTimeout(() => {
        expire(order.id);
      }, options.expireAfterMs);
      timer.unref();
      expiryTimers.set(order.id, timer);
      return { ok: true, value: { order, payment: started.start, ...(known === undefined ? { customer: issued } : {}) } };
    },

    async cancelByCustomer(orderId, customerId, version) {
      const order = orders.get(orderId);
      if (order?.customerId !== customerId) return fail('notFound');
      if (order.version !== version) return fail('versionConflict', { currentVersion: order.version });
      if (order.status !== 'awaitingPayment' && order.status !== 'placed') {
        return fail('invalidTransition', { orderId, orderStatus: order.status, command: 'cancel' });
      }
      const atTheBar = order.payments.some((payment) => payment.status === 'succeeded' && payment.method !== 'customerPhone');
      if (atTheBar) return fail('cancelNeedsBar', { orderId });
      return { ok: true, value: await cancel(order, { kind: 'cancelled', by: 'customer' }) };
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
      save({ ...order, payments: [...order.payments, started.payment] }, 'order.payment_updated');
      return { ok: true, value: started.start };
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
              save({ ...order, payments: failed }, 'order.payment_updated');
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
          save({ ...order, refunds: settled }, 'order.payment_updated');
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
      const next: MenuEntry = {
        ...entry,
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

    async control(orderId, action, reason) {
      const order = orders.get(orderId);
      if (order === undefined) return fail('notFound');
      const refuse = (): Outcome<never> => fail('invalidTransition', { orderId, orderStatus: order.status, command: action });
      switch (action) {
        case 'ready':
          if (order.status !== 'placed') return refuse();
          return {
            ok: true,
            value: save(
              { ...order, status: 'ready', readyAt: iso(), tickets: order.tickets.map((ticket) => ({ ...ticket, status: 'ready', readyAt: iso() })) },
              'order.ready',
            ),
          };
        case 'unready': {
          if (order.status !== 'ready') return refuse();
          const { readyAt: _readyAt, taken: _taken, ...rest } = order;
          return {
            ok: true,
            value: save({ ...rest, status: 'placed', tickets: order.tickets.map(({ readyAt: _at, ...ticket }) => ({ ...ticket, status: 'preparing' })) }, 'order.updated'),
          };
        }
        case 'taken':
          if (order.status !== 'ready' || order.handover.kind !== 'delivery') return refuse();
          return { ok: true, value: save({ ...order, taken: { memberId: MOCK_MEMBER.memberId, at: iso() } }, 'order.taken') };
        case 'handed-over':
          if (order.status !== 'ready') return refuse();
          return { ok: true, value: save({ ...order, status: 'handedOver', handedOverAt: iso(), closedAt: iso() }, 'order.handed_over') };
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
          return { ok: true, value: save({ ...order, payments: [...order.payments, cash] }, 'order.payment_updated') };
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

    setEvent(change) {
      const status = change.open === undefined ? event.status : change.open ? 'open' : 'closed';
      const paused = change.paused ?? event.customerOrdering.paused;
      const customerOrdering = paused && change.message !== undefined ? { paused, message: change.message } : { paused };
      event = { ...event, status, customerOrdering };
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
      const map = tables.map === undefined ? {} : { map: { ...tables.map, tables: tables.map.tables.filter((table) => !removed.has(table.id)) } };
      tables = {
        ...tables,
        tables: kept.toSorted((a, b) => a.label.localeCompare(b.label, 'ca')),
        version: tables.version + 1,
        ...map,
      };
      log({ kind: 'venueMap', version: tables.version });
      return { ok: true, value: tables };
    },

    async close() {
      for (const timer of expiryTimers.values()) clearTimeout(timer);
      expiryTimers.clear();
      // An order still awaiting its payment leaves no PaymentIntent open behind it (Stripe mode: the sandbox).
      const waiting = [...orders.values()]
        .filter((order) => order.status === 'awaitingPayment')
        .flatMap((order) => order.payments.filter((payment) => payment.status === 'pending').map((payment) => intents.get(payment.id)))
        .filter((intentId) => intentId !== undefined);
      await Promise.all(waiting.map((intentId) => payments.cancel(intentId)));
    },
  };
}
