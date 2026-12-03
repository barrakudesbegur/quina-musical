// One order as Comandes and the Order page show it (apps/player/ordering/logic/order-view.ts; UX.md § 4.6, § 4.7,
// § 13.7): the steps and where it is on them, the status line, the payment chip, the stamp, the lines and the total,
// the handover, what can be done, and a past order's one line; plus which order the ready pill shows and the corner's
// look while a ready moment waits for the game's quiet (logic/corner.ts heldBadge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { art } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import {
  handoverLine,
  isStopped,
  lineSummary,
  minutesLeft,
  orderActions,
  orderLines,
  orderSteps,
  orderTitle,
  orderTotal,
  pastMeta,
  paymentChip,
  stampOf,
  statusLine,
  type OrderContext,
} from '../../../../../player/ordering/logic/order-view.ts';
import { barBadge, heldBadge } from '../../../../../player/ordering/logic/corner.ts';
import { firstTime } from '../../../../../player/ordering/logic/once.ts';
import { CONFIG, EVENT, FakeCookies, MENU, MemoryStore, TABLES, TOKEN, fakeClient, ok, order } from './fixtures.ts';

const NOW = Date.parse('2026-12-27T21:00:00.000Z');
const plain: OrderContext = { cancelling: false, paidHere: false, nowMs: NOW };
const cards = ['ent_cartro_normal', 'ent_cartro_especial'];
const pickup = { handover: { kind: 'pickup' } };
const delivery = { handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: '🌵' } } };
const toPlace = { handover: { kind: 'delivery', destination: { kind: 'place', place: 'Al costat de l’escenari' } } };
const paidMoney = { itemsCents: 1000, giveAwayCents: 0, dueCents: 1000, paidCents: 1000, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] };
const awaiting = { status: 'awaitingPayment', number: undefined, placedAt: undefined, paymentChoice: 'payNow', expiresAt: '2026-12-27T21:11:20.000Z' };

const labelsOf = (o: ReturnType<typeof order>) => orderSteps(o, plain)?.steps.map((s) => s.label);

test('the steps: a pickup ends at «Recollida», a delivery passes «De camí»; where the order is on them', () => {
  assert.deepEqual(labelsOf(order(pickup)), ['Rebuda', 'Llesta', 'Recollida']);
  assert.deepEqual(labelsOf(order(delivery)), ['Rebuda', 'Llesta', 'De camí', 'Lliurada']);
  const at = (o: Record<string, unknown>) => {
    const s = orderSteps(order(o), plain);
    return s === null ? null : [s.current, s.look.color, s.look.pattern ?? 'none'];
  };
  assert.deepEqual(at({ ...pickup, status: 'placed' }), [0, 'orange', 'stripes'], 'the bar prepares it: stripes pan');
  assert.deepEqual(at({ ...pickup, status: 'ready', readyAt: '2026-12-27T21:00:00.000Z' }), [1, 'green', 'stripes']);
  assert.deepEqual(at({ ...delivery, status: 'ready', readyAt: '2026-12-27T21:00:00.000Z', taken: { memberId: 'mem_1', at: '2026-12-27T21:01:00.000Z' } }), [2, 'green', 'stripes'], 'taken: «De camí»');
  // Members take lines, not orders (comandes ADR 0012): «De camí» only once every ready line is carried.
  const [line] = order().lines;
  const ready = { readyAt: '2026-12-27T21:00:00.000Z' };
  const takenLine = { ...line, ...ready, taken: { memberId: 'mem_1', at: '2026-12-27T21:01:00.000Z' } };
  const twoLines = (second: Record<string, unknown>) => ({ ...delivery, status: 'ready', ...ready, taken: takenLine.taken, lines: [takenLine, { ...line, id: 'lin_2', ...ready, ...second }] });
  assert.deepEqual(at(twoLines({})), [1, 'green', 'stripes'], 'a line ready after the take waits at the bar: not «De camí» as a whole');
  assert.deepEqual(at(twoLines({ taken: takenLine.taken })), [2, 'green', 'stripes'], 'both carried: «De camí»');
  assert.equal(statusLine(order(twoLines({})), plain), 'Llesta! Te la portaran.');
  assert.deepEqual(at({ ...delivery, status: 'handedOver' }), [4, 'green', 'none'], 'every step done');
  assert.deepEqual(at({ ...pickup, status: 'cancelled' }), [0, 'slate', 'none'], 'stopped where it was, greyed');
  assert.deepEqual(at({ ...pickup, status: 'cancelled', readyAt: '2026-12-27T21:00:00.000Z' }), [1, 'slate', 'none']);
  assert.equal(at(awaiting), null, 'awaiting payment: no steps yet');
  assert.equal(at({ ...awaiting, status: 'expired' }), null, 'never placed: none');
  assert.equal(orderSteps(order({ status: 'placed' }), { cancelling: true })?.look.color, 'slate', 'a cancel asked for greys them at once');
});

test('the status line, as UX.md § 4.7 says it', () => {
  const line = (o: Record<string, unknown>, context: Partial<OrderContext> = {}) => statusLine(order(o), { ...plain, ...context });
  assert.equal(line(awaiting), 'Pendent de pagar · Caduca d’aquí a 12 min');
  assert.equal(line({ ...awaiting, expiresAt: undefined }), 'Pendent de pagar');
  assert.equal(line(awaiting, { paidHere: true }), 'Esperant el número…', 'Stripe said paid: the number is on its way');
  assert.equal(line({ ...pickup, status: 'placed' }), 'La barra ja la prepara.');
  assert.equal(line({ ...pickup, status: 'ready', number: 23 }), 'Llesta! Passa a la barra i digues el 23.');
  assert.equal(line({ ...delivery, status: 'ready' }), 'Llesta! Te la portaran.');
  const taken = { status: 'ready', taken: { memberId: 'mem_1', at: '2026-12-27T21:01:00.000Z' } };
  assert.equal(line({ ...delivery, ...taken }), 'De camí: arriba a la taula 🌵.');
  assert.equal(line({ ...toPlace, ...taken }), 'De camí: arriba ara.');
  assert.equal(line({ ...delivery, status: 'handedOver' }), 'Lliurada.');
  assert.equal(line({ ...pickup, status: 'handedOver' }), 'Recollida.');
  assert.equal(line({ status: 'cancelled', cancellation: { kind: 'cancelled', by: 'customer' } }), 'Cancel·lada. L’has cancel·lada tu.');
  assert.equal(line({ status: 'cancelled', cancellation: { kind: 'rejected', by: 'member', reason: 'Se’ns ha acabat el gel' } }), 'Cancel·lada. La barra diu: Se’ns ha acabat el gel');
  assert.equal(line({ status: 'cancelled', cancellation: { kind: 'cancelled', by: 'system' } }), 'Cancel·lada.');
  assert.equal(line({ status: 'cancelled', cancellation: { kind: 'allLinesRemoved', by: 'member', memberId: 'mem_1' } }), 'Cancel·lada.', 'every line taken off: plain');
  assert.equal(line({ status: 'cancelled', cancellation: { kind: 'somethingNew', by: 'member', reason: 'x' } }), 'Cancel·lada.', 'a kind this client doesn’t know: plain');
  assert.equal(line({ ...awaiting, status: 'expired' }), 'Caducada. No s’ha pagat a temps. No t’hem cobrat res.');
  assert.equal(line({ status: 'placed' }, { cancelling: true }), 'Cancel·lant…');
  assert.equal(line({ status: 'somethingNew' }), null, 'a state this client doesn’t know: no line');
});

test('the minutes left to pay: whole minutes, at least one', () => {
  assert.equal(minutesLeft({ expiresAt: '2026-12-27T21:11:20.000Z' }, NOW), 12);
  assert.equal(minutesLeft({ expiresAt: '2026-12-27T21:00:05.000Z' }, NOW), 1);
  assert.equal(minutesLeft({ expiresAt: '2026-12-27T20:59:00.000Z' }, NOW), 1);
  assert.equal(minutesLeft({}, NOW), null);
});

test('the payment chip: paid, to pay with the balance, refunded whole or in part; none when nothing is owed', () => {
  const chip = (o: Record<string, unknown>, paidHere = false) => {
    const c = paymentChip(order(o), { paidHere });
    return c === null ? null : `${c.label} (${c.color})`;
  };
  assert.equal(chip({}), 'Per pagar · 10,00\u00a0€ (orange)');
  assert.equal(chip({ paymentState: 'paid', money: paidMoney }), 'Pagada (green)');
  assert.equal(chip({}, true), 'Pagada (green)', 'Stripe confirmed on this phone');
  assert.equal(chip({ status: 'cancelled', paymentState: 'nothingDue', refunded: true, money: { ...paidMoney, dueCents: 0, paidCents: 0, refundedCents: 1000 } }), 'Retornada (slate)');
  assert.equal(chip({ paymentState: 'paid', refunded: true, money: { ...paidMoney, dueCents: 500, refundedCents: 500 } }), 'Part retornada (slate)');
  assert.equal(chip({ status: 'cancelled', paymentState: 'nothingDue' }), null);
  assert.equal(chip({ ...awaiting, status: 'expired' }), null, 'an expired order owes nothing');
});

test('the stamp: «Cancel·lada» in red (also while the cancel is out), «Caducada» in slate', () => {
  assert.deepEqual(stampOf(order({ status: 'cancelled' }), { cancelling: false }), { label: 'Cancel·lada', color: 'red' });
  assert.deepEqual(stampOf(order({ status: 'placed' }), { cancelling: true }), { label: 'Cancel·lada', color: 'red' });
  assert.deepEqual(stampOf(order({ ...awaiting, status: 'expired' }), { cancelling: false }), { label: 'Caducada', color: 'slate' });
  assert.equal(stampOf(order({ status: 'ready' }), { cancelling: false }), null);
  assert.equal(isStopped(order({ status: 'handedOver' }), { cancelling: false }), false);
});

test('what can be done: cancel until ready, pay while awaiting, reorder once closed, the card after its handover, «Avisa’m» on its way', () => {
  const can = (o: Record<string, unknown>, context: Partial<OrderContext> = {}) => orderActions(order(o), { ...plain, ...context }, cards);
  assert.deepEqual(can({ status: 'placed' }), { cancel: true, pay: false, reorder: null, addCard: false, notify: true });
  assert.deepEqual(can({ status: 'placed', paymentState: 'paid', money: paidMoney }).cancel, true, 'paid on the phone: refunded');
  assert.deepEqual(can(awaiting), { cancel: true, pay: true, reorder: null, addCard: false, notify: false });
  assert.deepEqual(can(awaiting, { paidHere: true }), { cancel: true, pay: false, reorder: null, addCard: false, notify: true });
  assert.equal(can({ status: 'ready' }).cancel, false, 'ready: no cancel');
  assert.equal(can({ status: 'ready' }).notify, false, 'ready: «Avisa’m» has nothing left to say');
  assert.equal(can({ status: 'handedOver' }).reorder, 'reorder');
  assert.equal(can({ status: 'cancelled' }).reorder, 'reorderAgain');
  assert.equal(can({ ...awaiting, status: 'expired' }).reorder, 'reorderAgain');
  assert.equal(can({ status: 'placed' }, { cancelling: true }).cancel, false, 'a cancel already out');
  const withCard = (removed: boolean) => ({
    status: 'handedOver',
    lines: [
      {
        id: 'lin_c',
        kind: 'menuEntry',
        menuEntryId: 'ent_cartro_normal',
        productId: 'prd_c',
        productName: 'Cartró normal',
        variantId: 'var_c',
        options: [],
        unitPriceCents: 1500,
        quantity: 1,
        totalCents: 1500,
        vatRate: 0,
        alcohol: false,
        stationId: 'sta_barra',
        ...(removed ? { removed: { reason: 'other', memberId: 'mem_1', at: '2026-12-27T21:00:00.000Z' } } : {}),
      },
    ],
  });
  assert.equal(can(withCard(false)).addCard, true, 'Q8: «Afegeix el cartró»');
  assert.equal(can(withCard(true)).addCard, false, 'a card line taken off: nothing to add');
  assert.equal(can({ status: 'handedOver' }).addCard, false, 'no card in it');
});

test('the lines, the total and the handover', () => {
  const o = order({
    customerName: 'Pau',
    lines: [
      ...order().lines,
      {
        id: 'lin_2',
        kind: 'menuEntry',
        menuEntryId: 'ent_cervesa',
        productId: 'prd_cervesa',
        productName: 'Cervesa',
        variantId: 'var_cervesa',
        variantName: 'Estrella Damm',
        options: [],
        unitPriceCents: 300,
        quantity: 1,
        totalCents: 300,
        vatRate: 10,
        alcohol: true,
        stationId: 'sta_barra',
        removed: { reason: 'idCheckFailed', memberId: 'mem_1', at: '2026-12-27T21:00:00.000Z' },
      },
    ],
  });
  assert.deepEqual(orderLines(o), [
    { id: 'lin_1', text: '2 Gintònics', quiet: null, note: null, amount: '10,00\u00a0€', alcohol: true, illustration: art('combination-combinat-gin-tonica'), removed: false, removedNote: null },
    // A line from a comandes before line names: its product, the picks quiet after it.
    { id: 'lin_2', text: 'Cervesa', quiet: 'Estrella Damm', note: null, amount: '3,00\u00a0€', alcohol: true, illustration: null, removed: true, removedNote: 'Treta: no s’ha pogut comprovar l’edat' },
  ]);
  assert.equal(lineSummary(o), '2 Gintònics', 'a removed line is left out of the summary');
  const [first] = order().lines;
  const card = order({
    lines: [
      { ...first, lineName: { one: 'Combinat de rom', other: 'Combinats de rom' }, otherPicks: ['Fanta Taronja'], note: 'Poc gel' },
      { ...first, id: 'lin_k', quantity: 1, alcohol: false, lineName: { one: 'Cartró normal', other: 'Cartrons normals' }, otherPicks: [], priceLabel: 'Des de la Quina 3' },
    ],
  });
  assert.deepEqual(
    orderLines(card).map((l) => [l.text, l.quiet, l.note]),
    [
      ['2 Combinats de rom', 'Fanta Taronja', '«Poc gel»'],
      ['Cartró normal', 'Des de la Quina 3', null],
    ],
    'one line: the counted line name, then quiet what it doesn’t say and a card’s price label',
  );
  assert.equal(orderTotal(o), '10,00\u00a0€');
  assert.equal(orderTotal(order({ status: 'cancelled', money: { ...paidMoney, dueCents: 0 } })), '10,00\u00a0€', 'stopped: what it would have cost');
  assert.equal(handoverLine(o), 'A la taula B3 · A nom de Pau');
  assert.equal(handoverLine(order({ ...pickup, customerName: undefined })), 'A la barra');
  assert.equal(handoverLine(order({ ...toPlace, customerName: undefined })), 'Al costat de l’escenari');
  assert.equal(orderTitle(order({ number: 23 })), 'Comanda 23');
  assert.equal(orderTitle(order(awaiting)), 'La teva comanda');
});

test('a past order’s line: the number, the word and the clock as the app writes it', () => {
  const closed = '2026-12-27T20:47:00.000Z'; // 9:47 pm in Begur
  assert.equal(pastMeta(order({ number: 21, ...delivery, status: 'handedOver', closedAt: closed }), plain), '21 · Lliurada · 9:47 pm');
  assert.equal(pastMeta(order({ number: 21, ...pickup, status: 'handedOver', handedOverAt: closed }), plain), '21 · Recollida · 9:47 pm');
  assert.equal(pastMeta(order({ ...awaiting, status: 'expired', updatedAt: closed }), plain), 'Caducada · 9:47 pm');
  assert.equal(pastMeta(order({ number: 4, status: 'placed', updatedAt: closed }), { ...plain, cancelling: true }), '4 · Cancel·lada · 9:47 pm');
});

test('the corner keeps a ready order’s last look until its moment plays (the kick flips it green)', () => {
  const ready = barBadge(order({ id: 'a', number: 7, status: 'ready' }), 0);
  assert.deepEqual(heldBadge(ready, new Set(['a'])), { kind: 'order', state: 'placed', number: 7, orderId: 'a' });
  assert.equal(heldBadge(ready, new Set()), ready);
  assert.equal(heldBadge(ready, new Set(['b'])), ready, 'another order held changes nothing');
  const cart = barBadge(null, 3);
  assert.equal(heldBadge(cart, new Set(['a'])), cart);
});

test('a moment once per order: the number’s roll and «PAGADA ✓»', () => {
  assert.equal(firstTime('reveal', 'ord_once'), true);
  assert.equal(firstTime('reveal', 'ord_once'), false);
  assert.equal(firstTime('paidStamp', 'ord_once'), true, 'each moment on its own');
});

test('the ready pill shows the newest ready (or on its way) order the player hasn’t opened since', async () => {
  registerSvelteModules();
  const { OrderingStore } = await import('../../../../../player/ordering/model.svelte.ts');
  const at = (min: number) => `2026-12-27T21:${String(min).padStart(2, '0')}:00.000Z`;
  const orders = [
    order({ id: 'old', number: 3, status: 'ready', createdAt: at(1) }),
    order({ id: 'new', number: 4, status: 'ready', createdAt: at(5) }),
    order({ id: 'placed', number: 5, status: 'placed', createdAt: at(9) }),
  ];
  const fake = fakeClient({ getEvent: ok(EVENT), getMenu: ok(MENU), listTables: ok(TABLES), listOrders: ok({ items: orders }) });
  const storage = new MemoryStore();
  storage.setItem('quina.ordering.v1', JSON.stringify({ v: 1, checkout: {}, events: { evt_1: { customer: { token: TOKEN, customerId: 'cus_1' }, cart: [], usedAtMs: 1 } } }));
  const store = new OrderingStore({ config: CONFIG, client: fake.client, storage, cookies: new FakeCookies(), destination: { destination: null, set: () => {} } });
  await store.loadOrders();
  assert.equal(store.readyNotice?.id, 'new');
  store.markSeen('new');
  assert.equal(store.readyNotice?.id, 'old', 'opened: the next one');
  store.markSeen('old');
  assert.equal(store.readyNotice, null);
});
