// Orders handed over in parts (comandes ADR 0010, 3 Dec; apps/player/ordering/logic/line-progress.ts and the parts of
// orders.ts that read it): where each line is, the groups and counts the screens use, the legacy rule (an order handed
// over whole has every line handed over), what the corner and the pill say while only a part is ready or taken, the
// moments a part makes, and why a customer can't cancel once part of it is in their hands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../../../packages/comandes/fixtures.test-data.ts';
import { anyHandedOver, cardLineWithPlayer, cardWithPlayer, LINE_STAGES, lineProgress, orderProgress, readyPartAt } from '../../../../../player/ordering/logic/line-progress.ts';
import { cancelBlockedBy, canCancel, liveOrder, liveStateOf, noticeKey, orderMoment } from '../../../../../player/ordering/logic/orders.ts';
import { cancelRefusalOf } from '../../../../../player/ordering/logic/place.ts';
import { barBadge } from '../../../../../player/ordering/logic/corner.ts';
import { order } from './fixtures.ts';

const T = (minute: number): string => `2026-12-27T20:${String(minute).padStart(2, '0')}:00.000Z`;
const base = (wireOrder().lines as Record<string, unknown>[])[0] ?? {};
const DELIVERY = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } };

/** A menu line: `quantity`, and its marks (`readyAt`, `handedOver`, `removed`). */
function line(id: string, marks: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...base, id, quantity: 1, totalCents: 500, ...marks };
}

/** An order with these lines; its tickets list the lines still to hand over, as comandes's do. */
function parts(lines: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Order {
  const left = lines.filter((l) => l['handedOver'] === undefined && l['removed'] === undefined && l['kind'] === 'menuEntry');
  const ready = left.every((l) => l['readyAt'] !== undefined);
  const tickets = left.length === 0 ? [] : [{ stationId: 'sta_barra', status: ready ? 'ready' : 'preparing', lineIds: left.map((l) => l['id']) }];
  return order({ lines, tickets, ...overrides });
}

const stages = (o: Order): string[] => orderProgress(o).lines.map((p) => `${p.lineId}:${p.state}`);

test("each line's stage from its own marks: being made, ready, on its way (a taken delivery), with you", () => {
  const pickup = parts([line('a', { readyAt: T(5), handedOver: { at: T(6) } }), line('b', { readyAt: T(7) }), line('c')], { handover: { kind: 'pickup' } });
  assert.deepEqual(stages(pickup), ['a:withYou', 'b:ready', 'c:making']);
  assert.equal(pickup.status, 'placed', 'the status alone says nothing of the parts');
  const delivery = parts([line('a', { readyAt: T(5) }), line('b')], { handover: DELIVERY, taken: { memberId: 'mem_1', at: T(8) } });
  assert.deepEqual(stages(delivery), ['a:onItsWay', 'b:making'], 'taken while only a part is ready: that part is on its way');
  assert.deepEqual(
    orderProgress(delivery).lines.map((p) => p.since),
    [T(8), null],
  );
  // Members take lines, not orders (comandes ADR 0012): only the lines a member carries are on their way; a line that
  // got ready after the take waits at the bar, and a line handed over keeps its taken mark as who brought it.
  const anna = { memberId: 'mem_1', at: T(8) };
  const perLine = parts(
    [line('a', { readyAt: T(5), taken: anna }), line('b', { readyAt: T(9) }), line('c', { readyAt: T(5), taken: anna, handedOver: { at: T(10) } }), line('d')],
    { handover: DELIVERY, taken: anna },
  );
  assert.deepEqual(stages(perLine), ['a:onItsWay', 'b:ready', 'c:withYou', 'd:making']);
  assert.equal(liveStateOf(perLine), 'onItsWay');
  const allReadyOneCarried = parts([line('a', { readyAt: T(5), taken: anna }), line('b', { readyAt: T(9) })], { handover: DELIVERY, status: 'ready', taken: anna });
  assert.deepEqual(stages(allReadyOneCarried), ['a:onItsWay', 'b:ready'], 'not every ready line is «De camí» any more');
  const notTaken = parts([line('a', { readyAt: T(5) })], { handover: DELIVERY, status: 'ready' });
  assert.deepEqual(stages(notTaken), ['a:ready'], 'ready, waiting for a member to bring it');
});

test('the legacy rule: an order handed over whole has every line with the player, marks or not', () => {
  const whole = order({ status: 'handedOver', handedOverAt: T(30), tickets: [] });
  const progress = orderProgress(whole);
  assert.deepEqual(stages(whole), ['lin_1:withYou']);
  assert.equal(progress.lines[0]?.since, T(30));
  assert.equal(progress.withPlayer, true);
  assert.equal(progress.partial, false);
  assert.equal(anyHandedOver(whole), true);
  // An order read before lines carried marks: its status (or its ready ticket) still says the lines are ready.
  const oldReady = order({ status: 'ready', readyAt: T(12), tickets: [{ stationId: 'sta_barra', status: 'ready', readyAt: T(12), lineIds: ['lin_1'] }] });
  assert.deepEqual(stages(oldReady), ['lin_1:ready']);
  assert.equal(orderProgress(oldReady).lines[0]?.since, T(12));
});

test('awaiting payment, cancelled, expired; removed lines; a line kind this client does not know', () => {
  assert.deepEqual(stages(order({ status: 'awaitingPayment', number: undefined })), ['lin_1:notStarted']);
  const cancelled = parts([line('a', { readyAt: T(5), handedOver: { at: T(6) } }), line('b')], { status: 'cancelled', closedAt: T(9) });
  assert.deepEqual(stages(cancelled), ['a:withYou', 'b:stopped'], 'a manager cancelled the rest: what the player has stays theirs');
  assert.deepEqual(stages(order({ status: 'expired' })), ['lin_1:stopped']);
  const removed = parts([line('a', { removed: { reason: 'idCheckFailed', memberId: 'mem_1', at: T(4) } }), line('b'), { kind: 'drone', id: 'lin_x' }]);
  const progress = orderProgress(removed);
  assert.deepEqual(stages(removed), ['a:removed', 'b:making']);
  assert.equal(progress.unknownLines, 1, 'an unknown kind is left out, and counted apart');
  assert.deepEqual(progress.groups.map((g) => g.stage), ['making'], 'removed lines are in no group');
});

test('the groups and counts, by lines and by units, in the screens\' order; partial, in parts, the latest part', () => {
  const o = parts(
    [
      line('a', { quantity: 2, readyAt: T(5), handedOver: { at: T(6) } }),
      line('b', { quantity: 3, readyAt: T(7) }),
      line('c', { quantity: 1 }),
      line('d', { quantity: 4 }),
    ],
    { handover: { kind: 'pickup' } },
  );
  const progress = orderProgress(o);
  assert.deepEqual(LINE_STAGES, ['withYou', 'onItsWay', 'ready', 'making']);
  assert.deepEqual(
    progress.groups.map((g) => [g.stage, g.lines.map((p) => p.lineId), g.units]),
    [
      ['withYou', ['a'], 2],
      ['ready', ['b'], 3],
      ['making', ['c', 'd'], 5],
    ],
  );
  assert.deepEqual(progress.counts, { withYou: { lines: 1, units: 2 }, onItsWay: { lines: 0, units: 0 }, ready: { lines: 1, units: 3 }, making: { lines: 2, units: 5 } });
  assert.deepEqual([progress.withPlayer, progress.partial, progress.inParts, progress.latestPartAt], [true, true, true, T(7)]);
  const allMaking = orderProgress(parts([line('a'), line('b')]));
  assert.deepEqual([allMaking.withPlayer, allMaking.partial, allMaking.inParts, allMaking.latestPartAt], [false, false, false, null]);
  const partReady = orderProgress(parts([line('a', { readyAt: T(3) }), line('b')]));
  assert.deepEqual([partReady.partial, partReady.inParts], [true, false], 'a part ready while the rest is made: partial, nothing with the player yet');
  assert.equal(lineProgress(o, o.lines[2] as never).state, 'making');
});

test('the corner and the pill read the parts: a part ready is ready, a taken part on its way; nothing ready is placed', () => {
  const partReady = parts([line('a', { readyAt: T(5) }), line('b')], { id: 'p', number: 7, handover: { kind: 'pickup' } });
  assert.equal(liveStateOf(partReady), 'ready', 'one part waits at the bar (comandes lists the number as ready)');
  assert.deepEqual(barBadge(partReady, 0), { kind: 'order', state: 'ready', number: 7, orderId: 'p', part: true });
  const handedPart = parts([line('a', { readyAt: T(5), handedOver: { at: T(6) } }), line('b')]);
  assert.equal(liveStateOf(handedPart), 'placed', 'the ready part collected, the rest still made');
  const takenPart = parts([line('a', { readyAt: T(5) }), line('b')], { handover: DELIVERY, taken: { memberId: 'mem_1', at: T(8) } });
  assert.equal(liveStateOf(takenPart), 'onItsWay');
  assert.equal(liveOrder([handedPart, partReady], new Set())?.id, 'p', 'closest to done');
  // A card is ready as the order is placed (its station prepares nothing): it comes with the rest, no «ready» alone.
  const withCard = parts([line('c', { menuEntryId: 'ent_cartro_normal', readyAt: T(0) }), line('b')], { placedAt: T(0), handover: DELIVERY });
  assert.deepEqual(stages(withCard), ['c:ready', 'b:making'], 'its line is ready all the same');
  assert.equal(liveStateOf(withCard), 'placed');
  const paidLater = parts([line('c', { readyAt: T(0) }), line('b')], { createdAt: T(0), placedAt: T(2) });
  assert.equal(liveStateOf(paidLater), 'placed', 'paid now: ready when created, before it was placed');
  assert.equal(liveStateOf(parts([line('c', { readyAt: T(0) }), line('b', { readyAt: T(4) })], { placedAt: T(0) })), 'ready', 'the rest made ready');
});

test("a part's moments: a new part ready rings again, a part handed over doesn't; a delivery taken again blips", () => {
  const placed = parts([line('a'), line('b')], { version: 1 });
  const aReady = parts([line('a', { readyAt: T(5) }), line('b')], { version: 2 });
  assert.equal(orderMoment(aReady, placed), 'ready');
  const bReady = parts([line('a', { readyAt: T(5) }), line('b', { readyAt: T(9) })], { version: 3, status: 'ready' });
  assert.equal(orderMoment(bReady, aReady), 'ready', 'the rest ready too: more to collect');
  const aCollected = parts([line('a', { readyAt: T(5), handedOver: { at: T(10) } }), line('b', { readyAt: T(9) })], { version: 4, status: 'ready' });
  assert.equal(orderMoment(aCollected, bReady), null, 'a part collected while the rest waits: nothing new');
  assert.equal(orderMoment(placed, aReady), null);
  const taken = parts([line('a', { readyAt: T(5) }), line('b', { readyAt: T(9) })], { handover: DELIVERY, status: 'ready', taken: { memberId: 'mem_1', at: T(11) } });
  const brought = parts([line('a', { readyAt: T(5), handedOver: { at: T(12) } }), line('b', { readyAt: T(9) })], { handover: DELIVERY, status: 'ready' });
  const takenAgain = { ...brought, taken: { memberId: 'mem_2', at: T(14) } };
  assert.equal(orderMoment(taken, null), 'onItsWay');
  assert.equal(orderMoment(brought, taken), null, 'part brought, the taken mark dropped, the rest still ready');
  assert.equal(orderMoment(takenAgain, brought), 'onItsWay');
  assert.equal(readyPartAt(taken), T(9));
});

test("the pill's key: a newer part ready (or taken again) is news; the same part isn't", () => {
  const aReady = parts([line('a', { readyAt: T(5) }), line('b')], { id: 'o' });
  const bReady = parts([line('a', { readyAt: T(5) }), line('b', { readyAt: T(9) })], { id: 'o', status: 'ready' });
  const aCollected = parts([line('a', { readyAt: T(5), handedOver: { at: T(10) } }), line('b', { readyAt: T(9) })], { id: 'o', status: 'ready' });
  assert.equal(noticeKey(aReady), `o:ready:${T(5)}`);
  assert.equal(noticeKey(bReady), `o:ready:${T(9)}`);
  assert.equal(noticeKey(aCollected), noticeKey(bReady));
  assert.equal(noticeKey(parts([line('a')], { id: 'o' })), null);
});

test("cancel: not once any part is in the player's hands (comandes: a manager's), and why", () => {
  assert.equal(canCancel(parts([line('a', { readyAt: T(5) }), line('b')])), true, 'a part ready, nothing handed over: still theirs to cancel');
  const handed = parts([line('a', { readyAt: T(5), handedOver: { at: T(6) } }), line('b')]);
  assert.equal(canCancel(handed), false);
  assert.equal(cancelBlockedBy(handed), 'partlyHandedOver');
  assert.equal(cancelBlockedBy(order({ status: 'ready' })), 'ready');
  assert.equal(cancelBlockedBy(order({ status: 'handedOver' })), 'failed');
  // comandes answers a customer's refused cancel with `forbidden` (ready, or part handed over): the store reads it again.
  assert.equal(cancelRefusalOf({ kind: 'problem', problem: { code: 'forbidden' } } as never), 'recheck');
});

test("«Afegeix el cartró» once the card line is in the player's hands, whether or not the rest is", () => {
  const cards = ['ent_cartro_normal'];
  const card = (marks: Record<string, unknown>) => line('c', { menuEntryId: 'ent_cartro_normal', ...marks });
  assert.equal(cardWithPlayer(parts([card({ readyAt: T(1), handedOver: { at: T(2) } }), line('b')]), cards), true);
  assert.equal(cardWithPlayer(parts([card({ readyAt: T(1) }), line('b')]), cards), false, 'ready at the bar, not collected');
  assert.equal(cardWithPlayer(order({ status: 'handedOver', lines: [card({})] }), cards), true, 'handed over whole');
  assert.equal(cardLineWithPlayer(parts([card({ readyAt: T(1), handedOver: { at: T(2) } }), line('b')]), cards), 'c', 'the line «Afegeix el cartró» sits on');
  assert.equal(cardLineWithPlayer(parts([card({ readyAt: T(1) }), line('b')]), cards), null);
});
