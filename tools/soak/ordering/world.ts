// One comandes with its room of phones: comandes's staging, or the local mock with its bar (bar.ts). It places the
// orders the timeline asks for, each in its own way (`Scenario`), and keeps a ledger of what each one went through, which
// it holds against everything comandes says: every answer, every phone's stream, each customer's own list, the ready
// board and the stock counts.
import { randomUUID } from 'node:crypto';
import {
  startsOnHold,
  type ComandesError,
  type CustomerStreamEvent,
  type CustomerToken,
  type Menu,
  type Order,
  type OrderCreated,
  type OrderCreateInput,
  type OrderStatus,
  type PublicEvent,
  type PublicStreamEvent,
  type Result,
  type Tables,
} from '../../../packages/comandes/index.ts';
import { fillCart, type Cart, type CartKind, type CartRules } from './cart.ts';
import type { SoakLog } from './log.ts';
import { Phone, type Owed } from './phone.ts';
import { between, pick, type Random } from './plan.ts';
import { CUSTOMER_WEB_CLIENT_ID } from './target.ts';

export const SCENARIOS = [
  /** Orders, to pay at the bar or at the table. */
  'normal',
  /** «Demana» tapped twice: two requests with the same key at once. */
  'doubleTap',
  /** The connection goes while the order is on its way; it's sent again, with the same key, once it's back. */
  'lostAnswer',
  /** Its streams, or its whole connection, drop right after ordering, and come back later. */
  'dropAfter',
  /** Cancels soon after. */
  'cancel',
  /** «Pagar ara», and never pays: it must expire. */
  'unpaid',
  /** «Pagar ara», then changes to paying at the bar: it must not expire. */
  'barInstead',
  /** The same request once more, a while later (a page brought back from memory). */
  'lateReplay',
  /** More than 50 €: comandes holds it until it's paid. */
  'held',
] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Each 25 orders after the first round, which has one of each. */
const DECK: readonly Scenario[] = [
  ...Array<Scenario>(12).fill('normal'),
  'doubleTap',
  'doubleTap',
  'lostAnswer',
  'lostAnswer',
  'dropAfter',
  'dropAfter',
  'dropAfter',
  'cancel',
  'cancel',
  'unpaid',
  'barInstead',
  'lateReplay',
  'held',
];

const CLOSED: ReadonlySet<OrderStatus> = new Set(['handedOver', 'cancelled', 'expired']);
/** Refusals a customer meets on a busy night: the phone reads the menu again and orders something else. */
const MENU_MOVED: ReadonlySet<string> = new Set(['priceChanged', 'soldOut', 'optionSoldOut', 'unavailable']);
/** What a cancel may answer once the bar was faster. */
const TOO_LATE: ReadonlySet<string> = new Set(['forbidden', 'invalidTransition', 'cancelNeedsBar', 'versionConflict']);
const NOTHING: ReadonlySet<string> = new Set();

export interface LedgerOrder {
  readonly id: string;
  readonly phone: Phone;
  readonly scenario: Scenario;
  readonly cart: Cart;
  readonly at: number;
  readonly expiresAt: number | null;
  number: number | null;
  status: OrderStatus;
  version: number;
  pickup: boolean;
  onHold: boolean;
  /** Still to pay at the handover, as its other orders' hold counts it. */
  owesCents: number;
  /** A change of it is on its way, so what others say of it may be a step ahead or behind. */
  moving: number;
  closedAt: number | null;
  /** The soak won't close it (cards alone on staging: ready from the start, which only a member can hand over). */
  left: boolean;
}

export interface WorldOptions {
  readonly name: string;
  readonly baseUrl: string;
  readonly eventId: string;
  readonly clientKey: `cpk_${string}` | null;
  readonly log: SoakLog;
  readonly random: Random;
  readonly phones: number;
  /** How many phones also keep the public stream open. */
  readonly watchers: number;
  /** The phones arrive over this long. */
  readonly arriveMs: number;
  readonly durationMs: number;
  /** 1 on a night of an hour or more; a short trial shortens everyone's waits by it. */
  readonly scale: number;
  /** A change must be on the phone's stream within this. */
  readonly streamMs: number;
  /** How long an order paid now may wait for its payment. */
  readonly expireMs: number;
  /** Comandes's staging: nobody hands orders over, so customers cancel theirs; nothing may reach members' phones. */
  readonly staging: boolean;
  /** Orders of cards alone it may leave open on staging. */
  readonly leaveCards: number;
  /** Stops everything: something is wrong with where the soak points. */
  readonly fatal: (why: string) => void;
}

interface StockItem {
  readonly name: string;
  readonly menuEntryId: string;
  readonly variantId: string;
  readonly priceCents: number;
  /** What's left plus what our open orders hold; null until measured (again). */
  whole: number | null;
  left: number | null;
}

export class World {
  readonly name: string;
  readonly log: SoakLog;
  readonly random: Random;
  readonly options: WorldOptions;
  readonly phones: Phone[] = [];
  readonly orders = new Map<string, LedgerOrder>();
  readonly stock = new Map<string, StockItem>();
  /** What the bar does with a new order (the mock); on staging nobody does anything. */
  onPlaced: ((order: LedgerOrder, view: Order) => void) | null = null;
  tables: Tables['tables'] = [];
  placed = 0;
  /** Orders on their way: comandes may have taken one whose phone hasn't heard yet, so it isn't in the ledger. */
  sending = 0;
  skipped = 0;
  cardsLeft = 0;

  #event: PublicEvent | null = null;
  #orderable = true;
  #deck: Scenario[] = [...SCENARIOS];
  readonly #arrived: Phone[] = [];
  readonly #byPhone = new Map<Phone, LedgerOrder[]>();
  readonly #inspector: Phone;
  #boardAtStart: ReadonlySet<number> = new Set();
  #boardKnown = false;
  /** Requests that move stock: under way now, and when the last one ended. */
  #stockMoving = 0;
  #stockMovedAt = 0;
  readonly #waits = new Set<{ readonly timer: NodeJS.Timeout; readonly resolve: (goOn: boolean) => void }>();
  readonly #tasks = new Set<Promise<void>>();
  #phase: 'running' | 'stopping' | 'finishing' = 'running';
  #finishBy = Number.POSITIVE_INFINITY;
  readonly #startedAt = Date.now();
  readonly #flagged = new Set<string>();
  #rotation = 0;

  constructor(options: WorldOptions) {
    this.options = options;
    this.name = options.name;
    this.log = options.log;
    this.random = options.random;
    this.#inspector = this.#phone('inspector');
  }

  // --- Time and tasks -------------------------------------------------------------------------------------------

  /** False when the soak is stopping: whoever waited gives up. */
  wait(ms: number): Promise<boolean> {
    if (this.#phase === 'stopping' || Date.now() + ms > this.#finishBy) return Promise.resolve(false);
    return new Promise((resolve) => {
      const entry = {
        timer: setTimeout(() => {
          this.#waits.delete(entry);
          resolve(true);
        }, ms),
        resolve,
      };
      this.#waits.add(entry);
    });
  }

  get running(): boolean {
    return this.#phase === 'running';
  }

  /** People's own time (choosing, walking, changing their mind), shortened in a short trial. */
  human(minSec: number, maxSec: number): number {
    return Math.max(300, between(this.random, minSec, maxSec) * 1000 * this.options.scale);
  }

  spawn(what: string, task: () => Promise<void>): void {
    const running = task()
      .catch((error: unknown) => {
        this.log.finding(this.name, 'soakBroke', 'error', { what, error: error instanceof Error ? (error.stack ?? error.message) : String(error) });
      })
      .finally(() => {
        this.#tasks.delete(running);
      });
    this.#tasks.add(running);
  }

  later(ms: number, what: string, task: () => Promise<void>): void {
    this.spawn(what, async () => {
      if (await this.wait(ms)) await task();
    });
  }

  // --- Calls ----------------------------------------------------------------------------------------------------

  /** One call: timed, and a finding for any failure that isn't `expected` or the phone's own lack of connection. */
  async call<T>(phone: Phone, name: string, run: () => Promise<Result<T>>, expected: ReadonlySet<string> = NOTHING): Promise<Result<T>> {
    const at = performance.now();
    const result = await run();
    const ms = Math.round(performance.now() - at);
    if (result.ok) {
      this.log.latency(`${this.name} ${name}`, ms);
      return result;
    }
    const { error } = result;
    switch (error.kind) {
      case 'aborted':
        break;
      case 'network':
        if (phone.online) this.log.finding(this.name, 'network', 'warn', { call: name, reason: error.reason, ms, phone: phone.name });
        break;
      case 'badResponse':
        this.log.finding(this.name, 'badAnswer', 'error', { call: name, status: error.status, message: error.message, ms, phone: phone.name });
        break;
      case 'problem': {
        const { problem } = error;
        if (expected.has(problem.code)) break;
        const fields = { call: name, code: problem.code, status: problem.httpStatus, ms, phone: phone.name, problem: JSON.stringify(problem).slice(0, 400) };
        this.log.finding(this.name, problem.code === 'rateLimited' ? 'rateLimited' : problem.httpStatus >= 500 ? 'serverError' : 'refused', problem.code === 'rateLimited' ? 'warn' : 'error', fields);
        break;
      }
    }
    return result;
  }

  /** How long to wait before trying again, or null when another try can't help. */
  static retryIn(error: ComandesError, attempt: number): number | null {
    const backoff = Math.min(30_000, 1000 * 2 ** attempt);
    if (error.kind === 'network' || error.kind === 'aborted' || error.kind === 'badResponse') return backoff;
    const { problem } = error;
    if (problem.code === 'rateLimited' || problem.code === 'idempotencyKeyInUse') return (problem.retryAfterSeconds ?? 1) * 1000 + 200;
    return problem.httpStatus >= 500 ? backoff : null;
  }

  /** Asks until it's answered: a value, or a refusal. Null when the soak stops first. */
  async insist<T>(phone: Phone, name: string, run: () => Promise<Result<T>>, expected: ReadonlySet<string> = NOTHING): Promise<Result<T> | null> {
    for (let attempt = 0; ; attempt += 1) {
      const result = await this.call(phone, name, run, new Set([...expected, 'idempotencyKeyInUse']));
      if (result.ok) return result;
      const retry = World.retryIn(result.error, attempt);
      if (retry === null) return result;
      if (!(await this.wait(retry))) return null;
    }
  }

  // --- Opening --------------------------------------------------------------------------------------------------

  #phone(name: string): Phone {
    return new Phone(
      { name, baseUrl: this.options.baseUrl, eventId: this.options.eventId, clientKey: this.options.clientKey },
      {
        onOrder: (phone, event, afterResume, before) => {
          this.#onOrder(phone, event, afterResume, before);
        },
        onBoard: (_phone, event) => {
          this.#onPublic(event);
        },
        onStopped: (phone, stream, why) => {
          this.log.finding(this.name, 'streamStopped', 'error', { phone: phone.name, stream, why });
        },
        onBack: (phone, downMs, resuming) => {
          this.log.action(this.name, 'streamBack', { phone: phone.name, downMs, resuming });
        },
      },
    );
  }

  /** Reads the event as a phone opening it does, and starts the arrivals. Throws when it can't be used. */
  async open(expectedSlug: string | null): Promise<void> {
    const { eventId } = this.options;
    const inspector = this.#inspector;
    const event = await this.call(inspector, 'GET event', () => inspector.client.getEvent({ eventId }));
    if (!event.ok) throw new Error(`${this.name}: can't read the event: ${JSON.stringify(event.error)}`);
    if (expectedSlug !== null && event.value.slug !== expectedSlug) throw new Error(`${this.name}: the event is «${event.value.slug}», not «${expectedSlug}»`);
    if (event.value.status !== 'open') throw new Error(`${this.name}: the event is ${event.value.status}, not open`);
    this.#setEvent(event.value);
    const tables = await this.call(inspector, 'GET tables', () => inspector.client.listTables({ eventId }));
    if (!tables.ok) throw new Error(`${this.name}: can't read the tables`);
    this.tables = tables.value.tables;
    const menu = await this.#menu(inspector);
    if (menu === null) throw new Error(`${this.name}: can't read the menu`);
    for (const entry of menu.entries) {
      for (const variant of entry.variants) {
        const id = variant.stockLink?.stockItemId;
        if (id === undefined || this.stock.has(id) || entry.availability.kind !== 'available') continue;
        this.stock.set(id, { name: variant.name, menuEntryId: entry.id, variantId: variant.id, priceCents: variant.priceCents, whole: null, left: null });
      }
    }
    const customer = await this.call(inspector, 'POST customers', () => inspector.client.createCustomer({ eventId, idempotencyKey: randomUUID() }));
    if (!customer.ok) throw new Error(`${this.name}: can't get a customer`);
    inspector.token = customer.value.token;
    inspector.followPublic();
    await this.probeStock();
    this.log.record({
      world: this.name,
      opened: event.value.name,
      tables: this.tables.length,
      entries: menu.entries.length,
      online: event.value.redsys === undefined ? 'none' : `redsys, livemode ${String(event.value.redsys.livemode)}`,
      stock: Object.fromEntries([...this.stock.values()].map((item) => [item.name, item.left])),
    });
    for (let index = 0; index < this.options.phones; index += 1) {
      const phone = this.#phone(`p${String(index + 1).padStart(3, '0')}`);
      this.phones.push(phone);
      // Most come as the doors open.
      const at = index === 0 ? 0 : this.random() ** 1.5 * this.options.arriveMs;
      this.later(at, 'arrive', () => this.#arrive(phone, index));
    }
  }

  #setEvent(event: PublicEvent): void {
    this.#event = event;
    this.#setOrderable(event.status === 'open' && !event.customerOrdering.paused, `${event.status}${event.customerOrdering.paused ? ', paused' : ''}`);
  }

  #setOrderable(now: boolean, how: string): void {
    if (now === this.#orderable) return;
    this.#orderable = now;
    if (!this.running) return;
    this.log.finding(this.name, now ? 'orderingBack' : 'orderingStopped', 'warn', { event: how });
  }

  async #menu(phone: Phone): Promise<Menu | null> {
    const menu = await this.insist(phone, 'GET menu', () => phone.client.getMenu({ eventId: this.options.eventId }));
    return menu?.ok === true ? menu.value : null;
  }

  async #arrive(phone: Phone, index: number): Promise<void> {
    if (index < this.options.watchers) phone.followPublic();
    // A third get their identity before they order; the rest with their first order.
    if (index % 3 === 0) {
      const idempotencyKey = randomUUID();
      const customer = await this.insist(phone, 'POST customers', () => phone.client.createCustomer({ eventId: this.options.eventId, idempotencyKey }));
      if (customer?.ok !== true) return;
      phone.token = customer.value.token;
      phone.customerId = customer.value.customerId;
      phone.followOrders();
    }
    this.#arrived.push(phone);
    this.log.action(this.name, 'arrive', { phone: phone.name, known: phone.token !== null, public: index < this.options.watchers });
  }

  // --- Ordering -------------------------------------------------------------------------------------------------

  #nextScenario(): Scenario {
    if (this.#deck.length === 0) {
      this.#deck = [...DECK];
      for (let index = this.#deck.length - 1; index > 0; index -= 1) {
        const other = Math.floor(this.random() * (index + 1));
        const [a, b] = [this.#deck[index], this.#deck[other]];
        if (a !== undefined && b !== undefined) [this.#deck[index], this.#deck[other]] = [b, a];
      }
    }
    return this.#deck.shift() ?? 'normal';
  }

  #openOrders(phone: Phone): LedgerOrder[] {
    return (this.#byPhone.get(phone) ?? []).filter((order) => !CLOSED.has(order.status));
  }

  /** The timeline's next order: some phone that's free orders something. */
  startOrder(): void {
    if (!this.running) return;
    const free = this.#arrived.filter((phone) => !phone.busy && phone.connected && this.#openOrders(phone).length < 3);
    if (!this.#orderable || free.length === 0) {
      this.skipped += 1;
      this.log.action(this.name, 'skipped', { why: this.#orderable ? 'no phone free' : 'ordering stopped' });
      return;
    }
    const phone = pick(this.random, free);
    const scenario = this.#nextScenario();
    phone.busy = true;
    this.spawn(`order (${scenario})`, async () => {
      try {
        await this.#order(phone, scenario);
      } finally {
        phone.busy = false;
      }
    });
  }

  #rules(phone: Phone, big: boolean): CartRules {
    const { staging } = this.options;
    // One still waiting for its payment counts whole: its customer may leave it to pay at the bar.
    const open = this.#openOrders(phone).reduce((sum, order) => sum + (order.status === 'awaitingPayment' ? order.cart.totalCents : order.owesCents), 0);
    return {
      // On staging a count that runs low pushes a notice to the managers' phones, and a card entry's change is a webhook
      // to quina's production: stay far from both.
      mayTakeLimited: (remaining, quantity, card) => !staging || (!card && remaining - quantity >= 12),
      mayTakeStock: (id, units) => !staging || (this.stock.get(id)?.whole ?? 0) - this.#held(id) - units >= 12,
      // An order past 50 € is held, and a member on the floor is told to go and collect it.
      maxCents: big ? 20_000 : Math.max(0, (this.#event?.payFirst?.aboveCents ?? 5000) - 100 - open),
    };
  }

  #cartKind(scenario: Scenario): CartKind {
    if (scenario === 'held') return 'big';
    if (this.random() >= 0.25) return 'mixed';
    // On staging nobody can close an order of cards alone once it's placed (it's ready from the start).
    if (!this.options.staging || scenario === 'unpaid') return 'cardsOnly';
    return scenario === 'normal' && this.cardsLeft < this.options.leaveCards ? 'cardsOnly' : 'mixed';
  }

  #input(phone: Phone, scenario: Scenario, cart: Cart, payNow: boolean): OrderCreateInput {
    const { random } = this;
    const table = pick(random, this.tables);
    const spot = random() < 0.05 ? ({ kind: 'place', place: 'Vora la porta' } as const) : ({ kind: 'table', tableId: table.id } as const);
    // No location where a member would be sent to it on staging: held, or ready from the start.
    const quiet = this.options.staging && (scenario === 'held' || cart.cardsOnly);
    const handover: OrderCreateInput['handover'] = quiet
      ? { kind: 'pickup' }
      : random() < 0.55
        ? { kind: 'delivery', destination: spot }
        : random() < 0.8
          ? { kind: 'pickup', destination: spot }
          : { kind: 'pickup' };
    const note = [500, 1000, 2000, 5000, 10_000, 20_000].find((cents) => cents >= cart.totalCents);
    return {
      lines: [...cart.lines],
      handover,
      paymentChoice: payNow ? 'payNow' : 'atHandover',
      expectedTotalCents: cart.totalCents,
      customerName: `Soak ${phone.name}`,
      ...(payNow
        ? { paymentProvider: 'redsys' as const }
        : random() < 0.6 && note !== undefined
          ? { handoverPayment: { method: 'cash' as const, cashCents: note } }
          : {}),
    };
  }

  /** Whether «Pagar ara» can be started: only on a bank's test terminal. Nothing is ever paid. */
  #canPayNow(): boolean {
    return this.#event?.redsys?.livemode === false;
  }

  async #order(phone: Phone, wanted: Scenario): Promise<void> {
    let scenario = wanted;
    if ((scenario === 'unpaid' || scenario === 'barInstead') && !this.#canPayNow()) scenario = 'normal';
    // On staging a held order must not weigh on another one that says where its customer is (`#rules`).
    if (scenario === 'held' && this.options.staging && this.#openOrders(phone).length > 0) scenario = 'normal';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const menu = await this.#menu(phone);
      if (menu === null) return;
      const choosing = this.human(2, 25);
      if (!(await this.wait(choosing))) return;
      const cart = fillCart(menu, this.#cartKind(scenario), this.#rules(phone, scenario === 'held'), this.random);
      if (cart === null) {
        this.log.action(this.name, 'nothingToOrder', { phone: phone.name, scenario });
        return;
      }
      const input = this.#input(phone, scenario, cart, scenario === 'unpaid' || scenario === 'barInstead');
      const done = await this.#place(phone, scenario, cart, input);
      if (done !== 'menuMoved') return;
    }
  }

  async #place(phone: Phone, scenario: Scenario, cart: Cart, input: OrderCreateInput): Promise<'done' | 'menuMoved'> {
    const { eventId } = this.options;
    const idempotencyKey = randomUUID();
    // The retries are the same caller's: a first order sent without a token is sent again without one.
    const as: { customerToken: CustomerToken } | Record<string, never> = phone.token === null ? {} : { customerToken: phone.token };
    const request = (): Promise<Result<OrderCreated>> => phone.client.createOrder({ eventId, order: input, idempotencyKey, ...as });
    const once = (): Promise<Result<OrderCreated>> => this.call(phone, 'POST orders', request, new Set([...MENU_MOVED, 'idempotencyKeyInUse', 'eventNotOpen', 'orderingPaused']));
    const sentAt = Date.now();
    const answers: Result<OrderCreated>[] = [];
    this.#stockMoving += 1;
    this.sending += 1;
    try {
      if (scenario === 'doubleTap') {
        answers.push(...(await Promise.all([once(), once()])));
        // The one that found the other still on its way asks again, as the app does, and must get the same order.
        if (answers.some((answer) => !answer.ok) && (await this.wait(1200))) answers.push(await once());
      } else if (scenario === 'lostAnswer') {
        // Somewhere between the request leaving and its answer: comandes may or may not have taken the order.
        const first = once();
        if (await this.wait(between(this.random, 0, this.options.staging ? 250 : 8))) {
          phone.loseConnection();
          await first;
          await this.wait(this.human(3, 20));
          phone.comeBack();
        }
        answers.push(await first);
      }
      if (!answers.some((answer) => answer.ok)) {
        const answer = await this.insist(phone, 'POST orders', request, new Set([...MENU_MOVED, 'eventNotOpen', 'orderingPaused']));
        if (answer === null) {
          phone.unanswered += 1;
          this.log.finding(this.name, 'unanswered', 'warn', { phone: phone.name, scenario, key: idempotencyKey });
          return 'done';
        }
        answers.push(answer);
      }
    } finally {
      this.sending -= 1;
      this.#stockMoving -= 1;
      this.#stockMovedAt = Date.now();
    }
    const created = answers.flatMap((answer) => (answer.ok ? [answer.value] : []));
    const [first] = created;
    if (first === undefined) {
      const refused = answers.at(-1);
      const code = refused !== undefined && !refused.ok && refused.error.kind === 'problem' ? refused.error.problem.code : 'unknown';
      this.log.action(this.name, 'orderRefused', { phone: phone.name, scenario, code, cents: cart.totalCents });
      if (code === 'eventNotOpen' || code === 'orderingPaused') this.#setOrderable(false, code);
      return MENU_MOVED.has(code) ? 'menuMoved' : 'done';
    }
    const ids = new Set(created.map((answer) => answer.order.id));
    if (ids.size > 1) this.log.finding(this.name, 'duplicateOrder', 'error', { phone: phone.name, scenario, key: idempotencyKey, orders: [...ids] });
    if (first.customer !== undefined && phone.token === null) {
      phone.token = first.customer.token;
      phone.customerId = first.customer.customerId;
    }
    const order = this.#register(phone, scenario, cart, input, first);
    this.log.action(this.name, 'order', {
      phone: phone.name,
      scenario,
      order: order.id,
      number: order.number,
      status: order.status,
      cents: cart.totalCents,
      handover: input.handover.kind,
      answers: answers.length,
      ms: Date.now() - sentAt,
    });
    phone.followOrders();
    this.#owe(phone, first.order);
    this.#next(order, first.order, request);
    return 'done';
  }

  #wrong(order: Pick<LedgerOrder, 'id' | 'phone'>, what: string, fields: Record<string, string | number | null | undefined>): void {
    this.log.finding(this.name, 'orderWrong', 'error', { order: order.id, phone: order.phone.name, what, ...fields });
  }

  #register(phone: Phone, scenario: Scenario, cart: Cart, input: OrderCreateInput, created: OrderCreated): LedgerOrder {
    const { order: view } = created;
    const payNow = input.paymentChoice === 'payNow';
    const others = this.#openOrders(phone);
    const order: LedgerOrder = {
      id: view.id,
      phone,
      scenario,
      cart,
      at: Date.now(),
      expiresAt: view.expiresAt === undefined ? null : Date.parse(view.expiresAt),
      number: view.number ?? null,
      status: view.status,
      version: view.version,
      pickup: view.handover.kind === 'pickup',
      onHold: view.hold !== undefined,
      owesCents: payNow ? 0 : view.money.balanceCents,
      moving: 0,
      closedAt: null,
      left: false,
    };
    this.placed += 1;
    this.orders.set(order.id, order);
    const mine = this.#byPhone.get(phone);
    if (mine === undefined) this.#byPhone.set(phone, [order]);
    else mine.push(order);

    // Right as it was placed.
    if (this.options.staging && view.apiClientId !== CUSTOMER_WEB_CLIENT_ID) {
      this.options.fatal(`order ${order.id} came out as client ${view.apiClientId ?? '(none)'}, not comandes's customer web app: it could reach quina's production`);
    }
    if (view.money.itemsCents !== cart.totalCents || view.money.dueCents !== cart.totalCents || view.money.balanceCents !== cart.totalCents) {
      this.#wrong(order, 'total', { expected: cart.totalCents, items: view.money.itemsCents, due: view.money.dueCents, balance: view.money.balanceCents });
    }
    if (view.paymentState !== 'unpaid' || view.money.paidCents !== 0) this.#wrong(order, 'paid from the start', { state: view.paymentState, paid: view.money.paidCents });
    if (view.lines.length !== cart.lines.length) this.#wrong(order, 'lines', { expected: cart.lines.length, got: view.lines.length });
    for (const [index, line] of view.lines.entries()) {
      const asked = cart.lines[index];
      const cost = cart.sold[index];
      if (line.kind !== 'menuEntry' || asked === undefined || cost === undefined) continue;
      if (line.menuEntryId !== asked.menuEntryId || line.variantId !== asked.variantId || line.quantity !== asked.quantity || line.totalCents !== cost.cents) {
        this.#wrong(order, 'line', { index, expected: `${String(cost.quantity)} × ${cost.product}, ${String(cost.cents)}`, got: `${String(line.quantity)} × ${line.productName}, ${String(line.totalCents)}` });
      }
    }
    const asked = input.handover.kind === 'delivery' ? input.handover.destination : null;
    if (asked?.kind === 'table') {
      const to = view.handover.kind === 'delivery' && view.handover.destination.kind === 'table' ? view.handover.destination.tableLabel : null;
      const label = this.tables.find((table) => table.id === asked.tableId)?.label;
      if (to !== label) this.#wrong(order, 'table', { expected: label, got: to });
    }
    if (payNow) {
      if (view.status !== 'awaitingPayment' || view.number !== undefined) this.#wrong(order, 'status', { expected: 'awaitingPayment', got: view.status });
      if (created.redirect?.provider !== 'redsys' || created.redirect.amountCents !== cart.totalCents) this.#wrong(order, 'payment page', { amount: created.redirect?.amountCents });
      const waits = order.expiresAt === null ? null : order.expiresAt - Date.parse(view.createdAt);
      if (waits === null || Math.abs(waits - this.options.expireMs) > 5000) this.#wrong(order, 'expiry time', { expectedMs: this.options.expireMs, gotMs: waits });
    } else {
      // Comandes makes cards alone ready at once; the mock leaves them placed until its bar says so.
      const right = view.status === 'placed' || (cart.cardsOnly && view.status === 'ready');
      if (!right) this.#wrong(order, 'status', { expected: 'placed', got: view.status });
      if (view.number === undefined) this.#wrong(order, 'no number', {});
      // Its other open orders count too, and may be changing: only a customer with none can be told for sure.
      if (others.length === 0 && view.status === 'placed') {
        const held = !cart.cardsOnly && startsOnHold(this.#event?.payFirst, { totalCents: cart.totalCents, openUnpaidBalances: [] });
        if (held !== order.onHold) this.#wrong(order, 'hold', { expected: String(held), got: String(order.onHold), cents: cart.totalCents });
      }
    }
    this.#checkNumber(order);
    // What the stream already said of it, if it came first.
    const seen = phone.seen.get(order.id);
    if (seen !== undefined && seen.version > order.version) order.version = seen.version;
    return order;
  }

  #checkNumber(order: LedgerOrder): void {
    if (order.number === null || CLOSED.has(order.status)) return;
    for (const other of this.orders.values()) {
      if (other === order || other.number !== order.number || CLOSED.has(other.status) || other.moving > 0) continue;
      this.log.finding(this.name, 'numberTwice', 'error', { number: order.number, orders: [other.id, order.id] });
    }
  }

  /** What happens to it after it's placed. */
  #next(order: LedgerOrder, view: Order, replay: () => Promise<Result<OrderCreated>>): void {
    const { phone, scenario } = order;
    const atBar = (placed: Order): void => {
      if (this.onPlaced !== null) this.onPlaced(order, placed);
      else if (order.status === 'ready') {
        // Cards alone: ready at once, so only a member can close it.
        order.left = true;
        this.cardsLeft += 1;
        this.log.action(this.name, 'leftOpen', { order: order.id, number: order.number });
      } else {
        this.later(this.human(240, 720), 'collected', () => this.cancel(order, 'collected'));
      }
    };
    switch (scenario) {
      case 'unpaid':
        // It expires on its own; the tick watches. Too late in the night to see it: its customer cancels.
        if (Date.now() + this.options.expireMs + 35_000 > this.#startedAt + this.options.durationMs) {
          this.later(this.human(20, 90), 'cancel unpaid', () => this.cancel(order, 'customer'));
        }
        return;
      case 'barInstead':
        this.later(this.human(15, 60), 'pay at the bar', async () => {
          const placed = await this.#payAtBar(order);
          if (placed === null) return;
          if (this.onPlaced !== null) this.onPlaced(order, placed);
          // Left past the time it would have expired: it must still be there.
          else this.later(Math.max(0, (order.expiresAt ?? 0) - Date.now()) + 45_000, 'collected', () => this.cancel(order, 'collected'));
        });
        return;
      case 'cancel':
        atBar(view);
        this.later(this.human(5, 40), 'cancel', () => this.cancel(order, 'customer'));
        return;
      case 'lateReplay':
        atBar(view);
        this.later(this.human(30, 150), 'replay', async () => {
          const again = await this.insist(phone, 'POST orders', replay);
          if (again === null) return;
          const same = again.ok && again.value.order.id === order.id;
          this.log.action(this.name, 'replay', { order: order.id, same });
          if (again.ok && !same) this.log.finding(this.name, 'duplicateOrder', 'error', { phone: phone.name, scenario, orders: [order.id, again.value.order.id] });
        });
        return;
      case 'dropAfter':
        atBar(view);
        this.spawn('drop', () => this.#dropAfter(order));
        return;
      default:
        atBar(view);
    }
  }

  async #dropAfter(order: LedgerOrder): Promise<void> {
    const { phone } = order;
    const downMs = this.human(10, 120);
    const all = this.random() < 0.4;
    if (all) phone.loseConnection();
    else phone.loseStreams();
    this.log.action(this.name, 'drop', { phone: phone.name, kind: all ? 'connection' : 'streams', downMs: Math.round(downMs), order: order.id });
    await this.wait(downMs / 2);
    // Something has to happen meanwhile for the stream to catch up on: on staging there's no bar, so it's cancelled.
    if (!all && this.options.staging && !order.left) await this.cancel(order, 'collected');
    await this.wait(downMs / 2);
    phone.comeBack();
  }

  async #payAtBar(order: LedgerOrder): Promise<Order | null> {
    const { token } = order.phone;
    if (token === null || order.status !== 'awaitingPayment') return null;
    order.moving += 1;
    try {
      const { phone } = order;
      const answer = await this.insist(phone, 'POST pay-at-handover', () =>
        phone.client.payOrderAtHandover({ eventId: this.options.eventId, orderId: order.id, customerToken: token, handoverPayment: { method: 'cash' } }),
        new Set(['invalidTransition']),
      );
      if (answer === null) return null;
      if (!answer.ok) {
        // Out of reach for so long that it had expired.
        const late = order.expiresAt !== null && Date.now() > order.expiresAt - 2000;
        if (late) this.log.action(this.name, 'payAtBarTooLate', { order: order.id });
        else this.#wrong(order, 'refused to pay at the bar', { error: JSON.stringify(answer.error).slice(0, 300) });
        return null;
      }
      const view = answer.value;
      this.heard(order, view);
      this.#owe(phone, view);
      if (view.status !== 'placed' && view.status !== 'ready') this.#wrong(order, 'status after paying at the bar', { got: view.status });
      if (view.money.dueCents !== order.cart.totalCents) this.#wrong(order, 'total after paying at the bar', { expected: order.cart.totalCents, got: view.money.dueCents });
      this.#checkNumber(order);
      this.log.action(this.name, 'payAtBar', { order: order.id, number: view.number });
      return view;
    } finally {
      order.moving -= 1;
    }
  }

  /** `customer`: they changed their mind. `collected`: on staging, how an order ends without a bar. */
  async cancel(order: LedgerOrder, why: 'customer' | 'collected' | 'cleanup'): Promise<void> {
    const { phone } = order;
    const { token } = phone;
    const { eventId } = this.options;
    if (token === null || CLOSED.has(order.status) || order.left) return;
    order.moving += 1;
    this.#stockMoving += 1;
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const answer = await this.insist(phone, 'POST cancel', () => phone.client.cancelOrder({ eventId, orderId: order.id, customerToken: token, version: order.version }), TOO_LATE);
        if (answer === null) return;
        if (answer.ok) {
          const view = answer.value;
          this.heard(order, view);
          this.#owe(phone, view);
          if (view.status !== 'cancelled') this.#wrong(order, 'status after cancelling', { got: view.status });
          if (view.money.dueCents !== 0 || view.money.paidCents !== 0) this.#wrong(order, 'money after cancelling', { due: view.money.dueCents, paid: view.money.paidCents });
          this.log.action(this.name, 'cancel', { order: order.id, why });
          return;
        }
        // The bar was faster, or the first answer was lost: what is it now?
        const now = await this.insist(phone, 'GET order', () => phone.client.getOrder({ eventId, orderId: order.id, auth: token }));
        if (now?.ok !== true) return;
        const moved = now.value.version !== order.version;
        this.heard(order, now.value);
        if (now.value.status !== 'placed' && now.value.status !== 'awaitingPayment') {
          this.log.action(this.name, 'cancelTooLate', { order: order.id, status: now.value.status, why });
          return;
        }
        const code = answer.error.kind === 'problem' ? answer.error.problem.code : answer.error.kind;
        if (!moved) {
          // Part of it handed over already: only the bar can cancel the rest.
          const part = now.value.lines.some((line) => line.kind !== 'unknown' && line.handedOver !== undefined);
          if (!part) this.#wrong(order, 'cancel refused', { code, status: now.value.status, version: now.value.version });
          return;
        }
      }
    } finally {
      this.#stockMoving -= 1;
      this.#stockMovedAt = Date.now();
      order.moving -= 1;
    }
  }

  // --- What comandes says ---------------------------------------------------------------------------------------

  /** An order as comandes has it now, from an answer or a stream, into the ledger. */
  heard(order: LedgerOrder, view: Order): void {
    if (view.version < order.version) return;
    order.version = view.version;
    order.number = view.number ?? order.number;
    order.pickup = view.handover.kind === 'pickup';
    order.onHold = view.hold !== undefined;
    order.owesCents = view.paymentChoice === 'atHandover' ? view.money.balanceCents : 0;
    if (order.status === view.status) return;
    if (CLOSED.has(order.status)) this.#wrong(order, 'came back from closed', { from: order.status, to: view.status });
    order.status = view.status;
    if (!CLOSED.has(view.status)) return;
    order.closedAt = Date.now();
    this.#stockMovedAt = Date.now();
  }

  /** Its phone's stream owes it this version from now on. */
  owe(order: LedgerOrder, view: Order): void {
    this.#owe(order.phone, view);
  }

  #owe(phone: Phone, view: Order): void {
    const seen = phone.seen.get(view.id);
    if (seen !== undefined && seen.version >= view.version) this.log.latency(`${this.name} stream`, 0);
    else phone.owe(view);
  }

  #onOrder(phone: Phone, event: Exclude<CustomerStreamEvent, { type: 'unknown' }>, afterResume: boolean, before: number | null): void {
    const now = Date.now();
    if (event.type === 'snapshot') {
      if (afterResume) this.log.finding(this.name, 'snapshotAfterResume', 'warn', { phone: phone.name, seq: event.seq });
      const ids = new Set(event.orders.map((order) => order.id));
      for (const order of this.#byPhone.get(phone) ?? []) {
        if (!ids.has(order.id)) this.log.finding(this.name, 'lostOrder', 'error', { order: order.id, phone: phone.name, where: 'snapshot' });
      }
      for (const view of event.orders) {
        const order = this.orders.get(view.id);
        if (order !== undefined) this.heard(order, view);
      }
    } else {
      const order = this.orders.get(event.order.id);
      if (before !== null && event.order.version < before) {
        this.log.finding(this.name, 'streamWentBack', 'error', { order: event.order.id, phone: phone.name, from: before, to: event.order.version, type: event.type });
      }
      if (order !== undefined) {
        const wasWaiting = order.status === 'awaitingPayment';
        this.heard(order, event.order);
        if (event.type === 'order.expired' && order.expiresAt !== null && wasWaiting) this.#expired(order, Date.parse(event.at));
      }
      this.log.action(this.name, 'heard', { phone: phone.name, order: event.order.id, type: event.type, version: event.order.version });
    }
    for (const owed of [...phone.owed]) {
      const seen = phone.seen.get(owed.orderId);
      if (seen === undefined || seen.version < owed.version) continue;
      phone.owed.delete(owed);
      const caughtUp = phone.liveSince !== null && phone.liveSince > owed.since;
      const ms = Math.max(0, now - Math.max(owed.since, phone.liveSince ?? 0));
      this.log.latency(`${this.name} ${caughtUp ? 'stream after a drop' : 'stream'}`, ms);
      if (owed.overdueOn === null) continue;
      const waitedMs = now - owed.since;
      const fields = { phone: phone.name, order: owed.orderId, status: owed.status, version: owed.version, waitedMs };
      // On the connection it was awaited on, comandes was late. On a new one, the old one had died without a word, which
      // quina's client notices after 45 s of silence.
      if (phone.liveSince === owed.overdueOn) this.log.finding(this.name, 'streamLate', 'error', fields);
      else this.log.finding(this.name, 'streamWasDead', 'warn', fields);
    }
  }

  #expired(order: LedgerOrder, at: number): void {
    const lateMs = at - (order.expiresAt ?? at);
    this.log.latency(`${this.name} expiry after its time`, Math.max(0, lateMs));
    this.log.action(this.name, 'expired', { order: order.id, lateMs });
    if (lateMs < -1000 || lateMs > 15_000) this.log.finding(this.name, 'expiredOffTime', 'error', { order: order.id, lateMs });
  }

  #onPublic(event: Exclude<PublicStreamEvent, { type: 'unknown' }>): void {
    if (event.type === 'snapshot') {
      if (!this.#boardKnown) {
        this.#boardKnown = true;
        this.#boardAtStart = new Set([...event.readyBoard.ready, ...event.readyBoard.preparing]);
      }
    }
    if (event.type === 'snapshot' || event.type === 'event.updated') {
      this.#setOrderable(event.event.status === 'open' && !event.event.customerOrdering.paused, event.event.status);
    }
    if (event.type === 'event.updated' && !this.#flagged.has('event')) {
      // It may have changed who takes payments: read it again, once for all the phones that heard.
      this.#flagged.add('event');
      this.later(500, 'read the event', async () => {
        this.#flagged.delete('event');
        await this.readEvent();
      });
    }
  }

  async readEvent(): Promise<void> {
    const event = await this.call(this.#inspector, 'GET event', () => this.#inspector.client.getEvent({ eventId: this.options.eventId }));
    if (event.ok) this.#setEvent(event.value);
  }

  // --- Watching -------------------------------------------------------------------------------------------------

  /** Every second. `stoodStillMs`: this process itself didn't run for that long, which nobody else is late for. */
  tick(stoodStillMs: number): void {
    const now = Date.now();
    for (const phone of this.phones) {
      if (phone.downSince !== null && phone.connected && now - Math.max(phone.downSince, phone.backAt) > 60_000) {
        this.#once(`down ${phone.name} ${String(phone.downSince)}`, () => {
          this.log.finding(this.name, 'streamStaysDown', 'warn', { phone: phone.name, downMs: now - (phone.downSince ?? now) });
        });
      }
      for (const owed of phone.owed) {
        owed.since += stoodStillMs;
        if (phone.liveSince === null) continue;
        const waited = now - Math.max(owed.since, phone.liveSince);
        if (waited > this.options.streamMs && owed.overdueOn === null) {
          // No verdict yet (`#onOrder`, or below): the connection may be dead.
          owed.overdueOn = phone.liveSince;
          this.log.action(this.name, 'overdue', { phone: phone.name, order: owed.orderId, status: owed.status, version: owed.version, waitedMs: waited });
        }
        if (waited > 60_000) this.#missed(phone, owed);
      }
    }
    for (const order of this.orders.values()) {
      if (order.status !== 'awaitingPayment' || order.expiresAt === null || order.moving > 0 || now < order.expiresAt + 30_000) continue;
      this.#once(`expiry ${order.id}`, () => {
        this.spawn('late expiry', () => this.#lateExpiry(order));
      });
    }
    if (this.running && this.random() < this.#arrived.length / (2400 * this.options.scale)) this.#loseSomeone();
  }

  /** A minute on a connection that's alive (a dead one is dropped after 45 s), and its stream never said it. */
  #missed(phone: Phone, owed: Owed): void {
    phone.owed.delete(owed);
    this.log.finding(this.name, 'streamMissed', 'error', { phone: phone.name, order: owed.orderId, status: owed.status, version: owed.version, heard: phone.seen.get(owed.orderId)?.status ?? null });
  }

  #once(key: string, act: () => void): void {
    if (this.#flagged.has(key)) return;
    this.#flagged.add(key);
    act();
  }

  /** Half a minute past its time and nothing heard of it: not expired, or the stream didn't say. */
  async #lateExpiry(order: LedgerOrder): Promise<void> {
    const { phone } = order;
    const { token } = phone;
    if (token === null) return;
    const now = await this.insist(phone, 'GET order', () => phone.client.getOrder({ eventId: this.options.eventId, orderId: order.id, auth: token }));
    if (now?.ok !== true) return;
    if (now.value.status === 'awaitingPayment') {
      this.log.finding(this.name, 'notExpired', 'error', { order: order.id, dueMs: Date.now() - (order.expiresAt ?? 0) });
      // And again in a minute.
      if (await this.wait(60_000)) this.#flagged.delete(`expiry ${order.id}`);
      return;
    }
    this.heard(order, now.value);
    if (now.value.status === 'expired') {
      const closed = now.value.closedAt === undefined ? null : Date.parse(now.value.closedAt);
      if (closed !== null) this.#expired(order, closed);
      // A phone without its stream hears it as it comes back; one with it should have by now.
      this.#owe(phone, now.value);
    }
  }

  /** A phone goes out of reach, or its page is closed for a while. */
  #loseSomeone(): void {
    const able = this.#arrived.filter((phone) => phone.connected && !phone.busy && phone.followsOrders);
    if (able.length === 0) return;
    const phone = pick(this.random, able);
    const kind = pick(this.random, ['connection', 'connection', 'streams', 'closed'] as const);
    const downMs = this.human(5, 40) * (this.random() < 0.2 ? 6 : 1);
    this.log.action(this.name, 'drop', { phone: phone.name, kind, downMs: Math.round(downMs) });
    if (kind === 'streams') phone.loseStreams();
    else phone.loseConnection();
    this.spawn('come back', async () => {
      await this.wait(downMs);
      phone.comeBack();
      if (kind === 'closed') phone.followOrders(true);
    });
  }

  /** The venue's Wi-Fi hiccups: many phones at once, and back at once. */
  wave(share: number): void {
    const hit = this.#arrived.filter((phone) => phone.connected && this.random() < share);
    if (hit.length === 0 || !this.running) return;
    const downMs = this.human(8, 25);
    this.log.action(this.name, 'wave', { phones: hit.length, downMs: Math.round(downMs) });
    for (const phone of hit) phone.loseConnection();
    this.spawn('wave ends', async () => {
      await this.wait(downMs);
      for (const phone of hit) phone.comeBack();
    });
  }

  /** The next phone in turn: is comandes's list of its orders ours, one by one? */
  async reconcileNext(): Promise<void> {
    const phones = [...this.#byPhone.keys()];
    for (let step = 0; step < phones.length; step += 1) {
      this.#rotation = (this.#rotation + 1) % phones.length;
      const phone = phones[this.#rotation];
      if (phone === undefined || phone.busy || !phone.connected) continue;
      phone.busy = true;
      try {
        await this.reconcile(phone);
      } finally {
        phone.busy = false;
      }
      return;
    }
  }

  async reconcile(phone: Phone): Promise<void> {
    const { token } = phone;
    if (token === null) return;
    const listed: Order[] = [];
    let cursor: string | undefined;
    do {
      const from = cursor;
      const page = await this.insist(phone, 'GET orders', () => phone.client.listOrders({ eventId: this.options.eventId, auth: token, limit: 200, ...(from === undefined ? {} : { cursor: from }) }));
      if (page?.ok !== true) return;
      listed.push(...page.value.items);
      cursor = page.value.nextCursor;
    } while (cursor !== undefined);
    const mine = this.#byPhone.get(phone) ?? [];
    const ids = new Set(listed.map((order) => order.id));
    for (const order of mine) if (!ids.has(order.id)) this.log.finding(this.name, 'lostOrder', 'error', { order: order.id, phone: phone.name, where: 'list' });
    for (const view of listed) {
      const order = this.orders.get(view.id);
      if (order === undefined) {
        const stray = !CLOSED.has(view.status);
        if (stray) {
          await this.call(phone, 'POST cancel', () => phone.client.cancelOrder({ eventId: this.options.eventId, orderId: view.id, customerToken: token, version: view.version }), TOO_LATE);
        }
        if (phone.unanswered > 0) {
          // Sent as the soak stopped, and taken: not a duplicate.
          phone.unanswered -= 1;
          this.log.action(this.name, 'foundUnanswered', { phone: phone.name, order: view.id });
          continue;
        }
        this.log.finding(this.name, 'duplicateOrder', 'error', { order: view.id, phone: phone.name, cents: view.money.itemsCents, created: view.createdAt, where: 'list' });
        continue;
      }
      if (view.money.itemsCents !== order.cart.totalCents) this.#wrong(order, 'total in the list', { expected: order.cart.totalCents, got: view.money.itemsCents });
      // Something its stream hasn't said, that nobody told us of: it owes it from now on.
      const known = phone.seen.get(view.id);
      const behind = known === undefined || (known.status !== view.status && known.version < view.version);
      if (behind && phone.followsOrders && ![...phone.owed].some((owed) => owed.orderId === view.id)) phone.owe(view);
    }
    this.log.action(this.name, 'reconcile', { phone: phone.name, orders: listed.length });
  }

  // --- The ready board and the stock ----------------------------------------------------------------------------

  /** Each problem, keyed by what and by the connection it was seen on. */
  #boardProblems(): Map<string, Record<string, string | number>> {
    const problems = new Map<string, Record<string, string | number>>();
    const settled = Date.now() - this.options.streamMs * 2;
    const ours = new Map<number, LedgerOrder>();
    for (const order of this.orders.values()) if (order.number !== null && !CLOSED.has(order.status) && order.pickup) ours.set(order.number, order);
    for (const phone of [this.#inspector, ...this.phones]) {
      const { board, publicLiveSince } = phone;
      if (board === null || publicLiveSince === null || publicLiveSince > settled) continue;
      const shown = new Set([...board.ready, ...board.preparing]);
      for (const [number, order] of ours) {
        if (shown.has(number) || order.onHold || order.moving > 0 || order.at > settled) continue;
        problems.set(`${phone.name} lacks ${order.id} ${String(publicLiveSince)}`, { phone: phone.name, what: 'missing', number, order: order.id });
      }
      if (phone !== this.#inspector || this.sending > 0) continue;
      for (const number of shown) {
        if (!ours.has(number) && !this.#boardAtStart.has(number)) problems.set(`ghost ${String(number)} ${String(publicLiveSince)}`, { phone: phone.name, what: 'nobody’s number', number });
      }
    }
    return problems;
  }

  /**
   * Every open pickup's number is on every phone's ready board, and no other. Looked at again when a dead connection
   * would have been dropped: what's still wrong on the same one is wrong.
   */
  async checkBoard(): Promise<void> {
    const first = this.#boardProblems();
    if (first.size === 0 || !(await this.wait(50_000))) return;
    for (const [key, problem] of this.#boardProblems()) {
      if (!first.has(key)) continue;
      const others = problem['what'] !== 'missing' && this.options.staging;
      this.#once(`board ${key}`, () => {
        this.log.finding(this.name, 'boardWrong', others ? 'warn' : 'error', problem);
      });
    }
  }

  /** Units of a stock item our orders hold: all but the cancelled and the expired. */
  #held(stockItemId: string): number {
    let units = 0;
    for (const order of this.orders.values()) {
      if (order.status !== 'cancelled' && order.status !== 'expired') units += order.cart.units.get(stockItemId) ?? 0;
    }
    return units;
  }

  /**
   * How many are left, from an order that must be refused: 99 of them. «soldOut» says how many there are. On staging it
   * also asks a wrong total, which comandes looks at after the stock, so it's refused even with 99 left. The mock looks
   * at the total first, so it gets the right one: its bar never counts that many. Nothing is ever placed.
   */
  async #left(item: StockItem): Promise<number | null> {
    const { token } = this.#inspector;
    if (token === null) return null;
    const answer = await this.call(
      this.#inspector,
      'POST orders (stock probe)',
      () =>
        this.#inspector.client.createOrder({
          eventId: this.options.eventId,
          customerToken: token,
          idempotencyKey: randomUUID(),
          order: {
            lines: [{ kind: 'menuEntry', menuEntryId: item.menuEntryId, variantId: item.variantId, optionIds: [], quantity: 99 }],
            handover: { kind: 'pickup' },
            paymentChoice: 'atHandover',
            expectedTotalCents: this.options.staging ? 1 : item.priceCents * 99,
          },
        }),
      new Set(['soldOut', 'priceChanged', 'unavailable', 'eventNotOpen', 'orderingPaused']),
    );
    if (answer.ok) {
      this.options.fatal(`a stock probe was taken as an order: ${answer.value.order.id}`);
      return null;
    }
    const { error } = answer;
    return error.kind === 'problem' && error.problem.code === 'soldOut' ? error.problem.remaining : null;
  }

  /** What's left plus what our open orders hold stays the same, and nothing goes below zero. */
  async probeStock(): Promise<void> {
    for (const [id, item] of this.stock) {
      const quietSince = this.#stockMovedAt;
      const heldBefore = this.#held(id);
      const quiet = (): boolean => this.#stockMoving === 0 && this.#stockMovedAt === quietSince && this.#held(id) === heldBefore;
      if (!quiet() || Date.now() - quietSince < 1500) continue;
      const left = await this.#left(item);
      if (left === null) continue;
      item.left = left;
      if (left < 0) this.log.finding(this.name, 'stockNegative', 'error', { item: item.name, left });
      if (!quiet()) continue;
      const whole = left + heldBefore;
      this.log.action(this.name, 'stock', { item: item.name, left, held: heldBefore });
      if (item.whole !== null && whole !== item.whole) {
        // On staging someone else may have ordered some, or a manager counted them.
        this.log.finding(this.name, 'stockMoved', this.options.staging ? 'warn' : 'error', { item: item.name, left, held: heldBefore, expectedLeft: item.whole - heldBefore });
      }
      item.whole = whole;
    }
  }

  /** The bar counted an item again: what we knew of it no longer holds. */
  forgetStock(stockItemId: string): void {
    const item = this.stock.get(stockItemId);
    if (item !== undefined) item.whole = null;
  }

  // --- The end --------------------------------------------------------------------------------------------------

  openCount(): number {
    let open = 0;
    for (const order of this.orders.values()) if (!CLOSED.has(order.status)) open += 1;
    return open;
  }

  streams(): { readonly live: number; readonly wanted: number } {
    const wanted = this.phones.filter((phone) => phone.followsOrders);
    return { live: wanted.filter((phone) => phone.liveSince !== null).length, wanted: wanted.length };
  }

  /** Ends the night: no new orders, whatever is under way ends, every open order is closed, and all of it is checked. */
  async finish(budgetMs: number, closeOrders: () => Promise<void>): Promise<void> {
    this.#phase = 'stopping';
    for (const entry of this.#waits) {
      clearTimeout(entry.timer);
      entry.resolve(false);
    }
    this.#waits.clear();
    const deadline = Date.now() + budgetMs;
    await Promise.race([Promise.allSettled([...this.#tasks]), new Promise((resolve) => setTimeout(resolve, Math.min(20_000, budgetMs / 3)).unref())]);
    this.#finishBy = deadline;
    this.#phase = 'finishing';
    for (const phone of this.phones) phone.comeBack();
    await closeOrders();
    await this.wait(this.options.streamMs);
    const phones = [...this.#byPhone.keys()];
    await this.each(phones, (phone) => this.reconcile(phone));
    await this.wait(this.options.streamMs + 1600);
    for (const phone of phones) for (const owed of phone.owed) if (phone.liveSince !== null) this.#missed(phone, owed);
    await this.checkBoard();
    await this.probeStock();
  }

  /** A few at a time. */
  async each<T>(items: readonly T[], run: (item: T) => Promise<void>): Promise<void> {
    const queue = [...items];
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
      }),
    );
  }

  async cancelAll(): Promise<void> {
    await this.each([...this.orders.values()].filter((order) => !CLOSED.has(order.status) && !order.left), (order) => this.cancel(order, 'cleanup'));
  }

  close(): void {
    for (const phone of [this.#inspector, ...this.phones]) phone.close();
  }

  /** What the night came to, by our own ledger: what comandes's report of it must say. */
  report(): Record<string, unknown> {
    const statuses: Record<string, number> = {};
    const scenarios: Record<string, number> = {};
    const sold: Record<string, { units: number; cents: number }> = {};
    let cents = 0;
    for (const order of this.orders.values()) {
      statuses[order.status] = (statuses[order.status] ?? 0) + 1;
      scenarios[order.scenario] = (scenarios[order.scenario] ?? 0) + 1;
      if (order.status === 'cancelled' || order.status === 'expired' || order.status === 'awaitingPayment') continue;
      cents += order.cart.totalCents;
      for (const line of order.cart.sold) {
        const row = (sold[line.product] ??= { units: 0, cents: 0 });
        row.units += line.quantity;
        row.cents += line.cents;
      }
    }
    return { orders: this.orders.size, skipped: this.skipped, statuses, scenarios, soldCents: cents, sold };
  }

  /** Orders nobody closed. */
  stillOpen(): { readonly id: string; readonly number: number | null; readonly status: string }[] {
    return [...this.orders.values()].filter((order) => !CLOSED.has(order.status)).map(({ id, number, status }) => ({ id, number, status }));
  }
}
