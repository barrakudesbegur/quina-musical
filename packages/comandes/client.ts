/**
 * The comandes client: one method per operation quina uses (the contract's `x-comandes-quina` operations, named by
 * their operationId), each returning a typed Result (result.ts) and parsing every answer with schemas.ts. Works with
 * any WHATWG fetch: browsers, Workers, Node.
 */
import type * as z from 'zod/mini';
import { err, ok, type ComandesError, type Result } from './result.ts';
import {
  BizumRequestSchema,
  CustomerIdentitySchema,
  CustomerStreamEventSchema,
  IssuedCustomerSchema,
  LegalTextsSchema,
  MenuEntrySchema,
  MenuSchema,
  NoContentSchema,
  OnlinePaymentSchema,
  OrderCreatedSchema,
  OrderPageSchema,
  OrderSchema,
  PaymentRedirectSchema,
  ProblemBodySchema,
  PublicEventSchema,
  PublicStreamEventSchema,
  SavedCardStateSchema,
  SavedCardPaymentSchema,
  CardFormPaymentSchema,
  CardFormSchema,
  TablesSchema,
  type BizumRequest,
  type BrowserInfo,
  type ClientKey,
  type CustomerIdentity,
  type CustomerStreamEvent,
  type CustomerToken,
  type IssuedCustomer,
  type LegalTexts,
  type Menu,
  type MenuEntry,
  type MenuEntryPatch,
  type OnlinePayment,
  type Order,
  type OrderCreated,
  type OrderCreateInput,
  type OrderPage,
  type OrderStatus,
  type PaymentRedirect,
  type PaymentState,
  type PublicEvent,
  type PublicStreamEvent,
  type SavedCardState,
  type SavedCardPayment,
  type CardForm,
  type CardFormPayment,
  type SecretKey,
  type SentHandoverPayment,
  type Tables,
} from './schemas.ts';
import type { EventStreamTuning } from './sse.ts';
import { openStream, type ComandesStream, type StreamHandlers } from './stream.ts';

export interface ComandesClientOptions {
  /** With the version, e.g. `https://comandes.barrakudesbegur.org/v1`. */
  readonly baseUrl: string;
  /** This app's publishable key, sent as `Comandes-Client` on every request. */
  readonly clientKey: ClientKey;
  /** Default: the global fetch. */
  readonly fetch?: typeof fetch;
  /** Milliseconds; the streams use it to tell a stable connection from a flapping one. Default: `Date.now`. */
  readonly now?: () => number;
  /** In [0, 1), for the streams' retry jitter. Default: `Math.random`. */
  readonly random?: () => number;
  /** Each call's time limit unless the call sets its own. Default: 15 s. */
  readonly timeoutMs?: number;
  /** The streams' retry and idle timings (sse.ts). */
  readonly stream?: EventStreamTuning;
}

export interface CallOptions {
  /** Ends the call early; it then returns `{ kind: 'aborted' }`. */
  readonly signal?: AbortSignal;
  /** This call's time limit; past it, the call returns `{ kind: 'network', reason: 'timeout' }`. */
  readonly timeoutMs?: number;
  /**
   * fetch's redirect mode. Default: fetch's own (`follow`). `manual` never follows one: a 3xx comes back as the call's
   * answer (`badResponse`), so a credential (quina's secret key) never goes to where comandes would redirect it.
   * Cloudflare Workers refuse `error`, hence only these two.
   */
  readonly redirect?: 'follow' | 'manual';
}

interface EventScoped extends CallOptions {
  /** comandes's event id (`evt_…`). */
  readonly eventId: string;
}

/** A credential that reads orders: a customer's token (their own), or quina's cloud's secret key (any). */
export type OrderReader = CustomerToken | SecretKey;

export interface ListOrdersQuery {
  readonly status?: OrderStatus | readonly OrderStatus[];
  readonly paymentState?: PaymentState | readonly PaymentState[];
  /** Secret key: the orders changed since then, oldest change first, to catch up on missed webhooks. */
  readonly updatedSince?: string;
  /** From the previous page's `nextCursor`. */
  readonly cursor?: string;
  /** 1–200; comandes's default is 50. */
  readonly limit?: number;
}

export interface ComandesClient {
  /** `GET /events/{eventId}`: open or not, ordering paused or not, the unpaid limits, the seller, Stripe's key. */
  getEvent(params: EventScoped): Promise<Result<PublicEvent>>;
  /** `GET /events/{eventId}/menu`: categories and customer-visible entries, in display order. */
  getMenu(params: EventScoped): Promise<Result<Menu>>;
  /** `GET /events/{eventId}/tables`: for a saved table id's label, and Ajustos's picker. */
  listTables(params: EventScoped): Promise<Result<Tables>>;
  /**
   * `GET /events/{eventId}/legal`: who sells, the conditions of sale and the privacy notice, as plain blocks, for the
   * Cistella's info drawer (comandes c84b762).
   */
  getLegalTexts(params: EventScoped): Promise<Result<LegalTexts>>;
  /** `POST /events/{eventId}/customers` (201). Optional: the first order without a token creates the customer. */
  createCustomer(params: EventScoped & { readonly idempotencyKey: string }): Promise<Result<IssuedCustomer>>;
  /**
   * `GET /events/{eventId}/customers/me`: the token's customer id and its proof for quina's cloud. For a phone that
   * has a token but lost the proof (one from before proofs, or after comandes rotated quina's `cpr_` key).
   */
  getMyCustomer(params: EventScoped & { readonly customerToken: CustomerToken }): Promise<Result<CustomerIdentity>>;
  /**
   * `POST /events/{eventId}/orders` (201). Without a token comandes creates the customer, and the result's
   * `customer` carries its token. `idempotencyKey`: one per order the player means to place, kept across retries,
   * so a retry after a timeout can't place it twice.
   */
  createOrder(
    params: EventScoped & {
      readonly order: OrderCreateInput;
      readonly customerToken?: CustomerToken;
      readonly idempotencyKey: string;
    },
  ): Promise<Result<OrderCreated>>;
  /** `GET /events/{eventId}/orders`: a customer's own orders (newest first), or with the secret key the event's. */
  listOrders(params: EventScoped & ListOrdersQuery & { readonly auth: OrderReader }): Promise<Result<OrderPage>>;
  /** `GET /events/{eventId}/orders/{orderId}`. */
  getOrder(params: EventScoped & { readonly orderId: string; readonly auth: OrderReader }): Promise<Result<Order>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/cancel`, with `If-Match` on the order's version: a customer cancels
   * until it's ready; what was paid on the phone is refunded.
   */
  cancelOrder(
    params: EventScoped & { readonly orderId: string; readonly customerToken: CustomerToken; readonly version: number },
  ): Promise<Result<Order>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/pay-at-handover` (ADR 0018): an order awaiting its payment is placed
   * now, to pay when it's handed over, with its number and the stock it held, maybe on hold (`payFirst`); a bank try
   * still open is cancelled, and if its money comes anyway it counts (what goes beyond is refunded). Safe to repeat: an order placed or paid meanwhile
   * comes back as it is. Works while ordering is paused. Refused with `invalidTransition` (expired, cancelled),
   * `eventNotOpen`, `customerBlocked`, `notFound`, `unpaidLimitReached`.
   */
  payOrderAtHandover(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      /** How they mean to pay, if they said so. */
      readonly handoverPayment?: SentHandoverPayment;
    },
  ): Promise<Result<Order>>;
  /**
   * `PUT /events/{eventId}/orders/{orderId}/handover-payment` (ADR 0018): how they mean to pay at the handover (`null`
   * takes it back), while it's open and paid at the handover. Refused with `invalidTransition`, `eventNotOpen`, `notFound`.
   */
  setHandoverPayment(
    params: EventScoped & { readonly orderId: string; readonly customerToken: CustomerToken; readonly handoverPayment: SentHandoverPayment | null },
  ): Promise<Result<Order>>;
  /** `POST /events/{eventId}/orders/{orderId}/online-payment`: a PaymentIntent for what the order still owes. */
  createOnlinePayment(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      readonly idempotencyKey: string;
    },
  ): Promise<Result<OnlinePayment>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/payment-redirect`: another try on the bank's page (PAYCOMET or Redsys) for
   * what the order still owes, after `payment=ko` or a redirect that expired. comandes reuses a pending try for the same
   * amount and `returnUrl`. `paymentProviderChanged` when the event left the bank meanwhile: pay with Stripe.
   */
  createPaymentRedirect(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      readonly idempotencyKey: string;
      /** Where the bank's page sends the customer back (`payment=ok|ko` and `orderId` added to its query). */
      readonly returnUrl?: string;
      /** Redsys keeps the card used on this try (the customer ticked «Recorda-la per a la propera»). Sent only when true. */
      readonly saveCard?: boolean;
    },
  ): Promise<Result<PaymentRedirect>>;
  /**
   * `GET /events/{eventId}/customers/me/saved-card`: the card Redsys keeps for this customer at this event, or `null`
   * (while `PublicEvent.redsys.savedCards`). Read it again once a payment that asked to keep the card turns paid.
   */
  getSavedCard(params: EventScoped & { readonly customerToken: CustomerToken }): Promise<Result<SavedCardState>>;
  /** `DELETE /events/{eventId}/customers/me/saved-card` (204, always): «Oblida-la». */
  forgetSavedCard(params: EventScoped & { readonly customerToken: CustomerToken }): Promise<Result<null>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/saved-card-payment`: pays what the order owes with the card kept, from the
   * customer's own browser (`browser`, for 3-D Secure). `paid`, `confirm` (the bank's page), `pending` (wait for it on
   * the stream; never charge again) or `refused` (`forgotten`: the card was dropped). Refused with `notFound` (no card
   * kept), `featureDisabled`, `paymentProviderChanged`, `invalidTransition`, `amountTooLow`, `eventNotOpen`,
   * `validation` and the idempotency problems. `idempotencyKey`: one per payment the customer means to make.
   */
  paySavedCard(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      readonly idempotencyKey: string;
      readonly browser: BrowserInfo;
      /** Where the bank's page sends the customer back when the answer is `confirm`. */
      readonly returnUrl?: string;
    },
  ): Promise<Result<SavedCardPayment>>;
  /**
   * `POST /events/{eventId}/card-form`: what Redsys's card frame needs on the player's page, for one payment (while
   * `PublicEvent.redsys.cardForm`). Nothing is stored, so ask for another whenever one is used up.
   */
  createCardForm(params: EventScoped): Promise<Result<CardForm>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/card-form-payment`: pays what the order owes with the card typed in that
   * frame. `paid`, `confirm` (the customer's bank's check, or Redsys's page), `pending` (wait for it on the stream; never
   * charge again) or `refused` (another card, in another form). Refused with `validation` (the form was used, or isn't
   * comandes's: ask for another), `conflict` (another card payment is on its way: wait), `featureDisabled` (the bank's
   * page takes the card) and the problems of `paySavedCard`. `idempotencyKey`: one per payment the customer means to make.
   */
  payCardForm(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      readonly idempotencyKey: string;
      readonly form: string;
      readonly operationId: string;
      readonly browser: BrowserInfo;
      readonly returnUrl?: string;
      /** The customer ticked «Recorda-la per a la propera». Sent only when true. */
      readonly saveCard?: boolean;
    },
  ): Promise<Result<CardFormPayment>>;
  /**
   * `POST /events/{eventId}/orders/{orderId}/bizum-request`: Bizum from quina's own page (Redsys's «request to pay»,
   * while `PublicEvent.redsys.bizumRequest`). `sent`, `redirect` (Redsys's page on Bizum) or `notBizum`. Refused with
   * `validation` (not a mobile), `rateLimited` (`retryAfterSeconds`: 3 per order, a resend 20 s after the last while it
   * waits, per number and per customer), `paymentProviderChanged`, `invalidTransition`, `amountTooLow`.
   * `idempotencyKey`: one per request the customer means to send (a resend is a new key).
   */
  requestBizumPayment(
    params: EventScoped & {
      readonly orderId: string;
      readonly customerToken: CustomerToken;
      readonly idempotencyKey: string;
      /** The mobile as typed, or `bizumPhone`'s E.164. */
      readonly phone: string;
      /** Where Redsys's page sends the customer back when the answer is `redirect`. */
      readonly returnUrl?: string;
    },
  ): Promise<Result<BizumRequest>>;
  /** `PATCH /events/{eventId}/menu/entries/{entryId}` (secret key, within its scopes): absolute values. */
  updateMenuEntry(
    params: EventScoped & { readonly entryId: string; readonly patch: MenuEntryPatch; readonly secretKey: SecretKey },
  ): Promise<Result<MenuEntry>>;
  /** `GET /events/{eventId}/stream`: the event's state, menu changes and the ready board. */
  streamEvent(params: {
    readonly eventId: string;
    readonly lastEventId?: string;
    readonly handlers: StreamHandlers<PublicStreamEvent>;
  }): ComandesStream;
  /** `GET /events/{eventId}/customers/me/stream`: this customer's orders, each change with the whole order. */
  streamCustomerOrders(params: {
    readonly eventId: string;
    readonly customerToken: CustomerToken;
    readonly lastEventId?: string;
    readonly handlers: StreamHandlers<CustomerStreamEvent>;
  }): ComandesStream;
}

const DEFAULT_TIMEOUT_MS = 15_000;


interface Call {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly query?: URLSearchParams;
  readonly bearer?: string;
  readonly body?: unknown;
  readonly idempotencyKey?: string;
  readonly ifMatch?: number;
}

function segment(value: string): string {
  return encodeURIComponent(value);
}

function parseJson(text: string): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

/** The first few issues of a failed parse, for logs. */
function describeIssues(error: z.core.$ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.length === 0 ? '(root)' : issue.path.map(String).join('.')}: ${issue.code}`)
    .join('; ');
}

/** `?status=placed&status=ready…`, leaving out what isn't set. */
function ordersQuery(query: ListOrdersQuery): URLSearchParams {
  const search = new URLSearchParams();
  const many = <T extends string>(name: string, value: T | readonly T[] | undefined): void => {
    if (value === undefined) return;
    for (const item of typeof value === 'string' ? [value] : value) search.append(name, item);
  };
  many('status', query.status);
  many('paymentState', query.paymentState);
  if (query.updatedSince !== undefined) search.set('updatedSince', query.updatedSince);
  if (query.cursor !== undefined) search.set('cursor', query.cursor);
  if (query.limit !== undefined) search.set('limit', String(query.limit));
  return search;
}

export function createComandesClient(options: ComandesClientOptions): ComandesClient {
  const baseUrl = options.baseUrl.replace(/\/+$/u, '');
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  function headersFor(bearer: string | undefined): Record<string, string> {
    const headers: Record<string, string> = { 'Comandes-Client': options.clientKey };
    if (bearer !== undefined) headers['Authorization'] = `Bearer ${bearer}`;
    return headers;
  }

  async function call<T>(request: Call, schema: z.ZodMiniType<T>, callOptions: CallOptions): Promise<Result<T>> {
    const url = new URL(`${baseUrl}${request.path}`);
    if (request.query !== undefined) url.search = request.query.toString();
    const headers = headersFor(request.bearer);
    headers['Accept'] = 'application/json';
    // Both are Structured Field strings / entity tags: quoted (draft-ietf-httpapi-idempotency-key-header, RFC 9110).
    if (request.idempotencyKey !== undefined) headers['Idempotency-Key'] = `"${request.idempotencyKey}"`;
    if (request.ifMatch !== undefined) headers['If-Match'] = `"${String(request.ifMatch)}"`;
    const init: RequestInit = { method: request.method, headers };
    if (callOptions.redirect !== undefined) init.redirect = callOptions.redirect;
    if (request.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(request.body);
    }

    const caller = callOptions.signal;
    // Read through a call: the caller may abort while this awaits, which TypeScript's narrowing can't see.
    const callerAborted = (): boolean => caller?.aborted === true;
    if (callerAborted()) return err({ kind: 'aborted' });
    const timeout = AbortSignal.timeout(callOptions.timeoutMs ?? defaultTimeoutMs);
    init.signal = caller === undefined ? timeout : AbortSignal.any([caller, timeout]);

    let status: number;
    let contentType: string;
    let text: string;
    try {
      const response = await fetchImpl(url, init);
      status = response.status;
      contentType = response.headers.get('Content-Type') ?? '';
      text = await response.text();
    } catch {
      if (callerAborted()) return err({ kind: 'aborted' });
      return err({ kind: 'network', reason: timeout.aborted ? 'timeout' : 'offline' });
    }

    // No content (`DELETE …/saved-card`'s 204): the schema reads `null`.
    if (status === 204) {
      const parsed = schema.safeParse(null);
      return parsed.success ? ok(parsed.data) : err({ kind: 'badResponse', status, message: 'No content where an answer was due' });
    }
    const json = parseJson(text);
    if (status >= 200 && status < 300) {
      if (!json.ok) return err({ kind: 'badResponse', status, message: 'The answer is not JSON' });
      const parsed = schema.safeParse(json.value);
      if (!parsed.success) return err({ kind: 'badResponse', status, message: describeIssues(parsed.error) });
      return ok(parsed.data);
    }
    if (!json.ok || !contentType.includes('json')) {
      return err({ kind: 'badResponse', status, message: `HTTP ${String(status)} without a problem` });
    }
    const problem = ProblemBodySchema.safeParse(json.value);
    if (!problem.success) return err({ kind: 'badResponse', status, message: describeIssues(problem.error) });
    const error: ComandesError = { kind: 'problem', problem: { ...problem.data, httpStatus: status } };
    return err(error);
  }

  function callOptionsOf(params: CallOptions): CallOptions {
    return {
      ...(params.signal === undefined ? {} : { signal: params.signal }),
      ...(params.timeoutMs === undefined ? {} : { timeoutMs: params.timeoutMs }),
      ...(params.redirect === undefined ? {} : { redirect: params.redirect }),
    };
  }

  const eventPath = (eventId: string): string => `/events/${segment(eventId)}`;
  const orderPath = (eventId: string, orderId: string): string => `${eventPath(eventId)}/orders/${segment(orderId)}`;

  return {
    getEvent: (params) => call({ method: 'GET', path: eventPath(params.eventId) }, PublicEventSchema, callOptionsOf(params)),

    getMenu: (params) =>
      call({ method: 'GET', path: `${eventPath(params.eventId)}/menu` }, MenuSchema, callOptionsOf(params)),

    listTables: (params) =>
      call({ method: 'GET', path: `${eventPath(params.eventId)}/tables` }, TablesSchema, callOptionsOf(params)),

    getLegalTexts: (params) =>
      call({ method: 'GET', path: `${eventPath(params.eventId)}/legal` }, LegalTextsSchema, callOptionsOf(params)),

    createCustomer: (params) =>
      call(
        { method: 'POST', path: `${eventPath(params.eventId)}/customers`, idempotencyKey: params.idempotencyKey },
        IssuedCustomerSchema,
        callOptionsOf(params),
      ),

    getMyCustomer: (params) =>
      call(
        { method: 'GET', path: `${eventPath(params.eventId)}/customers/me`, bearer: params.customerToken },
        CustomerIdentitySchema,
        callOptionsOf(params),
      ),

    createOrder: (params) =>
      call(
        {
          method: 'POST',
          path: `${eventPath(params.eventId)}/orders`,
          idempotencyKey: params.idempotencyKey,
          body: params.order,
          ...(params.customerToken === undefined ? {} : { bearer: params.customerToken }),
        },
        OrderCreatedSchema,
        callOptionsOf(params),
      ),

    listOrders: (params) =>
      call(
        { method: 'GET', path: `${eventPath(params.eventId)}/orders`, bearer: params.auth, query: ordersQuery(params) },
        OrderPageSchema,
        callOptionsOf(params),
      ),

    getOrder: (params) =>
      call(
        { method: 'GET', path: orderPath(params.eventId, params.orderId), bearer: params.auth },
        OrderSchema,
        callOptionsOf(params),
      ),

    cancelOrder: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/cancel`,
          bearer: params.customerToken,
          ifMatch: params.version,
        },
        OrderSchema,
        callOptionsOf(params),
      ),

    payOrderAtHandover: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/pay-at-handover`,
          bearer: params.customerToken,
          ...(params.handoverPayment === undefined ? {} : { body: { handoverPayment: params.handoverPayment } }),
        },
        OrderSchema,
        callOptionsOf(params),
      ),

    setHandoverPayment: (params) =>
      call(
        {
          method: 'PUT',
          path: `${orderPath(params.eventId, params.orderId)}/handover-payment`,
          bearer: params.customerToken,
          body: { handoverPayment: params.handoverPayment },
        },
        OrderSchema,
        callOptionsOf(params),
      ),

    createOnlinePayment: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/online-payment`,
          bearer: params.customerToken,
          idempotencyKey: params.idempotencyKey,
        },
        OnlinePaymentSchema,
        callOptionsOf(params),
      ),

    createPaymentRedirect: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/payment-redirect`,
          bearer: params.customerToken,
          idempotencyKey: params.idempotencyKey,
          body: {
            ...(params.returnUrl === undefined ? {} : { returnUrl: params.returnUrl }),
            ...(params.saveCard === true ? { saveCard: true } : {}),
          },
        },
        PaymentRedirectSchema,
        callOptionsOf(params),
      ),

    getSavedCard: (params) =>
      call(
        { method: 'GET', path: `${eventPath(params.eventId)}/customers/me/saved-card`, bearer: params.customerToken },
        SavedCardStateSchema,
        callOptionsOf(params),
      ),

    forgetSavedCard: (params) =>
      call(
        { method: 'DELETE', path: `${eventPath(params.eventId)}/customers/me/saved-card`, bearer: params.customerToken },
        NoContentSchema,
        callOptionsOf(params),
      ),

    paySavedCard: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/saved-card-payment`,
          bearer: params.customerToken,
          idempotencyKey: params.idempotencyKey,
          body: { browser: params.browser, ...(params.returnUrl === undefined ? {} : { returnUrl: params.returnUrl }) },
        },
        SavedCardPaymentSchema,
        callOptionsOf(params),
      ),

    createCardForm: (params) =>
      call({ method: 'POST', path: `${eventPath(params.eventId)}/card-form` }, CardFormSchema, callOptionsOf(params)),

    payCardForm: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/card-form-payment`,
          bearer: params.customerToken,
          idempotencyKey: params.idempotencyKey,
          body: {
            form: params.form,
            operationId: params.operationId,
            browser: params.browser,
            ...(params.returnUrl === undefined ? {} : { returnUrl: params.returnUrl }),
            ...(params.saveCard === true ? { saveCard: true } : {}),
          },
        },
        CardFormPaymentSchema,
        callOptionsOf(params),
      ),

    requestBizumPayment: (params) =>
      call(
        {
          method: 'POST',
          path: `${orderPath(params.eventId, params.orderId)}/bizum-request`,
          bearer: params.customerToken,
          idempotencyKey: params.idempotencyKey,
          body: { phone: params.phone, ...(params.returnUrl === undefined ? {} : { returnUrl: params.returnUrl }) },
        },
        BizumRequestSchema,
        callOptionsOf(params),
      ),

    updateMenuEntry: (params) =>
      call(
        {
          method: 'PATCH',
          path: `${eventPath(params.eventId)}/menu/entries/${segment(params.entryId)}`,
          bearer: params.secretKey,
          body: params.patch,
        },
        MenuEntrySchema,
        callOptionsOf(params),
      ),

    streamEvent: (params) =>
      openStream({
        url: `${baseUrl}${eventPath(params.eventId)}/stream`,
        headers: headersFor(undefined),
        lastEventId: params.lastEventId ?? null,
        schema: PublicStreamEventSchema,
        handlers: params.handlers,
        fetch: fetchImpl,
        now,
        random,
        tuning: options.stream ?? {},
      }),

    streamCustomerOrders: (params) =>
      openStream({
        url: `${baseUrl}${eventPath(params.eventId)}/customers/me/stream`,
        headers: headersFor(params.customerToken),
        lastEventId: params.lastEventId ?? null,
        schema: CustomerStreamEventSchema,
        handlers: params.handlers,
        fetch: fetchImpl,
        now,
        random,
        tuning: options.stream ?? {},
      }),
  };
}
