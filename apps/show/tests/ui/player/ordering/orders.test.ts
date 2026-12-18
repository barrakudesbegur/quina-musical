// This phone's orders (apps/player/ordering/logic/orders.ts, corner.ts, place.ts, bar-nav.ts, menu.ts): the newest
// version of each order wins and a skipped version is a gap; which open order the live pill shows; the corner's cart;
// what comandes's answers mean to the Cistella; the bar drawer's pages; the menu as the public stream changes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../../../../../packages/comandes/index.ts';
import { canCancel, customerIdOf, liveStateOf, mergeOrders, openOrders, ordersSeq, paidOffHold, pastOrders, upsertOrder } from '../../../../../player/ordering/logic/orders.ts';
import { pickPill } from '../../../../../player/ordering/logic/pill.ts';
import { barBadge, barBadgeLook, barCornerLabel } from '../../../../../player/ordering/logic/corner.ts';
import { attemptFor, cancelRefusalOf, placeStep, refusalOfProblem } from '../../../../../player/ordering/logic/place.ts';
import { openBar, pageKey, popPage, pushPage, showOrder, showTab } from '../../../../../player/ordering/logic/bar-nav.ts';
import { menuStale, publicResumeSeq, removeEntry, upsertEntry, withEventState } from '../../../../../player/ordering/logic/menu.ts';
import { EVENT, MENU, cervesa, order } from './fixtures.ts';

const none = new Set<string>();

test('an order kept at its newest version: a replay or a late answer never takes it back; a skipped version is a gap', () => {
  const v1 = order({ id: 'a', version: 1 });
  let r = upsertOrder([], v1);
  assert.deepEqual([r.changed, r.gap, r.previous], [true, false, null]);
  r = upsertOrder(r.orders, order({ id: 'a', version: 2, status: 'ready' }));
  assert.deepEqual([r.changed, r.gap, r.previous?.version], [true, false, 1]);
  const stale = upsertOrder(r.orders, v1);
  assert.deepEqual([stale.changed, stale.orders], [false, r.orders]);
  const jump = upsertOrder(r.orders, order({ id: 'a', version: 5, status: 'handedOver' }));
  assert.equal(jump.gap, true, 'versions 3 and 4 were missed: read the orders again');
  assert.equal(upsertOrder([], order({ id: 'b', version: 3 })).gap, true, 'an order first seen past its first version');
});

test('a reading merged with what the phone has: newer versions win; one placed since the reading stays', () => {
  const kept = [order({ id: 'a', version: 3, status: 'ready' }), order({ id: 'new', version: 1, createdAt: '2026-12-27T21:00:00.000Z' }), order({ id: 'old', version: 1 })];
  const answer = [order({ id: 'a', version: 2 }), order({ id: 'b', version: 1, createdAt: '2026-12-27T20:30:00.000Z' })];
  const merged = mergeOrders(kept, answer, '2026-12-27T20:45:00.000Z');
  assert.deepEqual(
    merged.map((o) => [o.id, o.version]),
    [
      ['new', 1],
      ['b', 1],
      ['a', 3],
    ],
    'newest first; «old» (not in the answer, not newer than it) goes',
  );
});

test('open and past orders; a cancel shows at once (the order leaves «Ara»)', () => {
  const orders = [order({ id: 'p', status: 'placed' }), order({ id: 'h', status: 'handedOver' }), order({ id: 'x', status: 'expired' })];
  assert.deepEqual(openOrders(orders, none).map((o) => o.id), ['p']);
  assert.deepEqual(openOrders(orders, new Set(['p'])), []);
  assert.deepEqual(pastOrders(orders, new Set(['p'])).map((o) => o.id).toSorted(), ['h', 'p', 'x']);
  assert.equal(canCancel(order({ status: 'awaitingPayment' })), true);
  assert.equal(canCancel(order({ status: 'ready' })), false);
  assert.equal(customerIdOf(orders), 'cus_1');
  assert.equal(ordersSeq([order({ seq: 40 }), order({ id: 'z', seq: 52 })]), 52);
  assert.equal(ordersSeq([]), null);
});

test("the pill's order: the one the player acts on first; «ready» splits once taken", () => {
  const placed = order({ id: 'p', status: 'placed', number: 21, createdAt: '2026-12-27T20:10:00.000Z' });
  const ready = order({ id: 'r', status: 'ready', number: 22, handover: { kind: 'pickup' }, createdAt: '2026-12-27T20:00:00.000Z' });
  const taken = order({ id: 't', status: 'ready', number: 23, taken: { memberId: 'mem_1', at: '2026-12-27T20:20:00.000Z' } });
  const bring = order({ id: 'b', status: 'ready', number: 24, createdAt: '2026-12-27T20:40:00.000Z' });
  const paying = order({ id: 'w', status: 'awaitingPayment', createdAt: '2026-12-27T20:30:00.000Z' });
  /** The order the live pill shows among the open ones (the store's `openOrders`, newest first). */
  const liveOrder = (orders: readonly Order[], cancelling: ReadonlySet<string>) => pickPill(openOrders(orders, cancelling).map((o) => ({ order: o, ending: null })))?.lead.order ?? null;
  assert.equal(liveOrder([placed, ready, taken, bring, paying], none)?.id, 'r', 'a pickup ready over taken over a delivery ready over placed over awaiting payment');
  assert.equal(liveOrder([placed, taken, bring, paying], none)?.id, 't', 'on its way: look up, over a delivery a member will bring');
  assert.equal(liveOrder([placed, bring, paying], none)?.id, 'b');
  assert.equal(liveOrder([placed, paying], none)?.id, 'p');
  assert.equal(liveOrder([paying], none)?.id, 'w');
  assert.equal(liveOrder([ready], new Set(['r'])), null, 'one being cancelled is out');
  assert.deepEqual([placed, ready, taken, paying, order({ status: 'cancelled' })].map(liveStateOf), ['placed', 'ready', 'onItsWay', 'toPay', null]);
});

test('the badge is only the cart\'s count (the live order pill owns the orders: the user, 3 Dec)', () => {
  assert.deepEqual(barBadge(0), { kind: 'none' });
  assert.deepEqual(barBadge(3), { kind: 'cart', count: 3 });
  assert.equal(barBadgeLook(barBadge(0)), null);
  assert.deepEqual(barBadgeLook(barBadge(3)), { color: 'orange', text: '3' });
  assert.equal(barCornerLabel(barBadge(0)), 'Barra');
  assert.equal(barCornerLabel(barBadge(3)), 'Barra: 3 a la cistella');
});

test("comandes's refusals as the Cistella shows them", () => {
  const p = (code: string, extra: Record<string, unknown> = {}) => ({ type: 't', title: code, status: 409, httpStatus: 409, code, ...extra }) as never;
  assert.deepEqual(refusalOfProblem(p('priceChanged', { totalCents: 650, expectedTotalCents: 600 })), { kind: 'priceChanged', totalCents: 650, lines: [] });
  const relabelled = { lineIndex: 0, menuEntryId: 'ent_cartro_normal', unitPriceCents: 600, priceLabel: 'Des de la Quina 4' };
  assert.deepEqual(refusalOfProblem(p('priceChanged', { totalCents: 600, expectedTotalCents: 600, lines: [relabelled] })), { kind: 'priceChanged', totalCents: 600, lines: [relabelled] }, 'a label that changed (ADR 0013)');
  assert.deepEqual(refusalOfProblem(p('soldOut', { menuEntryId: 'e', remaining: 2, requested: 3 })), { kind: 'soldOut', menuEntryId: 'e', variantId: null, remaining: 2 });
  assert.deepEqual(refusalOfProblem(p('soldOut', { menuEntryId: 'e', variantId: 'v', stockItemId: 's', remaining: 0, requested: 1 })), { kind: 'soldOut', menuEntryId: 'e', variantId: 'v', remaining: 0 }, 'a variant’s stock item');
  assert.deepEqual(refusalOfProblem(p('optionSoldOut', { menuEntryId: 'e', optionId: 'o' })), { kind: 'optionSoldOut', menuEntryId: 'e', optionId: 'o', remaining: null }, 'sold out by hand');
  assert.deepEqual(refusalOfProblem(p('optionSoldOut', { menuEntryId: 'e', optionId: 'o', stockItemId: 's', remaining: 2, requested: 3 })), { kind: 'optionSoldOut', menuEntryId: 'e', optionId: 'o', remaining: 2 }, 'its stock item ran short');
  assert.deepEqual(refusalOfProblem(p('unavailable', { menuEntryId: 'e', reason: 'Durant la quina' })), { kind: 'unavailable', menuEntryId: 'e', reason: 'Durant la quina' });
  assert.deepEqual(refusalOfProblem(p('eventNotOpen', { eventStatus: 'draft' })), { kind: 'eventNotOpen', when: 'before' });
  assert.deepEqual(refusalOfProblem(p('eventNotOpen', { eventStatus: 'closed' })), { kind: 'eventNotOpen', when: 'after' });
  assert.deepEqual(refusalOfProblem(p('eventNotOpen', { eventStatus: 'unknown' })), { kind: 'eventNotOpen', when: 'unknown' });
  assert.deepEqual(refusalOfProblem(p('rateLimited', { retryAfterSeconds: 5 })), { kind: 'rateLimited', retryAfterS: 5 });
  assert.deepEqual(refusalOfProblem(p('validation', { issues: [{ path: ['lines', 2, 'quantity'], message: 'x' }] })), { kind: 'invalid', lineIndex: 2 });
  assert.deepEqual(refusalOfProblem(p('customerBlocked')), { kind: 'blocked' });
  assert.deepEqual(refusalOfProblem(p('amountTooLow', { minimumCents: 50 })), { kind: 'amountTooLow', minimumCents: 50 }, 'paying now under 0,50 €');
  assert.deepEqual(refusalOfProblem(p('unknown')), { kind: 'failed' });
});

test('a lost connection is retried with the same key; comandes busy with the key, too; anything else is refused', () => {
  assert.deepEqual(placeStep({ kind: 'network', reason: 'offline' }, 0), { kind: 'retry', afterMs: 1000 });
  assert.deepEqual(placeStep({ kind: 'network', reason: 'timeout' }, 9), { kind: 'retry', afterMs: 15_000 });
  const inUse = { kind: 'problem', problem: { code: 'idempotencyKeyInUse', retryAfterSeconds: 2 } } as never;
  assert.deepEqual(placeStep(inUse, 0), { kind: 'retry', afterMs: 2000 });
  assert.deepEqual(placeStep({ kind: 'badResponse', status: 502, message: 'html' }, 0), { kind: 'refused', refusal: { kind: 'failed' } });
  const key = () => 'k2';
  const first = attemptFor(null, 'f1', () => 'k1');
  assert.equal(attemptFor(first, 'f1', key), first, 'the same order: the same key');
  assert.deepEqual(attemptFor(first, 'f2', key), { key: 'k2', fingerprint: 'f2' }, 'a changed order: a new key');
});

test('a refused cancel: ready meanwhile, part paid at the bar, stale or forbidden (read it again), or no answer', () => {
  const p = (code: string) => ({ kind: 'problem', problem: { code } }) as never;
  assert.equal(cancelRefusalOf(p('invalidTransition')), 'ready');
  assert.equal(cancelRefusalOf(p('cancelNeedsBar')), 'needsBar');
  assert.equal(cancelRefusalOf(p('versionConflict')), 'stale');
  assert.equal(cancelRefusalOf(p('forbidden')), 'recheck');
  assert.equal(cancelRefusalOf(p('notFound')), 'failed');
  assert.equal(cancelRefusalOf({ kind: 'network', reason: 'offline' }), 'notSent');
});

test("the bar drawer's pages: where it opens, push, pop, a tab, an order's page (replacing the Cistella)", () => {
  assert.deepEqual(openBar({ kind: 'auto' }, false), { tab: 'menu', pages: [] });
  assert.deepEqual(openBar({ kind: 'auto' }, true), { tab: 'orders', pages: [] }, 'Comandes while an order is open');
  assert.deepEqual(openBar({ kind: 'order', orderId: 'o' }, false), { tab: 'orders', pages: [{ kind: 'order', orderId: 'o' }] });
  assert.deepEqual(openBar({ kind: 'cart' }, true), { tab: 'menu', pages: [{ kind: 'cart' }] });
  let nav = openBar({ kind: 'tab', tab: 'menu' }, false);
  nav = pushPage(nav, { kind: 'product', entryId: 'e', lineId: null });
  assert.equal(pushPage(nav, { kind: 'product', entryId: 'e', lineId: null }), nav, 'the same page on top stays');
  nav = pushPage(nav, { kind: 'cart' });
  assert.deepEqual(nav.pages.map(pageKey), ['product:e:', 'cart']);
  assert.deepEqual(popPage(nav).pages.map(pageKey), ['product:e:']);
  assert.deepEqual(showOrder(nav, 'o'), { tab: 'orders', pages: [{ kind: 'order', orderId: 'o' }] }, 'Comandes › Order: ‹ never goes back to the checkout');
  assert.equal(showOrder(showOrder(nav, 'o'), 'o').pages.length, 1);
  assert.deepEqual(showTab(nav, 'menu'), { tab: 'menu', pages: [] });
  assert.equal(popPage(openBar({ kind: 'auto' }, false)).pages.length, 0);
});

test('the menu as the public stream changes it; when a snapshot means reading it again; where a stream resumes', () => {
  const dearer = { ...cervesa, variants: [{ id: 'var_cervesa', name: 'Cervesa', priceCents: 300 }] };
  assert.equal(upsertEntry(MENU, dearer).entries.find((e) => e.id === cervesa.id)?.variants[0]?.priceCents, 300);
  assert.equal(upsertEntry(MENU, { ...cervesa, customerVisible: false }).entries.some((e) => e.id === cervesa.id), false, 'hidden from customers: it goes');
  const added = upsertEntry({ ...MENU, entries: MENU.entries.filter((e) => e.id !== cervesa.id) }, cervesa);
  assert.deepEqual(
    added.entries.map((e) => e.id),
    MENU.entries.map((e) => e.id),
    'a new entry takes its place in the display order',
  );
  assert.equal(removeEntry(MENU, 'nope'), MENU);
  assert.deepEqual(withEventState(EVENT, { status: 'open', customerOrdering: { paused: true, message: 'Plena' } }).customerOrdering, { paused: true, message: 'Plena' });
  assert.equal(menuStale(null, 5, false), true);
  assert.equal(menuStale(MENU, 10, false), false, 'read at the snapshot\'s position');
  assert.equal(menuStale(MENU, 11, false), true);
  assert.equal(menuStale({ ...MENU, seq: undefined }, 1, true), false, 'read for this very connection');
  assert.equal(publicResumeSeq(MENU, { ...EVENT, seq: 8 }), 8);
  assert.equal(publicResumeSeq(MENU, { ...EVENT, seq: undefined }), null);
});

test('held, then paid to a member: the paid moment plays; let through unpaid, or never held, it doesn’t', () => {
  const paidMoney = { ...order().money, paidCents: order().money.dueCents, balanceCents: 0 };
  const paid = order({ status: 'placed', money: paidMoney, paymentState: 'paid', releasedAt: '2026-12-27T21:04:00.000Z' });
  assert.equal(paidOffHold(true, paid), true);
  assert.equal(paidOffHold(false, paid), false, 'never seen held');
  assert.equal(paidOffHold(true, order({ status: 'placed' })), false, 'let through unpaid');
  assert.equal(paidOffHold(true, { ...paid, hold: { at: '2026-12-27T21:00:00.000Z' } }), false, 'still held');
  assert.equal(paidOffHold(true, { ...paid, status: 'cancelled' }), false);
});
