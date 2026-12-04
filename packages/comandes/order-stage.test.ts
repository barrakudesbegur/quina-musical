// Where each line stands (comandes ADR 0010 and 0012): the states of @comandes/domain's test/order-taken.test.ts at
// 6aebd48 (a delivery of two beers from the bar and a pizza from the kitchen), written as the orders comandes sends
// after each command, since quina only reads them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { wireOrder } from './fixtures.test-data.ts';
import { broughtAfterWaiting, latestTaken, lineStage, linesTakenBy, linesToBring, linesToTake, withTakenLines } from './order-stage.ts';
import { type Order, OrderSchema } from './schemas.ts';

const LATER = '2026-12-27T20:05:00.000Z';
const LAST = '2026-12-27T20:10:00.000Z';
const anna = { memberId: 'mem_anna', at: LATER };
const pau = { memberId: 'mem_pau', at: LAST };

const [beerLine] = OrderSchema.parse(wireOrder()).lines;
function order(marks: readonly Record<string, unknown>[], overrides: Record<string, unknown> = {}): Order {
  const lines = marks.map((mark, index) => ({ ...beerLine, id: `lin_${String(index)}`, ...mark }));
  return OrderSchema.parse(wireOrder({ lines, ...overrides }));
}
const stages = (o: Order) => o.lines.map((line) => lineStage(o, line));
const ids = (lines: readonly { readonly id: string }[]) => lines.map((line) => line.id);

test('a take marks only the ready lines nobody carries; a line ready later isn’t on its way', () => {
  const taken = order([{ readyAt: LATER, taken: anna }, { readyAt: LATER, taken: anna }, {}], { taken: anna });
  assert.deepEqual(stages(taken), ['taken', 'taken', 'preparing']);
  const kitchen = order([{ readyAt: LATER, taken: anna }, { readyAt: LATER, taken: anna }, { readyAt: LAST }], { taken: anna });
  assert.deepEqual(stages(kitchen), ['taken', 'taken', 'ready']);
  assert.deepEqual(ids(linesToTake(kitchen)), ['lin_2']);
  assert.deepEqual(ids(linesTakenBy(kitchen, anna.memberId)), ['lin_0', 'lin_1']);
});

test('two members carry different parts, and the order’s copy is the latest take', () => {
  const both = order([{ readyAt: LATER, taken: anna }, { readyAt: LATER, taken: anna }, { readyAt: LAST, taken: pau }], { taken: pau });
  assert.deepEqual(ids(linesTakenBy(both, anna.memberId)), ['lin_0', 'lin_1']);
  assert.deepEqual(ids(linesTakenBy(both, pau.memberId)), ['lin_2']);
  assert.deepEqual(linesToTake(both), []);
  assert.deepEqual(latestTaken(both), pau);
});

test('a line handed over keeps who brought it, and reads handed over, not on its way', () => {
  const one = order(
    [{ readyAt: LATER, taken: anna, handedOver: { memberId: anna.memberId, at: LAST } }, { readyAt: LATER }, { readyAt: LAST, taken: pau }],
    { taken: pau },
  );
  assert.deepEqual(stages(one), ['handedOver', 'ready', 'taken']);
  assert.deepEqual(ids(linesToBring(one)), ['lin_1', 'lin_2']);
  assert.deepEqual(latestTaken(one), pau);
});

test('removed lines have no stage, and an order handed over whole reads handed over', () => {
  const removed = order([{}, { removed: { reason: 'other', memberId: anna.memberId, at: LATER } }, {}]);
  assert.deepEqual(stages(removed), ['preparing', undefined, 'preparing']);
  const whole = order([{}, {}, {}], { status: 'handedOver' });
  assert.deepEqual(stages(whole), ['handedOver', 'handedOver', 'handedOver']);
});

test('an order from an older comandes: its taken mark goes on the lines that were to bring then', () => {
  const legacy = order([{ readyAt: LATER, handedOver: { at: LATER } }, { readyAt: LATER }, {}], { taken: pau });
  assert.deepEqual(stages(legacy), ['handedOver', 'ready', 'preparing']);
  const lines = withTakenLines(legacy);
  const upgraded: Order = { ...legacy, lines: [...lines] };
  assert.deepEqual(stages(upgraded), ['handedOver', 'taken', 'preparing']);
  assert.equal(withTakenLines(upgraded), upgraded.lines, 'in the new shape nothing changes');
  const fresh = order([{ readyAt: LATER }]);
  assert.equal(withTakenLines(fresh), fresh.lines);
});

// «No t'hem vist» (comandes ADR 0014): @comandes/domain's test/order-bring.test.ts at 18b3e12, as the orders it sends.
const B3 = { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } as const;
const NOW = '2026-12-27T20:00:00.000Z';
const minutesAfter = (at: string, minutes: number): string => new Date(Date.parse(at) + minutes * 60_000).toISOString();
const brought = (at: string) => ({ handover: { kind: 'delivery', destination: B3, fromPickup: { memberId: anna.memberId, at } } });

test('«No t’hem vist» when something waited ready a minute or more before it was brought', () => {
  assert.equal(broughtAfterWaiting(order([{ readyAt: NOW }, {}], brought(minutesAfter(NOW, 5)))), true);
  assert.equal(broughtAfterWaiting(order([{ readyAt: NOW }, {}], brought(minutesAfter(NOW, 1)))), true, 'exactly a minute counts');
  assert.equal(broughtAfterWaiting(order([{ readyAt: NOW }, {}], brought(NOW))), false);
});

test('not when brought straight away, nor when it was never a pickup', () => {
  assert.equal(broughtAfterWaiting(order([{}, {}], brought(NOW))), false);
  assert.equal(broughtAfterWaiting(order([{}, {}], { handover: { kind: 'pickup', destination: B3 } })), false);
  assert.equal(broughtAfterWaiting(order([{ readyAt: NOW }], { handover: { kind: 'delivery', destination: B3 } })), false);
});

test('not for a part the customer did collect, nor a removed line', () => {
  const collected = { readyAt: NOW, handedOver: { at: minutesAfter(NOW, 1) } };
  assert.equal(broughtAfterWaiting(order([collected, {}], brought(minutesAfter(NOW, 10)))), false);
  const removed = { readyAt: NOW, removed: { reason: 'other', memberId: anna.memberId, at: NOW } };
  assert.equal(broughtAfterWaiting(order([removed, {}], brought(minutesAfter(NOW, 10)))), false);
});
