// The mock's Redsys, through packages/comandes's client: the event's provider and its switch, an order on Redsys's
// fake bank page (pay, cancel, pay later, another try), Bizum from the app's own page by the number's last digit, its
// limits and refusals, and what the customer stream does and doesn't carry. Fast timings, as the e2e would use.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import {
  createComandesClient,
  type ComandesClient,
  type CustomerStreamEvent,
  type CustomerToken,
  type Order,
  type OrderCreateInput,
  type Payment,
  type PublicStreamEvent,
  type Result,
} from '../../packages/comandes/index.ts';
import { bizumFakeOutcome, isAllowedReturnUrl, redsysOrderNumber, returnLocation } from './bank.ts';
import { MOCK_CLIENT_KEY, SEED } from './seed.ts';
import { startMock, type MockServer } from './server.ts';

const TIMING = { bizumAnswerMs: 100, bizumTtlMs: 400, bizumLapseMs: 500, payLaterMs: 300 };
const RETURN = 'http://localhost:5173/26/comanda?tab=comandes';

let mock: MockServer;
let client: ComandesClient;
const eventId = SEED.eventId;
const streams = new Set<{ close(): void }>();

before(async () => {
  mock = await startMock({
    port: 0,
    designDir: null,
    payments: 'fake',
    expireAfterMs: 60_000,
    provider: { kind: 'redsys', bizumRequest: true, savedCards: false },
    bank: TIMING,
  });
  client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY, stream: { initialRetryMs: 10 } });
});
after(async () => {
  await mock.close();
});
afterEach(() => {
  for (const stream of streams) stream.close();
  streams.clear();
});
beforeEach(async () => {
  await control('reset');
});

async function control(route: string, body: unknown = {}): Promise<unknown> {
  const response = await fetch(`${mock.origin}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  const value: unknown = await response.json();
  return value;
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

function problemOf<T>(result: Result<T>): Record<string, unknown> & { readonly code: string; readonly httpStatus: number } {
  if (result.ok) assert.fail('expected a problem');
  if (result.error.kind !== 'problem') assert.fail(`expected a problem, got ${JSON.stringify(result.error)}`);
  return result.error.problem;
}

let keys = 0;
const key = (): string => `bank-key-${String(Date.now())}-${String((keys += 1))}`;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Waits for `check` to hold of the order, reading it every 25 ms, for up to 3 s. */
async function orderWhen(orderId: string, token: CustomerToken, check: (order: Order) => boolean): Promise<Order> {
  const until = Date.now() + 3000;
  for (;;) {
    const order = valueOf(await client.getOrder({ eventId, orderId, auth: token }));
    if (check(order)) return order;
    if (Date.now() > until) assert.fail(`the order never got there: ${JSON.stringify(order.payments)}`);
    await sleep(25);
  }
}

/** A Birra paid now, on Redsys unless overridden. */
async function birraNow(overrides: Partial<OrderCreateInput> = {}): Promise<OrderCreateInput> {
  const menu = valueOf(await client.getMenu({ eventId }));
  const birra = menu.entries.find((entry) => entry.name === 'Birra');
  const variant = birra?.variants[0];
  assert.ok(birra !== undefined && variant !== undefined);
  return {
    lines: [{ kind: 'menuEntry', menuEntryId: birra.id, variantId: variant.id, optionIds: [], quantity: 2 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: 500,
    paymentProvider: 'redsys',
    returnUrl: RETURN,
    ...overrides,
  };
}

/** Places a Redsys order: the order, its token and the redirect. */
async function placeOnRedsys(overrides: Partial<OrderCreateInput> = {}) {
  const created = valueOf(await client.createOrder({ eventId, order: await birraNow(overrides), idempotencyKey: key() }));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  return { ...created, token };
}

/** A button on the fake bank page: where the 303 sends the customer. */
async function press(url: string, action: string): Promise<string> {
  const response = await fetch(url, { method: 'POST', body: new URLSearchParams({ action }), redirect: 'manual' });
  assert.equal(response.status, 303);
  const location = response.headers.get('location');
  assert.ok(location !== null);
  return location;
}

function customerEvents(token: CustomerToken): CustomerStreamEvent[] {
  const events: CustomerStreamEvent[] = [];
  const stream = client.streamCustomerOrders({ eventId, customerToken: token, handlers: { onEvent: (event) => events.push(event) } });
  streams.add(stream);
  return events;
}

const bizumPayment = (order: Order): Extract<Payment, { method: 'customerPhone' }> | undefined =>
  order.payments.findLast((payment): payment is Extract<Payment, { method: 'customerPhone' }> => payment.method === 'customerPhone' && payment.bizumRequest === true);

const bizum = (orderId: string, token: CustomerToken, phone: string) =>
  client.requestBizumPayment({ eventId, orderId, customerToken: token, idempotencyKey: key(), phone, returnUrl: RETURN });

test('the rules: the digits, the return address, Redsys’s order numbers', () => {
  assert.deepEqual(
    ['+34600000001', '+34600000002', '+34600000003', '+34600000004', '+34600000009', '+34600000005', '+34700000000'].map(bizumFakeOutcome),
    ['rejected', 'unanswered', 'noRequestToPay', 'backup', 'notBizum', 'approved', 'approved'],
  );
  assert.equal(isAllowedReturnUrl('http://localhost:5173/x'), true);
  assert.equal(isAllowedReturnUrl('http://127.0.0.1:4173/x'), true);
  assert.equal(isAllowedReturnUrl('https://quina.barrakudesbegur.org/26/comanda'), true);
  assert.equal(isAllowedReturnUrl('https://evil.example/'), false);
  assert.equal(returnLocation(RETURN, 'ok', 'ord_1'), 'http://localhost:5173/26/comanda?tab=comandes&payment=ok&orderId=ord_1');
  assert.equal(redsysOrderNumber(1).length, 12);
  assert.match(redsysOrderNumber(123_456), /^\d{4}[0-9A-Z]{8}$/u);
});

test('the provider: Redsys with Bizum, without, Stripe alone, none; a switch is event.updated on the public stream', async () => {
  const events: PublicStreamEvent[] = [];
  streams.add(client.streamEvent({ eventId, handlers: { onEvent: (event) => events.push(event) } }));
  let event = valueOf(await client.getEvent({ eventId }));
  assert.deepEqual(event.redsys, { livemode: false, bizumRequest: true, savedCards: false, cardForm: false });
  assert.ok(event.stripe !== undefined, 'Stripe stays beside Redsys: the fallback');
  await sleep(100);
  await control('payment-provider', { provider: 'redsys' });
  event = valueOf(await client.getEvent({ eventId }));
  assert.deepEqual(event.redsys, { livemode: false, bizumRequest: false, savedCards: false, cardForm: false });
  await control('payment-provider', { provider: 'stripe' });
  event = valueOf(await client.getEvent({ eventId }));
  assert.equal(event.redsys, undefined);
  assert.ok(event.stripe !== undefined);
  await control('payment-provider', { provider: 'none' });
  event = valueOf(await client.getEvent({ eventId }));
  assert.equal(event.redsys, undefined);
  assert.equal(event.stripe, undefined);
  assert.equal(problemOf(await client.createOrder({ eventId, order: await birraNow({ paymentProvider: 'stripe' }), idempotencyKey: key() })).code, 'paymentProviderUnavailable');
  await sleep(100);
  assert.equal(events.filter((streamed) => streamed.type === 'event.updated').length, 3);
  // A reset goes back to the provider the mock started with.
  await control('reset');
  assert.deepEqual(valueOf(await client.getEvent({ eventId })).redsys, { livemode: false, bizumRequest: true, savedCards: false, cardForm: false });
});

test('an order on Redsys: the redirect to the fake bank page, «Paga» pays it and returns with payment=ok and orderId', async () => {
  const created = await placeOnRedsys();
  const events = customerEvents(created.token);
  assert.equal(created.order.status, 'awaitingPayment');
  assert.equal(created.payment, undefined);
  const { redirect } = created;
  assert.ok(redirect !== undefined);
  assert.equal(redirect.provider, 'redsys');
  assert.equal(redirect.amountCents, 500);
  assert.ok(redirect.url.startsWith(`${mock.origin}/bank/pay/`));
  const [payment] = created.order.payments;
  assert.ok(payment?.method === 'customerPhone');
  assert.equal(payment.id, redirect.paymentId);
  assert.equal(payment.provider, 'redsys');
  assert.equal(payment.status, 'pending');
  assert.equal(payment.redsysOrder?.length, 12);
  assert.equal(payment.bizumRequest, undefined);

  const page = await fetch(redirect.url);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') ?? '', /text\/html/u);
  const html = await page.text();
  assert.match(html, /Banc Sabadell \(fals\)/u);
  assert.match(html, /5,00 €/u);
  assert.match(html, /Paga més tard/u);

  const location = await press(redirect.url, 'ok');
  assert.equal(location, `http://localhost:5173/26/comanda?tab=comandes&payment=ok&orderId=${created.order.id}`);
  const paid = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  assert.equal(paid.status, 'placed');
  assert.equal(paid.paymentState, 'paid');
  assert.ok(paid.number !== undefined);
  await sleep(100);
  assert.ok(events.some((event) => event.type === 'order.placed'), 'the order turning paid is on the stream');
  // The page of a try that's done shows it, and a second press goes back to the page.
  assert.match(await (await fetch(redirect.url)).text(), /ja està fet/u);
  assert.equal(await press(redirect.url, 'ok'), redirect.url);
  // Cancelled by the customer: Redsys refunds it.
  const cancelled = valueOf(await client.cancelOrder({ eventId, orderId: paid.id, customerToken: created.token, version: paid.version }));
  assert.deepEqual(
    cancelled.refunds.map((refund) => [refund.route, refund.status]),
    [['redsys', 'succeeded']],
  );
});

test('«Cancel·la» returns with payment=ko and fails the try; another try on the page, reused for the same return address', async () => {
  const created = await placeOnRedsys();
  const events = customerEvents(created.token);
  await sleep(100);
  const seen = events.length;
  const { redirect } = created;
  assert.ok(redirect !== undefined);
  assert.equal(await press(redirect.url, 'ko'), `http://localhost:5173/26/comanda?tab=comandes&payment=ko&orderId=${created.order.id}`);
  const failed = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  assert.equal(failed.status, 'awaitingPayment');
  const [refused] = failed.payments;
  assert.ok(refused !== undefined);
  assert.equal(refused.status, 'failed');
  assert.ok(refused.failureReason !== undefined);

  const again = (returnUrl?: string) =>
    client.createPaymentRedirect({ eventId, orderId: created.order.id, customerToken: created.token, idempotencyKey: key(), ...(returnUrl === undefined ? {} : { returnUrl }) });
  const second = valueOf(await again(RETURN));
  assert.notEqual(second.paymentId, redirect.paymentId);
  assert.equal(valueOf(await again(RETURN)).paymentId, second.paymentId, 'a pending try for the same amount and return address');
  const third = valueOf(await again('http://localhost:5173/26/altre'));
  assert.notEqual(third.paymentId, second.paymentId);
  const order = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  assert.deepEqual(
    order.payments.map((payment) => payment.status),
    ['failed', 'cancelled', 'pending'],
  );
  await sleep(100);
  assert.equal(events.length, seen, 'the customer stream carries no payment tries');
  // The superseded page can't be paid any more.
  assert.equal(await press(second.url, 'ok'), second.url);
});

test('«Paga més tard» returns with payment=ok at once and confirms the payment later', async () => {
  const created = await placeOnRedsys();
  assert.ok(created.redirect !== undefined);
  const location = new URL(await press(created.redirect.url, 'later'));
  assert.equal(location.searchParams.get('payment'), 'ok');
  const waiting = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  assert.equal(waiting.status, 'awaitingPayment');
  assert.match(await (await fetch(created.redirect.url)).text(), /confirmant/u);
  const paid = await orderWhen(created.order.id, created.token, (order) => order.status === 'placed');
  assert.equal(paid.paymentState, 'paid');
});

test('refusals: another origin, the provider switched away mid-way (paymentProviderChanged), an order paid already', async () => {
  assert.equal(problemOf(await client.createOrder({ eventId, order: await birraNow({ returnUrl: 'https://evil.example/back' }), idempotencyKey: key() })).code, 'validation');
  const created = await placeOnRedsys();
  await control('payment-provider', { provider: 'stripe' });
  const changed = problemOf(await client.createPaymentRedirect({ eventId, orderId: created.order.id, customerToken: created.token, idempotencyKey: key(), returnUrl: RETURN }));
  assert.equal(changed.code, 'paymentProviderChanged');
  assert.equal(changed.httpStatus, 409);
  assert.equal(changed['provider'], 'stripe');
  assert.equal(changed['reason'], 'switched');
  assert.equal(problemOf(await bizum(created.order.id, created.token, '600000005')).code, 'paymentProviderChanged');
  assert.equal(problemOf(await client.createOrder({ eventId, order: await birraNow(), idempotencyKey: key() })).code, 'paymentProviderChanged');
  // Stripe still takes it.
  const stripe = valueOf(await client.createOrder({ eventId, order: await birraNow({ paymentProvider: 'stripe' }), idempotencyKey: key() }));
  assert.ok(stripe.payment !== undefined && stripe.redirect === undefined);
  await control('payment-provider', { provider: 'redsys', bizumRequest: true });
  assert.ok(created.redirect !== undefined);
  await press(created.redirect.url, 'ok');
  assert.equal(problemOf(await bizum(created.order.id, created.token, '600000005')).code, 'invalidTransition');
});

test('Bizum approved: sent with Bizum’s 4 minutes (here the short TTL), the try on the order, then paid on the stream', async () => {
  const created = await placeOnRedsys();
  const events = customerEvents(created.token);
  await sleep(100);
  const seen = events.length;
  const before = Date.now();
  const sent = valueOf(await bizum(created.order.id, created.token, '600 00 00 05'));
  assert.ok(sent.outcome === 'sent');
  assert.equal(sent.amountCents, 500);
  assert.equal(sent.currency, 'eur');
  const ttl = Date.parse(sent.expiresAt) - before;
  assert.ok(ttl >= TIMING.bizumTtlMs - 50 && ttl <= TIMING.bizumTtlMs + 500, String(ttl));
  const waiting = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  const payment = bizumPayment(waiting);
  assert.ok(payment !== undefined);
  assert.equal(payment.id, sent.paymentId);
  assert.equal(payment.provider, 'redsys');
  assert.equal(payment.status, 'pending');
  assert.ok(Date.parse(payment.createdAt) >= before - 1000);
  assert.equal(waiting.payments[0]?.status, 'cancelled', 'the page try is superseded');
  assert.equal(events.length, seen, 'no stream event for the request');
  const paid = await orderWhen(created.order.id, created.token, (order) => order.status === 'placed');
  assert.equal(bizumPayment(paid)?.status, 'succeeded');
  await sleep(100);
  assert.deepEqual(
    events.slice(seen).map((event) => event.type),
    ['order.placed'],
  );
});

test('Bizum rejected in the app (…1), then another number at once; not answered (…2) lapses', async () => {
  const created = await placeOnRedsys();
  assert.equal(valueOf(await bizum(created.order.id, created.token, '+34 600 000 001')).outcome, 'sent');
  const rejected = await orderWhen(created.order.id, created.token, (order) => bizumPayment(order)?.status === 'failed');
  assert.equal(rejected.status, 'awaitingPayment');
  assert.ok(bizumPayment(rejected)?.failureReason !== undefined);
  // Rejected already: no resend wait.
  assert.equal(valueOf(await bizum(created.order.id, created.token, '600000002')).outcome, 'sent');
  const lapsed = await orderWhen(created.order.id, created.token, (order) => bizumPayment(order)?.status === 'failed' && order.payments.length === 3);
  assert.equal(bizumPayment(lapsed)?.failureReason, "Bizum: no s'ha acceptat a temps");
  assert.equal(lapsed.status, 'awaitingPayment');
});

test('Bizum on Redsys’s page (…3 no requests to pay, …4 Bizum’s own confirmation), no Bizum (…9), and requests switched off', async () => {
  const created = await placeOnRedsys();
  const noRtp = valueOf(await bizum(created.order.id, created.token, '600000003'));
  assert.ok(noRtp.outcome === 'redirect' && noRtp.reason === 'noRequestToPay');
  const page = await (await fetch(noRtp.redirect.url)).text();
  assert.match(page, /Bizum al \+34600000003/u);
  assert.match(page, /Banc Sabadell \(fals\) · Bizum/u);
  const backup = valueOf(await bizum(created.order.id, created.token, '600000004'));
  assert.ok(backup.outcome === 'redirect' && backup.reason === 'backup');
  assert.equal(new URL(await press(backup.redirect.url, 'ok')).searchParams.get('payment'), 'ok');
  assert.equal(valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token })).status, 'placed');

  const other = await placeOnRedsys();
  const before = valueOf(await client.getOrder({ eventId, orderId: other.order.id, auth: other.token }));
  assert.deepEqual(valueOf(await bizum(other.order.id, other.token, '600000009')), { outcome: 'notBizum' });
  const after = valueOf(await client.getOrder({ eventId, orderId: other.order.id, auth: other.token }));
  assert.equal(after.payments.length, before.payments.length, 'nothing created');

  await control('payment-provider', { provider: 'redsys', bizumRequest: false });
  const off = valueOf(await bizum(other.order.id, other.token, '600000005'));
  assert.ok(off.outcome === 'redirect' && off.reason === 'unavailable');
});

test('Bizum’s limits: a bad number is validation; a resend within 20 s while it waits, and a fourth request, rateLimited', async () => {
  const created = await placeOnRedsys();
  const bad = problemOf(await bizum(created.order.id, created.token, '910000000'));
  assert.equal(bad.code, 'validation');
  assert.equal(bad.httpStatus, 400);
  assert.equal(valueOf(await bizum(created.order.id, created.token, '600000002')).outcome, 'sent');
  const resend = problemOf(await bizum(created.order.id, created.token, '600000002'));
  assert.equal(resend.code, 'rateLimited');
  assert.equal(resend.httpStatus, 429);
  assert.ok(typeof resend['retryAfterSeconds'] === 'number' && resend['retryAfterSeconds'] >= 19 && resend['retryAfterSeconds'] <= 20);

  const other = await placeOnRedsys();
  for (let request = 0; request < 3; request += 1) {
    assert.equal(valueOf(await bizum(other.order.id, other.token, '600000009')).outcome, 'notBizum');
  }
  const quota = problemOf(await bizum(other.order.id, other.token, '600000005'));
  assert.equal(quota.code, 'rateLimited');
  assert.equal(quota['retryAfterSeconds'], 86_400);
});

test('the same Idempotency-Key replays a Bizum request instead of sending another', async () => {
  const created = await placeOnRedsys();
  const idempotencyKey = key();
  const ask = () => client.requestBizumPayment({ eventId, orderId: created.order.id, customerToken: created.token, idempotencyKey, phone: '600000002', returnUrl: RETURN });
  const first = valueOf(await ask());
  assert.deepEqual(valueOf(await ask()), first);
  const order = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: created.token }));
  assert.equal(order.payments.filter((payment) => payment.method === 'customerPhone' && payment.bizumRequest === true).length, 1);
});

test('switched to pay at the handover with the bank’s page still open: the try is cancelled, and its money, if it comes, pays the order', async () => {
  const { order, token, redirect } = await placeOnRedsys();
  assert.ok(redirect !== undefined);
  const placed = valueOf(await client.payOrderAtHandover({ eventId, orderId: order.id, customerToken: token }));
  assert.deepEqual([placed.status, placed.paymentChoice, placed.payments.at(-1)?.status], ['placed', 'atHandover', 'cancelled']);
  const back = await fetch(redirect.url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'action=ok' });
  assert.equal(back.status, 303);
  const paid = await orderWhen(order.id, token, (read) => read.paymentState === 'paid');
  assert.deepEqual([paid.status, paid.number], ['placed', placed.number], 'paid, the same number');
});

test('an order to pay at the handover is paid on the bank’s page or with Bizum while it’s being made', async () => {
  const created = valueOf(await client.createOrder({ eventId, order: { ...(await birraNow()), paymentChoice: 'atHandover' }, idempotencyKey: key() }));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const redirect = valueOf(await client.createPaymentRedirect({ eventId, orderId: created.order.id, customerToken: token, idempotencyKey: key(), returnUrl: RETURN }));
  assert.equal(redirect.amountCents, 500);
  const asked = valueOf(await client.requestBizumPayment({ eventId, orderId: created.order.id, customerToken: token, idempotencyKey: key(), phone: '+34700000000', returnUrl: RETURN }));
  assert.equal(asked.outcome, 'sent');
  await orderWhen(created.order.id, token, (read) => read.paymentState === 'paid');
});
