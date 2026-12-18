// One order as the Comandes tab lists it (apps/player/ordering/logic/order-row.ts; UX.md § 4.6; the user, 5 Dec 2026:
// "maybe just a label is fine to let the user know the state or what to do"): the number's disc, the state in the live
// order pill's words and colours, one short line of what to do or what's next, the lines' stickers (three, then «+n»),
// muted when it stopped early, and its name for screen readers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireOrder } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { orderRow } from '../../../../../player/ordering/logic/order-row.ts';
import type { OrderContext } from '../../../../../player/ordering/logic/order-view.ts';
import { order } from './fixtures.ts';

const NOW = Date.parse('2026-12-27T21:00:00.000Z');
const plain: OrderContext = { cancelling: false, paidHere: false, nowMs: NOW };
const T = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
const PICKUP = { handover: { kind: 'pickup' } };
const DELIVERY = { handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } } };
const awaiting = { status: 'awaitingPayment', number: undefined, placedAt: undefined, paymentChoice: 'payNow', expiresAt: '2026-12-27T21:11:20.000Z' };
const base = (wireOrder().lines as Record<string, unknown>[])[0] ?? {};
const line = (id: string, name: string, marks: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...base,
  id,
  productName: name,
  lineName: { one: name, other: `${name}s` },
  otherPicks: [],
  options: [],
  quantity: 1,
  totalCents: 250,
  ...marks,
});
const taken = { taken: { memberId: 'mem_1', at: T(5) } };

/** What a row shows, in a line: [disc, state label, colour, solid, icon, hint]. */
const shown = (o: ReturnType<typeof order>, context: OrderContext = plain) => {
  const row = orderRow(o, context);
  return [row.disc.value, row.disc.color, row.state.label, row.state.color, row.state.solid, row.state.icon, row.hint];
};

test('an open order: the pill’s word and fill as its state, and what to do or what’s next', () => {
  assert.deepEqual(shown(order({ ...PICKUP, number: 12, status: 'placed' })), ['12', 'snow', 'En marxa', 'orange', true, null, 'La barra la prepara']);
  assert.deepEqual(shown(order({ ...PICKUP, number: 12, status: 'ready', readyAt: T(4) })), ['12', 'snow', 'A la barra!', 'green', true, null, 'Passa a la barra i digues el\u00a012']);
  assert.deepEqual(shown(order({ ...DELIVERY, number: 12, status: 'ready', readyAt: T(4) })), ['12', 'snow', 'A punt', 'green', true, null, 'T’ho portaran']);
  assert.deepEqual(shown(order({ ...DELIVERY, number: 12, status: 'ready', readyAt: T(4), ...taken })), ['12', 'snow', 'De camí', 'green', true, null, 'Arriba a la taula B3']);
  assert.deepEqual(shown(order({ number: 1, status: 'ready', readyAt: T(4), ...PICKUP }))[6], 'Passa a la barra i digues l’1', 'the number after «el» as said');
});

test('to pay: the amount in the state, the minutes left as its line, the bank card on the disc; paid on this phone, being made', () => {
  assert.deepEqual(shown(order(awaiting)), ['', 'orange', 'Per pagar · 10,00 €', 'orange', true, null, 'Caduca d’aquí a 12 min']);
  assert.equal(orderRow(order(awaiting), plain).disc.icon, 'card-pay', 'an icon, never a «!» (the user, 5 Dec 2026)');
  assert.equal(orderRow(order({ ...PICKUP, number: 12, status: 'placed' }), plain).disc.icon, null);
  assert.equal(orderRow(order({ ...awaiting, expiresAt: undefined }), plain).hint, null, 'no expiry known: the state says it');
  assert.deepEqual(shown(order(awaiting), { ...plain, paidHere: true }), [null, 'snow', 'En marxa', 'orange', true, null, 'Esperant el número…']);
});

test('an order in parts: the part as its line («Passa a recollir: Birra», «Ja tens: Birra»)', () => {
  const lines = [line('a', 'Birra', { readyAt: T(3) }), line('b', 'Bikini')];
  const tickets = [{ stationId: 'sta_barra', status: 'preparing', lineIds: ['a', 'b'] }];
  assert.deepEqual(shown(order({ ...PICKUP, number: 23, status: 'placed', lines, tickets })).slice(2), ['A la barra!', 'green', true, null, 'Passa a recollir: Birra']);
  const withYou = [line('a', 'Birra', { readyAt: T(3), handedOver: { memberId: 'mem_1', at: T(4) } }), line('b', 'Bikini')];
  assert.deepEqual(shown(order({ ...DELIVERY, number: 23, status: 'placed', lines: withYou, tickets: [{ stationId: 'sta_barra', status: 'preparing', lineIds: ['b'] }] })).slice(2), ['En marxa', 'orange', true, null, 'Ja tens: Birra']);
});

test('a pickup a member brings instead (D497): comandes’s words as its line', () => {
  const brought = { handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' }, fromPickup: { memberId: 'mem_1', at: T(6) } } };
  assert.equal(orderRow(order({ ...brought, number: 12, status: 'placed' }), plain).hint, 'Te la portem a la taula B3');
});

test("being paid on the bank's side (P6): «Pagant», with nothing to hurry about", () => {
  const row = orderRow(order(awaiting), { ...plain, paying: true });
  assert.deepEqual([row.state.label, row.state.color, row.hint], ['Pagant', 'orange', null]);
  assert.equal(orderRow(order(awaiting), { ...plain, paying: true, paidHere: true }).state.label, 'En marxa');
});

test('an order that’s over: the past word on the palette’s pale fill, with ✓ or ✕, muted when it stopped early', () => {
  const closed = '2026-12-27T20:47:00.000Z'; // 9:47 pm in Begur
  assert.deepEqual(shown(order({ number: 21, ...DELIVERY, status: 'handedOver', closedAt: closed })), ['21', 'snow', 'Lliurada', 'green', false, 'check', '9:47 pm']);
  assert.deepEqual(shown(order({ number: 21, ...PICKUP, status: 'handedOver', handedOverAt: closed })).slice(2), ['Recollida', 'green', false, 'check', '9:47 pm']);
  const rejected = order({ number: 4, status: 'cancelled', cancellation: { kind: 'rejected', by: 'member', reason: 'S’ha acabat el pernil' }, closedAt: closed });
  assert.deepEqual(shown(rejected).slice(2), ['Cancel·lada', 'red', false, 'close', 'La barra diu: S’ha acabat el pernil']);
  assert.equal(orderRow(rejected, plain).stopped, true);
  assert.equal(orderRow(order({ number: 4, status: 'cancelled', cancellation: { kind: 'cancelled', by: 'customer' }, closedAt: closed }), plain).hint, 'L’has cancel·lada tu');
  assert.deepEqual(shown(order({ ...awaiting, status: 'expired', updatedAt: closed })), ['–', 'slate', 'Caducada', 'slate', false, 'close', 'No s’ha pagat a temps']);
  assert.deepEqual(shown(order({ number: 4, status: 'placed' }), { ...plain, cancelling: true }).slice(2), ['Cancel·lada', 'red', false, 'close', 'Cancel·lant…']);
  assert.equal(orderRow(order({ number: 21, status: 'handedOver', closedAt: closed }), plain).stopped, false);
});

test('the stickers: the lines’ own, three at most, then how many more; a removed line is left out', () => {
  const lines = ['Birra', 'Bikini', 'Clara', 'Aigua', 'Crispetes'].map((name, i) => line(`l${String(i)}`, name, i === 3 ? { removed: { reason: 'idCheckFailed', memberId: 'mem_1', at: T(2) } } : {}));
  const row = orderRow(order({ number: 12, status: 'placed', lines, tickets: [] }), plain);
  assert.deepEqual(row.stickers.map((s) => s.lineId), ['l0', 'l1', 'l2']);
  assert.equal(row.more, 1);
  assert.ok(row.stickers.every((s) => s.illustration !== null), 'the illustration each line was ordered with');
});

test('its name: who, the state and its line, then what a tap does', () => {
  assert.equal(orderRow(order({ ...PICKUP, number: 12, status: 'placed' }), plain).label, 'Comanda 12: En marxa. La barra la prepara. Obre-la');
  assert.equal(orderRow(order({ ...PICKUP, number: 12, status: 'ready', readyAt: T(4) }), plain).label, 'Comanda 12: A la barra! Passa a la barra i digues el\u00a012. Obre-la');
  assert.equal(orderRow(order(awaiting), { ...plain, paidHere: true }).label, 'La teva comanda: En marxa. Esperant el número… Obre-la');
});

test('held until it’s paid: «Per pagar» with its number, and who does what; paying meanwhile, «Pagant»', () => {
  const held = { number: 12, status: 'placed', hold: { at: T(0) } };
  assert.deepEqual(shown(order({ ...DELIVERY, ...held })), ['12', 'snow', 'Per pagar · 10,00\u00a0€', 'orange', true, null, 'Ara passem a cobrar-te']);
  assert.equal(shown(order({ ...PICKUP, ...held }))[6], 'Paga-la a la barra');
  assert.deepEqual(shown(order({ ...PICKUP, ...held }), { ...plain, paying: true }).slice(2), ['Pagant', 'orange', true, null, null]);
  assert.deepEqual(shown(order({ ...PICKUP, ...held }), { ...plain, paidHere: true }).slice(2), ['En marxa', 'orange', true, null, 'La barra la prepara']);
});
