// A local comandes for development, UI tests and the e2e (D401): the /v1 operations quina uses, as the contract
// has them (packages/comandes's schemas validate what comes in), its two streams, its webhooks to quina's cloud, an
// optional Stripe test mode, Redsys with a fake bank page (`/bank/pay/…`) and Bizum from the app's own page, the
// illustrations and icons from comandes's design folder, and a control API (`/_mock/…`) that does what members and
// managers do. node:http only.
import fs from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import * as z from 'zod/mini';
import {
  BizumRequestInputSchema,
  CATEGORY_TONES,
  HandoverPaymentInputSchema,
  isCustomerToken,
  LIMITS,
  MenuEntryPatchSchema,
  OrderCreateInputSchema,
  ORDER_STATUSES,
  PAYMENT_STATES,
  PAY_FIRST_MODES,
  ASK_CASH_AMOUNT,
  PayAtHandoverInputSchema,
  PaymentRedirectInputSchema,
  CardFormPaymentInputSchema,
  SavedCardPaymentInputSchema,
  SavedCardSchema,
  TABLE_ID_PATTERN,
} from '../../packages/comandes/index.ts';
import { customerProof } from '../../packages/comandes/customer-proof.ts';
import { bankPageHtml, bankTiming, returnedHtml, SAVED_CARD_OUTCOMES, type BankTiming, type ProviderSetting, type SavedCardOutcome } from './bank.ts';
import { cardFrameHtml } from './card-frame.ts';
import { CONTROL_ACTIONS, createMockEvent, problem, type EventChange, type MockEvent, type Payments, type Problem } from './event.ts';
import { MOCK_CLIENT_KEY, MOCK_PAYMENT_METHOD_CONFIGURATION, MOCK_PROOF_KEY, MOCK_SECRET_KEY, SECRET_KEY_PRODUCTS, SEED, seedLegal, type MockStripePublic } from './seed.ts';
import {
  checkTestMode,
  defaultPaymentMethodConfiguration,
  fakePayments,
  intentOfEvent,
  readStripeEvent,
  STRIPE_EVENTS,
  stripeApi,
  StripeEventSchema,
  stripePayments,
  verifyStripeSignature,
  type StripeListener,
  type StripeMode,
} from './stripe.ts';
import { createStreamHub } from './streams.ts';
import { createWebhookSender, type Delivery, type Sign } from './webhooks.ts';

export interface MockOptions {
  /** 0 picks a free port. */
  readonly port: number;
  /** comandes's `design` folder (its `illustrations/` and `icons/`), or null to serve none. */
  readonly designDir: string | null;
  /** `fake`: the control API pays. A Stripe CLI: real test-mode PaymentIntents, and `stripe listen` for the events. */
  readonly payments: 'fake' | StripeMode;
  readonly webhook?: { readonly url: string; readonly secret: string; readonly sign: Sign };
  /** An order paid now expires after this long without its payment (comandes: 15 minutes). */
  readonly expireAfterMs?: number;
  readonly now?: () => number;
  /** For the webhooks. */
  readonly fetch?: typeof fetch;
  readonly logLimit?: number;
  readonly pingMs?: number;
  readonly webhookRetryDelaysMs?: readonly number[];
  /** Who takes «Pagar ara» at the start and after a reset (bank.ts). Default: Stripe. */
  readonly provider?: ProviderSetting;
  /** Where a customer paying cash is asked which notes and coins (`PublicEvent.askCashAmount`). Default: `always`. */
  readonly askCashAmount?: 'always' | 'afterOrdering' | 'never';
  /** Orders to pay at the handover held until they're paid (`PublicEvent.payFirst`). Default: comandes's, above 50 €. */
  readonly payFirst?: NonNullable<EventChange['payFirst']>;
  /** The fake bank's and Bizum's timings (bank.ts); comandes's by default. */
  readonly bank?: Partial<BankTiming>;
  /** What a payment with the card kept answers at the start and after a reset (bank.ts). Default: `paid`. */
  readonly savedCardOutcome?: SavedCardOutcome;
}

export interface MockServer {
  /** `http://localhost:<port>`; the API is under `/v1`. */
  readonly origin: string;
  readonly port: number;
  webhookDeliveries(): readonly Delivery[];
  webhooksIdle(): Promise<void>;
  close(): Promise<void>;
}

const ALLOWED_ORIGIN = /^(?:http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?|https:\/\/quina\.barrakudesbegur\.org)$/u;
const IDEMPOTENCY_KEY = /^(?:"[\w.~:-]{16,128}"|[\w.~:-]{16,128})$/u;
const IF_MATCH = /^(?:"([1-9]\d{0,9})"|([1-9]\d{0,9}))$/u;
const MAX_BODY_BYTES = 256 * 1024;

interface MockCustomer {
  readonly id: string;
  readonly token: string;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

const answer = (status: number, body: unknown): Answer => ({ status, body });
const fromProblem = (refusal: Problem): Answer => ({ status: refusal.status, body: refusal.body });

function issuesOf(error: z.core.$ZodError, prefix: readonly (string | number)[] = []): { path: (string | number)[]; message: string }[] {
  return error.issues.map((issue) => ({
    path: [...prefix, ...issue.path.map((part) => (typeof part === 'symbol' ? String(part) : part))],
    message: issue.message,
  }));
}

function invalid(issues: { path: (string | number)[]; message: string }[]): Answer {
  return fromProblem(problem('validation', { issues }));
}

function readBody(request: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    request.on('end', () => {
      resolve(size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8'));
    });
    request.on('error', reject);
  });
}

function parseJson(text: string): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  if (text.trim() === '') return { ok: true, value: undefined };
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function header(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function bearer(request: IncomingMessage): string | undefined {
  const value = header(request, 'authorization');
  return value?.startsWith('Bearer ') === true ? value.slice('Bearer '.length) : undefined;
}

const MemberIdSchema = z.string().check(z.regex(/^mem_[0-9a-z]{1,40}$/u));
/**
 * A control step's body: a rejection's reason; the lines a part is about (`ready`, `unready`, `taken`, `handed-over`);
 * who takes or hands over (`taken`, `handed-over`: another member than the mock's, `mem_…`).
 */
const ControlBodySchema = z.object({
  reason: z.exactOptional(z.string().check(z.minLength(1), z.maxLength(200))),
  lineIds: z.exactOptional(z.array(z.string().check(z.minLength(1))).check(z.minLength(1), z.maxLength(50))),
  memberId: z.exactOptional(MemberIdSchema),
});
const EventControlSchema = z.object({
  open: z.exactOptional(z.boolean()),
  paused: z.exactOptional(z.boolean()),
  message: z.exactOptional(z.string().check(z.minLength(1), z.maxLength(120))),
  /** Orders to pay at the handover held until they're paid; null: the event says nothing, as an older comandes. */
  payFirst: z.exactOptional(z.nullable(z.object({ mode: z.enum(PAY_FIRST_MODES), aboveCents: z._default(z.int().check(z.gte(1)), 5000) }))),
  /** The ceiling on what a customer may leave to pay. */
  unpaidOrderLimits: z.exactOptional(z.object({ maxOpenOrders: z.int().check(z.gte(0)), maxTotalCents: z.int().check(z.gte(0)) })),
  askCashAmount: z.exactOptional(z.enum(ASK_CASH_AMOUNT)),
});
/** A manager's change of an entry: the integration's PATCH, and `allowNotes` (members only in comandes). */
const ManagerPatchSchema = z.extend(MenuEntryPatchSchema, { allowNotes: z.exactOptional(z.boolean()) });
/** A stock item counted by a manager (comandes's MAX_STOCK_COUNT is 100 000). */
const StockControlSchema = z.object({ remaining: z.int().check(z.gte(0), z.lte(100_000)) });
const TableIdSchema = z.string().check(z.regex(TABLE_ID_PATTERN));
/**
 * A manager switching the event's provider: `stripe`, `redsys` (with `bizumRequest`: Bizum from the app's own page too),
 * or `none` (no online payment).
 */
const ProviderControlSchema = z.union([
  z.object({ provider: z.literal('stripe') }),
  z.object({
    provider: z.literal('redsys'),
    bizumRequest: z.exactOptional(z.boolean()),
    savedCards: z.exactOptional(z.boolean()),
    cardForm: z.exactOptional(z.union([z.boolean(), z.literal('notListed')])),
  }),
  z.object({ provider: z.literal('none') }),
]);
/** The switch for what a payment with the card kept answers. */
const SavedCardOutcomeControlSchema = z.object({ outcome: z.enum(SAVED_CARD_OUTCOMES) });
/** A card kept for a customer straight away (null drops it). */
const KeepCardControlSchema = z.object({ card: z.nullable(SavedCardSchema) });
/** A button on the fake bank page (a form post). */
const BANK_ACTIONS = ['ok', 'ko', 'later'] as const;
/**
 * A member bringing a pickup instead (comandes's `POST …/orders/{id}/bring`, ADR 0014): to a table or a place (not
 * both: event.ts says so; neither, the pickup's own), taking what's ready with `take`, as the mock's member or another.
 */
const BringControlSchema = z.object({
  tableId: z.exactOptional(TableIdSchema),
  place: z.exactOptional(z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.place))),
  take: z.exactOptional(z.boolean()),
  memberId: z.exactOptional(MemberIdSchema),
});
/**
 * A manager's change of a category in the catalog: its name, order, tone, or icon (a name in comandes's design folder,
 * as the mock serves it); null takes the tone or the icon off.
 */
const CategoryControlSchema = z.object({
  name: z.exactOptional(z.string().check(z.trim(), z.minLength(1))),
  sortOrder: z.exactOptional(z.int()),
  tone: z.exactOptional(z.nullable(z.enum(CATEGORY_TONES))),
  icon: z.exactOptional(z.nullable(z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/u)))),
});
/** A manager's change of the venue map: tables removed, tables renamed (a label as comandes takes it: 1–24 characters). */
const VenueMapControlSchema = z.object({
  remove: z.exactOptional(z.array(TableIdSchema)),
  rename: z.exactOptional(z.record(TableIdSchema, z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.tableLabel)))),
});

export async function startMock(options: MockOptions): Promise<MockServer> {
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const stripe = options.payments === 'fake' ? null : stripeApi(options.payments);
  let stripePublic: MockStripePublic;
  let payments: Payments;
  if (options.payments === 'fake' || stripe === null) {
    stripePublic = { publishableKey: 'pk_test_mock', paymentMethodConfiguration: MOCK_PAYMENT_METHOD_CONFIGURATION };
    payments = fakePayments();
  } else {
    await checkTestMode(stripe);
    const configuration = options.payments.paymentMethodConfiguration ?? (await defaultPaymentMethodConfiguration(stripe));
    stripePublic = { publishableKey: options.payments.publishableKey, paymentMethodConfiguration: configuration };
    payments = stripePayments(stripe, configuration);
  }
  let listener: StripeListener | null = null;
  let origin = '';
  let state: MockEvent | null = null;
  const current = (): MockEvent => {
    if (state === null) throw new Error('The mock has no event yet');
    return state;
  };

  const hub = createStreamHub({ sources: current, logLimit: options.logLimit ?? 1000, pingMs: options.pingMs ?? 20_000, now });
  const webhooks =
    options.webhook === undefined
      ? null
      : createWebhookSender({
          ...options.webhook,
          fetch: fetchImpl,
          now,
          retryDelaysMs: options.webhookRetryDelaysMs ?? [1000, 2000, 5000, 10_000, 30_000],
        });
  const idempotency = new Map<string, { readonly fingerprint: string; readonly answer: Answer } | 'inFlight'>();
  const timing = bankTiming(options.bank);

  async function seed(): Promise<void> {
    await state?.close();
    state = createMockEvent({
      origin,
      payments,
      stripe: stripePublic,
      expireAfterMs: options.expireAfterMs ?? 15 * 60 * 1000,
      now,
      provider: options.provider ?? { kind: 'stripe' },
      ...(options.payFirst === undefined ? {} : { payFirst: options.payFirst }),
      ...(options.askCashAmount === undefined ? {} : { askCashAmount: options.askCashAmount }),
      ...(options.savedCardOutcome === undefined ? {} : { savedCardOutcome: options.savedCardOutcome }),
      bank: timing,
      onLog: (entry) => {
        hub.publish(entry);
        webhooks?.publish(entry, SEED.eventId);
      },
    });
    // The log's first entry, so every seq a client sees is 1 or more.
    state.setEvent({});
  }

  /** Runs `run` once per Idempotency-Key (draft-ietf-httpapi-idempotency-key-header): replays, refuses reuse. */
  async function idempotent(request: IncomingMessage, scope: string, body: string, required: boolean, run: () => Promise<Answer>): Promise<Answer> {
    const raw = header(request, 'idempotency-key');
    if (raw === undefined) return required ? fromProblem(problem('idempotencyKeyMissing')) : run();
    if (!IDEMPOTENCY_KEY.test(raw)) return invalid([{ path: ['headers', 'idempotency-key'], message: 'Not an idempotency key' }]);
    const key = `${scope}|${raw.replaceAll('"', '')}`;
    const fingerprint = `${request.method ?? ''} ${request.url ?? ''} ${body}`;
    const stored = idempotency.get(key);
    if (stored === 'inFlight') return fromProblem(problem('idempotencyKeyInUse', { retryAfterSeconds: 1 }));
    if (stored !== undefined) {
      return stored.fingerprint === fingerprint ? stored.answer : fromProblem(problem('idempotencyKeyReused'));
    }
    idempotency.set(key, 'inFlight');
    const result = await run();
    if (result.status >= 500) idempotency.delete(key);
    else idempotency.set(key, { fingerprint, answer: result });
    return result;
  }

  function customerOf(request: IncomingMessage): MockCustomer | Answer {
    if (header(request, 'comandes-client') !== MOCK_CLIENT_KEY) return fromProblem(problem('unauthorized'));
    const token = bearer(request);
    const customer = token === undefined ? undefined : current().customerByToken(token);
    return customer ?? fromProblem(problem('unauthorized'));
  }

  /** Who a customer is, as comandes tells quina's client: with the proof signed by quina's `cpr_` key. */
  async function identity(customer: MockCustomer): Promise<{ readonly customerId: string; readonly customerProof: string }> {
    return { customerId: customer.id, customerProof: await customerProof(MOCK_PROOF_KEY, SEED.eventId, customer.id) };
  }
  /** An IssuedCustomer: the identity and the token. */
  async function issued(customer: MockCustomer): Promise<{ readonly customerId: string; readonly customerProof: string; readonly token: string }> {
    return { ...(await identity(customer)), token: customer.token };
  }

  const isAnswer = (value: object): value is Answer => 'status' in value && 'body' in value;
  const clientOrSecret = (request: IncomingMessage): boolean =>
    header(request, 'comandes-client') === MOCK_CLIENT_KEY || bearer(request) === MOCK_SECRET_KEY;

  async function api(request: IncomingMessage, response: ServerResponse, parts: readonly string[], url: URL): Promise<Answer | null> {
    const method = request.method ?? 'GET';
    if (parts[0] === 'health' && parts.length === 1) return answer(200, { status: 'ok', version: 'comandes-mock' });
    if (parts[0] !== 'events' || parts[1] === undefined) return fromProblem(problem('notFound'));
    if (parts[1] !== SEED.eventId) return fromProblem(problem('notFound'));
    const event = current();
    const rest = parts.slice(2);
    const route = `${method} /${rest.join('/')}`;
    const text = method === 'GET' ? '' : await readBody(request);
    if (text === null) return invalid([{ path: [], message: 'The body is too large' }]);
    const json = parseJson(text);
    if (!json.ok) return invalid([{ path: [], message: 'The body is not JSON' }]);

    if (route === 'GET /') return clientOrSecret(request) ? answer(200, event.publicEvent()) : fromProblem(problem('unauthorized'));
    if (route === 'GET /menu') return clientOrSecret(request) ? answer(200, event.menu()) : fromProblem(problem('unauthorized'));
    if (route === 'GET /tables') return clientOrSecret(request) ? answer(200, event.tables()) : fromProblem(problem('unauthorized'));
    if (route === 'GET /legal') return clientOrSecret(request) ? answer(200, seedLegal()) : fromProblem(problem('unauthorized'));

    if (route === 'POST /customers') {
      if (header(request, 'comandes-client') !== MOCK_CLIENT_KEY) return fromProblem(problem('unauthorized'));
      if (event.publicEvent().status !== 'open') return fromProblem(problem('eventNotOpen', { eventStatus: event.publicEvent().status }));
      return idempotent(request, 'customers', text, false, async () => answer(201, await issued(event.createCustomer())));
    }

    if (route === 'GET /customers/me') {
      const customer = customerOf(request);
      return isAnswer(customer) ? customer : answer(200, await identity(customer));
    }

    if (route === 'GET /customers/me/saved-card') {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      const kept = event.savedCard(customer.id);
      return kept.ok ? answer(200, { card: kept.value }) : fromProblem(kept.problem);
    }

    if (route === 'DELETE /customers/me/saved-card') {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      event.forgetSavedCard(customer.id);
      return answer(204, null);
    }

    if (route === 'POST /card-form') {
      if (header(request, 'comandes-client') !== MOCK_CLIENT_KEY) return fromProblem(problem('unauthorized'));
      const made = event.cardForm();
      return made.ok ? answer(200, made.value) : fromProblem(made.problem);
    }

    if (route === 'POST /orders') {
      if (header(request, 'comandes-client') !== MOCK_CLIENT_KEY) return fromProblem(problem('unauthorized'));
      const token = bearer(request);
      const known = token === undefined ? undefined : event.customerByToken(token);
      if (token !== undefined && (known === undefined || !isCustomerToken(token))) return fromProblem(problem('unauthorized'));
      return idempotent(request, `orders|${token ?? 'new'}`, text, true, async () => {
        const body = OrderCreateInputSchema.safeParse(json.value);
        if (!body.success) return invalid(issuesOf(body.error, ['body']));
        const created = await event.createOrder(body.data, known);
        if (!created.ok) return fromProblem(created.problem);
        const { order, customer, payment, redirect } = created.value;
        return answer(201, {
          order,
          ...(customer === undefined ? {} : { customer: await issued(customer) }),
          ...(payment === undefined ? {} : { payment }),
          ...(redirect === undefined ? {} : { redirect }),
        });
      });
    }

    if (route === 'GET /orders') {
      const isSecret = bearer(request) === MOCK_SECRET_KEY;
      const customer = isSecret ? null : customerOf(request);
      if (customer !== null && isAnswer(customer)) return customer;
      const statuses = url.searchParams.getAll('status');
      const states = url.searchParams.getAll('paymentState');
      if (![...statuses].every((status) => ORDER_STATUSES.some((known) => known === status))) {
        return invalid([{ path: ['query', 'status'], message: 'Not an order status' }]);
      }
      if (![...states].every((state) => PAYMENT_STATES.some((known) => known === state))) {
        return invalid([{ path: ['query', 'paymentState'], message: 'Not a payment state' }]);
      }
      const since = url.searchParams.get('updatedSince');
      const all = customer === null ? event.allOrders().toSorted((a, b) => a.updatedAt.localeCompare(b.updatedAt)) : event.ordersOf(customer.id);
      const matching = all.filter(
        (order) =>
          (statuses.length === 0 || statuses.includes(order.status)) &&
          (states.length === 0 || states.includes(order.paymentState)) &&
          (since === null || order.updatedAt > since),
      );
      const limitAsked = Number(url.searchParams.get('limit') ?? 50);
      const limit = Number.isInteger(limitAsked) ? Math.min(200, Math.max(1, limitAsked)) : 50;
      const cursor = Number(url.searchParams.get('cursor') ?? 0);
      const offset = Number.isInteger(cursor) && cursor > 0 ? cursor : 0;
      const items = matching.slice(offset, offset + limit);
      const more = offset + limit < matching.length;
      return answer(200, { items, ...(more ? { nextCursor: String(offset + limit) } : {}) });
    }

    const orderId = rest[0] === 'orders' ? rest[1] : undefined;
    if (orderId !== undefined && method === 'GET' && rest.length === 2) {
      if (bearer(request) === MOCK_SECRET_KEY) {
        const order = event.order(orderId);
        return order === undefined ? fromProblem(problem('notFound')) : answer(200, order);
      }
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      const order = event.order(orderId);
      return order?.customerId === customer.id ? answer(200, order) : fromProblem(problem('notFound'));
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'cancel' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      const ifMatch = header(request, 'if-match');
      if (ifMatch === undefined) return fromProblem(problem('preconditionRequired'));
      const match = IF_MATCH.exec(ifMatch);
      if (match === null) return invalid([{ path: ['headers', 'if-match'], message: 'Not a version' }]);
      const cancelled = await event.cancelByCustomer(orderId, customer.id, Number(match[1] ?? match[2]));
      return cancelled.ok ? answer(200, cancelled.value) : fromProblem(cancelled.problem);
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'pay-at-handover' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      const body = PayAtHandoverInputSchema.safeParse(json.value ?? {});
      if (!body.success) return invalid(issuesOf(body.error, ['body']));
      const switched = event.payAtHandover(orderId, customer.id, body.data.handoverPayment);
      return switched.ok ? answer(200, switched.value) : fromProblem(switched.problem);
    }

    if (orderId !== undefined && method === 'PUT' && rest[2] === 'handover-payment' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      const body = HandoverPaymentInputSchema.safeParse(json.value);
      if (!body.success) return invalid(issuesOf(body.error, ['body']));
      const said = event.setHandoverPayment(orderId, customer.id, body.data.handoverPayment);
      return said.ok ? answer(200, said.value) : fromProblem(said.problem);
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'online-payment' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      return idempotent(request, `pay|${customer.id}|${orderId}`, text, true, async () => {
        const started = await event.onlinePayment(orderId, customer.id);
        return started.ok ? answer(200, started.value) : fromProblem(started.problem);
      });
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'payment-redirect' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      return idempotent(request, `redirect|${customer.id}|${orderId}`, text, true, () => {
        const body = PaymentRedirectInputSchema.safeParse(json.value ?? {});
        if (!body.success) return Promise.resolve(invalid(issuesOf(body.error, ['body'])));
        const made = event.paymentRedirect(orderId, customer.id, body.data.returnUrl, body.data.saveCard === true);
        return Promise.resolve(made.ok ? answer(200, made.value) : fromProblem(made.problem));
      });
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'saved-card-payment' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      return idempotent(request, `saved-card|${customer.id}|${orderId}`, text, true, () => {
        const body = SavedCardPaymentInputSchema.safeParse(json.value);
        if (!body.success) return Promise.resolve(invalid(issuesOf(body.error, ['body'])));
        const paid = event.savedCardPayment(orderId, customer.id, body.data.returnUrl);
        return Promise.resolve(paid.ok ? answer(200, paid.value) : fromProblem(paid.problem));
      });
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'card-form-payment' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      return idempotent(request, `card-form|${customer.id}|${orderId}`, text, true, () => {
        const body = CardFormPaymentInputSchema.safeParse(json.value);
        if (!body.success) return Promise.resolve(invalid(issuesOf(body.error, ['body'])));
        const paid = event.cardFormPayment(orderId, customer.id, body.data);
        return Promise.resolve(paid.ok ? answer(200, paid.value) : fromProblem(paid.problem));
      });
    }

    if (orderId !== undefined && method === 'POST' && rest[2] === 'bizum-request' && rest.length === 3) {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      return idempotent(request, `bizum|${customer.id}|${orderId}`, text, true, () => {
        const body = BizumRequestInputSchema.safeParse(json.value);
        if (!body.success) return Promise.resolve(invalid(issuesOf(body.error, ['body'])));
        const asked = event.requestBizum(orderId, customer.id, body.data.phone, body.data.returnUrl);
        return Promise.resolve(asked.ok ? answer(200, asked.value) : fromProblem(asked.problem));
      });
    }

    if (method === 'PATCH' && rest[0] === 'menu' && rest[1] === 'entries' && rest[2] !== undefined && rest.length === 3) {
      if (bearer(request) !== MOCK_SECRET_KEY) return fromProblem(problem('unauthorized'));
      const entry = event.menu().entries.find((candidate) => candidate.id === rest[2]);
      if (entry === undefined) return fromProblem(problem('notFound'));
      if (!SECRET_KEY_PRODUCTS.includes(entry.productId)) return fromProblem(problem('forbidden', { action: 'menuEntry.update' }));
      const patch = MenuEntryPatchSchema.safeParse(json.value);
      if (!patch.success) return invalid(issuesOf(patch.error, ['body']));
      const updated = event.patchEntry(entry.id, patch.data);
      return updated.ok ? answer(200, updated.value) : fromProblem(updated.problem);
    }

    const lastEventIdText = header(request, 'last-event-id') ?? url.searchParams.get('lastEventId') ?? '';
    const lastEventId = /^\d+$/u.test(lastEventIdText) ? Number(lastEventIdText) : null;
    if (route === 'GET /stream') {
      hub.openPublic(response, lastEventId);
      return null;
    }
    if (route === 'GET /customers/me/stream') {
      const customer = customerOf(request);
      if (isAnswer(customer)) return customer;
      hub.openCustomer(response, customer.id, lastEventId);
      return null;
    }
    return fromProblem(problem('notFound'));
  }

  async function control(request: IncomingMessage, parts: readonly string[]): Promise<Answer> {
    const method = request.method ?? 'GET';
    const event = current();
    const text = method === 'GET' ? '' : await readBody(request);
    const json = parseJson(text ?? '');
    const body = json.ok ? json.value ?? {} : null;
    if (body === null) return invalid([{ path: [], message: 'The body is not JSON' }]);
    if (method === 'GET' && parts.length === 0) {
      return answer(200, {
        apiUrl: `${origin}/v1`,
        eventId: SEED.eventId,
        clientKey: MOCK_CLIENT_KEY,
        secretKey: MOCK_SECRET_KEY,
        proofKey: MOCK_PROOF_KEY,
        payments: payments.mode,
        paymentProvider: event.provider(),
        payFirst: event.publicEvent().payFirst ?? null,
        bank: timing,
        webhooks: options.webhook?.url ?? null,
        seed: SEED,
      });
    }
    if (method === 'GET' && parts[0] === 'orders' && parts.length === 1) return answer(200, { orders: event.allOrders() });
    if (method === 'GET' && parts[0] === 'webhooks' && parts.length === 1) return answer(200, { deliveries: webhooks?.deliveries() ?? [] });
    if (method === 'POST' && parts[0] === 'reset' && parts.length === 1) {
      hub.reset();
      idempotency.clear();
      await seed();
      return answer(200, { reset: true });
    }
    if (method === 'POST' && parts[0] === 'payment-provider' && parts.length === 1) {
      // A manager switching the provider: the public stream sends `event.updated`, the answer is the public event.
      const change = ProviderControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const setting: ProviderSetting =
        change.data.provider === 'redsys'
          ? { kind: 'redsys', bizumRequest: change.data.bizumRequest ?? false, savedCards: change.data.savedCards ?? false, cardForm: change.data.cardForm ?? false }
          : { kind: change.data.provider };
      return answer(200, event.setProvider(setting));
    }
    if (method === 'POST' && parts[0] === 'saved-card-outcome' && parts.length === 1) {
      // What the next payments with the card kept answer (bank.ts SAVED_CARD_OUTCOMES).
      const change = SavedCardOutcomeControlSchema.safeParse(body);
      return change.success ? answer(200, { outcome: event.setSavedCardOutcome(change.data.outcome) }) : invalid(issuesOf(change.error, ['body']));
    }
    if (method === 'POST' && parts[0] === 'customers' && parts[1] !== undefined && parts[2] === 'saved-card' && parts.length === 3) {
      // A card kept for a customer (by id) straight away, or dropped: `{ card: {…} | null }`.
      const change = KeepCardControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const kept = event.keepCard(parts[1], change.data.card);
      return kept.ok ? answer(200, { card: kept.value }) : fromProblem(kept.problem);
    }
    if (method === 'POST' && parts[0] === 'event' && parts.length === 1) {
      const change = EventControlSchema.safeParse(body);
      return change.success ? answer(200, event.setEvent(change.data)) : invalid(issuesOf(change.error, ['body']));
    }
    if (method === 'POST' && parts[0] === 'entries' && parts[1] !== undefined && parts.length === 2) {
      // A manager's change, of any entry: the PATCH's fields (prices, availability, sold-out options) and whether it
      // takes a note, no scope.
      const change = ManagerPatchSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const updated = event.patchEntry(parts[1], change.data);
      return updated.ok ? answer(200, updated.value) : fromProblem(updated.problem);
    }
    if (method === 'POST' && parts[0] === 'venue-map' && parts.length === 1) {
      // A manager's change of the venue map: its version goes up, and the public stream sends `venue_map.updated`.
      const change = VenueMapControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const changed = event.changeVenueMap(change.data);
      return changed.ok ? answer(200, changed.value) : fromProblem(changed.problem);
    }
    if (method === 'POST' && parts[0] === 'categories' && parts[1] !== undefined && parts.length === 2) {
      // A manager's change of a category: the public stream sends `menu.category_updated` while customers see an entry
      // in it (comandes 9aa17bc), no webhook.
      const change = CategoryControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const changed = event.changeCategory(parts[1], change.data);
      return changed.ok ? answer(200, changed.value) : fromProblem(changed.problem);
    }
    if (method === 'POST' && parts[0] === 'stock' && parts[1] !== undefined && parts.length === 2) {
      // A manager's count of a shared stock item (`SEED.stock`): every entry linked to it shows it.
      const change = StockControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const counted = event.setStock(parts[1], change.data.remaining);
      return counted.ok ? answer(200, counted.value) : fromProblem(counted.problem);
    }
    if (method === 'POST' && parts[0] === 'orders' && parts[1] !== undefined && parts[2] === 'bring' && parts.length === 3) {
      // «Portar-la»: the pickup becomes a delivery (ADR 0014), and with `take` the member takes what's ready.
      const change = BringControlSchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const brought = event.bring(parts[1], change.data);
      return brought.ok ? answer(200, brought.value) : fromProblem(brought.problem);
    }
    const action = CONTROL_ACTIONS.find((candidate) => candidate === parts[2]);
    if (method === 'POST' && parts[0] === 'orders' && parts[1] !== undefined && action !== undefined && parts.length === 3) {
      const change = ControlBodySchema.safeParse(body);
      if (!change.success) return invalid(issuesOf(change.error, ['body']));
      const moved = await event.control(parts[1], action, change.data);
      return moved.ok ? answer(200, moved.value) : fromProblem(moved.problem);
    }
    return fromProblem(problem('notFound'));
  }

  async function stripeWebhook(request: IncomingMessage): Promise<Answer> {
    if (stripe === null || listener === null) return fromProblem(problem('notFound'));
    const text = (await readBody(request)) ?? '';
    const signature = header(request, 'stripe-signature') ?? '';
    const valid = verifyStripeSignature({ header: signature, body: text, secret: listener.webhookSecret, nowSec: Math.floor(now() / 1000) });
    if (!valid) return answer(400, { error: 'Bad Stripe-Signature' });
    const json = parseJson(text);
    const stripeEvent = StripeEventSchema.safeParse(json.ok ? json.value : undefined);
    if (!stripeEvent.success) return answer(200, { received: true });
    if (stripeEvent.data.livemode) {
      stripe.refuseLiveMode(`a live-mode ${stripeEvent.data.type} event`);
      return answer(400, { error: 'Live mode is refused' });
    }
    const intentId = intentOfEvent(stripeEvent.data);
    if (intentId === null || !current().hasIntent(intentId)) return answer(200, { received: true });
    const update = await readStripeEvent(stripe, stripeEvent.data);
    if (update !== null) current().stripeUpdate(update);
    return answer(200, { received: true });
  }

  /**
   * The fake bank page (`/bank/pay/<ref>`): GET shows it; a POST of its form (`action` ok, ko or later) answers the
   * try and sends the customer back (303) to the return address, or to the page again once the try isn't open.
   * `/bank/returned` is where a try without a return address lands.
   */
  async function bank(request: IncomingMessage, response: ServerResponse, parts: readonly string[], url: URL): Promise<Answer | null> {
    const html = (status: number, page: string): null => {
      response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page);
      return null;
    };
    if (request.method === 'GET' && parts[0] === 'returned' && parts.length === 1) return html(200, returnedHtml(url.searchParams));
    if (request.method === 'GET' && parts[0] === 'card-frame' && parts.length === 1) {
      // A site the bank doesn't list gets no frame: Redsys's page says so in its own policy.
      const provider = current().provider();
      if (provider.kind === 'redsys' && provider.cardForm === 'notListed') response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
      return html(200, cardFrameHtml());
    }
    const ref = parts[0] === 'pay' && parts.length === 2 ? parts[1] : undefined;
    if (ref === undefined) return fromProblem(problem('notFound'));
    const event = current();
    if (request.method === 'GET') {
      const view = event.bankPage(ref);
      return view === undefined ? html(404, '<!DOCTYPE html><title>No trobat</title><p>Aquest pagament no existeix.</p>') : html(200, bankPageHtml(view));
    }
    if (request.method !== 'POST') return fromProblem(problem('notFound'));
    const form = new URLSearchParams((await readBody(request)) ?? '');
    const action = BANK_ACTIONS.find((candidate) => candidate === form.get('action'));
    if (action === undefined) return invalid([{ path: ['body', 'action'], message: 'ok, ko or later' }]);
    const answered = event.bankAnswer(ref, action);
    if (!answered.ok) return fromProblem(answered.problem);
    response.writeHead(303, { Location: answered.value.location ?? `${origin}/bank/pay/${ref}`, 'Cache-Control': 'no-store' }).end();
    return null;
  }

  function asset(parts: readonly string[], response: ServerResponse, cors: Record<string, string>): void {
    const [folder, file] = parts;
    const ok = (folder === 'illustrations' || folder === 'icons') && file !== undefined && /^[a-z0-9-]+\.svg$/u.test(file) && parts.length === 2;
    const where = ok && options.designDir !== null ? path.join(options.designDir, folder, file) : null;
    if (where === null || !fs.existsSync(where)) {
      response.writeHead(404, { ...cors, 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    response.writeHead(200, { ...cors, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' });
    fs.createReadStream(where).pipe(response);
  }

  const server = createServer((request, response) => {
    const requestOrigin = header(request, 'origin');
    const cors: Record<string, string> =
      requestOrigin !== undefined && ALLOWED_ORIGIN.test(requestOrigin)
        ? { 'Access-Control-Allow-Origin': requestOrigin, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Retry-After' }
        : {};
    if (request.method === 'OPTIONS') {
      response
        .writeHead(204, {
          ...cors,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Comandes-Client, Content-Type, Idempotency-Key, If-Match, Last-Event-ID',
          'Access-Control-Max-Age': '86400',
        })
        .end();
      return;
    }
    const url = new URL(request.url ?? '/', origin);
    const parts = url.pathname.split('/').filter((part) => part !== '').map(decodeURIComponent);
    const send = (result: Answer | null): void => {
      if (result === null) return;
      const isProblem = result.status >= 400;
      const retryAfter =
        typeof result.body === 'object' && result.body !== null && 'retryAfterSeconds' in result.body ? result.body.retryAfterSeconds : undefined;
      response
        .writeHead(result.status, {
          ...cors,
          'Content-Type': isProblem ? 'application/problem+json' : 'application/json',
          'Cache-Control': 'no-store',
          ...(typeof retryAfter === 'number' ? { 'Retry-After': String(retryAfter) } : {}),
        })
        // A 204 (`DELETE …/saved-card`) has no body.
        .end(result.status === 204 ? undefined : JSON.stringify(result.body));
    };
    const handle = async (): Promise<Answer | null> => {
      if (parts[0] === 'v1') {
        for (const [key, value] of Object.entries(cors)) response.setHeader(key, value);
        return api(request, response, parts.slice(1), url);
      }
      if (parts[0] === '_mock') return control(request, parts.slice(1));
      if (parts[0] === 'bank') return bank(request, response, parts.slice(1), url);
      if (parts[0] === 'stripe' && parts[1] === 'webhook' && request.method === 'POST') return stripeWebhook(request);
      if (request.method === 'GET') {
        asset(parts, response, cors);
        return null;
      }
      return fromProblem(problem('notFound'));
    };
    handle().then(send, (error: unknown) => {
      console.error(error);
      send(fromProblem(problem('internal')));
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(options.port, 'localhost', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The mock is not listening on a port');
  const { port } = address;
  origin = `http://localhost:${String(port)}`;
  await seed();
  if (options.payments !== 'fake') {
    try {
      listener = await options.payments.cli.listen({ forwardTo: `${origin}/stripe/webhook`, events: STRIPE_EVENTS });
    } catch (error) {
      await current().close();
      hub.close();
      webhooks?.close();
      server.close();
      throw error;
    }
  }

  return {
    origin,
    port,
    webhookDeliveries: () => webhooks?.deliveries() ?? [],
    webhooksIdle: () => webhooks?.idle() ?? Promise.resolve(),
    close: async () => {
      // The intents still waiting are cancelled while `stripe listen` still hears their events.
      await current().close();
      listener?.stop();
      hub.close();
      webhooks?.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    },
  };
}
