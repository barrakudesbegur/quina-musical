// The mock over HTTP, through packages/comandes's client, so both are proven together: the reads, placing orders
// (paid now and at handover), the refusals in comandes's order, idempotency, cancels and their refunds, expiry, the
// control API, the card entries' PATCH with the scoped secret key (prices, price labels, off sale to customers only),
// both streams, the venue map and its changes, CORS, the illustrations, line names on placed lines, lines taken by
// members, and pickups with where the customer will be, brought by a member instead (comandes 18b3e12).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import {
  createComandesClient,
  type ComandesClient,
  type ComandesError,
  type CustomerStreamEvent,
  type CustomerToken,
  type MenuEntry,
  type MenuEntryPatch,
  type OrderCreateInput,
  type OrderLineInput,
  lineStage,
  type PublicStreamEvent,
  type Result,
  TABLE_ID_PATTERN,
} from '../../packages/comandes/index.ts';
import { verifyCustomerProof } from '../../packages/comandes/customer-proof.ts';
import { defaultDesignDir } from './design.ts';
import { allocateNumber, MOCK_MEMBER_ID } from './event.ts';
import { MOCK_CLIENT_KEY, MOCK_PAYMENT_METHOD_CONFIGURATION, MOCK_PROOF_KEY, MOCK_SECRET_KEY, SEED } from './seed.ts';
import { startMock, type MockServer } from './server.ts';
import { webhookBody } from './webhooks.ts';

let mock: MockServer;
let client: ComandesClient;
const eventId = SEED.eventId;
const designDir = defaultDesignDir();
const hasDesign = fs.existsSync(path.join(designDir, 'illustrations'));

before(async () => {
  mock = await startMock({ port: 0, designDir: hasDesign ? designDir : null, payments: 'fake', expireAfterMs: 300 });
  client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY, stream: { initialRetryMs: 10 } });
});
after(async () => {
  closeStreams();
  await mock.close();
});
// Every stream a test opens is closed after it, whatever happened. A failed assertion used to leave its streams open:
// after the file's `after` closed the mock they kept reconnecting (every 10 ms, initialRetryMs), and those timers kept
// the process alive until the gate's 20-minute step timeout.
afterEach(() => {
  closeStreams();
});

const openStreams = new Set<{ close(): void }>();
function closeStreams(): void {
  for (const stream of openStreams) stream.close();
  openStreams.clear();
}
function kept<S extends { close(): void }>(stream: S): S {
  openStreams.add(stream);
  return stream;
}
const streamEvent = (...args: Parameters<ComandesClient['streamEvent']>) => kept(client.streamEvent(...args));
const streamCustomerOrders = (...args: Parameters<ComandesClient['streamCustomerOrders']>) => kept(client.streamCustomerOrders(...args));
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

function problemCode<T>(result: Result<T>): string {
  if (result.ok) assert.fail('expected a problem');
  const error: ComandesError = result.error;
  if (error.kind !== 'problem') assert.fail(`expected a problem, got ${JSON.stringify(error)}`);
  return error.problem.code;
}

let keys = 0;
const key = (): string => `test-key-${String(Date.now())}-${String((keys += 1))}`;

async function menuEntry(name: string): Promise<MenuEntry> {
  const menu = valueOf(await client.getMenu({ eventId }));
  const entry = menu.entries.find((candidate) => candidate.name === name);
  assert.ok(entry !== undefined, name);
  return entry;
}

async function birraOrder(overrides: Partial<OrderCreateInput> = {}, quantity = 1): Promise<OrderCreateInput> {
  const birra = await menuEntry('Birra');
  const variant = birra.variants[0];
  assert.ok(variant !== undefined);
  return {
    lines: [{ kind: 'menuEntry', menuEntryId: birra.id, variantId: variant.id, optionIds: [], quantity }],
    handover: { kind: 'pickup' },
    paymentChoice: 'atHandover',
    expectedTotalCents: 250 * quantity,
    ...overrides,
  };
}

async function place(order: OrderCreateInput, customerToken?: CustomerToken) {
  return client.createOrder({ eventId, order, idempotencyKey: key(), ...(customerToken === undefined ? {} : { customerToken }) });
}

test('the reads parse with the client: the event, the menu, the tables', async () => {
  const event = valueOf(await client.getEvent({ eventId }));
  assert.equal(event.status, 'open');
  assert.equal(event.stripe?.publishableKey, 'pk_test_mock');
  assert.equal(event.stripe.paymentMethodConfiguration, MOCK_PAYMENT_METHOD_CONFIGURATION);
  const menu = valueOf(await client.getMenu({ eventId }));
  assert.deepEqual(
    menu.entries.map((entry) => entry.name),
    ['Aigua', 'Refresc', 'Clara', 'Birra', 'Vi blanc', 'Combinat', 'Xarrup', 'Patates xips', 'Barreja de fruits secs', 'Crispetes', 'Palitos, fuet i formatge', 'Bikini', 'Cartró normal', 'Cartró especial'],
    'comandes staging’s menu, in its order',
  );
  // D495: three categories, in this order; the drinks all under «Begudes», the beers and the spirits with their own tone.
  assert.deepEqual(
    menu.categories.map((category) => [category.name, category.sortOrder, category.tone]),
    [
      ['Begudes', 0, 'drink'],
      ['Menjar', 1, 'food'],
      ['Cartrons', 2, 'card'],
    ],
  );
  const categoryOf = new Map(menu.categories.map((category) => [category.id, category.name]));
  assert.deepEqual(
    Object.entries(Object.groupBy(menu.entries, (entry) => categoryOf.get(entry.categoryId) ?? '?')).map(([name, entries]) => [name, entries?.map((entry) => entry.name)]),
    [
      ['Begudes', ['Aigua', 'Refresc', 'Clara', 'Birra', 'Vi blanc', 'Combinat', 'Xarrup']],
      ['Menjar', ['Patates xips', 'Barreja de fruits secs', 'Crispetes', 'Palitos, fuet i formatge', 'Bikini']],
      ['Cartrons', ['Cartró normal', 'Cartró especial']],
    ],
  );
  assert.deepEqual(
    menu.entries.filter((entry) => entry.tone !== undefined).map((entry) => [entry.name, entry.tone]),
    [['Clara', 'beer'], ['Birra', 'beer'], ['Vi blanc', 'beer'], ['Combinat', 'mix'], ['Xarrup', 'mix']],
  );
  const combinat = menu.entries.find((entry) => entry.name === 'Combinat');
  assert.equal(combinat?.optionGroups.length, 2);
  assert.equal(combinat.combinations.length, 6);
  assert.deepEqual(combinat.suggestions?.map((pick) => pick.label), ['Gintònic', 'Roncola', 'Vodka llimona', 'Whisky-cola']);
  assert.equal(menu.entries.find((entry) => entry.name === 'Xarrup')?.suggestions, undefined, 'a pick of one choice gets none');
  const cards = menu.entries.filter((entry) => entry.id === SEED.cards.normal.entryId || entry.id === SEED.cards.special.entryId);
  assert.deepEqual(cards.map((entry) => [entry.stationId, entry.variants[0]?.id]), [
    [SEED.stations.cartrons, SEED.cards.normal.variantId],
    [SEED.stations.cartrons, SEED.cards.special.variantId],
  ]);
  const tables = valueOf(await client.listTables({ eventId }));
  assert.deepEqual(tables.tables.find((table) => table.id === 'k7m2q')?.label, 'B3');
  assert.equal(problemCode(await client.getEvent({ eventId: 'evt_other' })), 'notFound');
});

test('paying at handover: placed with a number, a new customer, as many as they want under the ceiling', async () => {
  const first = valueOf(await place(await birraOrder()));
  assert.equal(first.order.status, 'placed');
  assert.equal(first.order.number, 1);
  assert.equal(first.order.paymentState, 'unpaid');
  assert.equal(first.order.money.dueCents, 250);
  const token = first.customer?.token;
  assert.ok(token !== undefined);
  const second = valueOf(await place(await birraOrder({}, 13), token));
  const mine = valueOf(await client.listOrders({ eventId, auth: token }));
  assert.deepEqual(mine.items.map((order) => order.id).toSorted(), [first.order.id, second.order.id].toSorted());
  await control('event', { unpaidOrderLimits: { maxOpenOrders: 2, maxTotalCents: 100_000 } });
  assert.equal(problemCode(await place(await birraOrder(), token)), 'unpaidLimitReached');
});

test('an order left unpaid switched to pay at the handover: the same order, placed with its number, once', async () => {
  const created = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' })));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const switchIt = () => client.payOrderAtHandover({ eventId, orderId: created.order.id, customerToken: token });
  // It works while ordering is paused.
  await control('event', { paused: true });
  const placed = valueOf(await switchIt());
  assert.equal(placed.id, created.order.id);
  assert.deepEqual([placed.status, placed.paymentChoice, placed.paymentState, placed.number, placed.expiresAt], ['placed', 'atHandover', 'unpaid', 1, undefined]);
  assert.deepEqual(placed.payments.map((payment) => payment.status), ['cancelled']);
  assert.deepEqual(valueOf(await switchIt()), placed, 'a repeat gives it back as it is');
  // It never expires: expireAfterMs is 300 here.
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(valueOf(await client.getOrder({ eventId, orderId: placed.id, auth: token })).status, 'placed');
  await control('event', { paused: false });
  const gone = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' }), token));
  await control(`orders/${gone.order.id}/expire`);
  assert.equal(problemCode(await client.payOrderAtHandover({ eventId, orderId: gone.order.id, customerToken: token })), 'invalidTransition');
  const last = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' }), token));
  await control('event', { open: false });
  assert.equal(problemCode(await client.payOrderAtHandover({ eventId, orderId: last.order.id, customerToken: token })), 'eventNotOpen');
  assert.equal(problemCode(await client.payOrderAtHandover({ eventId, orderId: 'ord_other', customerToken: token })), 'notFound');
});

test('payFirst: an order to pay at the handover is held until it’s paid, or a member lets it through', async () => {
  assert.deepEqual(valueOf(await client.getEvent({ eventId })).payFirst, { mode: 'above', aboveCents: 5000 }, 'comandes’s default, as on its staging');
  await control('event', { payFirst: null });
  assert.equal(valueOf(await client.getEvent({ eventId })).payFirst, undefined, 'an older comandes: nothing said, never');
  await control('event', { payFirst: { mode: 'above', aboveCents: 500 } });
  assert.deepEqual(valueOf(await client.getEvent({ eventId })).payFirst, { mode: 'above', aboveCents: 500 });
  const small = valueOf(await place(await birraOrder({}, 2)));
  assert.equal(small.order.hold, undefined, 'over it, not at it');
  // What their other orders owe counts too: the same small order is held for a phone that owes 5 € already.
  const second = valueOf(await place(await birraOrder(), small.customer?.token));
  assert.ok(second.order.hold !== undefined);
  // Only cards: nothing to prepare, never held.
  const card = await menuEntry('Cartró normal');
  const cardVariant = card.variants[0];
  assert.ok(cardVariant !== undefined);
  const cards = await birraOrder({ lines: [{ kind: 'menuEntry', menuEntryId: card.id, variantId: cardVariant.id, optionIds: [], quantity: 1 }], expectedTotalCents: cardVariant.priceCents });
  assert.equal(valueOf(await place(cards)).order.hold, undefined);
  const held = valueOf(await place(await birraOrder({}, 3)));
  assert.ok(held.order.hold !== undefined);
  assert.deepEqual([held.order.status, held.order.number], ['placed', 4]);
  const at = `orders/${held.order.id}`;
  const now = async (orderId: string) => valueOf(await client.getOrder({ eventId, orderId, auth: MOCK_SECRET_KEY }));
  await control(`${at}/ready`);
  assert.equal((await now(held.order.id)).status, 'placed', 'nobody prepares it');
  await control(`${at}/taken`);
  assert.equal((await now(held.order.id)).lines.some((line) => line.kind !== 'unknown' && line.taken !== undefined), false, 'nor brings it');
  await control(`${at}/pay`);
  const paid = await now(held.order.id);
  assert.deepEqual([paid.paymentState, paid.hold], ['paid', undefined], 'it goes by itself');
  assert.ok(paid.releasedAt !== undefined, 'let through by its payment: «Pagada» is a step (comandes 4e997f2)');
  // A member holds one, and lets it through.
  await control(`orders/${small.order.id}/hold`);
  assert.equal((await now(small.order.id)).hold?.memberId, MOCK_MEMBER_ID);
  await control(`orders/${small.order.id}/release`);
  const released = await now(small.order.id);
  assert.deepEqual([released.paymentState, released.hold, released.releasedAt], ['unpaid', undefined, undefined], 'let go within a minute: a slip undone, no trace');
});

test('askCashAmount (comandes 21f4993): always by default; a manager’s switch is read live, with an event.updated', async () => {
  assert.equal(valueOf(await client.getEvent({ eventId })).askCashAmount, 'always');
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  for (const value of ['afterOrdering', 'never', 'always'] as const) {
    await control('event', { askCashAmount: value });
    assert.equal(valueOf(await client.getEvent({ eventId })).askCashAmount, value);
  }
  await until(() => publicEvents.filter((event) => event.type === 'event.updated').length === 3);
  publicStream.close();
});

test('a held pickup is on no ready board, nor brought, until it’s let through', async () => {
  await control('event', { payFirst: { mode: 'always', aboveCents: 3000 } });
  const held = valueOf(await place(await birraOrder()));
  assert.ok(held.order.hold !== undefined);
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  const snapshot = publicEvents[0];
  assert.ok(snapshot?.type === 'snapshot');
  assert.deepEqual(snapshot.readyBoard, { ready: [], preparing: [] });
  await control(`orders/${held.order.id}/release`);
  await until(() => publicEvents.some((event) => event.type === 'ready_board.updated' && event.change.kind === 'preparing'));
  publicStream.close();
});

test('how the customer means to pay at the handover: with the order, with the switch, or later, until it’s paid', async () => {
  const placed = valueOf(await place(await birraOrder({ handoverPayment: { method: 'cash', cashCents: 2000 } })));
  assert.deepEqual(placed.order.handoverPayment, { method: 'cash', cashCents: 2000 });
  const token = placed.customer?.token;
  assert.ok(token !== undefined);
  const say = (orderId: string, handoverPayment: { method: 'card' } | null = { method: 'card' }) => client.setHandoverPayment({ eventId, orderId, customerToken: token, handoverPayment });
  assert.deepEqual(valueOf(await say(placed.order.id)).handoverPayment, { method: 'card' });
  assert.equal(valueOf(await say(placed.order.id, null)).handoverPayment, undefined, 'taken back');
  await control(`orders/${placed.order.id}/pay`);
  assert.equal(problemCode(await say(placed.order.id)), 'invalidTransition');
  const now = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' }), token));
  const switched = valueOf(await client.payOrderAtHandover({ eventId, orderId: now.order.id, customerToken: token, handoverPayment: { method: 'cash' } }));
  assert.deepEqual(switched.handoverPayment, { method: 'cash' });
});

test('paying now: awaiting payment with a client secret, then placed with its number once paid', async () => {
  const created = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' })));
  assert.equal(created.order.status, 'awaitingPayment');
  assert.equal(created.order.number, undefined);
  assert.ok(created.order.expiresAt !== undefined);
  assert.equal(created.payment?.amountCents, 250);
  assert.match(created.payment.clientSecret, /_secret_/u);
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const again = valueOf(await client.createOnlinePayment({ eventId, orderId: created.order.id, customerToken: token, idempotencyKey: key() }));
  assert.equal(again.clientSecret, created.payment.clientSecret);
  await control(`orders/${created.order.id}/pay`);
  const paid = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token }));
  assert.equal(paid.status, 'placed');
  assert.equal(paid.number, 1);
  assert.equal(paid.paymentState, 'paid');
  assert.equal(paid.payments[0]?.status, 'succeeded');
});

test('an order awaiting payment expires at once through the control API: its stock back, nothing more to pay', async () => {
  const created = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' })));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  await control(`orders/${created.order.id}/expire`);
  const expired = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token }));
  assert.equal(expired.status, 'expired');
  assert.equal(expired.payments[0]?.status, 'cancelled');
  const again = await fetch(`${mock.origin}/_mock/orders/${created.order.id}/expire`, { method: 'POST', body: '{}' });
  assert.equal(again.status, 409, 'only an order awaiting payment');
});

test('refusals: price changed, sold out, unknown table, a broken body, paused, closed', async () => {
  assert.equal(problemCode(await place(await birraOrder({ expectedTotalCents: 200 }))), 'priceChanged');
  const bikini = await menuEntry('Bikini');
  await control(`entries/${bikini.id}`, { availability: { kind: 'limited', remaining: 8 } });
  const variant = bikini.variants[0];
  assert.ok(variant !== undefined);
  const tooMany = await place({
    lines: [{ kind: 'menuEntry', menuEntryId: bikini.id, variantId: variant.id, optionIds: [], quantity: 9 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: 3150,
  });
  assert.ok(!tooMany.ok && tooMany.error.kind === 'problem' && tooMany.error.problem.code === 'soldOut' && tooMany.error.problem.remaining === 8);
  assert.equal(problemCode(await place(await birraOrder({ handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'zzzzz' } } }))), 'unknownTable');
  const broken = await fetch(`${mock.origin}/v1/events/${eventId}/orders`, {
    method: 'POST',
    headers: { 'Comandes-Client': MOCK_CLIENT_KEY, 'Idempotency-Key': `"${key()}"`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ lines: [] }),
  });
  assert.equal(broken.status, 400);
  assert.equal(broken.headers.get('Content-Type'), 'application/problem+json');
  await control('event', { paused: true, message: 'La barra està plena' });
  assert.equal(problemCode(await place(await birraOrder())), 'orderingPaused');
  await control('event', { paused: false, open: false });
  assert.equal(problemCode(await place(await birraOrder())), 'eventNotOpen');
});

test('idempotency: the same key replays the same order; a different body is refused; a missing key too', async () => {
  const order = await birraOrder();
  const idempotencyKey = key();
  const first = valueOf(await client.createOrder({ eventId, order, idempotencyKey }));
  const replay = valueOf(await client.createOrder({ eventId, order, idempotencyKey }));
  assert.equal(replay.order.id, first.order.id);
  assert.equal(problemCode(await client.createOrder({ eventId, order: { ...order, customerName: 'Laia' }, idempotencyKey })), 'idempotencyKeyReused');
  const missing = await fetch(`${mock.origin}/v1/events/${eventId}/orders`, {
    method: 'POST',
    headers: { 'Comandes-Client': MOCK_CLIENT_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
  });
  const refusal: unknown = await missing.json();
  assert.ok(typeof refusal === 'object' && refusal !== null && 'code' in refusal);
  assert.equal(refusal.code, 'idempotencyKeyMissing');
});

test('a customer cancels until ready: paid on the phone it is refunded; paid at the bar it needs the bar', async () => {
  const paidNow = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' })));
  const token = paidNow.customer?.token;
  assert.ok(token !== undefined);
  await control(`orders/${paidNow.order.id}/pay`);
  const placed = valueOf(await client.getOrder({ eventId, orderId: paidNow.order.id, auth: token }));
  assert.equal(problemCode(await client.cancelOrder({ eventId, orderId: placed.id, customerToken: token, version: placed.version - 1 })), 'versionConflict');
  const cancelled = valueOf(await client.cancelOrder({ eventId, orderId: placed.id, customerToken: token, version: placed.version }));
  assert.equal(cancelled.status, 'cancelled');
  const refunded = valueOf(await client.getOrder({ eventId, orderId: placed.id, auth: token }));
  assert.equal(refunded.refunded, true);
  assert.equal(refunded.refunds[0]?.status, 'succeeded');
  assert.equal(refunded.cancellation?.by, 'customer');

  const atHandover = valueOf(await place(await birraOrder(), token));
  await control(`orders/${atHandover.order.id}/pay`);
  const cash = valueOf(await client.getOrder({ eventId, orderId: atHandover.order.id, auth: token }));
  assert.equal(cash.payments[0]?.method, 'cash');
  assert.equal(problemCode(await client.cancelOrder({ eventId, orderId: cash.id, customerToken: token, version: cash.version })), 'cancelNeedsBar');

  await control(`orders/${cash.id}/ready`);
  const ready = valueOf(await client.getOrder({ eventId, orderId: cash.id, auth: token }));
  // comandes: once it's ready only a manager may, and a customer is told `forbidden`.
  assert.equal(problemCode(await client.cancelOrder({ eventId, orderId: ready.id, customerToken: token, version: ready.version })), 'forbidden');
  const noIfMatch = await fetch(`${mock.origin}/v1/events/${eventId}/orders/${ready.id}/cancel`, {
    method: 'POST',
    headers: { 'Comandes-Client': MOCK_CLIENT_KEY, Authorization: `Bearer ${token}` },
  });
  assert.equal(noIfMatch.status, 428);
});

test('an order paid now expires without its payment, and gives its stock back', async () => {
  const bikini = await menuEntry('Bikini');
  await control(`entries/${bikini.id}`, { availability: { kind: 'limited', remaining: 8 } });
  const variant = bikini.variants[0];
  assert.ok(variant !== undefined);
  const created = valueOf(
    await place({
      lines: [{ kind: 'menuEntry', menuEntryId: bikini.id, variantId: variant.id, optionIds: [], quantity: 8 }],
      handover: { kind: 'pickup' },
      paymentChoice: 'payNow',
      expectedTotalCents: 2800,
    }),
  );
  assert.deepEqual((await menuEntry('Bikini')).availability, { kind: 'soldOut', cause: 'stock' });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  assert.equal(valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token })).status, 'expired');
  assert.deepEqual((await menuEntry('Bikini')).availability, { kind: 'limited', remaining: 8 });
});

test('the illustrations and icons come from comandes’s design folder', { skip: !hasDesign && 'no ../comandes/design here' }, async () => {
  const menu = valueOf(await client.getMenu({ eventId }));
  const urls = [menu.entries[0]?.illustration?.url, menu.categories[0]?.icon?.url];
  for (const url of urls) {
    const art = await fetch(url ?? '');
    assert.equal(art.headers.get('Content-Type'), 'image/svg+xml');
    assert.ok((await art.text()).includes('<svg'));
  }
  assert.equal((await fetch(`${mock.origin}/illustrations/..%2Fsecret.svg`)).status, 404);
});

test('order numbers: the first after the last issued that no open order holds; past 99 held, from 100', () => {
  assert.equal(allocateNumber(undefined, new Set()), 1);
  assert.equal(allocateNumber(3, new Set([4, 5])), 6);
  assert.equal(allocateNumber(99, new Set([1, 2])), 3);
  assert.equal(allocateNumber(98, new Set([99])), 1);
  const all = new Set(Array.from({ length: 99 }, (_, index) => index + 1));
  assert.equal(allocateNumber(50, all), 100);
  assert.equal(allocateNumber(100, new Set([...all, 100])), 101);
});

test('numbers count up as orders are placed', async () => {
  const numbers: number[] = [];
  for (let index = 0; index < 3; index += 1) {
    const created = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' })));
    await control(`orders/${created.order.id}/pay`);
    const token = created.customer?.token;
    assert.ok(token !== undefined);
    numbers.push(valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token })).number ?? 0);
  }
  assert.deepEqual(numbers, [1, 2, 3]);
});

test('the card entries: the scoped secret key PATCHes them, absolute and harmless twice; other entries are refused', async () => {
  const { entryId, variantId } = SEED.cards.normal;
  const patch: MenuEntryPatch = {
    prices: { variants: [{ variantId, priceCents: 1350 }] },
    availability: { kind: 'unavailable', reason: 'Durant la quina' },
  };
  const updated = valueOf(await client.updateMenuEntry({ eventId, entryId, patch, secretKey: MOCK_SECRET_KEY }));
  assert.equal(updated.variants[0]?.priceCents, 1350);
  assert.deepEqual(updated.availability, { kind: 'unavailable', reason: 'Durant la quina' });
  const again = valueOf(await client.updateMenuEntry({ eventId, entryId, patch, secretKey: MOCK_SECRET_KEY }));
  assert.equal(again.updatedAt, updated.updatedAt);
  const birra = await menuEntry('Birra');
  assert.equal(problemCode(await client.updateMenuEntry({ eventId, entryId: birra.id, patch: { availability: { kind: 'soldOut' } }, secretKey: MOCK_SECRET_KEY })), 'forbidden');
  assert.equal(problemCode(await client.updateMenuEntry({ eventId, entryId, patch: { availability: { kind: 'available' } }, secretKey: 'csk_wrong' })), 'unauthorized');
  assert.equal(problemCode(await place(cardOrder(entryId, variantId))), 'unavailable');
});

test('customers come with a proof signed by the mock’s cpr_ key, and GET customers/me gives it again', async () => {
  const info: unknown = await (await fetch(`${mock.origin}/_mock`)).json();
  assert.ok(typeof info === 'object' && info !== null && 'proofKey' in info);
  assert.equal(info.proofKey, MOCK_PROOF_KEY);

  const first = valueOf(await place(await birraOrder()));
  const customer = first.customer;
  assert.ok(customer !== undefined);
  assert.ok(await verifyCustomerProof(MOCK_PROOF_KEY, eventId, customer.customerId, customer.customerProof));
  assert.equal(await verifyCustomerProof(MOCK_PROOF_KEY, 'evt_other', customer.customerId, customer.customerProof), false);
  const me = valueOf(await client.getMyCustomer({ eventId, customerToken: customer.token }));
  assert.deepEqual(me, { customerId: customer.customerId, customerProof: customer.customerProof });
  const second = valueOf(await place(await birraOrder({ paymentChoice: 'payNow' }), customer.token));
  assert.equal(second.customer, undefined);

  const issued = valueOf(await client.createCustomer({ eventId, idempotencyKey: key() }));
  assert.notEqual(issued.customerId, customer.customerId);
  assert.ok(await verifyCustomerProof(MOCK_PROOF_KEY, eventId, issued.customerId, issued.customerProof));
  assert.equal(problemCode(await client.getMyCustomer({ eventId, customerToken: 'ct_0000000000000000000000000000000z' })), 'unauthorized');
});

test('paying now under Stripe’s 0,50 € minimum is amountTooLow; the same order at handover is placed', async () => {
  const { entryId, variantId } = SEED.cards.special;
  const patch: MenuEntryPatch = { prices: { variants: [{ variantId, priceCents: 40 }] } };
  valueOf(await client.updateMenuEntry({ eventId, entryId, patch, secretKey: MOCK_SECRET_KEY }));
  const order = { ...cardOrder(entryId, variantId), expectedTotalCents: 40 };
  const refused = await place(order);
  assert.equal(problemCode(refused), 'amountTooLow');
  assert.ok(!refused.ok && refused.error.kind === 'problem' && refused.error.problem.code === 'amountTooLow');
  assert.equal(refused.error.problem.minimumCents, 50);
  assert.equal(refused.error.problem.httpStatus, 422);
  assert.equal(valueOf(await place({ ...order, paymentChoice: 'atHandover' })).order.status, 'placed');
});

test('the control API changes any entry as a manager would: a price, an option sold out, sold out, back', async () => {
  const birra = await menuEntry('Birra');
  const [daura] = birra.variants.slice(1);
  assert.ok(daura !== undefined);
  const priced = await control(`entries/${birra.id}`, { prices: { variants: [{ variantId: daura.id, priceCents: 300 }] } });
  assert.ok(typeof priced === 'object' && priced !== null && 'variants' in priced);
  assert.equal((await menuEntry('Birra')).variants[1]?.priceCents, 300);
  const combinat = await menuEntry('Combinat');
  const redBull = combinat.optionGroups[1]?.options.find((option) => option.name === 'Red Bull');
  assert.ok(redBull !== undefined);
  await control(`entries/${combinat.id}`, { soldOutOptionIds: [redBull.id], prices: { options: [{ optionId: redBull.id, priceDeltaCents: 150 }] } });
  const after = (await menuEntry('Combinat')).optionGroups[1]?.options.find((option) => option.id === redBull.id);
  assert.deepEqual([after?.soldOut, after?.priceDeltaCents], [true, 150]);
  await control(`entries/${birra.id}`, { availability: { kind: 'soldOut' } });
  assert.equal((await menuEntry('Birra')).availability.kind, 'soldOut');
  await control(`entries/${birra.id}`, { availability: { kind: 'available' }, prices: { variants: [{ variantId: daura.id, priceCents: 250 }] } });
  assert.equal((await menuEntry('Birra')).availability.kind, 'available');
  const refused = await fetch(`${mock.origin}/_mock/entries/${birra.id}`, { method: 'POST', body: JSON.stringify({ prices: { variants: [{ variantId: daura.id, priceCents: -1 }] } }) });
  assert.equal(refused.status, 400);
});

function cardOrder(entryId: string, variantId: string): OrderCreateInput {
  return {
    lines: [{ kind: 'menuEntry', menuEntryId: entryId, variantId, optionIds: [], quantity: 1 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: 1500,
  };
}

function until(check: () => boolean, ms = 3000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = (): void => {
      if (check()) resolve();
      else if (Date.now() - started > ms) reject(new Error('timed out waiting'));
      else setTimeout(tick, 5);
    };
    tick();
  });
}

test('the streams: the public one carries the event, the menu and the ready board; the customer one their orders', async () => {
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  assert.equal(publicEvents[0]?.type, 'snapshot');

  const created = valueOf(await place(await birraOrder()));
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const customerEvents: CustomerStreamEvent[] = [];
  const customerStream = streamCustomerOrders({ eventId, customerToken: token, handlers: { onEvent: (event) => customerEvents.push(event) } });
  await until(() => customerEvents.length === 1);
  assert.ok(customerEvents[0]?.type === 'snapshot' && customerEvents[0].orders.length === 1);

  await control(`orders/${created.order.id}/ready`);
  await control('event', { paused: true });
  await client.updateMenuEntry({ eventId, entryId: SEED.cards.special.entryId, patch: { availability: { kind: 'unavailable' } }, secretKey: MOCK_SECRET_KEY });
  await until(() => customerEvents.some((event) => event.type === 'order.ready'));
  await until(() => publicEvents.some((event) => event.type === 'menu.entry_updated'));
  const types = publicEvents.map((event) => event.type);
  assert.ok(types.includes('ready_board.updated'));
  assert.ok(types.includes('event.updated'));
  const ready = publicEvents.findLast((event) => event.type === 'ready_board.updated');
  assert.ok(ready?.type === 'ready_board.updated' && ready.readyBoard.ready.includes(1));

  // A reset ends both streams; they reconnect and start over from a snapshot.
  await control('reset');
  await until(() => publicEvents.filter((event) => event.type === 'snapshot').length === 2);
  publicStream.close();
  customerStream.close();
});

test('CORS: localhost and quina.barrakudesbegur.org, with a day-long preflight', async () => {
  const preflight = await fetch(`${mock.origin}/v1/events/${eventId}/orders`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://quina.barrakudesbegur.org', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://quina.barrakudesbegur.org');
  assert.equal(preflight.headers.get('Access-Control-Max-Age'), '86400');
  assert.match(preflight.headers.get('Access-Control-Allow-Headers') ?? '', /Idempotency-Key/u);
  const other = await fetch(`${mock.origin}/v1/events/${eventId}`, { headers: { Origin: 'https://evil.example', 'Comandes-Client': MOCK_CLIENT_KEY } });
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
  const local = await fetch(`${mock.origin}/v1/events/${eventId}`, { headers: { Origin: 'http://localhost:5174', 'Comandes-Client': MOCK_CLIENT_KEY } });
  assert.equal(local.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5174');
});

test('shared stock: Nestea sold as a Refresc and as a Combinat’s mixer takes from one count, refused in order, given back', async () => {
  const nesteaOf = async () => {
    const refresc = await menuEntry('Refresc');
    const combinat = await menuEntry('Combinat');
    const variant = refresc.variants.find((candidate) => candidate.name === 'Nestea');
    const option = combinat.optionGroups[1]?.options.find((candidate) => candidate.name === 'Nestea');
    const gin = combinat.optionGroups[0]?.options.find((candidate) => candidate.name === 'Ginebra');
    assert.ok(variant !== undefined && option !== undefined && gin !== undefined);
    return { refresc, combinat, variant, option, gin };
  };
  const first = await nesteaOf();
  assert.deepEqual([first.variant.stockLink?.stockItemId, first.variant.soldOut, first.variant.remaining], [SEED.stock.nestea, false, undefined], '25 left: no count shown');
  await control(`stock/${SEED.stock.nestea}`, { remaining: 2 });
  const two = await nesteaOf();
  assert.deepEqual([two.variant.remaining, two.option.remaining], [2, 2], '«Queden 2» on both');
  const refrescLine: OrderLineInput = { kind: 'menuEntry', menuEntryId: two.refresc.id, variantId: two.variant.id, optionIds: [], quantity: 1 };
  const combinatLine = (quantity: number): OrderLineInput => ({
    kind: 'menuEntry',
    menuEntryId: two.combinat.id,
    variantId: two.combinat.variants[0]?.id ?? '',
    optionIds: [two.gin.id, two.option.id],
    quantity,
  });
  const refused = await place({ lines: [refrescLine, combinatLine(2)], handover: { kind: 'pickup' }, paymentChoice: 'atHandover', expectedTotalCents: 1200 });
  assert.ok(!refused.ok && refused.error.kind === 'problem');
  assert.deepEqual(
    refused.error.problem.code === 'optionSoldOut' ? [refused.error.problem.optionId, refused.error.problem.remaining, refused.error.problem.requested] : refused.error.problem.code,
    [two.option.id, 1, 2],
    'the Refresc took 1 of the 2 first',
  );
  const placed = valueOf(await place({ lines: [refrescLine, combinatLine(1)], handover: { kind: 'pickup' }, paymentChoice: 'atHandover', expectedTotalCents: 700 }));
  const none = await nesteaOf();
  assert.deepEqual([none.variant.soldOut, none.variant.remaining, none.option.soldOut, none.option.soldOutCause, none.option.remaining], [true, 0, true, 'stock', 0]);
  const soldOut = await place({ lines: [refrescLine], handover: { kind: 'pickup' }, paymentChoice: 'atHandover', expectedTotalCents: 200 });
  assert.ok(!soldOut.ok && soldOut.error.kind === 'problem' && soldOut.error.problem.code === 'soldOut');
  assert.equal(soldOut.error.problem.variantId, two.variant.id);
  assert.deepEqual(none.combinat.suggestions?.map((pick) => pick.label), ['Gintònic', 'Roncola', 'Vodka llimona', 'Whisky-cola']);
  await control(`orders/${placed.order.id}/cancel`);
  assert.deepEqual((await nesteaOf()).variant.remaining, 2, 'the cancelled order gave its 2 back');
  // Above 5 the phone sees no count; comandes still refuses with the exact one.
  await control(`stock/${SEED.stock.nestea}`, { remaining: 7 });
  const many = await place({ lines: [combinatLine(8)], handover: { kind: 'pickup' }, paymentChoice: 'payNow', expectedTotalCents: 4000 });
  assert.ok(!many.ok && many.error.kind === 'problem' && many.error.problem.code === 'optionSoldOut');
  assert.deepEqual([many.error.problem.remaining, many.error.problem.stockItemId], [7, SEED.stock.nestea]);
});

test('a card’s ticket starts ready at «Cartrons», which prepares nothing', async () => {
  const { entryId, variantId } = SEED.cards.normal;
  const order = valueOf(await place({ ...cardOrder(entryId, variantId), paymentChoice: 'atHandover' })).order;
  assert.deepEqual(order.tickets.map((ticket) => [ticket.stationId, ticket.status]), [[SEED.stations.cartrons, 'ready']]);
});

test('the venue map: 25 tables A1–E5 in five long tables, the prizes, the stage and the bar, as GET /tables has it', async () => {
  const tables = valueOf(await client.listTables({ eventId }));
  const labels = ['A', 'B', 'C', 'D', 'E'].flatMap((column) => [1, 2, 3, 4, 5].map((row) => `${column}${String(row)}`));
  assert.deepEqual(
    tables.tables.map((table) => table.label),
    labels,
    'sorted by label',
  );
  assert.deepEqual([tables.areas, tables.version], [[], 1]);
  const ids = tables.tables.map((table) => table.id);
  assert.equal(new Set(ids).size, 25);
  assert.ok(ids.every((id) => TABLE_ID_PATTERN.test(id)));
  assert.deepEqual(Object.entries(SEED.tables).map(([, label]) => label), labels, 'SEED.tables, column by column');
  const map = tables.map;
  assert.deepEqual([map.width, map.height, map.areas], [360, 388, []]);
  assert.deepEqual(map.tables.map((table) => table.id).toSorted(), ids.toSorted());
  assert.ok(map.tables.every((table) => table.shape === 'rect' && table.rotation === 0 && table.width === 56 && table.height === 52));
  assert.deepEqual(new Set(map.tables.map((table) => table.x)), new Set([40, 110, 180, 250, 320]));
  assert.deepEqual(new Set(map.tables.map((table) => table.y)), new Set([90, 142, 194, 246, 298]));
  const at = (id: string) => map.tables.find((table) => table.id === id);
  assert.deepEqual([at('k7m2q')?.x, at('k7m2q')?.y, SEED.tables.k7m2q], [110, 194, 'B3']);
  assert.deepEqual([at('3hx9d')?.x, at('3hx9d')?.y, SEED.tables['3hx9d']], [250, 246, 'D4']);
  assert.deepEqual(
    map.landmarks.map(({ id: _id, ...landmark }) => landmark),
    [
      { label: 'Premis', icon: 'prizes', x: 92, y: 28, width: 168, height: 40 },
      { label: 'Escenari', icon: 'stage', x: 268, y: 28, width: 168, height: 40 },
      { label: 'Barra', icon: 'bar', x: 180, y: 360, width: 344, height: 40 },
    ],
  );
});

test('a venue map change: tables removed and renamed, its version up, venue_map.updated on the public stream, no webhook', async () => {
  const events: PublicStreamEvent[] = [];
  const stream = streamEvent({ eventId, handlers: { onEvent: (event) => events.push(event) } });
  await until(() => events.length === 1);
  const first = events[0];
  assert.ok(first?.type === 'snapshot');
  assert.equal(first.venueMapVersion, 1);

  const answered = await control('venue-map', { remove: ['j3c7d'], rename: { k7m2q: 'Taula B3' } });
  assert.ok(typeof answered === 'object' && answered !== null && 'version' in answered);
  assert.equal(answered.version, 2);
  const tables = valueOf(await client.listTables({ eventId }));
  assert.equal(tables.version, 2);
  assert.equal(tables.tables.length, 24);
  assert.equal(tables.tables.find((table) => table.id === 'k7m2q')?.label, 'Taula B3');
  assert.equal(tables.tables.at(-1)?.id, 'k7m2q', 'sorted by its new label');
  assert.ok(!tables.tables.some((table) => table.id === 'j3c7d'));
  assert.equal(tables.map.tables.length, 24);
  assert.ok(!tables.map.tables.some((table) => table.id === 'j3c7d'));
  await until(() => events.some((event) => event.type === 'venue_map.updated'));
  const changed = events.find((event) => event.type === 'venue_map.updated');
  assert.ok(changed?.type === 'venue_map.updated');
  assert.equal(changed.version, 2);
  stream.close();

  const fresh: PublicStreamEvent[] = [];
  const again = streamEvent({ eventId, handlers: { onEvent: (event) => fresh.push(event) } });
  await until(() => fresh.length === 1);
  assert.ok(fresh[0]?.type === 'snapshot');
  assert.equal(fresh[0].venueMapVersion, 2, 'a fresh connection’s snapshot has the map’s version');
  again.close();

  assert.equal(problemCode(await place(await birraOrder({ handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'j3c7d' } } }))), 'unknownTable');
  await control('venue-map');
  assert.equal(valueOf(await client.listTables({ eventId })).version, 3, 'an empty change bumps it too');
  for (const refused of [{ remove: ['zzzzz'] }, { rename: { j3c7d: 'E5' } }, { rename: { k7m2q: 'B4' } }, { rename: { k7m2q: ' ' } }, { remove: ['NOPE!'] }]) {
    const response = await fetch(`${mock.origin}/_mock/venue-map`, { method: 'POST', body: JSON.stringify(refused) });
    assert.equal(response.status, 400, JSON.stringify(refused));
  }
  assert.equal(valueOf(await client.listTables({ eventId })).version, 3, 'a refused change changes nothing');
  assert.equal(webhookBody({ seq: 5, at: '2026-12-27T20:00:00.000Z', kind: 'venueMap', version: 2 }, eventId), null);

  await control('reset');
  const reset = valueOf(await client.listTables({ eventId }));
  assert.deepEqual([reset.version, reset.tables.length, reset.map.tables.length], [1, 25, 25]);
});

test('a category change: menu.category_updated on the public stream (replayed on Last-Event-ID), the menu in its new order, no webhook; the same values send nothing', async () => {
  const menu = valueOf(await client.getMenu({ eventId }));
  const begudes = menu.categories.find((category) => category.name === 'Begudes');
  assert.ok(begudes?.icon !== undefined);
  assert.match(begudes.icon.url, /\/icons\/icon-copa\.svg$/u);
  const events: PublicStreamEvent[] = [];
  const stream = streamEvent({ eventId, handlers: { onEvent: (event) => events.push(event) } });
  await until(() => events.length === 1);
  const from = events[0]?.seq;
  assert.ok(from !== undefined);

  const answered = await control(`categories/${begudes.id}`, { name: 'Beure', sortOrder: 5, icon: 'icon-refresc' });
  assert.ok(typeof answered === 'object' && answered !== null && 'name' in answered);
  assert.equal(answered.name, 'Beure');
  await until(() => events.some((event) => event.type === 'menu.category_updated'));
  const changed = events.find((event) => event.type === 'menu.category_updated');
  assert.ok(changed?.type === 'menu.category_updated');
  assert.deepEqual(
    { ...changed.category, icon: changed.category.icon?.url.replace(mock.origin, '') },
    { id: begudes.id, name: 'Beure', sortOrder: 5, tone: 'drink', icon: '/icons/icon-refresc.svg' },
  );
  const after = valueOf(await client.getMenu({ eventId }));
  assert.deepEqual(after.categories.map((category) => category.name), ['Menjar', 'Cartrons', 'Beure'], 'in their new order');
  assert.equal(after.entries.length, menu.entries.length, 'its entries stay');

  await control(`categories/${begudes.id}`, { name: 'Beure', icon: 'icon-refresc' });
  await control(`categories/${begudes.id}`, { tone: null });
  const categoryEvents = () => events.filter((event) => event.type === 'menu.category_updated');
  await until(() => categoryEvents().some((event) => event.category.tone === undefined));
  assert.equal(categoryEvents().length, 2, 'the same values again sent nothing; null took the tone off');
  stream.close();

  const replayed: PublicStreamEvent[] = [];
  const again = streamEvent({ eventId, lastEventId: String(from), handlers: { onEvent: (event) => replayed.push(event) } });
  await until(() => replayed.filter((event) => event.type === 'menu.category_updated').length === 2);
  assert.ok(!replayed.some((event) => event.type === 'snapshot'), 'resumed, not started over');
  again.close();

  assert.equal(
    webhookBody({ seq: 5, at: '2026-12-27T20:00:00.000Z', kind: 'category', category: begudes, customersSee: true }, eventId),
    null,
  );
  for (const [route, refused, status] of [
    ['categories/cat_nope', { name: 'X' }, 404],
    [`categories/${begudes.id}`, { name: ' ' }, 400],
    [`categories/${begudes.id}`, { tone: 'wine' }, 400],
    [`categories/${begudes.id}`, { icon: '../secret' }, 400],
  ] as const) {
    const response = await fetch(`${mock.origin}/_mock/${route}`, { method: 'POST', body: JSON.stringify(refused) });
    assert.equal(response.status, status, JSON.stringify(refused));
  }
});

// ---- orders handed over in parts (comandes ADR 0010) ----------------------------------------------------------------

async function line(name: string, quantity = 1, variantName?: string): Promise<{ input: OrderLineInput; cents: number }> {
  const entry = await menuEntry(name);
  const variant = variantName === undefined ? entry.variants[0] : entry.variants.find((candidate) => candidate.name === variantName);
  assert.ok(variant !== undefined);
  return { input: { kind: 'menuEntry', menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity }, cents: variant.priceCents * quantity };
}

async function partsOrder(lines: readonly { input: OrderLineInput; cents: number }[], handover: OrderCreateInput['handover'] = { kind: 'pickup' }) {
  return valueOf(
    await place({ lines: lines.map((one) => one.input), handover, paymentChoice: 'atHandover', expectedTotalCents: lines.reduce((sum, one) => sum + one.cents, 0) }),
  );
}

test('a pickup in parts: each line ready and collected on its own, as order.updated; the whole moves as order.ready and order.handed_over; the board follows', async () => {
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  const created = await partsOrder([await line('Birra', 2), await line('Bikini'), await line('Cartró normal')]);
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const [birra, bikini, card] = created.order.lines.map((one) => one.kind === 'menuEntry' ? one : assert.fail('a menu line'));
  assert.ok(birra !== undefined && bikini !== undefined && card !== undefined);
  assert.deepEqual([birra.readyAt, bikini.readyAt, card.readyAt], [undefined, undefined, created.order.placedAt], 'a card is ready as it is placed');
  assert.equal(created.order.status, 'placed');
  assert.deepEqual(created.order.tickets.map((ticket) => [ticket.status, ticket.lineIds]), [['preparing', [birra.id, bikini.id]], ['ready', [card.id]]]);
  const events: CustomerStreamEvent[] = [];
  const stream = streamCustomerOrders({ eventId, customerToken: token, handlers: { onEvent: (event) => events.push(event) } });
  await until(() => events.length === 1);

  await control(`orders/${created.order.id}/ready`, { lineIds: [birra.id] });
  await until(() => events.length === 2);
  const partReady = events[1];
  assert.ok(partReady?.type === 'order.updated', 'a part ready: order.updated');
  assert.equal(partReady.order.status, 'placed');
  assert.ok(partReady.order.lines[0]?.kind === 'menuEntry' && partReady.order.lines[0].readyAt !== undefined);

  await control(`orders/${created.order.id}/handed-over`, { lineIds: [birra.id, card.id] });
  await until(() => events.length === 3);
  const collected = events[2];
  assert.ok(collected?.type === 'order.updated', 'a part collected: order.updated');
  assert.deepEqual(collected.order.lines.map((one) => one.kind === 'menuEntry' && one.handedOver !== undefined), [true, false, true]);
  assert.deepEqual(collected.order.tickets.map((ticket) => [ticket.stationId, ticket.lineIds]), [[SEED.stations.barra, [bikini.id]]], 'only what is left; the card’s ticket is gone');
  assert.equal(problemCode(await client.cancelOrder({ eventId, orderId: created.order.id, customerToken: token, version: collected.order.version })), 'forbidden', 'part of it is theirs: only a manager cancels');

  await control(`orders/${created.order.id}/ready`);
  await control(`orders/${created.order.id}/handed-over`);
  await until(() => events.length === 5);
  assert.deepEqual(events.slice(3).map((event) => [event.type, event.type === 'snapshot' || event.type === 'unknown' ? null : event.order.status]), [
    ['order.ready', 'ready'],
    ['order.handed_over', 'handedOver'],
  ]);
  // The board comes on the public stream, its own connection: having the customer's last event says nothing about it
  // (under load it came later, and the board was read one change short).
  const boardOf = () => publicEvents.flatMap((event) => (event.type === 'ready_board.updated' ? [event.change.kind] : []));
  await until(() => boardOf().length >= 4);
  const board = boardOf();
  const n = created.order.number ?? 0;
  assert.deepEqual(board, ['ready', 'preparing', 'ready', 'gone'], `the ${String(n)}: ready with the card waiting, preparing once collected, ready, gone`);
  stream.close();
  publicStream.close();
});

test('a delivery in parts: taken with a part ready, the taken mark dropped when that part is handed over, taken again for the rest', async () => {
  const created = await partsOrder([await line('Birra'), await line('Bikini')], { kind: 'delivery', destination: { kind: 'table', tableId: Object.keys(SEED.tables)[0] ?? '' } });
  const id = created.order.id;
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const read = async () => valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));
  const [birra, bikini] = created.order.lines;
  assert.ok(birra !== undefined && bikini !== undefined && birra.kind === 'menuEntry' && bikini.kind === 'menuEntry');
  const notReady = await control(`orders/${id}/taken`);
  assert.ok(typeof notReady === 'object' && notReady !== null && 'code' in notReady);
  assert.equal(notReady.code, 'invalidTransition', 'nothing ready to bring');
  await control(`orders/${id}/ready`, { lineIds: [birra.id] });
  await control(`orders/${id}/taken`);
  let order = await read();
  assert.deepEqual([order.status, order.taken !== undefined], ['placed', true], 'taken while only a part is ready');
  await control(`orders/${id}/handed-over`);
  order = await read();
  assert.deepEqual([order.status, order.taken], ['placed', undefined], 'the part brought: the taken mark goes');
  assert.ok(order.lines[0]?.kind === 'menuEntry' && order.lines[0].handedOver?.at !== undefined);
  const again = await control(`orders/${id}/handed-over`, { lineIds: [birra.id] });
  assert.ok(typeof again === 'object' && again !== null && 'lineId' in again);
  assert.equal(again.lineId, birra.id, 'a line already handed over: refused, naming it');
  await control(`orders/${id}/unready`, { lineIds: [bikini.id] });
  assert.equal((await read()).version, order.version, 'nothing ready to undo: harmless, nothing sent');
  await control(`orders/${id}/ready`);
  await control(`orders/${id}/taken`);
  order = await read();
  assert.deepEqual([order.status, order.taken !== undefined], ['ready', true]);
  await control(`orders/${id}/handed-over`);
  order = await read();
  assert.deepEqual([order.status, order.handedOverAt !== undefined, order.tickets], ['handedOver', true, []]);
});

test('a member cancels the rest after a part was handed over: only the rest goes back to stock, shared items included', async () => {
  await control(`stock/${SEED.stock.nestea}`, { remaining: 7 });
  const created = await partsOrder([await line('Refresc', 2, 'Nestea'), await line('Refresc', 3, 'Nestea')]);
  const [first] = created.order.lines;
  assert.ok(first?.kind === 'menuEntry');
  const nestea = async () => (await menuEntry('Refresc')).variants.find((variant) => variant.name === 'Nestea')?.remaining;
  assert.equal(await nestea(), 2);
  await control(`orders/${created.order.id}/ready`, { lineIds: [first.id] });
  await control(`orders/${created.order.id}/handed-over`, { lineIds: [first.id] });
  await control(`orders/${created.order.id}/cancel`);
  assert.equal(await nestea(), 5, 'the 3 not handed over came back; the 2 the customer has did not');
});

// ---- line names, price labels and lines taken by members (comandes 6aebd48: ADR 0011, 0013, 0012) -------------------

/** A pick of `name` by its variant's and options' names, and what it costs. */
async function pickOf(name: string, quantity: number, variantName?: string, optionNames: readonly string[] = []): Promise<{ input: OrderLineInput; cents: number }> {
  const entry = await menuEntry(name);
  const variant = variantName === undefined ? entry.variants[0] : entry.variants.find((candidate) => candidate.name === variantName);
  assert.ok(variant !== undefined, `${name} · ${variantName ?? 'its variant'}`);
  const options = optionNames.map((optionName) => {
    const option = entry.optionGroups.flatMap((group) => group.options).find((candidate) => candidate.name === optionName);
    assert.ok(option !== undefined, optionName);
    return option;
  });
  const unit = variant.priceCents + options.reduce((sum, option) => sum + option.priceDeltaCents, 0);
  return {
    input: { kind: 'menuEntry', menuEntryId: entry.id, variantId: variant.id, optionIds: options.map((option) => option.id), quantity },
    cents: unit * quantity,
  };
}

test('line names: the menu carries comandes’s, and each placed line keeps its name and the picks it doesn’t say', async () => {
  const birra = await menuEntry('Birra');
  assert.deepEqual(birra.lineName, { one: 'Birra', other: 'Birres' });
  assert.deepEqual(birra.variants.map((variant) => variant.lineName?.other), ['Estrelles', 'Daures']);
  assert.equal((await menuEntry('Crispetes')).lineName, undefined, 'no name of its own: the product’s');
  const combinat = await menuEntry('Combinat');
  assert.deepEqual(combinat.combinations[0]?.lineName, { one: 'Gintònic', other: 'Gintònics' });
  assert.deepEqual(combinat.optionGroups[0]?.options.find((option) => option.name === 'Rom')?.lineName, { one: 'Combinat de rom', other: 'Combinats de rom' });

  const lines = [
    await pickOf('Birra', 2, 'Estrella'),
    await pickOf('Bikini', 1, 'Pernil'),
    await pickOf('Combinat', 2, undefined, ['Ginebra', 'Tònica']),
    await pickOf('Combinat', 1, undefined, ['Rom', 'Fanta Taronja']),
    await pickOf('Refresc', 3, 'Coca-Cola'),
    await pickOf('Crispetes', 2),
    await pickOf('Cartró normal', 2),
  ];
  // Paid now: more than the unpaid limit allows at handover.
  const created = valueOf(
    await place({ lines: lines.map((one) => one.input), handover: { kind: 'pickup' }, paymentChoice: 'payNow', expectedTotalCents: lines.reduce((sum, one) => sum + one.cents, 0) }),
  );
  assert.deepEqual(
    created.order.lines.map((line) => (line.kind === 'menuEntry' ? [line.lineName, line.otherPicks, line.priceLabel] : null)),
    [
      [{ one: 'Estrella', other: 'Estrelles' }, [], undefined],
      [{ one: 'Bikini de pernil', other: 'Bikinis de pernil' }, [], undefined],
      [{ one: 'Gintònic', other: 'Gintònics' }, [], undefined],
      [{ one: 'Combinat de rom', other: 'Combinats de rom' }, ['Fanta Taronja'], undefined],
      [{ one: 'Coca-Cola', other: 'Coca-Coles' }, [], undefined],
      [{ one: 'Crispetes', other: 'Crispetes' }, [], undefined],
      [{ one: 'Cartró normal', other: 'Cartrons normals' }, [], undefined],
    ],
  );
});

test('price labels: set and taken off in the same PATCH as the price (one menu.entry_updated), kept on lines, checked at placing', async () => {
  const { entryId, variantId } = SEED.cards.normal;
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  const patch: MenuEntryPatch = { prices: { variants: [{ variantId, priceCents: 1350 }] }, priceLabel: '  Des de la Quina 3 ' };
  const updated = valueOf(await client.updateMenuEntry({ eventId, entryId, patch, secretKey: MOCK_SECRET_KEY }));
  assert.deepEqual([updated.variants[0]?.priceCents, updated.priceLabel], [1350, 'Des de la Quina 3'], 'trimmed');
  await until(() => publicEvents.some((event) => event.type === 'menu.entry_updated'));
  assert.equal(publicEvents.filter((event) => event.type === 'menu.entry_updated').length, 1, 'one change');
  publicStream.close();

  const card = (expectedPriceLabel?: string | null): OrderCreateInput => ({
    lines: [{ kind: 'menuEntry', menuEntryId: entryId, variantId, optionIds: [], quantity: 2, ...(expectedPriceLabel === undefined ? {} : { expectedPriceLabel }) }],
    handover: { kind: 'pickup' },
    paymentChoice: 'atHandover',
    expectedTotalCents: 2700,
  });
  const stale = await place(card(null));
  assert.ok(!stale.ok && stale.error.kind === 'problem' && stale.error.problem.code === 'priceChanged');
  assert.equal(stale.error.problem.httpStatus, 409);
  assert.deepEqual(
    [stale.error.problem.totalCents, stale.error.problem.expectedTotalCents, stale.error.problem.lines],
    [2700, 2700, [{ lineIndex: 0, menuEntryId: entryId, unitPriceCents: 1350, priceLabel: 'Des de la Quina 3' }]],
    'the total is the same: only the label tells',
  );
  const placed = valueOf(await place(card('Des de la Quina 3')));
  assert.ok(placed.order.lines[0]?.kind === 'menuEntry');
  assert.equal(placed.order.lines[0].priceLabel, 'Des de la Quina 3', 'kept on the line');
  valueOf(await place(card())).order.lines.forEach((line) => {
    assert.ok(line.kind === 'menuEntry' && line.priceLabel === 'Des de la Quina 3', 'no expected label: not checked');
  });

  // The control API takes it too; null takes it off.
  const off = await control(`entries/${entryId}`, { priceLabel: null });
  assert.ok(typeof off === 'object' && off !== null && !('priceLabel' in off));
  const relabelled = await place(card('Des de la Quina 3'));
  assert.ok(!relabelled.ok && relabelled.error.kind === 'problem' && relabelled.error.problem.code === 'priceChanged');
  assert.deepEqual(relabelled.error.problem.lines, [{ lineIndex: 0, menuEntryId: entryId, unitPriceCents: 1350 }], 'no label now');
  const empty = await fetch(`${mock.origin}/_mock/entries/${entryId}`, { method: 'POST', body: JSON.stringify({ priceLabel: '  ' }) });
  assert.equal(empty.status, 400, 'a blank label is refused');
});

test('lines taken by members (ADR 0012): a take marks the ready lines, a handover clears what the member carried and didn’t hand over, undoing ready clears it', async () => {
  const OTHER = 'mem_01kdgc5m00000000000000ther';
  const created = await partsOrder([await line('Birra'), await line('Aigua'), await line('Clara'), await line('Bikini')], {
    kind: 'delivery',
    destination: { kind: 'table', tableId: 'k7m2q' },
  });
  const id = created.order.id;
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const ids = created.order.lines.map((one) => one.kind === 'menuEntry' ? one.id : assert.fail('a menu line'));
  const [birra = '', aigua = '', clara = '', bikini = ''] = ids;
  const read = async () => valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));
  const carriers = async () => (await read()).lines.map((one) => (one.kind === 'menuEntry' ? (one.taken?.memberId ?? null) : null));
  const stages = async () => {
    const order = await read();
    return order.lines.map((one) => lineStage(order, one));
  };

  await control(`orders/${id}/ready`, { lineIds: [birra, aigua, clara] });
  const notReady = await control(`orders/${id}/taken`, { lineIds: [birra, bikini] });
  assert.ok(typeof notReady === 'object' && notReady !== null && 'lineId' in notReady && 'code' in notReady);
  assert.deepEqual([notReady.code, notReady.lineId], ['invalidTransition', bikini], 'a line not ready: refused, naming it');
  await control(`orders/${id}/taken`, { lineIds: [birra, clara] });
  let order = await read();
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, null, MOCK_MEMBER_ID, null], 'only the lines named');
  assert.deepEqual(order.taken?.memberId, MOCK_MEMBER_ID, 'the order’s: the latest line’s');
  assert.deepEqual(await stages(), ['taken', 'ready', 'taken', 'preparing']);

  await control(`orders/${id}/taken`, { memberId: OTHER });
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, OTHER, MOCK_MEMBER_ID, null], 'another member takes what nobody carries');
  order = await read();
  assert.equal(order.taken?.memberId, OTHER, 'the latest take');

  await control(`orders/${id}/handed-over`, { lineIds: [birra] });
  order = await read();
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, OTHER, null, null], 'the beer keeps who brought it; the clara is to bring again; the other’s stays');
  assert.deepEqual(await stages(), ['handedOver', 'taken', 'ready', 'preparing']);
  assert.equal(order.taken?.memberId, OTHER);

  await control(`orders/${id}/unready`, { lineIds: [aigua] });
  order = await read();
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, null, null, null], 'ready no more: carried by nobody');
  assert.equal(order.taken, undefined, 'nothing still to hand over is carried');

  await control(`orders/${id}/taken`);
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, null, MOCK_MEMBER_ID, null], 'a take without lines: the ready ones nobody carries');
  await control(`orders/${id}/taken`, { memberId: OTHER });
  assert.deepEqual(await carriers(), [MOCK_MEMBER_ID, null, OTHER, null], 'all carried: the take moves them (the order was stuck)');
  const again = await read();
  await control(`orders/${id}/taken`, { memberId: OTHER });
  assert.equal((await read()).version, again.version, 'taking what one carries already: harmless, nothing sent');

  await control(`orders/${id}/ready`);
  await control(`orders/${id}/handed-over`);
  order = await read();
  assert.deepEqual([order.status, order.taken], ['handedOver', undefined]);
});

// ---- comandes 18b3e12: off sale to customers only, pickups with where the customer is, brought instead (ADR 0014) ----

/** A control step's HTTP status and body, for its refusals. */
async function controlAnswer(route: string, body: unknown = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${mock.origin}/_mock/${route}`, { method: 'POST', body: JSON.stringify(body) });
  const value: unknown = await response.json();
  assert.ok(typeof value === 'object' && value !== null);
  return { status: response.status, body: { ...value } };
}

test('off sale to customers only (D496): the PATCH keeps `audience`, the menu and the public stream carry it, a customer is refused 409 with the reason', async () => {
  const { entryId, variantId } = SEED.cards.special;
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  const offSale = { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' } as const;
  const updated = valueOf(await client.updateMenuEntry({ eventId, entryId, patch: { availability: offSale }, secretKey: MOCK_SECRET_KEY }));
  assert.deepEqual(updated.availability, offSale);
  assert.deepEqual((await menuEntry('Cartró especial')).availability, offSale);
  await until(() => publicEvents.some((event) => event.type === 'menu.entry_updated'));
  const sent = publicEvents.find((event) => event.type === 'menu.entry_updated');
  assert.ok(sent?.type === 'menu.entry_updated');
  assert.deepEqual(sent.entry.availability, offSale);
  publicStream.close();

  const refused = await place({ ...cardOrder(entryId, variantId), expectedTotalCents: 500 });
  assert.ok(!refused.ok && refused.error.kind === 'problem' && refused.error.problem.code === 'unavailable');
  assert.equal(refused.error.problem.httpStatus, 409);
  assert.deepEqual([refused.error.problem.menuEntryId, refused.error.problem.reason], [entryId, 'Durant la quina']);
  // Off sale to everyone (no audience) refuses customers the same way; the control API takes `audience` too.
  await control(`entries/${entryId}`, { availability: { kind: 'unavailable' } });
  assert.deepEqual((await menuEntry('Cartró especial')).availability, { kind: 'unavailable' });
  assert.equal(problemCode(await place({ ...cardOrder(entryId, variantId), expectedTotalCents: 500 })), 'unavailable');
  await control(`entries/${entryId}`, { availability: { kind: 'unavailable', audience: 'customers' } });
  assert.deepEqual((await menuEntry('Cartró especial')).availability, { kind: 'unavailable', audience: 'customers' });
  // Back on sale: `available` clears it.
  valueOf(await client.updateMenuEntry({ eventId, entryId, patch: { availability: { kind: 'available' } }, secretKey: MOCK_SECRET_KEY }));
  assert.deepEqual((await menuEntry('Cartró especial')).availability, { kind: 'available' });
  assert.equal(valueOf(await place({ ...cardOrder(entryId, variantId), expectedTotalCents: 500 })).order.status, 'awaitingPayment');
  const wrong = await fetch(`${mock.origin}/_mock/entries/${entryId}`, { method: 'POST', body: JSON.stringify({ availability: { kind: 'unavailable', audience: 'members' } }) });
  assert.equal(wrong.status, 400, 'customers is the only audience');
});

test('a pickup says where the customer will be: a table (its label kept), a place (trimmed), none; an unknown table is unknownTable', async () => {
  const atTable = valueOf(await place(await birraOrder({ handover: { kind: 'pickup', destination: { kind: 'table', tableId: 'k7m2q' } } })));
  assert.deepEqual(atTable.order.handover, { kind: 'pickup', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } });
  const atPlace = valueOf(await place(await birraOrder({ handover: { kind: 'pickup', destination: { kind: 'place', place: '  Al costat de l’escenari ' } } })));
  assert.deepEqual(atPlace.order.handover, { kind: 'pickup', destination: { kind: 'place', place: 'Al costat de l’escenari' } });
  const nowhere = valueOf(await place(await birraOrder()));
  assert.deepEqual(nowhere.order.handover, { kind: 'pickup' }, 'no destination: none stored');
  const unknown = await place(await birraOrder({ handover: { kind: 'pickup', destination: { kind: 'table', tableId: 'zzzzz' } } }));
  assert.ok(!unknown.ok && unknown.error.kind === 'problem' && unknown.error.problem.code === 'unknownTable');
  assert.deepEqual([unknown.error.problem.httpStatus, unknown.error.problem.tableId], [422, 'zzzzz']);
  const tooLong = await place(await birraOrder({ handover: { kind: 'pickup', destination: { kind: 'place', place: 'x'.repeat(81) } } }));
  assert.ok(!tooLong.ok, 'a place is 80 characters at most');
});

test('bring (ADR 0014): a pickup becomes a delivery to its own table, fromPickup the mock’s member; order.updated, its number gone from the board; again changes nothing', async () => {
  const publicEvents: PublicStreamEvent[] = [];
  const publicStream = streamEvent({ eventId, handlers: { onEvent: (event) => publicEvents.push(event) } });
  await until(() => publicEvents.length === 1);
  const created = await partsOrder([await line('Birra'), await line('Bikini')], { kind: 'pickup', destination: { kind: 'table', tableId: '3hx9d' } });
  const { id, number } = created.order;
  const token = created.customer?.token;
  assert.ok(token !== undefined && number !== undefined);
  const [birra] = created.order.lines;
  assert.ok(birra?.kind === 'menuEntry');
  await control(`orders/${id}/ready`, { lineIds: [birra.id] });
  await until(() => publicEvents.some((event) => event.type === 'ready_board.updated' && event.change.kind === 'ready'));
  const events: CustomerStreamEvent[] = [];
  const stream = streamCustomerOrders({ eventId, customerToken: token, handlers: { onEvent: (event) => events.push(event) } });
  await until(() => events.length === 1);
  const before = valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));

  const brought = await controlAnswer(`orders/${id}/bring`);
  assert.equal(brought.status, 200);
  const after = valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));
  assert.ok(after.handover.kind === 'delivery');
  assert.deepEqual(after.handover.destination, { kind: 'table', tableId: '3hx9d', tableLabel: 'D4' }, 'the pickup’s own');
  assert.deepEqual(after.handover.fromPickup, { memberId: MOCK_MEMBER_ID, at: after.updatedAt });
  assert.deepEqual(
    [after.number, after.status, after.paymentChoice, after.lines, after.version],
    [number, 'placed', before.paymentChoice, before.lines, before.version + 1],
    'its number, status, payment choice and lines (with their marks) stay; its version goes up',
  );
  assert.equal(after.taken, undefined, 'nobody takes it without `take`');
  await until(() => events.length === 2);
  const updated = events[1];
  assert.ok(updated?.type === 'order.updated', 'order.updated with the whole order');
  assert.deepEqual(updated.order.handover, after.handover);
  await until(() => publicEvents.some((event) => event.type === 'ready_board.updated' && event.change.kind === 'gone'));
  const gone = publicEvents.findLast((event) => event.type === 'ready_board.updated');
  assert.ok(gone?.type === 'ready_board.updated');
  assert.deepEqual([gone.change, gone.readyBoard.ready.includes(number), gone.readyBoard.preparing.includes(number)], [{ kind: 'gone', number }, false, false]);

  const again = await controlAnswer(`orders/${id}/bring`, { place: 'A la barra', take: true });
  assert.equal(again.status, 200);
  const unchanged = valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));
  assert.deepEqual(unchanged, after, 'brought already: nothing changes, nothing sent');
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(events.length, 2);

  // A delivery is never on the board, and the rest goes on as one: taken, handed over.
  await control(`orders/${id}/ready`);
  await control(`orders/${id}/taken`);
  await control(`orders/${id}/handed-over`);
  assert.equal(valueOf(await client.getOrder({ eventId, orderId: id, auth: token })).status, 'handedOver');
  stream.close();
  publicStream.close();
});

test('bring: a table or a place given replaces the pickup’s own; with `take` what’s ready is taken in the same step (order.updated, then order.taken)', async () => {
  const created = await partsOrder([await line('Birra'), await line('Bikini'), await line('Cartró normal')], { kind: 'pickup', destination: { kind: 'place', place: 'Al fons' } });
  const { id } = created.order;
  const token = created.customer?.token;
  assert.ok(token !== undefined);
  const [birra] = created.order.lines;
  assert.ok(birra?.kind === 'menuEntry');
  await control(`orders/${id}/ready`, { lineIds: [birra.id] });
  const events: CustomerStreamEvent[] = [];
  const stream = streamCustomerOrders({ eventId, customerToken: token, handlers: { onEvent: (event) => events.push(event) } });
  await until(() => events.length === 1);
  const before = valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));

  const OTHER = 'mem_01kdgc5m00000000000000ther';
  assert.equal((await controlAnswer(`orders/${id}/bring`, { tableId: 'k7m2q', take: true, memberId: OTHER })).status, 200);
  const after = valueOf(await client.getOrder({ eventId, orderId: id, auth: token }));
  assert.ok(after.handover.kind === 'delivery');
  assert.deepEqual(after.handover.destination, { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' }, 'the table given, not the place');
  assert.equal(after.handover.fromPickup?.memberId, OTHER);
  assert.deepEqual(
    after.lines.map((one) => (one.kind === 'menuEntry' ? (one.taken ?? null) : null)),
    [{ memberId: OTHER, at: after.handover.fromPickup.at }, null, { memberId: OTHER, at: after.handover.fromPickup.at }],
    'what’s ready (the beer, the card), with the same `at`; the bikini is still being made',
  );
  assert.deepEqual([after.taken?.memberId, after.status, after.version], [OTHER, 'placed', before.version + 1], 'one step: the version up once');
  await until(() => events.length === 3);
  assert.deepEqual(
    events.slice(1).map((event) => [event.type, event.type === 'snapshot' || event.type === 'unknown' ? null : event.order.version]),
    [
      ['order.updated', after.version],
      ['order.taken', after.version],
    ],
  );
  const [, switchedEvent, takenEvent] = events;
  assert.ok(switchedEvent?.type === 'order.updated' && takenEvent?.type === 'order.taken');
  assert.deepEqual(
    [takenEvent.seq - switchedEvent.seq, takenEvent.seq, after.seq],
    [2, after.seq, takenEvent.seq],
    'the board’s «gone» between the two, as comandes sends it with the first; the order’s seq is its last entry’s',
  );
  stream.close();

  // A pickup that didn't say where: the place a member is told («On és?»), trimmed.
  const nowhere = await partsOrder([await line('Aigua')]);
  const toPlace = await controlAnswer(`orders/${nowhere.order.id}/bring`, { place: ' Escenari ' });
  assert.equal(toPlace.status, 200);
  assert.deepEqual(toPlace.body['handover'], { kind: 'delivery', destination: { kind: 'place', place: 'Escenari' }, fromPickup: { memberId: MOCK_MEMBER_ID, at: toPlace.body['updatedAt'] } });
});

test('bring stamps the order and its `fromPickup` with one moment, whatever the clock does between two reads', async () => {
  // A clock a millisecond on at every read: on a busy machine (the gate, 4 Dec) two reads in one bring differed, and the
  // test above saw `fromPickup.at` a millisecond before the order's `updatedAt`.
  let ms = Date.parse('2026-12-04T11:29:40.000Z');
  const ticking = await startMock({ port: 0, designDir: null, payments: 'fake', now: () => (ms += 1) });
  try {
    const local = createComandesClient({ baseUrl: `${ticking.origin}/v1`, clientKey: MOCK_CLIENT_KEY });
    const water = valueOf(await local.getMenu({ eventId })).entries.find((entry) => entry.name === 'Aigua');
    const variant = water?.variants[0];
    assert.ok(water !== undefined && variant !== undefined);
    const lines = [{ kind: 'menuEntry' as const, menuEntryId: water.id, variantId: variant.id, optionIds: [], quantity: 1 }];
    const handover = { kind: 'pickup' as const, destination: { kind: 'place' as const, place: 'Al fons' } };
    const created = valueOf(await local.createOrder({ eventId, order: { lines, handover, paymentChoice: 'atHandover', expectedTotalCents: variant.priceCents }, idempotencyKey: key() }));
    const response = await fetch(`${ticking.origin}/_mock/orders/${created.order.id}/bring`, { method: 'POST', body: '{}' });
    assert.equal(response.status, 200);
    const order: unknown = await response.json();
    assert.ok(typeof order === 'object' && order !== null && 'updatedAt' in order && 'handover' in order);
    assert.deepEqual(order.handover, { kind: 'delivery', destination: { kind: 'place', place: 'Al fons' }, fromPickup: { memberId: MOCK_MEMBER_ID, at: order.updatedAt } });
  } finally {
    await ticking.close();
  }
});

test('bring refusals: nowhere to bring it, a table and a place, an unknown table, a delivery from the start, closed, an unknown order', async () => {
  const pickup = await partsOrder([await line('Aigua')]);
  const id = pickup.order.id;
  const token = pickup.customer?.token;
  assert.ok(token !== undefined);
  const nowhere = await controlAnswer(`orders/${id}/bring`, { take: true });
  assert.deepEqual([nowhere.status, nowhere.body['code'], nowhere.body['issues']], [400, 'validation', [{ path: ['destination'], message: 'Say where to bring it: a table or a place' }]]);
  const both = await controlAnswer(`orders/${id}/bring`, { tableId: 'k7m2q', place: 'Escenari' });
  assert.deepEqual([both.status, both.body['code']], [400, 'validation']);
  const unknown = await controlAnswer(`orders/${id}/bring`, { tableId: 'zzzzz' });
  assert.deepEqual([unknown.status, unknown.body['code'], unknown.body['tableId']], [422, 'unknownTable', 'zzzzz']);
  const badBody = await controlAnswer(`orders/${id}/bring`, { tableId: 'NOPE!', place: '' });
  assert.equal(badBody.status, 400);
  assert.deepEqual(valueOf(await client.getOrder({ eventId, orderId: id, auth: token })).handover, { kind: 'pickup' }, 'refused: unchanged');

  const delivery = await partsOrder([await line('Aigua')], { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } });
  const notAPickup = await controlAnswer(`orders/${delivery.order.id}/bring`, { tableId: 'k7m2q' });
  assert.deepEqual([notAPickup.status, notAPickup.body['code'], notAPickup.body['command']], [409, 'invalidTransition', 'bring']);

  await control(`orders/${id}/ready`);
  await control(`orders/${id}/handed-over`);
  assert.equal((await controlAnswer(`orders/${id}/bring`, { place: 'Escenari' })).status, 409, 'handed over');
  const cancelled = await partsOrder([await line('Aigua')], { kind: 'pickup', destination: { kind: 'place', place: 'Escenari' } });
  await control(`orders/${cancelled.order.id}/cancel`);
  assert.equal((await controlAnswer(`orders/${cancelled.order.id}/bring`)).status, 409, 'cancelled');
  const awaiting = valueOf(await place(await birraOrder({ paymentChoice: 'payNow', handover: { kind: 'pickup', destination: { kind: 'place', place: 'Escenari' } } })));
  assert.equal((await controlAnswer(`orders/${awaiting.order.id}/bring`)).status, 409, 'awaiting payment');
  assert.equal((await controlAnswer('orders/ord_nope/bring')).status, 404);
});
