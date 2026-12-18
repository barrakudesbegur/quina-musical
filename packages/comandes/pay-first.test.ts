// pay-first.ts against comandes's own examples (packages/domain/test/pay-first.test.ts at b7981dc), and where a held order is collected.
import assert from 'node:assert/strict';
import test from 'node:test';
import { changeToBring, collectedWhereTheyAre, likelyCash, paidFirst, startsOnHold } from './pay-first.ts';

const DEFAULT = { mode: 'above', aboveCents: 3000 } as const;

test('an order starts on hold when it takes what the customer owes past the event’s amount; a big one split into small ones too', () => {
  assert.equal(startsOnHold(DEFAULT, { totalCents: 3000, openUnpaidBalances: [] }), false);
  assert.equal(startsOnHold(DEFAULT, { totalCents: 3001, openUnpaidBalances: [] }), true);
  assert.equal(startsOnHold(DEFAULT, { totalCents: 500, openUnpaidBalances: [1500, 1000] }), false);
  assert.equal(startsOnHold(DEFAULT, { totalCents: 501, openUnpaidBalances: [1500, 1000] }), true);
});

test('never, always (but nothing to pay), an older comandes and an unknown mode', () => {
  assert.equal(startsOnHold({ mode: 'never', aboveCents: 3000 }, { totalCents: 90_000, openUnpaidBalances: [] }), false);
  assert.equal(startsOnHold({ mode: 'always', aboveCents: 3000 }, { totalCents: 1, openUnpaidBalances: [] }), true);
  assert.equal(startsOnHold({ mode: 'always', aboveCents: 3000 }, { totalCents: 0, openUnpaidBalances: [] }), false);
  assert.equal(startsOnHold(undefined, { totalCents: 90_000, openUnpaidBalances: [] }), false);
  assert.equal(startsOnHold({ mode: 'unknown', aboveCents: 1 }, { totalCents: 90_000, openUnpaidBalances: [] }), false);
});

test('the change to bring: from the cash they said, nothing for the exact amount, not known otherwise', () => {
  assert.equal(changeToBring({ method: 'cash', cashCents: 2000 }, 500), 1500);
  assert.equal(changeToBring({ method: 'cash', cashCents: 500 }, 500), 0);
  assert.equal(changeToBring({ method: 'cash', cashCents: 500 }, 700), undefined, 'a line was added');
  assert.equal(changeToBring({ method: 'cash' }, 500), undefined);
  assert.equal(changeToBring({ method: 'card' }, 500), undefined);
  assert.equal(changeToBring(undefined, 500), undefined);
});

test('the likely cash: one note or two that cover it, at most three; none over 100 €', () => {
  assert.deepEqual(likelyCash(500), [1000, 2000, 5000]);
  assert.deepEqual(likelyCash(1000), [2000, 5000]);
  assert.deepEqual(likelyCash(2200), [3000, 4000, 5000]);
  assert.deepEqual(likelyCash(5000), [6000, 7000, 10_000]);
  assert.deepEqual(likelyCash(10_000), []);
});

test('a held order is collected where the customer is when the order says it, else at the bar', () => {
  const table = { kind: 'table', tableId: 'tbl_1', tableLabel: 'B3' } as const;
  assert.equal(collectedWhereTheyAre({ kind: 'delivery', destination: table }), true);
  assert.equal(collectedWhereTheyAre({ kind: 'pickup', destination: table }), true, 'a pickup that says where they are');
  assert.equal(collectedWhereTheyAre({ kind: 'pickup' }), false);
  assert.equal(collectedWhereTheyAre({ kind: 'onTheSpot' }), false);
});

test('«Pagada» is a step while it’s held, or once its payment let it through; not when the bar trusted them', () => {
  const at = '2026-12-27T20:00:00.000Z';
  assert.equal(paidFirst({ hold: { at }, paymentState: 'unpaid' }), true);
  assert.equal(paidFirst({ releasedAt: at, paymentState: 'paid' }), true);
  assert.equal(paidFirst({ releasedAt: at, paymentState: 'nothingDue' }), true);
  assert.equal(paidFirst({ releasedAt: at, paymentState: 'unpaid' }), false, 'let through unpaid');
  assert.equal(paidFirst({ paymentState: 'paid' }), false, 'never held, or a member’s undo');
});
