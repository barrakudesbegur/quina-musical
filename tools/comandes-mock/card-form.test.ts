// The mock's card typed on the app's own page (Redsys's frame, comandes ADR 0021), through packages/comandes's client: the
// switch in the public event, a form for each payment, what paying with it answers by the card's last digit (paid,
// refused, pending then paid, the bank's check on the fake bank page), a form used twice, and keeping the card.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createComandesClient, type ComandesClient, type CustomerToken, type Order, type OrderCreateInput, type Result } from '../../packages/comandes/index.ts';
import { MOCK_SAVED_CARD } from './bank.ts';
import { cardFrameHtml } from './card-frame.ts';
import { MOCK_CLIENT_KEY, SEED } from './seed.ts';
import { startMock, type MockServer } from './server.ts';

const RETURN = 'http://localhost:5173/26/';
const BROWSER = { language: 'ca-ES', colorDepth: 24, screenWidth: 390, screenHeight: 844, timeZoneOffset: -60, javaEnabled: false };

let mock: MockServer;
let client: ComandesClient;
const eventId = SEED.eventId;

before(async () => {
  mock = await startMock({
    port: 0,
    designDir: null,
    payments: 'fake',
    expireAfterMs: 60_000,
    provider: { kind: 'redsys', bizumRequest: true, savedCards: true, cardForm: true },
    bank: { bizumAnswerMs: 100, payLaterMs: 300 },
  });
  client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY });
});
after(async () => {
  await mock.close();
});
beforeEach(async () => {
  await control('reset');
});

async function control(route: string, body: unknown = {}): Promise<{ status: number; value: unknown }> {
  const response = await fetch(`${mock.origin}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  return { status: response.status, value: await response.json() };
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

function codeOf<T>(result: Result<T>): string {
  if (result.ok || result.error.kind !== 'problem') assert.fail(`expected a problem, got ${JSON.stringify(result)}`);
  return result.error.problem.code;
}

let keys = 0;
const key = (): string => `form-key-${String(Date.now())}-${String((keys += 1))}`;
const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function orderWhen(orderId: string, token: CustomerToken, check: (order: Order) => boolean): Promise<Order> {
  const until = Date.now() + 3000;
  for (;;) {
    const order = valueOf(await client.getOrder({ eventId, orderId, auth: token }));
    if (check(order)) return order;
    if (Date.now() > until) assert.fail(`the order never got there: ${JSON.stringify(order.payments)}`);
    await sleep(25);
  }
}

/** A Birra paid now on Redsys, placed: the order, its customer's token and the bank page's redirect. */
async function placeOnRedsys(overrides: Partial<OrderCreateInput> = {}, customerToken?: CustomerToken) {
  const menu = valueOf(await client.getMenu({ eventId }));
  const birra = menu.entries.find((entry) => entry.name === 'Birra');
  const variant = birra?.variants[0];
  assert.ok(birra !== undefined && variant !== undefined);
  const order: OrderCreateInput = {
    lines: [{ kind: 'menuEntry', menuEntryId: birra.id, variantId: variant.id, optionIds: [], quantity: 2 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: 500,
    paymentProvider: 'redsys',
    returnUrl: RETURN,
    ...overrides,
  };
  const created = valueOf(await client.createOrder({ eventId, order, idempotencyKey: key(), ...(customerToken === undefined ? {} : { customerToken }) }));
  const token = created.customer?.token ?? customerToken;
  assert.ok(token !== undefined && created.redirect !== undefined);
  return { order: created.order, token, redirect: created.redirect };
}

async function press(url: string, action: string): Promise<string> {
  const response = await fetch(url, { method: 'POST', body: new URLSearchParams({ action }), redirect: 'manual' });
  assert.equal(response.status, 303);
  return response.headers.get('location') ?? '';
}

/** A card typed in a new form, by its last digit, and paid with. */
async function payTyped(orderId: string, token: CustomerToken, lastDigit: string, options: { readonly form?: string; readonly saveCard?: boolean } = {}) {
  const form = options.form ?? valueOf(await client.createCardForm({ eventId })).form;
  return client.payCardForm({
    eventId,
    orderId,
    customerToken: token,
    idempotencyKey: key(),
    form,
    operationId: `mockcard${lastDigit}abcdef0123456789`,
    browser: BROWSER,
    returnUrl: RETURN,
    ...(options.saveCard === undefined ? {} : { saveCard: options.saveCard }),
  });
}

test('the switch: offered in the public event, a new order number for each form; off, featureDisabled', async () => {
  assert.equal(valueOf(await client.getEvent({ eventId })).redsys?.cardForm, true);
  const first = valueOf(await client.createCardForm({ eventId }));
  const second = valueOf(await client.createCardForm({ eventId }));
  assert.notEqual(first.order, second.order);
  assert.equal(first.frameUrl, `${mock.origin}/bank/card-frame`);
  await control('payment-provider', { provider: 'redsys', bizumRequest: true });
  assert.equal(valueOf(await client.getEvent({ eventId })).redsys?.cardForm, false);
  assert.equal(codeOf(await client.createCardForm({ eventId })), 'featureDisabled');
});

test('the frame: served to any page, or to none when the bank doesn’t list the site', async () => {
  const listed = await fetch(`${mock.origin}/bank/card-frame`);
  assert.equal(listed.headers.get('content-security-policy'), null);
  assert.equal(await listed.text(), cardFrameHtml());
  await control('payment-provider', { provider: 'redsys', cardForm: 'notListed' });
  assert.equal(valueOf(await client.getEvent({ eventId })).redsys?.cardForm, true);
  assert.equal((await fetch(`${mock.origin}/bank/card-frame`)).headers.get('content-security-policy'), "frame-ancestors 'none'");
});

test('paid at once, with the form’s own order number; the form is good for one payment', async () => {
  const { order, token } = await placeOnRedsys();
  const form = valueOf(await client.createCardForm({ eventId }));
  assert.equal(valueOf(await payTyped(order.id, token, '3', { form: form.form })).outcome, 'paid');
  const paid = await orderWhen(order.id, token, (now) => now.status === 'placed');
  const payment = paid.payments.at(-1);
  assert.ok(payment?.method === 'customerPhone');
  assert.equal(payment.redsysOrder, form.order);
  const next = await placeOnRedsys({}, token);
  assert.equal(codeOf(await payTyped(next.order.id, token, '3', { form: form.form })), 'validation');
});

test('refused, then another card pays; pending is paid by itself; the bank’s check pays on its page', async () => {
  const { order, token } = await placeOnRedsys();
  assert.deepEqual(valueOf(await payTyped(order.id, token, '1')), { outcome: 'refused' });
  assert.equal(valueOf(await payTyped(order.id, token, '2')).outcome, 'pending');
  await orderWhen(order.id, token, (now) => now.status === 'placed');
  const next = await placeOnRedsys({}, token);
  const check = valueOf(await payTyped(next.order.id, token, '4'));
  assert.ok(check.outcome === 'confirm');
  assert.match(await press(check.redirect.url, 'ok'), /payment=ok/u);
  await orderWhen(next.order.id, token, (now) => now.status === 'placed');
});

test('while a charge is unresolved: confirming, and no other way of paying it; one Redsys never got fails by itself', async () => {
  const { order, token } = await placeOnRedsys();
  assert.equal(valueOf(await payTyped(order.id, token, '5')).outcome, 'pending');
  const charging = valueOf(await client.getOrder({ eventId, orderId: order.id, auth: token })).payments.at(-1);
  assert.ok(charging?.method === 'customerPhone' && charging.confirming === true);
  const scoped = { eventId, orderId: order.id, customerToken: token };
  assert.equal(codeOf(await payTyped(order.id, token, '3')), 'conflict');
  assert.equal(codeOf(await client.createPaymentRedirect({ ...scoped, idempotencyKey: key(), returnUrl: RETURN })), 'conflict');
  assert.equal(codeOf(await client.requestBizumPayment({ ...scoped, idempotencyKey: key(), phone: '+34700000000' })), 'conflict');
  const failed = await orderWhen(order.id, token, (now) => now.payments.at(-1)?.status === 'failed');
  const last = failed.payments.at(-1);
  assert.ok(last?.method === 'customerPhone' && last.confirming === undefined);
  assert.equal(valueOf(await payTyped(order.id, token, '3')).outcome, 'paid');
});

test('keeping the card takes the bank’s check, and it’s kept once paid', async () => {
  const { order, token } = await placeOnRedsys();
  const check = valueOf(await payTyped(order.id, token, '3', { saveCard: true }));
  assert.ok(check.outcome === 'confirm');
  await press(check.redirect.url, 'ok');
  await orderWhen(order.id, token, (now) => now.status === 'placed');
  assert.deepEqual(valueOf(await client.getSavedCard({ eventId, customerToken: token })), { card: MOCK_SAVED_CARD });
});
