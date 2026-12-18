// Paying when it's handed over (apps/player/ordering/logic/handover-payment.ts; UX.md § 4.5, § 4.7; 18 Dec, comandes's
// final design): «Amb què pagaràs?»'s tiles (a tap adds one, «−» takes one back, «Ho tinc just»), the live line, the
// total that goes (`cashCents`, too little as it is), and the tiles from an order's total.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_CASH,
  addPiece,
  asksCash,
  cashFrom,
  cashLine,
  cashPayment,
  cashTotal,
  handoverPaymentOf,
  removePiece,
  toggleExact,
} from '../../../../../player/ordering/logic/handover-payment.ts';

const euroText = (s: string | null) => s?.replaceAll('\u00a0', ' ') ?? null;

test('the tiles: a tap adds one, «−» takes one back; «Ho tinc just» instead of them; nothing said at first', () => {
  assert.equal(cashLine(NO_CASH, 1250), null, 'nothing picked first; empty is fine');
  let count = addPiece(NO_CASH, 2000);
  count = addPiece(count, 2000);
  assert.equal(cashTotal(count, 1250), 4000);
  assert.equal(euroText(cashLine(count, 3250)), 'Portes 40 €: et tornem 7,50 €');
  count = removePiece(count, 2000);
  assert.equal(euroText(cashLine(count, 2250)), 'Falten 2,50 €', 'too little says what’s missing');
  count = addPiece(addPiece(count, 200), 50);
  assert.equal(euroText(cashLine(count, 2250)), 'Just, sense canvi');
  assert.equal(euroText(cashLine(addPiece(NO_CASH, 50), 1250)), 'Falten 12,00 €');
  assert.deepEqual(removePiece(NO_CASH, 500), NO_CASH, 'none to take back');
  const exact = toggleExact(count);
  assert.deepEqual([exact.exact, cashTotal(exact, 1250), cashLine(exact, 1250)], [true, 1250, 'Just, sense canvi']);
  assert.deepEqual(addPiece(exact, 500).counts, { 500: 1 }, 'a tile after «Ho tinc just»: the tiles again');
  assert.deepEqual(toggleExact(exact), NO_CASH);
  let many = NO_CASH;
  for (let i = 0; i < 25; i += 1) many = addPiece(many, 100);
  assert.equal(many.counts[100], 20, 'at most twenty of one');
});

test('what goes: only the total (`cashCents`), too little as it is; «Datàfon» is the card on the terminal', () => {
  assert.deepEqual(cashPayment(NO_CASH, 1250), { method: 'cash' });
  assert.deepEqual(cashPayment(addPiece(NO_CASH, 1000), 1250), { method: 'cash', cashCents: 1000 });
  assert.deepEqual(cashPayment(toggleExact(NO_CASH), 1250), { method: 'cash', cashCents: 1250 });
  assert.deepEqual(handoverPaymentOf('terminal', addPiece(NO_CASH, 1000), 1250), { method: 'card' });
  assert.deepEqual(handoverPaymentOf('cash', addPiece(NO_CASH, 5000), 1250), { method: 'cash', cashCents: 5000 });
});

test('the tiles from an order’s total: «Ho tinc just» when it’s what’s owed, else the fewest pieces, the biggest first', () => {
  assert.deepEqual(cashFrom(undefined, 1250), NO_CASH);
  assert.deepEqual(cashFrom({ method: 'card' }, 1250), NO_CASH);
  assert.deepEqual(cashFrom({ method: 'cash' }, 1250), NO_CASH);
  assert.equal(cashFrom({ method: 'cash', cashCents: 1250 }, 1250).exact, true);
  assert.deepEqual(cashFrom({ method: 'cash', cashCents: 3750 }, 1250).counts, { 2000: 1, 1000: 1, 500: 1, 200: 1, 50: 1 });
});

test('askCashAmount (comandes 21f4993): «Amb què pagaràs?» before ordering only with `always`, on the order’s page unless `never`', () => {
  assert.deepEqual([asksCash('always', 'beforeOrdering'), asksCash('always', 'orderPage')], [true, true]);
  assert.deepEqual([asksCash('afterOrdering', 'beforeOrdering'), asksCash('afterOrdering', 'orderPage')], [false, true]);
  assert.deepEqual([asksCash('never', 'beforeOrdering'), asksCash('never', 'orderPage')], [false, false]);
  assert.deepEqual([asksCash(undefined, 'beforeOrdering'), asksCash('unknown', 'orderPage')], [true, true], 'an older comandes, or a value this client doesn’t know: always');
});
