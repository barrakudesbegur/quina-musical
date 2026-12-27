// The player's ordering store (apps/player/ordering/model.svelte.ts) with a fake comandes client: the cart kept per
// event, placing an order (one request, one key across retries, the token kept with its cookie copy), paying now,
// refusals, the optimistic cancel and its rollback, the customer stream (a skipped version reads the orders again),
// the public stream, the table link, the streams closing in the background, and paying on Redsys (P6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { AT, CONFIG, EVENT, FakeCookies, MENU, MemoryStore, PROOF, PROOF_2, TABLES, TOKEN, awaitingWith, bankTry, cartro, cervesa, combinat, fakeClient, menuOf, offline, ok, order, pizza, problem } from './fixtures.ts';
import { stickerSrc } from '../../../../../player/ordering/components/sticker.ts';
import { initialPicks, pageIllustration, productGroups } from '../../../../../player/ordering/logic/product-page.ts';
import { menuSections } from '../../../../../player/ordering/logic/menu-rows.ts';

registerSvelteModules();
const { OrderingStore } = await import('../../../../../player/ordering/model.svelte.ts');
const { ORDERING_KEY } = await import('../../../../../player/ordering/logic/persist.ts');
type Destination = import('../../../../../player/ordering/logic/table.ts').Destination;

const beer = { menuEntryId: cervesa.id, variantId: 'var_cervesa', optionIds: [] };
const pickup = { handover: { kind: 'pickup' as const }, paymentChoice: 'atHandover' as const, customerName: 'Laia' };

function setup(answers: Parameters<typeof fakeClient>[0] = {}, kept: { storage?: MemoryStore; cookies?: FakeCookies; destination?: Destination } = {}) {
  const fake = fakeClient({ getEvent: ok(EVENT), getMenu: ok(MENU), listTables: ok(TABLES), listOrders: ok({ items: [] }), ...answers });
  const storage = kept.storage ?? new MemoryStore();
  const cookies = kept.cookies ?? new FakeCookies();
  let destination: Destination | null = kept.destination ?? null;
  let id = 0;
  let clock = 1_000_000;
  const store = new OrderingStore({
    config: CONFIG,
    client: fake.client,
    storage,
    cookies,
    destination: { get destination() { return destination; }, set: (next) => { destination = next; } },
    now: () => clock,
    newId: () => `id-${String(++id)}`,
    sleep: async (ms) => {
      clock += ms;
    },
  });
  return {
    store,
    fake,
    storage,
    cookies,
    table: () => (destination?.kind === 'table' ? destination.tableId : null),
    destination: () => destination,
    tick: (ms: number) => (clock += ms),
  };
}

async function started(s: ReturnType<typeof setup>) {
  s.store.start();
  await s.store.refresh();
  return s;
}

test('the cart: instant, kept per comandes event, and back after a reload', async () => {
  const s = await started(setup());
  const change = s.store.add(beer, 2);
  assert.ok(change.ok);
  assert.equal(s.store.cartView.count, 2);
  assert.equal(s.store.cartView.totalCents, 500);
  const again = setup({}, { storage: s.storage });
  assert.equal(again.store.cart.length, 1, 'kept on the phone');
  const kept = JSON.parse(s.storage.getItem(ORDERING_KEY) ?? '{}');
  assert.deepEqual(Object.keys(kept.events), ['evt_1']);
  s.store.remove(s.store.cart[0]?.id ?? '');
  assert.equal(s.store.cartView.count, 0);
  assert.deepEqual(s.store.add({ ...beer, menuEntryId: 'nope' }), { ok: false, reason: 'unknown' });
  assert.deepEqual(s.store.add({ menuEntryId: 'ent_combinat', variantId: 'var_combinat', optionIds: [] }), { ok: false, reason: 'invalid' }, 'its required choices are missing');
});

test("placing to pay at handover: one request with the cart's lines, the shown total and a key; the token kept with its cookie copy", async () => {
  const placed = order({ id: 'ord_9', number: 24, version: 1, customerId: 'cus_9' });
  const s = await started(setup({ createOrder: ok({ order: placed, customer: { customerId: 'cus_9', token: TOKEN, customerProof: PROOF } }) }));
  s.store.add(beer, 2);
  const result = await s.store.placeOrder(pickup);
  assert.ok(result.ok);
  assert.equal(result.payment, null);
  const [call] = s.fake.named('createOrder');
  assert.deepEqual(call?.params['order'], {
    lines: [{ kind: 'menuEntry', menuEntryId: cervesa.id, variantId: 'var_cervesa', optionIds: [], quantity: 2, expectedPriceLabel: null }],
    handover: { kind: 'pickup' },
    paymentChoice: 'atHandover',
    customerName: 'Laia',
    expectedTotalCents: 500,
  });
  assert.equal(call?.params['idempotencyKey'], 'id-2');
  assert.equal(call?.params['customerToken'], undefined, 'the first order creates the customer');
  assert.deepEqual(s.store.customer, { token: TOKEN, customerId: 'cus_9', customerProof: PROOF });
  assert.equal(s.store.customerProof, PROOF, 'for push');
  assert.equal(s.store.customerId, 'cus_9');
  assert.match(s.cookies.read(), /quina_ct=1~evt_1\.ct_\w+\.cus_9\.JQQz/, 'the cookie copy, with the proof (an iPhone Home Screen app keeps it)');
  assert.equal(s.fake.named('getMyCustomer').length, 0, 'the answer had the proof: nothing to ask');
  assert.equal(s.store.cart.length, 0, 'the cart is the order now');
  assert.equal(s.store.order('ord_9')?.number, 24);
  assert.equal(s.store.placing, null);
  assert.deepEqual(s.store.checkout, { handover: 'pickup', name: 'Laia' }, 'the next order starts from these');
  const customer = s.fake.streams.filter((x) => x.kind === 'customer');
  assert.equal(customer.at(-1)?.token, TOKEN, "the customer's stream opens with the new token");
});

test('paying now: the order awaits its payment and the cart stays until the payment succeeds', async () => {
  const waiting = order({ id: 'ord_p', status: 'awaitingPayment', paymentChoice: 'payNow', number: undefined, version: 1 });
  const payment = { paymentId: 'pay_1', clientSecret: 'pi_secret', amountCents: 500, currency: 'eur' };
  const s = await started(setup({ createOrder: ok({ order: waiting, customer: { customerId: 'cus_1', token: TOKEN, customerProof: PROOF }, payment }) }));
  s.store.add(beer, 2);
  const result = await s.store.placeOrder({ handover: { kind: 'pickup' }, paymentChoice: 'payNow', customerName: null });
  assert.ok(result.ok);
  assert.deepEqual(result.payment, payment);
  assert.equal(s.store.cart.length, 1, 'a declined card pays the same order: the cart stays');
  assert.deepEqual(s.store.badge, { kind: 'cart', count: 2 }, 'the corner shows the cart (the order is the pill’s)');
  assert.deepEqual(s.store.openOrders.map((o) => o.id), ['ord_p'], 'open, awaiting its payment: on the pill');
  s.store.paymentSucceeded('ord_p');
  assert.equal(s.store.paidHere.has('ord_p'), true, '«Pagada ✓» at once');
  assert.equal(s.store.cart.length, 0);
});

test('a lost connection is sent again with the same key until it answers, for at most the window; then «No s\'ha pogut enviar»', async () => {
  const placed = order({ id: 'ord_r', version: 1 });
  const s = await started(setup({ createOrder: [offline, offline, ok({ order: placed, customer: { customerId: 'cus_1', token: TOKEN, customerProof: PROOF } })] }));
  s.store.add(beer);
  const result = await s.store.placeOrder(pickup);
  assert.ok(result.ok);
  const keys = s.fake.named('createOrder').map((c) => c.params['idempotencyKey']);
  assert.deepEqual(keys, ['id-2', 'id-2', 'id-2'], 'never two orders');

  const t = await started(setup({ createOrder: offline }));
  t.store.add(beer);
  const lost = await t.store.placeOrder(pickup, { retryWindowMs: 5000 });
  assert.deepEqual(lost, { ok: false, refusal: { kind: 'notSent' } });
  const tries = t.fake.named('createOrder').length;
  assert.ok(tries >= 2 && tries <= 4, `retried a few times (${String(tries)})`);
  await t.store.placeOrder(pickup, { retryWindowMs: 0 });
  assert.equal(new Set(t.fake.named('createOrder').map((c) => c.params['idempotencyKey'])).size, 1, 'the next tap keeps the key: comandes replays an order it took');
});

test('a refusal keeps the cart: the menu is read again, and the next try is a new order (a new key)', async () => {
  const s = await started(setup({ createOrder: problem('priceChanged', { totalCents: 600, expectedTotalCents: 500 }) }));
  s.store.add(beer, 2);
  const menuReads = s.fake.named('getMenu').length;
  const result = await s.store.placeOrder(pickup);
  assert.deepEqual(result, { ok: false, refusal: { kind: 'priceChanged', totalCents: 600, lines: [] } });
  assert.equal(s.store.cart.length, 1, 'never loses the cart');
  assert.equal(s.fake.named('getMenu').length, menuReads + 1);
  await s.store.placeOrder(pickup);
  const keys = s.fake.named('createOrder').map((c) => c.params['idempotencyKey']);
  assert.notEqual(keys[0], keys[1]);
});

test("a cart the menu says can't be ordered is refused before anything is sent; one placing at a time", async () => {
  const s = await started(setup({ getMenu: ok(menuOf({ ...cervesa, availability: { kind: 'soldOut', cause: 'manual' } })) }));
  s.store.cart = [{ id: 'l', menuEntryId: cervesa.id, variantId: 'var_cervesa', optionIds: [], quantity: 1, note: null, seenUnitCents: 250 }];
  const result = await s.store.placeOrder(pickup);
  assert.equal(result.ok ? null : result.refusal.kind, 'cart');
  assert.equal(s.fake.named('createOrder').length, 0);
});

test('cancel: shown at once, confirmed; a refusal (ready meanwhile) brings the order back; a stale version is read again', async () => {
  const placed = order({ id: 'ord_c', status: 'placed', version: 1 });
  const s = await started(
    setup(
      {
        listOrders: ok({ items: [placed] }),
        cancelOrder: [
          (p: Record<string, unknown>) => {
            assert.equal(s.store.cancelling.has('ord_c'), true, 'cancelling while the request is out');
            assert.equal(s.store.openOrders.length, 0, 'it leaves «Ara» at once');
            return problem('invalidTransition', { orderStatus: 'ready', command: 'cancel' });
          },
          problem('versionConflict', { currentVersion: 2 }, 412),
          (p: Record<string, unknown>) => ok(order({ id: 'ord_c', status: 'cancelled', version: Number(p['version']) + 1 })),
        ],
        getOrder: ok(order({ id: 'ord_c', status: 'placed', version: 2 })),
      },
      { storage: withToken() },
    ),
  );
  assert.equal(s.store.openOrders.length, 1);
  assert.deepEqual(await s.store.cancelOrder('ord_c'), { ok: false, refusal: 'ready' });
  assert.equal(s.store.cancelling.size, 0);
  assert.equal(s.store.openOrders.length, 1, 'rolled back');
  const done = await s.store.cancelOrder('ord_c');
  assert.ok(done.ok);
  assert.equal(done.order.status, 'cancelled');
  assert.deepEqual(
    s.fake.named('cancelOrder').map((c) => c.params['version']),
    [1, 1, 2],
    'the stale version read again, then once more',
  );
});

test("cancel after part was handed over: comandes's `forbidden` is read again and named; a known part isn't even sent", async () => {
  const base = (order().lines[0] ?? {}) as Record<string, unknown>;
  const at = '2026-12-27T20:05:00.000Z';
  const twoLines = (marks: Record<string, unknown>) => [{ ...base, id: 'lin_a', readyAt: at, ...marks }, { ...base, id: 'lin_b' }];
  const s = await started(
    setup(
      {
        listOrders: ok({ items: [order({ id: 'ord_p', status: 'placed', version: 1, lines: twoLines({}) })] }),
        cancelOrder: problem('forbidden', { action: 'order.cancel' }, 403),
        getOrder: ok(order({ id: 'ord_p', status: 'placed', version: 2, lines: twoLines({ handedOver: { at } }) })),
      },
      { storage: withToken() },
    ),
  );
  assert.deepEqual(await s.store.cancelOrder('ord_p'), { ok: false, refusal: 'partlyHandedOver' });
  assert.equal(s.store.order('ord_p')?.version, 2, 'the order read again is kept');
  assert.equal(s.store.openOrders.length, 1, 'rolled back');
  assert.deepEqual(await s.store.cancelOrder('ord_p'), { ok: false, refusal: 'partlyHandedOver' });
  assert.equal(s.fake.named('cancelOrder').length, 1, 'the phone knows now: nothing sent');
});

function withToken(): MemoryStore {
  const storage = new MemoryStore();
  storage.setItem(ORDERING_KEY, JSON.stringify({ v: 1, checkout: {}, events: { evt_1: { customer: { token: TOKEN, customerId: 'cus_1' }, cart: [], usedAtMs: 1 } } }));
  return storage;
}

test("the customer's stream: a snapshot, the changes, a skipped version reads the orders again; the banner follows", async () => {
  const s = await started(setup({}, { storage: withToken() }));
  const stream = s.fake.streams.find((x) => x.kind === 'customer');
  assert.ok(stream, 'opened with the kept token');
  const changes: string[] = [];
  s.store.onOrderChange(({ order: o, previous }) => changes.push(`${o.id}:${previous?.status ?? '-'}→${o.status}`));
  stream.handlers.onEvent({ type: 'snapshot', seq: 50, at: '2026-12-27T20:00:00.000Z', orders: [order({ id: 'a', status: 'placed', number: 7, version: 1 })] });
  assert.deepEqual(s.store.badge, { kind: 'none' }, 'the corner shows the cart only (the pill owns the orders)');
  assert.equal(s.store.readyNotice, null);
  stream.handlers.onEvent({ type: 'order.ready', seq: 51, at: '2026-12-27T20:05:00.000Z', order: order({ id: 'a', status: 'ready', number: 7, version: 2 }) });
  assert.equal(s.store.readyNotice?.id, 'a', 'the drawers’ banner');
  s.store.markSeen('a');
  assert.equal(s.store.readyNotice, null, 'seen on its page: the banner goes');
  const reads = s.fake.named('listOrders').length;
  stream.handlers.onEvent({ type: 'order.handed_over', seq: 60, at: '2026-12-27T20:10:00.000Z', order: order({ id: 'a', status: 'handedOver', number: 7, version: 5 }) });
  await s.store.loadOrders();
  assert.equal(s.fake.named('listOrders').length, reads + 1, 'versions 3 and 4 were missed: one GET');
  assert.deepEqual(changes, ['a:-→placed', 'a:placed→ready', 'a:ready→handedOver']);
  assert.deepEqual(s.store.badge, { kind: 'none' });
});

test("a part's `order.updated` replaces the order whole: the banner shows the part ready, again for a newer part", async () => {
  const s = await started(setup({}, { storage: withToken() }));
  const stream = s.fake.streams.find((x) => x.kind === 'customer');
  assert.ok(stream);
  const base = (order().lines[0] ?? {}) as Record<string, unknown>;
  const at = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
  const withLines = (version: number, a: Record<string, unknown>, b: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    order({ id: 'a', number: 7, version, handover: { kind: 'pickup' }, lines: [{ ...base, id: 'lin_a', ...a }, { ...base, id: 'lin_b', ...b }], ...extra });
  stream.handlers.onEvent({ type: 'snapshot', seq: 50, at: at(0), orders: [withLines(1, {}, {})] });
  assert.equal(s.store.readyNotice, null);
  stream.handlers.onEvent({ type: 'order.updated', seq: 51, at: at(5), order: withLines(2, { readyAt: at(5) }, {}) });
  assert.equal(s.store.order('a')?.status, 'placed', 'still placed: one part waits at the bar');
  assert.equal(s.store.readyNotice?.id, 'a', 'the banner: a part to collect');
  s.store.markSeen('a');
  assert.equal(s.store.readyNotice, null);
  stream.handlers.onEvent({ type: 'order.updated', seq: 52, at: at(6), order: withLines(3, { readyAt: at(5), handedOver: { at: at(6) } }, {}) });
  assert.equal(s.store.readyNotice, null, 'collected; the rest still made');
  stream.handlers.onEvent({ type: 'order.ready', seq: 53, at: at(9), order: withLines(4, { readyAt: at(5), handedOver: { at: at(6) } }, { readyAt: at(9) }, { status: 'ready', readyAt: at(9) }) });
  assert.equal(s.store.readyNotice?.id, 'a', 'the rest ready: the banner again');
  // Its page on screen (BarDrawer sets `viewing`): no banner mounts for it, not even for the frame before it's seen.
  s.store.viewing = 'a';
  assert.equal(s.store.readyNotice, null, 'the page on screen says it: no banner pushes it down');
  s.store.viewing = null;
  assert.equal(s.store.readyNotice?.id, 'a', 'away from its page (and not seen): the banner');
  assert.equal(s.fake.named('listOrders').length, 1, 'no gap: every version arrived');
});

test("the token comes back from the cookie's copy when localStorage holds none (an iPhone's Home Screen app)", () => {
  const cookies = new FakeCookies();
  cookies.write(`quina_ct=1~evt_1.${TOKEN}.cus_1; Path=/26/`);
  const s = setup({}, { cookies });
  assert.deepEqual(s.store.customer, { token: TOKEN, customerId: 'cus_1', customerProof: null });
  assert.match(s.storage.getItem(ORDERING_KEY) ?? '', /ct_0123/, 'and is kept in localStorage again');
  const withProof = new FakeCookies();
  withProof.write(`quina_ct=1~evt_1.${TOKEN}.cus_1.${PROOF}; Path=/26/`);
  assert.equal(setup({}, { cookies: withProof }).store.customerProof, PROOF, 'the proof comes back too');
});

test('a phone with a token but no proof (from before proofs) asks comandes once, and keeps it with the token', async () => {
  const s = await started(setup({ getMyCustomer: ok({ customerId: 'cus_1', customerProof: PROOF }) }, { storage: withToken() }));
  const [asked] = s.fake.named('getMyCustomer');
  assert.deepEqual(asked?.params, { eventId: 'evt_1', customerToken: TOKEN });
  assert.equal(s.store.customerProof, PROOF);
  assert.deepEqual(JSON.parse(s.storage.getItem(ORDERING_KEY) ?? '{}').events.evt_1.customer, { token: TOKEN, customerId: 'cus_1', customerProof: PROOF });
  assert.match(s.cookies.read(), /quina_ct=1~evt_1\.ct_\w+\.cus_1\.JQQz/);
  s.store.setVisible(false);
  s.store.setVisible(true);
  await s.store.refresh();
  assert.equal(s.fake.named('getMyCustomer').length, 1, 'kept: never asked again by itself');
});

test('refreshCustomerProof: a new proof (quina\'s key rotated) replaces the kept one; no answer keeps it, and gives null', async () => {
  const s = await started(setup({ getMyCustomer: [ok({ customerId: 'cus_1', customerProof: PROOF }), ok({ customerId: 'cus_1', customerProof: PROOF_2 }), offline] }, { storage: withToken() }));
  assert.equal(s.store.customerProof, PROOF);
  const both = [s.store.refreshCustomerProof(), s.store.refreshCustomerProof()];
  assert.deepEqual(await Promise.all(both), [PROOF_2, PROOF_2], 'one request for both');
  assert.equal(s.fake.named('getMyCustomer').length, 2);
  assert.equal(s.store.customerProof, PROOF_2);
  assert.equal(await s.store.refreshCustomerProof(), null);
  assert.equal(s.store.customerProof, PROOF_2, 'kept');
  const none = await started(setup());
  assert.equal(await none.store.refreshCustomerProof(), null, 'no token: nothing to ask');
  assert.equal(none.fake.named('getMyCustomer').length, 0);
});

test('paying now under 0,50 €: comandes\'s amountTooLow is the refusal, the cart stays, and the next try is a new key', async () => {
  const s = await started(setup({ createOrder: problem('amountTooLow', { minimumCents: 50 }, 422) }));
  s.store.add(beer);
  const result = await s.store.placeOrder({ handover: { kind: 'pickup' }, paymentChoice: 'payNow', customerName: null });
  assert.deepEqual(result, { ok: false, refusal: { kind: 'amountTooLow', minimumCents: 50 } });
  assert.equal(s.store.cart.length, 1);
  await s.store.placeOrder(pickup);
  const keys = s.fake.named('createOrder').map((c) => c.params['idempotencyKey']);
  assert.notEqual(keys[0], keys[1]);
});

async function publicStream(answers: Parameters<typeof setup>[0]) {
  const { store, fake } = setup(answers);
  store.start();
  await setImmediate();
  const stream = fake.streams.find((s) => s.kind === 'public');
  assert.ok(stream);
  return { store, fake, send: stream.handlers.onEvent };
}

const updated = (seq: number, paused: boolean) => ({ type: 'event.updated', seq, at: AT, event: { status: 'open', customerOrdering: { paused } } });
const snapshot = (seq: number, paused: boolean) => ({ ...updated(seq, paused), type: 'snapshot', readyBoard: { ready: [], preparing: [] }, venueMapVersion: 1 });

test('a phone already at its table can order after a pause ends, even if the pause GET arrives last', async () => {
  const late = Promise.withResolvers<unknown>();
  const { store, send } = await publicStream({
    getEvent: [ok({ ...EVENT, status: 'draft' }), ok({ ...EVENT, seq: 11 }), () => late.promise, ok({ ...EVENT, seq: 13, askCashAmount: 'always' })],
  });
  await store.arrive('k7m2q');
  assert.deepEqual(store.block, { kind: 'eventNotOpen' });
  send(updated(11, false));
  await setImmediate();
  assert.equal(store.block, null);
  send(updated(12, true));
  assert.deepEqual(store.block, { kind: 'orderingPaused' });
  send(updated(13, false));
  await setImmediate();
  assert.equal(store.block, null);
  late.resolve(ok({ ...EVENT, seq: 12, customerOrdering: { paused: true } }));
  await setImmediate();
  assert.equal(store.block, null);
  assert.equal(store.event?.askCashAmount, 'always');
  assert.equal(store.tableId, 'k7m2q');
});

test('a late GET can still supply the payment provider without reopening a paused bar when the next GET fails', async () => {
  for (const seq of [11, undefined]) {
    const late = Promise.withResolvers<unknown>();
    const { store, send } = await publicStream({ getEvent: [ok(EVENT), () => late.promise, offline] });
    send(updated(11, false));
    send(updated(12, true));
    await setImmediate();
    late.resolve(ok({ ...EVENT, seq, redsys: { livemode: true, bizumRequest: true, savedCards: false, cardForm: false } }));
    await setImmediate();
    assert.deepEqual(store.block, { kind: 'orderingPaused' });
    assert.equal(store.event?.redsys?.bizumRequest, true);
  }
});

test('a snapshot keeps its pause across a pending event read, including a server without a GET position', async () => {
  for (const seq of [11, undefined]) {
    const late = Promise.withResolvers<unknown>();
    const { store, send } = await publicStream({ getEvent: [ok(EVENT), () => late.promise, offline] });
    const reading = store.loadEvent();
    send(snapshot(12, true));
    late.resolve(ok({ ...EVENT, seq, askCashAmount: 'never' }));
    await reading;
    assert.deepEqual(store.block, { kind: 'orderingPaused' });
    assert.equal(store.event?.askCashAmount, 'never');
  }
});

test('a snapshot past a gap refreshes payment settings even if an older checkout read finishes last', async () => {
  const late = Promise.withResolvers<unknown>();
  const bank = { ...EVENT, redsys: { livemode: true, bizumRequest: true, savedCards: false, cardForm: false } };
  const { store, send, fake } = await publicStream({ getEvent: [ok(bank), () => late.promise, ok({ ...EVENT, seq: 1013 })] });
  send(snapshot(10, false));
  assert.equal(fake.named('getEvent').length, 1, 'already current');
  const checkout = store.loadEvent();
  send(snapshot(1013, false));
  await setImmediate();
  late.resolve(ok({ ...bank, seq: 11 }));
  await checkout;
  assert.equal(store.event?.redsys, undefined, 'the manager switched away from the bank while disconnected');
  assert.equal(fake.named('getEvent').length, 3);
});

test('a menu read after a gap recovers missed changes and keeps prices, stock, removals and categories streamed meanwhile', async () => {
  const late = Promise.withResolvers<unknown>();
  const { store, send } = await publicStream({ getMenu: [ok(MENU), () => late.promise] });
  assert.ok(store.add(beer, 2).ok);
  send(snapshot(12, false));
  send({ type: 'menu.entry_updated', seq: 13, at: AT, entry: { ...cervesa, variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 300 }] } });
  send({ type: 'menu.entry_updated', seq: 14, at: AT, entry: { ...pizza, availability: { kind: 'soldOut', cause: 'manual' } } });
  send({ type: 'menu.entry_removed', seq: 15, at: AT, menuEntryId: combinat.id });
  send({ type: 'menu.category_updated', seq: 16, at: AT, category: { id: 'cat_cerveses', name: 'Cerveses i vins', sortOrder: 1 } });
  assert.equal(store.cartView.totalCents, 600, 'live while reading');
  late.resolve(ok({ ...MENU, seq: 12, entries: MENU.entries.filter((entry) => entry.id !== cartro.id) }));
  await setImmediate();
  assert.equal(store.cartView.totalCents, 600);
  assert.ok(store.cartView.priceChanged);
  assert.equal(store.entryOf(pizza.id)?.availability.kind, 'soldOut');
  assert.equal(store.entryOf(combinat.id), null);
  assert.equal(store.menu?.categories.find((category) => category.id === 'cat_cerveses')?.name, 'Cerveses i vins');
  assert.equal(store.entryOf(cartro.id), null, 'missed before the snapshot');
});

test('a card restored while its empty category is missing comes back under Cartrons with one follow-up read', async () => {
  const late = Promise.withResolvers<unknown>();
  const hidden = { seq: 1013, entries: MENU.entries.filter((e) => e.id !== cartro.id), categories: MENU.categories.filter((c) => c.id !== cartro.categoryId) };
  const { store, send, fake } = await publicStream({ getMenu: [ok(MENU), () => late.promise, ok({ ...MENU, seq: 1014 })] });
  send(snapshot(1013, false));
  send({ type: 'menu.entry_updated', seq: 1014, at: AT, entry: cartro });
  late.resolve(ok(hidden));
  await setImmediate();
  assert.ok(store.menu);
  const cards = menuSections(store.menu).find((section) => section.category.id === cartro.categoryId);
  assert.deepEqual(cards?.entries.map((entry) => entry.id), [cartro.id]);
  assert.equal(fake.named('getMenu').length, 3);
});

test('a live entry in a new category asks once for its section, even if the answer still lacks it', async () => {
  const categories = MENU.categories.filter((c) => c.id !== cartro.categoryId);
  const hidden = { ...MENU, categories, entries: MENU.entries.filter((e) => e.id !== cartro.id) };
  const { fake, send } = await publicStream({ getMenu: [ok(hidden), ok({ ...MENU, categories, seq: 11 }), ok(MENU)] });
  send({ type: 'menu.entry_updated', seq: 11, at: AT, entry: cartro });
  await setImmediate();
  assert.equal(fake.named('getMenu').length, 2, 'no repeat until another change');
});

test('a full read ahead of the stream wins over replay and a superseded menu request', async () => {
  const late = Promise.withResolvers<unknown>();
  const { store, send } = await publicStream({
    getEvent: [ok(EVENT), ok({ ...EVENT, seq: 15 }), offline],
    getMenu: [ok(MENU), () => late.promise, ok({ ...MENU, seq: 15 })],
  });
  const old = store.loadMenu();
  await store.refresh();
  send(updated(12, true));
  send({ type: 'menu.entry_removed', seq: 13, at: AT, menuEntryId: cervesa.id });
  late.resolve(ok({ ...menuOf(pizza), seq: 11 }));
  await old;
  assert.equal(store.block, null);
  assert.ok(store.entryOf(cervesa.id));
});

test('a snapshot starting a new log accepts its lower positions and leaves pending reads from the old log behind', async () => {
  const late = Promise.withResolvers<unknown>();
  const { store, send } = await publicStream({
    getEvent: [ok(EVENT), () => late.promise, ok({ ...EVENT, seq: 1, customerOrdering: { paused: true } })],
    getMenu: [ok(MENU), ok({ ...menuOf(pizza), seq: 1 })],
  });
  const old = store.loadEvent();
  send(snapshot(1, true));
  await setImmediate();
  late.resolve(ok({ ...EVENT, seq: 12 }));
  await old;
  assert.deepEqual(store.block, { kind: 'orderingPaused' });
  assert.equal(store.entryOf(cervesa.id), null);
  send({ type: 'menu.entry_updated', seq: 2, at: AT, entry: cervesa });
  assert.ok(store.entryOf(cervesa.id), 'the new stream is live');
});

test('the public stream: a fresh connection after reading the menu reads nothing again; a changed entry reprices the cart', async () => {
  const s = await started(setup({ getEvent: ok({ ...EVENT, seq: undefined }) }));
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  assert.equal(pub.lastEventId, undefined, 'no event position: a fresh connection');
  s.store.add(beer, 2);
  const reads = s.fake.named('getMenu').length;
  const eventReads = s.fake.named('getEvent').length;
  pub.handlers.onEvent({ type: 'snapshot', seq: 12, at: '2026-12-27T20:00:00.000Z', event: { status: 'open', customerOrdering: { paused: true } }, readyBoard: { ready: [], preparing: [] }, venueMapVersion: 1 });
  assert.equal(s.fake.named('getMenu').length, reads, 'the menu was read for this connection');
  assert.equal(s.fake.named('getEvent').length, eventReads, 'the event was read for this connection');
  assert.deepEqual(s.store.block, { kind: 'orderingPaused' });
  pub.handlers.onEvent({ type: 'menu.entry_updated', seq: 13, at: '2026-12-27T20:01:00.000Z', entry: { ...cervesa, variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 300 }] } });
  assert.equal(s.store.cartView.totalCents, 600);
  assert.equal(s.store.cartView.priceChanged, true);
  pub.handlers.onEvent({ type: 'snapshot', seq: 40, at: '2026-12-27T20:02:00.000Z', event: { status: 'open', customerOrdering: { paused: false } }, readyBoard: { ready: [], preparing: [] }, venueMapVersion: 1 });
  assert.equal(s.fake.named('getMenu').length, reads + 1, 'a later snapshot past the menu\'s position: one GET');
});

test("a drawing replaced on comandes (5 Dec 2026): `menu.entry_updated`'s new URLs reach the menu, the cart and the product page, and nothing keeps the old ones", async () => {
  // comandes names each drawing by its content (`product-combinat.<12 hex>.svg`, immutable): a new drawing is a new URL,
  // so the phone shows it as soon as the menu names it. The menu lives in memory only and the cart keeps ids, never URLs.
  const s = await started(setup());
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  const gintonic = { menuEntryId: combinat.id, variantId: combinat.variants[0]?.id ?? '', optionIds: ['opt_gin', 'opt_tonica'] };
  assert.ok(s.store.add(gintonic).ok);
  const was = s.store.cartView.lines[0]?.illustration;
  assert.ok(was && was.level !== 'placeholder');
  assert.equal(was.illustration.url, 'https://comandes.test/illustrations/combination-combinat-gin-tonica.svg');
  const v2 = (name: string) => ({ url: `https://comandes.test/v1/illustrations/${name}.3f9a1c0b7d22.svg`, mediaType: 'image/svg+xml' as const });
  const redrawn = {
    ...combinat,
    illustration: v2('product-combinat'),
    combinations: combinat.combinations.map((c) => ({ ...c, illustration: v2('combination-combinat-gin-tonica') })),
    optionGroups: combinat.optionGroups.map((g) => ({ ...g, options: g.options.map((o) => (o.illustration ? { ...o, illustration: v2(`option-${o.id}`) } : o)) })),
  };
  pub.handlers.onEvent({ type: 'menu.entry_updated', seq: 11, at: '2026-12-27T20:01:00.000Z', entry: redrawn });
  const entry = s.store.menu?.entries.find((e) => e.id === combinat.id);
  assert.ok(entry);
  assert.equal(stickerSrc(entry.illustration), v2('product-combinat').url, "the menu's row");
  const line = s.store.cartView.lines[0]?.illustration;
  assert.ok(line && line.level !== 'placeholder');
  assert.equal(line.illustration.url, v2('combination-combinat-gin-tonica').url, "the cart's line (its combination's drawing)");
  const options = productGroups(entry).flatMap((g) => g.options.map((o) => o.illustration?.url ?? null)).filter((u) => u !== null);
  assert.ok(options.length > 0 && options.every((u) => u.includes('.3f9a1c0b7d22.svg')), "the product page's option cards");
  const page = pageIllustration(entry, initialPicks(entry, s.store.cart[0] ?? null));
  assert.equal(stickerSrc(page), v2('combination-combinat-gin-tonica').url, "the product page's picture for the line's picks");
  assert.ok(!(s.storage.getItem(ORDERING_KEY) ?? '').includes('illustrations'), 'nothing kept on the phone names a drawing');
});

test("a category changed on comandes (5 Dec 2026): `menu.category_updated` replaces it by id, its entries kept; the Menú's sections follow its name, order and icon, and nothing keeps the old icon", async () => {
  // comandes sends the category whole when its name, order, tone or icon changes in the catalog (9aa17bc), its icon
  // named by its content like the drawings: a new icon is a new URL.
  const s = await started(setup());
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  assert.ok(s.store.add(beer).ok);
  const icon = (hash: string) => ({ url: `https://comandes.test/v1/illustrations/icon-cervesa.${hash}.svg`, mediaType: 'image/svg+xml' as const });
  const before = s.store.menu;
  assert.ok(before);
  pub.handlers.onEvent({
    type: 'menu.category_updated',
    seq: 11,
    at: '2026-12-27T20:01:00.000Z',
    category: { id: 'cat_cerveses', name: 'Cerveses i vins', sortOrder: 9, tone: 'beer', icon: icon('3f9a1c0b7d22') },
  });
  const renamed = s.store.menu;
  assert.ok(renamed);
  assert.deepEqual(renamed.categories.find((c) => c.id === 'cat_cerveses'), { id: 'cat_cerveses', name: 'Cerveses i vins', sortOrder: 9, tone: 'beer', icon: icon('3f9a1c0b7d22') });
  assert.equal(renamed.categories.length, before.categories.length, 'replaced, not added');
  assert.equal(renamed.entries, before.entries, 'its entries kept as they were');
  const sections = menuSections(renamed);
  assert.deepEqual(
    sections.map((section) => section.category.name),
    ['Cartrons', 'Combinats', 'Refrescs', 'Menjar', 'Cerveses i vins'],
    'the sections in the new order, under the new name',
  );
  assert.deepEqual(sections.at(-1)?.entries.map((entry) => entry.id), [cervesa.id]);
  assert.equal(s.store.cartView.count, 1, 'the cart keeps its line');

  pub.handlers.onEvent({
    type: 'menu.category_updated',
    seq: 12,
    at: '2026-12-27T20:02:00.000Z',
    category: { id: 'cat_cerveses', name: 'Cerveses i vins', sortOrder: 9, tone: 'beer', icon: icon('9b2e0d4a61f7') },
  });
  assert.equal(menuSections(s.store.menu ?? before).at(-1)?.category.icon?.url, icon('9b2e0d4a61f7').url, 'a new icon: its new URL');
  assert.ok(!JSON.stringify(s.store.menu).includes('3f9a1c0b7d22'), 'nothing in the menu keeps the old icon');
  assert.ok(!(s.storage.getItem(ORDERING_KEY) ?? '').includes('illustrations'), 'nor anything kept on the phone');

  const held = s.store.menu;
  pub.handlers.onEvent({ type: 'menu.category_updated', seq: 13, at: '2026-12-27T20:03:00.000Z', category: { id: 'cat_postres', name: 'Postres', sortOrder: 0 } });
  assert.equal(s.store.menu, held, 'a category the menu doesn’t hold: ignored');
});

test('in the background the streams close; back in the foreground they open again where they were', async () => {
  const s = await started(setup({}, { storage: withToken() }));
  assert.equal(s.fake.streams.length, 2);
  s.store.setVisible(false);
  assert.ok(s.fake.streams.every((x) => x.closed));
  assert.equal(s.store.publicStream, 'closed');
  s.store.setVisible(true);
  assert.equal(s.fake.streams.length, 4);
  assert.equal(s.fake.streams.at(-2)?.lastEventId, '10', "the public stream resumes from the menu's and the event's position");
  s.store.setVisible(true);
  assert.equal(s.fake.streams.length, 4, 'shown again while still visible: no new streams…');
  assert.deepEqual(s.fake.streams.slice(2).map((x) => x.wakes), [1, 1], '…they are woken (one silent for 25 s reconnects at once)');
});

test("a table link: checked against the event's tables and saved; an unknown one saves nothing", async () => {
  const s = setup();
  const arrival = await s.store.arrive('k7m2q');
  assert.deepEqual(arrival, { kind: 'saved', tableId: 'k7m2q', label: '🌵' });
  assert.equal(s.table(), 'k7m2q');
  assert.equal(s.store.tableLabel, '🌵');
  assert.deepEqual(await s.store.arrive('m9t3r'), { kind: 'unknown' });
  assert.equal(s.table(), 'k7m2q', 'unchanged');
  s.store.setDestination(null);
  assert.equal(s.table(), null);
});

test('a table link opened as the app starts waits for the tables on their way: an unknown id is never saved', async () => {
  let answer: (value: unknown) => void = () => {};
  const s = setup({ listTables: () => new Promise((resolve) => (answer = resolve)) });
  // The store's own start asks for the tables, and the link comes while they're on their way.
  const loading = s.store.loadTables();
  const unknown = s.store.arrive('zzzzz');
  const known = s.store.arrive('k7m2q');
  answer(ok(TABLES));
  await loading;
  assert.deepEqual(await unknown, { kind: 'unknown' });
  assert.deepEqual(await known, { kind: 'saved', tableId: 'k7m2q', label: '🌵' });
  assert.equal(s.table(), 'k7m2q');
  assert.equal(s.fake.named('listTables').length, 1, 'one reading');
});

test('«Com pagues?» starts on the way this phone used last (comandes d857012): a look isn’t a use; «Amb què pagaràs?» goes with its order', async () => {
  const s = await started(setup({ createOrder: ok({ order: order({ id: 'ord_9', status: 'placed', paymentChoice: 'atHandover', customerId: 'cus_1' }), customer: { customerId: 'cus_1', token: TOKEN, customerProof: PROOF } }) }));
  assert.equal(s.store.payPick, null, 'the phone’s first order: Bizum, else the first');
  s.store.setPayPick('terminal');
  assert.equal(s.store.payPick, 'terminal');
  assert.equal(JSON.parse(s.storage.getItem(ORDERING_KEY) ?? '{}').payChoice, undefined, 'only looking: nothing kept');
  assert.equal(setup({}, { storage: s.storage }).store.payPick, null);
  s.store.usedPay('cash');
  assert.equal(JSON.parse(s.storage.getItem(ORDERING_KEY) ?? '{}').payChoice, 'cash', 'used: kept');
  assert.equal(setup({}, { storage: s.storage }).store.payPick, 'cash', 'the next visit starts on it');
  s.store.setPayPick('bizum');
  s.store.setPayPick(null);
  assert.equal(s.store.payPick, 'cash', 'back to the way used last');
  s.store.setCashDraft({ exact: false, counts: { 2000: 1 } });
  s.store.add(beer, 2);
  await s.store.placeOrder({ ...pickup, handoverPayment: { method: 'cash', cashCents: 2000 } });
  const sent = s.fake.named('createOrder')[0]?.params['order'] as { handoverPayment?: unknown } | undefined;
  assert.deepEqual(sent?.handoverPayment, { method: 'cash', cashCents: 2000 });
  const placed = s.store.orders[0]?.id ?? '';
  assert.deepEqual([s.store.payPick, s.store.cashDraft.counts], ['cash', {}], 'the way stays; the next order starts with no notes said');
  assert.deepEqual(s.store.cashSaid[placed]?.counts, { 2000: 1 }, 'the order’s page shows the tiles as picked');
});

test('a manager’s change (`event.updated`): the event is read again, so `askCashAmount` and who takes payments change live', async () => {
  let ask: 'always' | 'never' | undefined;
  const s = await started(setup({ getEvent: () => ok({ ...EVENT, ...(ask === undefined ? {} : { askCashAmount: ask }) }) }));
  assert.equal(s.store.event?.askCashAmount, undefined, 'an older comandes: none (read as always)');
  ask = 'never';
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  const reads = s.fake.named('getEvent').length;
  pub.handlers.onEvent({ type: 'event.updated', seq: 50, at: '2026-12-27T20:03:00.000Z', event: { status: 'open', customerOrdering: { paused: false } } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(s.fake.named('getEvent').length, reads + 1);
  assert.equal(s.store.event?.askCashAmount, 'never');
});

test('«Esborrar dades»: the carts, the customer and its cookie copy go', async () => {
  const cookies = new FakeCookies();
  const s = await started(setup({}, { storage: withToken(), cookies }));
  s.store.add(beer);
  s.store.usedPay('card');
  s.store.wipe();
  assert.equal(s.store.customer, null);
  assert.equal(s.store.cart.length, 0);
  assert.equal(s.store.payPick, null, 'the way to pay goes too (D500)');
  assert.equal(s.storage.getItem(ORDERING_KEY), null);
  assert.match(cookies.writes.at(-1) ?? '', /^quina_ct=; Max-Age=0/);
});

/** The tables with the venue map's version, B3 (k7m2q) among them unless `without` it. */
const tablesAt = (version: number, without: readonly string[] = []) => ({ ...TABLES, version, tables: TABLES.tables.filter((t) => !without.includes(t.id)) });

test('the venue map changes during the event: `venue_map.updated` reads the tables again; a saved table gone from them becomes none', async () => {
  const lists = [ok(tablesAt(1)), ok(tablesAt(2)), ok(tablesAt(3, ['k7m2q']))];
  let read = 0;
  const s = await started(setup({ listTables: () => lists[Math.min(read++, lists.length - 1)] }, { destination: { kind: 'table', tableId: 'k7m2q' } }));
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  assert.equal(s.fake.named('listTables').length, 1);
  assert.equal(s.store.tableLabel, '🌵');
  pub.handlers.onEvent({ type: 'venue_map.updated', seq: 20, at: '2026-12-27T20:00:00.000Z', version: 2 });
  await s.store.loadTables();
  assert.equal(s.fake.named('listTables').length, 2, 'read again at once');
  assert.equal(s.store.venueMapVersion, 2);
  assert.equal(s.store.tables?.version, 2);
  assert.equal(s.table(), 'k7m2q', 'still on the map: kept');
  pub.handlers.onEvent({ type: 'venue_map.updated', seq: 21, at: '2026-12-27T20:01:00.000Z', version: 3 });
  await s.store.loadTables();
  assert.equal(s.store.tables?.version, 3);
  assert.equal(s.destination(), null, 'gone from the new map: nowhere saved');
  assert.equal(s.store.tableId, null);
});

test('a change while a reading is on its way reads once more after it', async () => {
  const answers: ((value: unknown) => void)[] = [];
  const s = setup({ listTables: () => new Promise((resolve) => answers.push(resolve)) });
  const reading = s.store.loadTables();
  // comandes says the map changed while the first reading is on its way (it may have left before the change).
  (s.store as unknown as { venueMapChanged(version: number): void }).venueMapChanged(2);
  assert.equal(s.store.loadTables(), reading, 'one reading at a time, shared');
  answers.shift()?.(ok(tablesAt(1)));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(s.fake.named('listTables').length, 2, 'once more, after it');
  answers.shift()?.(ok(tablesAt(2)));
  await reading;
  assert.equal(s.store.tables?.version, 2);
  assert.equal(s.fake.named('listTables').length, 2);
});

test('the snapshot says the map is newer than the copy: read again; the picker opening reads a stale copy again', async () => {
  let version = 1;
  const s = await started(setup({ listTables: () => ok(tablesAt(version)) }));
  const pub = s.fake.streams.find((x) => x.kind === 'public');
  assert.ok(pub);
  const reads = s.fake.named('listTables').length;
  const snapshot = (seq: number, venueMapVersion: number) => ({
    type: 'snapshot',
    seq,
    at: '2026-12-27T20:00:00.000Z',
    event: { status: 'open', customerOrdering: { paused: false } },
    readyBoard: { ready: [], preparing: [] },
    venueMapVersion,
  });
  pub.handlers.onEvent(snapshot(30, 1));
  pub.handlers.onEvent(snapshot(31, 1));
  assert.equal(s.fake.named('listTables').length, reads, 'the same version: nothing read');
  version = 4;
  pub.handlers.onEvent(snapshot(32, 4));
  await s.store.loadTables();
  assert.equal(s.fake.named('listTables').length, reads + 1);
  assert.equal(s.store.tables?.version, 4);
  // The picker opening: nothing to read while the copy is the newest; a stale one is read again.
  s.store.openedPicker();
  assert.equal(s.fake.named('listTables').length, reads + 1);
  s.store.venueMapVersion = 5;
  version = 5;
  s.store.openedPicker();
  await s.store.loadTables();
  assert.equal(s.fake.named('listTables').length, reads + 2);
});

test('the picker opening with no tables read (or a failed reading) reads them; a typed place is saved cleaned, an emptied one is none', async () => {
  let fail = true;
  const s = setup({ listTables: () => (fail ? offline : ok(TABLES)) });
  await s.store.loadTables();
  assert.equal(s.store.tablesStatus, 'error');
  fail = false;
  s.store.openedPicker();
  await s.store.loadTables();
  assert.equal(s.store.tablesStatus, 'ready');
  s.store.savePlace('  vora   la porta ');
  assert.deepEqual(s.destination(), { kind: 'place', place: 'vora la porta' });
  assert.equal(s.store.tableId, null);
  s.store.setDestination({ kind: 'table', tableId: 'k7m2q' });
  assert.equal(s.store.tableLabel, '🌵');
  s.store.savePlace('   ');
  assert.equal(s.destination(), null);
});

// ---- paying on Redsys (P6; UX.md § 7.5) --------------------------------------------------------------------------
const RETURN = 'https://quina.barrakudesbegur.org/26/';
const redirectTo = (url: string) => ({ provider: 'redsys', paymentId: 'pay_1', url, amountCents: 500, currency: 'eur' });
const NEW_CUSTOMER = { customerId: 'cus_1', token: TOKEN, customerProof: PROOF };
const payNow = { handover: { kind: 'pickup' as const }, paymentChoice: 'payNow' as const, customerName: null };

test("an order for the bank names Redsys and where to come back, and answers with the bank's page; Stripe's order names neither", async () => {
  const s = await started(setup({ createOrder: ok({ order: awaitingWith(bankTry('pay_1', 'pending')), customer: NEW_CUSTOMER, redirect: redirectTo('https://bank.test/1') }) }));
  s.store.add(beer, 2);
  const placed = await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } });
  assert.ok(placed.ok);
  assert.equal(placed.redirect?.url, 'https://bank.test/1');
  assert.equal(placed.payment, null);
  const sent = s.fake.named('createOrder')[0]?.params['order'] as Record<string, unknown>;
  assert.equal(sent['paymentProvider'], 'redsys');
  assert.equal(sent['returnUrl'], RETURN);
  assert.equal(s.store.cart.length, 1, 'the cart stays until it is paid');
  const stripe = await started(setup({ createOrder: ok({ order: awaitingWith(), customer: NEW_CUSTOMER }) }));
  stripe.store.add(beer, 2);
  await stripe.store.placeOrder(payNow);
  const plain = stripe.fake.named('createOrder')[0]?.params['order'] as Record<string, unknown>;
  assert.equal('paymentProvider' in plain || 'returnUrl' in plain, false);
});

test('the bank refused as the order is placed: nothing exists, Stripe takes the next try with a new key; switched, the event is read again', async () => {
  const answers = [problem('paymentProviderChanged', { provider: 'stripe', reason: 'switched' }), ok({ order: awaitingWith(), customer: NEW_CUSTOMER })];
  const s = await started(setup({ createOrder: answers }));
  s.store.add(beer, 2);
  const reads = s.fake.named('getEvent').length;
  assert.deepEqual(await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } }), { ok: false, refusal: { kind: 'providerChanged', reason: 'switched' } });
  assert.equal(s.store.bankFallback, true);
  assert.equal(s.fake.named('getEvent').length, reads + 1);
  assert.ok((await s.store.placeOrder(payNow)).ok);
  const keys = s.fake.named('createOrder').map((call) => call.params['idempotencyKey']);
  assert.notEqual(keys[0], keys[1]);
  s.store.paymentSucceeded('ord_7');
  assert.equal(s.store.bankFallback, false, 'the next order tries the bank again');
});

test("Bizum's request: sent, its deadline and the number are kept and the order read again; a lost connection repeats the same key", async () => {
  const expiresAt = new Date(1_240_000).toISOString();
  // comandes bumps the order's version at every payment try, so the copy read again is newer.
  const asked = { ...awaitingWith(bankTry('pay_2', 'pending', { bizumRequest: true })), version: 2 };
  const s = await started(
    setup({
      createOrder: ok({ order: awaitingWith(), customer: NEW_CUSTOMER }),
      requestBizumPayment: [offline, ok({ outcome: 'sent', paymentId: 'pay_2', amountCents: 500, currency: 'eur', expiresAt })],
      getOrder: ok(asked),
    }),
  );
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } });
  s.store.bankReturned('ord_7', 'ko');
  assert.deepEqual(await s.store.requestBizum('ord_7', '+34600000001', RETURN), { kind: 'wait', paymentId: 'pay_2', expiresAtMs: 1_240_000 });
  const calls = s.fake.named('requestBizumPayment');
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.params['idempotencyKey'], calls[1]?.params['idempotencyKey']);
  assert.equal(calls[0]?.params['phone'], '+34600000001');
  assert.equal(s.store.bizumPhoneNow(), '+34600000001');
  assert.deepEqual(s.store.bankReturns, {}, 'an older return has nothing left to say');
  const now = s.store.order('ord_7');
  assert.ok(now);
  assert.deepEqual(s.store.bankViewOf(now, 1_100_000), { kind: 'waiting', deadlineMs: 1_240_000 });
  assert.equal(s.store.payingKey(1_100_000), 'ord_7', '«Pagant» on the pill');
  assert.equal(s.store.payingKey(1_240_000), '');
  // Another visit on this phone: the number is still there; «Oblida'l» drops it.
  const again = setup({}, { storage: s.storage, cookies: s.cookies });
  assert.equal(again.store.bizumPhoneNow(1_100_000), '+34600000001');
  again.store.forgetPhone();
  assert.equal(setup({}, { storage: s.storage }).store.bizumPhoneNow(1_100_000), null);
});

test("no Bizum on that number keeps nothing; an existing order's bank says to use Stripe; one that moved on is read again", async () => {
  const s = await started(
    setup({
      createOrder: ok({ order: awaitingWith(), customer: NEW_CUSTOMER }),
      requestBizumPayment: [ok({ outcome: 'notBizum' }), problem('rateLimited', { retryAfterSeconds: 86_400 }, 429), problem('paymentProviderChanged', { provider: 'stripe', reason: 'unavailable' }), problem('invalidTransition')],
      createPaymentRedirect: [ok(redirectTo('https://bank.test/2')), offline],
      getOrder: ok(awaitingWith()),
    }),
  );
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } });
  const ask = () => s.store.requestBizum('ord_7', '+34600000009', RETURN);
  assert.deepEqual(await ask(), { kind: 'notBizum' });
  assert.equal(s.store.bizumPhoneNow(), null);
  assert.deepEqual(await ask(), { kind: 'tooMany' });
  assert.equal(s.store.bankFallback, false);
  assert.deepEqual(await ask(), { kind: 'providerChanged', reason: 'unavailable' });
  assert.equal(s.store.bankFallback, true);
  const reads = s.fake.named('getOrder').length;
  assert.deepEqual(await ask(), { kind: 'changed' });
  assert.equal(s.fake.named('getOrder').length, reads + 1);
  s.store.bankReturned('ord_7', 'ko');
  assert.deepEqual(await s.store.bankRedirect('ord_7', RETURN), { ok: true, url: 'https://bank.test/2' });
  assert.deepEqual(s.store.bankReturns, {});
  assert.deepEqual(await s.store.bankRedirect('ord_7', RETURN), { ok: false, next: { kind: 'notSent' } });
});

test("a return from the bank's page survives a reload, and goes once the order is paid", async () => {
  const s = await started(setup({ createOrder: ok({ order: awaitingWith(bankTry('pay_1', 'pending')), customer: NEW_CUSTOMER }), getOrder: ok(order({ id: 'ord_7', status: 'placed', version: 9 })) }));
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } });
  s.store.bankReturned('ord_7', 'ok');
  assert.equal(setup({}, { storage: s.storage }).store.bankReturns['ord_7']?.outcome, 'ok');
  const waiting = s.store.order('ord_7');
  assert.ok(waiting);
  assert.equal(s.store.bankViewOf(waiting, s.store.bankReturns['ord_7']?.atMs ?? 0)?.kind, 'confirming');
  await s.store.refreshOrder('ord_7');
  assert.equal(s.store.bankReturns['ord_7']?.outcome, 'ok', 'the page’s paid moment reads it first');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(s.store.bankReturns, {});
});

test('an order left unpaid sent to the bar to pay at the handover: a lost answer is sent again; the cart goes, its return too, and the next order starts so', async () => {
  const switched = order({ id: 'ord_7', number: 31, version: 5, customerId: 'cus_1', paymentChoice: 'atHandover' });
  const s = await started(setup({ createOrder: ok({ order: awaitingWith(bankTry('pay_1', 'pending')), customer: NEW_CUSTOMER }), payOrderAtHandover: [offline, ok(switched)] }));
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN } });
  s.store.bankReturned('ord_7', 'ko');
  assert.deepEqual(await s.store.payAtHandover('ord_7', { method: 'card' }), { kind: 'placed' });
  assert.deepEqual(s.fake.named('payOrderAtHandover').map((call) => call.params['orderId']), ['ord_7', 'ord_7']);
  assert.deepEqual(s.fake.named('payOrderAtHandover').map((call) => call.params['handoverPayment']), [{ method: 'card' }, { method: 'card' }], '«Datàfon»');
  assert.equal(s.store.order('ord_7')?.number, 31);
  assert.deepEqual(s.store.cart, [], 'ordered');
  assert.deepEqual(s.store.bankReturns, {});
  assert.equal(s.fake.named('createOrder').length, 1);
});

test('the switch refused or too late: no answer says so, an order gone is read again, the bar closed reads the event', async () => {
  const expired = order({ id: 'ord_7', status: 'expired', number: undefined, placedAt: undefined, version: 9, customerId: 'cus_1' });
  const s = await started(setup({ createOrder: ok({ order: awaitingWith(), customer: NEW_CUSTOMER }), getOrder: ok(expired), payOrderAtHandover: [offline, offline, offline, problem('eventNotOpen', { eventStatus: 'closed' }), problem('invalidTransition')] }));
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow);
  assert.deepEqual(await s.store.payAtHandover('ord_7'), { kind: 'refused', failure: { kind: 'notSent' } });
  const reads = s.fake.named('getEvent').length;
  assert.deepEqual(await s.store.payAtHandover('ord_7'), { kind: 'refused', failure: { kind: 'closed' } });
  assert.equal(s.fake.named('getEvent').length, reads + 1);
  assert.deepEqual(await s.store.payAtHandover('ord_7'), { kind: 'changed' });
  assert.equal(s.store.order('ord_7')?.status, 'expired');
  assert.equal(s.store.cart.length, 1, 'never ordered: the cart stays');
});

test("«Paga-la ara» on an order placed already: a return from the bank's page is kept until it's paid", async () => {
  const placed = { id: 'ord_8', status: 'placed', customerId: 'cus_1', paymentChoice: 'atHandover' };
  const money = { itemsCents: 1000, giveAwayCents: 0, dueCents: 1000, paidCents: 1000, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] };
  const s = await started(setup({ createOrder: ok({ order: order(placed), customer: NEW_CUSTOMER }), getOrder: [ok(order({ ...placed, version: 2 })), ok(order({ ...placed, version: 3, paymentState: 'paid', money }))] }));
  s.store.add(beer, 2);
  await s.store.placeOrder(pickup);
  s.store.bankReturned('ord_8', 'ok');
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  await s.store.refreshOrder('ord_8');
  await settle();
  assert.equal(s.store.bankReturns['ord_8']?.outcome, 'ok', 'still being confirmed');
  await s.store.refreshOrder('ord_8');
  await settle();
  assert.deepEqual(s.store.bankReturns, {});
});

test('«Com pagaràs?»: shown at once, sent, the order as comandes answers; refused, back to what it was', async () => {
  const placed = { id: 'ord_8', status: 'placed', customerId: 'cus_1', paymentChoice: 'atHandover' };
  const said = order({ ...placed, version: 2, handoverPayment: { method: 'card' } });
  const s = await started(setup({ createOrder: ok({ order: order(placed), customer: NEW_CUSTOMER }), setHandoverPayment: [ok(said), problem('eventNotOpen', { eventStatus: 'closed' })], getOrder: ok(said) }));
  s.store.add(beer, 2);
  await s.store.placeOrder(pickup);
  const kept = s.store.order('ord_8');
  assert.ok(kept);
  const saying = s.store.setHandoverPayment('ord_8', { method: 'card' });
  assert.deepEqual(s.store.handoverPaymentOf(kept), { method: 'card' }, 'at once');
  assert.deepEqual(await saying, { ok: true });
  assert.deepEqual(s.fake.named('setHandoverPayment')[0]?.params['handoverPayment'], { method: 'card' });
  assert.deepEqual(s.store.order('ord_8')?.handoverPayment, { method: 'card' });
  assert.deepEqual(await s.store.setHandoverPayment('ord_8', { method: 'cash', cashCents: 2000 }), { ok: false, refusal: 'failed' });
  const now = s.store.order('ord_8');
  assert.ok(now);
  assert.deepEqual(s.store.handoverPaymentOf(now), { method: 'card' }, 'what it was');
});

// ---- the card the bank keeps (Redsys pay-by-reference, comandes 18 Dec) ------------------------------------------------
test('the card kept: read with the event once there’s a token, «Recorda-la» sent with the order, read again once it turns paid, «Oblida-la», «Esborrar dades»', async () => {
  const KEPT_EVENT = { ...EVENT, redsys: { livemode: false, bizumRequest: true, savedCards: true } };
  const KEPT = { brand: 'visa', last4: '1234', expiry: '2028-08' };
  const paid = order({
    id: 'ord_7',
    status: 'placed',
    paymentChoice: 'payNow',
    customerId: 'cus_1',
    version: 2,
    payments: [bankTry('pay_1', 'succeeded')],
    paymentState: 'paid',
    money: { itemsCents: 1000, giveAwayCents: 0, dueCents: 1000, paidCents: 1000, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] },
  });
  const s = await started(
    setup({
      getEvent: ok(KEPT_EVENT),
      createOrder: ok({ order: awaitingWith(bankTry('pay_1', 'pending')), customer: NEW_CUSTOMER }),
      getSavedCard: [ok({ card: null }), ok({ card: KEPT }), offline],
      getOrder: ok(paid),
      forgetSavedCard: [offline, ok(null)],
    }),
  );
  assert.equal(s.fake.named('getSavedCard').length, 0, 'no token yet: nothing to read');
  assert.deepEqual([s.store.savedCard, s.store.saveCardTicked, s.store.otherCard], [null, false, false], 'never ticked to start with');
  s.store.add(beer, 2);
  await s.store.placeOrder(payNow, { bank: { returnUrl: RETURN, saveCard: true } });
  assert.equal((s.fake.named('createOrder')[0]?.params['order'] as { saveCard?: boolean }).saveCard, true);
  await s.store.loadEvent();
  assert.equal(s.store.savedCard, null, 'not kept until it’s paid');
  await s.store.refreshOrder('ord_7');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(s.store.savedCard, KEPT, 'paid on Redsys: read again');
  await s.store.loadSavedCard();
  assert.deepEqual(s.store.savedCard, KEPT, 'a lost connection keeps what was read');
  s.store.setOtherCard(true);
  s.store.setSaveCard(true);
  assert.equal(await s.store.forgetSavedCard(), true);
  assert.deepEqual([s.store.savedCard, s.store.otherCard, s.store.saveCardTicked], [null, false, false]);
  assert.equal(s.fake.named('forgetSavedCard').length, 2, 'a lost connection sent again');
  s.store.wipe();
  assert.equal(s.store.saveCardTicked, false);
});

test('a late read cannot bring back a forgotten card, and a failed delete leaves the card unselected for retry', async () => {
  const cookies = new FakeCookies();
  cookies.write(`quina_ct=1~evt_1.${TOKEN}.cus_1; Path=/26/`);
  const card = { brand: 'visa', last4: '1234', expiry: '2049-12' };
  const late = Promise.withResolvers<unknown>();
  const s = setup({
    getSavedCard: [ok({ card }), () => late.promise],
    forgetSavedCard: [offline, offline, offline, ok(null)],
  }, { cookies });
  s.store.event = { ...EVENT, redsys: { livemode: true, bizumRequest: true, savedCards: true } };
  await s.store.loadSavedCard();
  assert.deepEqual(s.store.savedCard, card);
  assert.equal(await s.store.forgetSavedCard(), false);
  assert.deepEqual([s.store.savedCard, s.store.otherCard], [card, true]);
  const read = s.store.loadSavedCard();
  assert.equal(await s.store.forgetSavedCard(), true);
  late.resolve(ok({ card }));
  await read;
  assert.equal(s.store.savedCard, null);
});

test('the card kept on an event that doesn’t keep cards: never read', async () => {
  const s = await started(setup({ getEvent: ok({ ...EVENT, redsys: { livemode: false, bizumRequest: true, savedCards: false } }), getSavedCard: ok({ card: { expiry: '2028-08' } }) }));
  await s.store.loadSavedCard();
  assert.equal(s.store.savedCard, null);
  assert.equal(s.fake.named('getSavedCard').length, 0);
});
