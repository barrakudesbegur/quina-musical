// The mock's cards kept at Redsys's for later payments (pay-by-reference, comandes 18 Dec), through packages/comandes's
// client: the switch in the public event, `saveCard` on the order and on another try keeping the card once it's paid on
// the fake bank page, reading and forgetting it, and a payment with it answering each outcome the switch picks (paid,
// the bank's page for 3-D Secure, pending then paid, refused, refused and forgotten), and its refusals.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createComandesClient, type ComandesClient, type CustomerToken, type Order, type OrderCreateInput, type Result } from '../../packages/comandes/index.ts';
import { MOCK_SAVED_CARD } from './bank.ts';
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
    provider: { kind: 'redsys', bizumRequest: true, savedCards: true },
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
const key = (): string => `saved-key-${String(Date.now())}-${String((keys += 1))}`;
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

const cardOf = async (token: CustomerToken) => valueOf(await client.getSavedCard({ eventId, customerToken: token })).card;
const payKept = (orderId: string, token: CustomerToken) =>
  client.paySavedCard({ eventId, orderId, customerToken: token, idempotencyKey: key(), browser: BROWSER, returnUrl: RETURN });

/** A customer whose card is kept: their first order paid on the bank's page with «Recorda-la per a la propera». */
async function keptCustomer(): Promise<CustomerToken> {
  const first = await placeOnRedsys({ saveCard: true });
  assert.match(await (await fetch(first.redirect.url)).text(), /recordarà aquesta targeta/u);
  await press(first.redirect.url, 'ok');
  return first.token;
}

test('the switch is in the public event; a try with saveCard keeps the card once paid, never before; forgotten with a 204', async () => {
  assert.deepEqual(valueOf(await client.getEvent({ eventId })).redsys, { livemode: false, bizumRequest: true, savedCards: true, cardForm: false });
  const first = await placeOnRedsys({ saveCard: true });
  assert.equal(await cardOf(first.token), null, 'not before it’s paid');
  await press(first.redirect.url, 'ok');
  assert.deepEqual(await cardOf(first.token), MOCK_SAVED_CARD);
  valueOf(await client.forgetSavedCard({ eventId, customerToken: first.token }));
  assert.equal(await cardOf(first.token), null);
  valueOf(await client.forgetSavedCard({ eventId, customerToken: first.token }));
  // Without saveCard, or on another try that asks for it.
  const plain = await placeOnRedsys({}, first.token);
  await press(plain.redirect.url, 'ok');
  assert.equal(await cardOf(first.token), null);
  const again = await placeOnRedsys({}, first.token);
  const asked = valueOf(await client.createPaymentRedirect({ eventId, orderId: again.order.id, customerToken: first.token, idempotencyKey: key(), returnUrl: RETURN, saveCard: true }));
  assert.notEqual(asked.url, again.redirect.url, 'a try that keeps the card is a new one');
  await press(asked.url, 'ok');
  assert.deepEqual(await cardOf(first.token), MOCK_SAVED_CARD);
});

test('paid with the card kept: at once, never a second charge', async () => {
  const token = await keptCustomer();
  const next = await placeOnRedsys({}, token);
  const paid = valueOf(await payKept(next.order.id, token));
  assert.equal(paid.outcome, 'paid');
  const order = await orderWhen(next.order.id, token, (o) => o.status === 'placed');
  assert.equal(order.money.balanceCents, 0);
  assert.equal(codeOf(await payKept(next.order.id, token)), 'invalidTransition', 'nothing left to pay');
});

test('each outcome the switch picks: confirm on the bank’s page, pending then paid, refused, refused and forgotten', async () => {
  const token = await keptCustomer();
  assert.equal((await control('saved-card-outcome', { outcome: 'confirm' })).status, 200);
  const confirm = await placeOnRedsys({}, token);
  const asked = valueOf(await payKept(confirm.order.id, token));
  assert.ok(asked.outcome === 'confirm');
  assert.match(await (await fetch(asked.redirect.url)).text(), /3-D Secure/u);
  assert.equal(await press(asked.redirect.url, 'ok'), `${RETURN}?payment=ok&orderId=${confirm.order.id}`);

  await control('saved-card-outcome', { outcome: 'pending' });
  const pending = await placeOnRedsys({}, token);
  assert.equal(valueOf(await payKept(pending.order.id, token)).outcome, 'pending');
  assert.equal(valueOf(await client.getOrder({ eventId, orderId: pending.order.id, auth: token })).status, 'awaitingPayment');
  await orderWhen(pending.order.id, token, (o) => o.status === 'placed');

  await control('saved-card-outcome', { outcome: 'refused' });
  const refused = await placeOnRedsys({}, token);
  assert.deepEqual(valueOf(await payKept(refused.order.id, token)), { outcome: 'refused', forgotten: false });
  assert.deepEqual(await cardOf(token), MOCK_SAVED_CARD);
  const failed = valueOf(await client.getOrder({ eventId, orderId: refused.order.id, auth: token }));
  assert.equal(failed.status, 'awaitingPayment');
  assert.equal(failed.payments.at(-1)?.status, 'failed');

  await control('saved-card-outcome', { outcome: 'forgotten' });
  assert.deepEqual(valueOf(await payKept(refused.order.id, token)), { outcome: 'refused', forgotten: true });
  assert.equal(await cardOf(token), null);
  assert.equal(codeOf(await payKept(refused.order.id, token)), 'notFound', 'no card kept');
  // The bank's page still pays it.
  const page = valueOf(await client.createPaymentRedirect({ eventId, orderId: refused.order.id, customerToken: token, idempotencyKey: key(), returnUrl: RETURN }));
  await press(page.url, 'ok');
  await orderWhen(refused.order.id, token, (o) => o.status === 'placed');
  assert.equal((await control('saved-card-outcome', { outcome: 'maybe' })).status, 400);
});

test('off, or on Stripe: featureDisabled and paymentProviderChanged; a card kept straight away by the control API', async () => {
  const first = await placeOnRedsys();
  const customerId = first.order.customerId;
  assert.ok(customerId !== undefined);
  assert.equal((await control(`customers/${customerId}/saved-card`, { card: { last4: '9876', expiry: '2030-01' } })).status, 200);
  assert.deepEqual(await cardOf(first.token), { last4: '9876', expiry: '2030-01' });
  assert.equal((await control('customers/cus_nobody/saved-card', { card: null })).status, 404);
  await control('payment-provider', { provider: 'redsys', bizumRequest: true });
  assert.equal(valueOf(await client.getEvent({ eventId })).redsys?.savedCards, false);
  assert.equal(codeOf(await client.getSavedCard({ eventId, customerToken: first.token })), 'featureDisabled');
  assert.equal(codeOf(await payKept(first.order.id, first.token)), 'featureDisabled');
  await control('payment-provider', { provider: 'stripe' });
  assert.equal(codeOf(await payKept(first.order.id, first.token)), 'paymentProviderChanged');
});
