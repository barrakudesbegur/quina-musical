// Which push an order's change sends when orders arrive in parts (comandes ADR 0010; src/ordering/order-parts.ts): the
// order's pictures as comandes's order and the webhook's summary give them, one change after another through `decide`,
// with the memory each decision keeps, and the words buildOrderPush then says.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OrderSchema, type Order, type OrderChange, type OrderSummary, type OrderWebhookType } from '../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../packages/comandes/fixtures.test-data.ts';
import { buildOrderPush, pushNames } from '../../../../packages/protocol/order-push.ts';
import { decide, pictureOfOrder, pictureOfSummary, type OrderPicture, type PartPush, type PushMemory } from '../../src/ordering/order-parts.ts';
import { changeRoute } from '../../src/ordering/webhooks.ts';

const PLACED = '2026-12-27T20:00:00.000Z';
const LATER = '2026-12-27T20:05:00.000Z';
const TAKEN = '2026-12-27T20:06:00.000Z';
const HANDED = '2026-12-27T20:07:00.000Z';

interface LineSpec {
  id: string;
  name: string;
  quantity?: number;
  /** comandes's line name (ADR 0011); without one, an order from a comandes before line names. */
  lineName?: { one: string; other: string };
  readyAt?: string;
  handedOver?: boolean;
  removed?: boolean;
  /** The line's own taken mark (ADR 0012): a member carries it. */
  taken?: boolean;
  /** When it was taken (TAKEN by default). */
  takenAt?: string;
}

interface OrderSpec {
  seq: number;
  status?: string;
  delivery?: boolean;
  taken?: boolean;
  /** A pickup a member brought at `at` (D497): a delivery `fromPickup`, to B3 or to a typed place. */
  brought?: { at: string; place?: string };
  /** On hold (comandes ADR 0018): by the event's rule as it was placed, or by a member. */
  hold?: 'rule' | 'member';
  lines: readonly LineSpec[];
}

/** comandes's order, as the secret key reads it: menu lines with their marks, the tickets of the lines still to hand over. */
const B3 = { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } as const;

function handoverOf(delivery: boolean, brought: OrderSpec['brought']): Record<string, unknown> {
  if (brought !== undefined) {
    const destination = brought.place === undefined ? B3 : { kind: 'place', place: brought.place };
    return { kind: 'delivery', destination, fromPickup: { memberId: 'mem_1', at: brought.at } };
  }
  return delivery ? { kind: 'delivery', destination: B3 } : { kind: 'pickup', destination: B3 };
}

function order({ seq, status = 'placed', delivery = false, taken = false, brought, hold, lines }: OrderSpec): Order {
  const wire = wireOrder({
    ...(hold === undefined ? {} : { hold: { at: LATER, ...(hold === 'member' ? { memberId: 'mem_1' } : {}) } }),
    seq,
    status,
    placedAt: PLACED,
    createdAt: PLACED,
    handover: handoverOf(delivery, brought),
    ...(taken ? { taken: { memberId: 'mem_1', at: TAKEN } } : {}),
    lines: lines.map((l) => ({
      id: l.id,
      kind: 'menuEntry',
      menuEntryId: `ent_${l.id}`,
      productId: `prd_${l.id}`,
      productName: l.name,
      variantId: `var_${l.id}`,
      options: [],
      ...(l.lineName === undefined ? {} : { lineName: l.lineName, otherPicks: [] }),
      unitPriceCents: 300,
      quantity: l.quantity ?? 1,
      totalCents: 300 * (l.quantity ?? 1),
      vatRate: 10,
      alcohol: false,
      stationId: 'sta_barra',
      ...(l.readyAt === undefined ? {} : { readyAt: l.readyAt }),
      ...(l.handedOver === true ? { handedOver: { memberId: 'mem_1', at: HANDED } } : {}),
      ...(l.removed === true ? { removed: { reason: 'other', at: LATER, memberId: 'mem_1' } } : {}),
      ...(l.taken === true ? { taken: { memberId: 'mem_1', at: l.takenAt ?? TAKEN } } : {}),
    })),
    tickets: [{ stationId: 'sta_barra', status: 'preparing', lineIds: lines.filter((l) => l.handedOver !== true).map((l) => l.id) }],
  });
  return OrderSchema.parse(wire);
}

function summary(status: string, extra: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: 'ord_1',
    number: 23,
    status: status as OrderSummary['status'],
    channel: 'customer',
    customerId: 'cus_1',
    handover: { kind: 'pickup' },
    paymentState: 'paid',
    refunded: false,
    totalCents: 600,
    balanceCents: 0,
    updatedAt: PLACED,
    version: 2,
    ...extra,
  };
}

const always = () => true;

/** Runs pictures through decide one after another, as the webhooks bring them: the pushes (null: none). */
function run(pictures: readonly OrderPicture[], worth: (status: string) => boolean = always): { pushes: (PartPush | null)[]; memory: PushMemory | null } {
  let memory: PushMemory | null = null;
  const pushes: (PartPush | null)[] = [];
  for (const picture of pictures) {
    const decision = decide(memory, picture, worth);
    pushes.push(decision.push);
    if (decision.memory !== null) memory = decision.memory;
  }
  return { pushes, memory };
}

/** A push's words, as the phone shows them, and whether it rings. */
function said(push: PartPush | null, delivery = false, whereTheyAre = delivery): [string, string, 'ring' | 'quiet'] | null {
  if (push === null) return null;
  const message = buildOrderPush(
    {
      status: push.status,
      eventId: 'evt_1',
      orderId: 'ord_1',
      number: 23,
      handover: delivery ? 'delivery' : 'pickup',
      whereTheyAre,
      atMs: 0,
      ring: push.ring,
      ...(push.parts ? { parts: push.parts } : {}),
      ...(push.brought ? { brought: push.brought } : {}),
    },
    'https://quina.barrakudesbegur.org',
    '26',
  );
  const n = message.notification;
  assert.equal(n.renotify, push.ring);
  assert.equal(n.silent, !push.ring);
  return [n.title, n.body, push.ring ? 'ring' : 'quiet'];
}

const beer = (marks: Partial<LineSpec> = {}): LineSpec => ({ id: 'lin_beer', name: 'Cervesa', ...marks });
const bikini = (marks: Partial<LineSpec> = {}): LineSpec => ({ id: 'lin_bikini', name: 'Bikini', ...marks });

describe('a pickup in parts', () => {
  it('rings for the part ready, updates quietly once it is collected, rings for the rest, and is silent at the last handover', () => {
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, lines: [beer(), bikini()] })),
      pictureOfOrder(order({ seq: 2, lines: [beer({ readyAt: LATER }), bikini()] })),
      // A payment, or the same change's other webhook: the order unchanged.
      pictureOfOrder(order({ seq: 3, lines: [beer({ readyAt: LATER }), bikini()] })),
      pictureOfOrder(order({ seq: 4, lines: [beer({ readyAt: LATER, handedOver: true }), bikini()] })),
      pictureOfOrder(order({ seq: 5, status: 'ready', lines: [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER })] })),
      pictureOfOrder(order({ seq: 6, status: 'handedOver', lines: [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER, handedOver: true })] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p)), [
      null,
      ['La 23: passa a recollir', "Cervesa. Bikini: t'avisarem.", 'ring'],
      null,
      ['La 23: ja en tens una part', "Bikini: t'avisarem.", 'quiet'],
      ['La 23 és llesta!', 'Passa a la barra', 'ring'],
      null,
    ]);
  });

  it('rings again for another part made ready; a part collected while another waits says what is still at the bar, quietly', () => {
    const coffee = (marks: Partial<LineSpec> = {}): LineSpec => ({ id: 'lin_coffee', name: 'Cafè', ...marks });
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, lines: [beer({ readyAt: LATER }), coffee(), bikini()] })),
      pictureOfOrder(order({ seq: 2, lines: [beer({ readyAt: LATER }), coffee({ readyAt: LATER }), bikini()] })),
      pictureOfOrder(order({ seq: 3, lines: [beer({ readyAt: LATER, handedOver: true }), coffee({ readyAt: LATER }), bikini()] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p)), [
      ['La 23: passa a recollir', "Cervesa. Cafè i Bikini: t'avisarem.", 'ring'],
      ['La 23: passa a recollir', "Cervesa i Cafè. Bikini: t'avisarem.", 'ring'],
      ['La 23: passa a recollir', "Cafè. Bikini: t'avisarem.", 'quiet'],
    ]);
  });

  it('a card, ready as the order is placed, is no part on its own: it comes with the first part a station makes', () => {
    const card = (marks: Partial<LineSpec> = {}): LineSpec => ({ id: 'lin_card', name: 'Cartró normal', readyAt: PLACED, ...marks });
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, lines: [card(), beer(), bikini()] })),
      pictureOfOrder(order({ seq: 2, lines: [card(), beer({ readyAt: LATER }), bikini()] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p)), [null, ['La 23: passa a recollir', "Cartró normal i Cervesa. Bikini: t'avisarem.", 'ring']]);
    // Cards alone, still placed (the mock's way): nothing to say until the order is ready.
    assert.deepEqual(run([pictureOfOrder(order({ seq: 1, lines: [card()] }))]).pushes, [null]);
    assert.deepEqual(said(run([pictureOfOrder(order({ seq: 1, status: 'ready', lines: [card()] }))]).pushes[0] ?? null), ['La 23 és llesta!', 'Passa a la barra', 'ring']);
  });

  it('a part handed over before anything was shown updates nothing (no notification to replace)', () => {
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, lines: [beer({ readyAt: LATER, handedOver: true }), bikini()] })),
      pictureOfOrder(order({ seq: 2, status: 'ready', lines: [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER })] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p)), [null, ['La 23 és llesta!', 'Passa a la barra', 'ring']]);
  });
});

describe('a delivery in parts', () => {
  it('says nothing for a part ready, rings when a member takes it, updates quietly once brought, and rings for the rest on its way', () => {
    const at = (seq: number, lines: LineSpec[], extra: Partial<OrderSpec> = {}) => pictureOfOrder(order({ seq, delivery: true, lines, ...extra }));
    const { pushes } = run([
      at(1, [beer({ readyAt: LATER }), bikini()]),
      at(2, [beer({ readyAt: LATER }), bikini()], { taken: true }),
      // Brought: comandes drops the taken mark.
      at(3, [beer({ readyAt: LATER, handedOver: true }), bikini()]),
      at(4, [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER })], { status: 'ready' }),
      at(5, [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER })], { status: 'ready', taken: true }),
      at(6, [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER, handedOver: true })], { status: 'handedOver' }),
    ]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [
      null,
      ['La 23: de camí', 'Cervesa. Bikini: després.', 'ring'],
      ['La 23: ja en tens una part', 'Bikini: després.', 'quiet'],
      null,
      ['La 23 és de camí', 'Arriba ara', 'ring'],
      null,
    ]);
  });

  it('the whole order: «ready» (a waiter brings it), then «on its way», each once', () => {
    const at = (seq: number, status: string, taken = false) => pictureOfOrder(order({ seq, status, delivery: true, taken, lines: [beer({ readyAt: LATER }), bikini({ readyAt: LATER })] }));
    const { pushes } = run([at(1, 'ready'), at(2, 'ready'), at(3, 'ready', true), at(4, 'ready', true)]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [['La 23 és llesta!', 'Te la portaran', 'ring'], null, ['La 23 és de camí', 'Arriba ara', 'ring'], null]);
  });
});

describe('a pickup a member brings instead (D497, comandes ADR 0014)', () => {
  const SWITCH = '2026-12-27T20:10:00.000Z';
  const AFTER = '2026-12-27T20:15:00.000Z';

  it('brought straight away: rings «te la portem» once; what gets ready since is in it; a part taken after the switch rings as any delivery’s', () => {
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, lines: [beer(), bikini()] })),
      pictureOfOrder(order({ seq: 2, brought: { at: SWITCH }, lines: [beer(), bikini()] })),
      pictureOfOrder(order({ seq: 3, brought: { at: SWITCH }, lines: [beer({ readyAt: AFTER }), bikini()] })),
      pictureOfOrder(order({ seq: 4, brought: { at: SWITCH }, lines: [beer({ readyAt: AFTER, taken: true, takenAt: AFTER }), bikini()] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [null, ['La 23: te la portem', 'A la taula B3.', 'ring'], null, ['La 23: de camí', 'Cervesa. Bikini: després.', 'ring']]);
  });

  it('brought after it waited ready, taken in the same step: «No t’hem vist», and no «de camí» after it (the same command’s order.taken)', () => {
    const { pushes } = run([
      pictureOfOrder(order({ seq: 1, status: 'ready', lines: [beer({ readyAt: LATER }), bikini({ readyAt: LATER })] })),
      pictureOfOrder(order({ seq: 2, status: 'ready', brought: { at: SWITCH }, lines: [beer({ readyAt: LATER, taken: true, takenAt: SWITCH }), bikini({ readyAt: LATER, taken: true, takenAt: SWITCH })] })),
      pictureOfOrder(order({ seq: 3, status: 'ready', brought: { at: SWITCH }, lines: [beer({ readyAt: LATER, taken: true, takenAt: SWITCH }), bikini({ readyAt: LATER, taken: true, takenAt: SWITCH })] })),
      pictureOfOrder(order({ seq: 4, status: 'handedOver', brought: { at: SWITCH }, lines: [beer({ readyAt: LATER, handedOver: true }), bikini({ readyAt: LATER, handedOver: true })] })),
    ]);
    // The first push went out while it was a pickup.
    assert.deepEqual(pushes.map((p, i) => said(p, i > 0)), [['La 23 és llesta!', 'Passa a la barra', 'ring'], ['La 23: te la portem', "No t'hem vist: a la taula B3.", 'ring'], null, null]);
  });

  it('to a typed place, as typed', () => {
    const { pushes } = run([pictureOfOrder(order({ seq: 1, brought: { at: SWITCH, place: 'vora la porta' }, lines: [beer()] }))]);
    assert.deepEqual(said(pushes[0] ?? null, true), ['La 23: te la portem', 'Vora la porta.', 'ring']);
  });

  it('from the webhook’s summary alone: rings, never blaming the player (no lines’ times), and not again once the order is read', () => {
    const fromPickup = { kind: 'delivery', destination: B3, fromPickup: { memberId: 'mem_1', at: SWITCH } } as const;
    const change: OrderChange = { type: 'order.handover_changed', lineIds: [] };
    const { pushes } = run([
      pictureOfSummary('order.updated', summary('ready', { handover: fromPickup }), 2, change),
      pictureOfOrder(order({ seq: 3, status: 'ready', brought: { at: SWITCH }, lines: [beer({ readyAt: LATER }), bikini({ readyAt: LATER })] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [['La 23: te la portem', 'A la taula B3.', 'ring'], null]);
    assert.equal(changeRoute(change), 'decide');
  });
});

describe('members take lines, not orders (comandes ADR 0012)', () => {
  const at = (seq: number, lines: LineSpec[], extra: Partial<OrderSpec> = {}) => pictureOfOrder(order({ seq, delivery: true, lines, ...extra }));

  it('only the lines a member carries are on their way: the bikini that got ready after they left with the beer is not', () => {
    const { pushes } = run([
      at(1, [beer({ readyAt: LATER, taken: true }), bikini()]),
      // The bikini is ready now, the whole order with it (status ready), but nobody carries it: still the beer's push.
      at(2, [beer({ readyAt: LATER, taken: true }), bikini({ readyAt: LATER })], { status: 'ready' }),
      // A member takes the bikini too: everything still to come is on its way.
      at(3, [beer({ readyAt: LATER, taken: true }), bikini({ readyAt: LATER, taken: true })], { status: 'ready' }),
    ]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [
      ['La 23: de camí', 'Cervesa. Bikini: després.', 'ring'],
      null,
      ['La 23 és de camí', 'Arriba ara', 'ring'],
    ]);
  });

  it('reads the lines’ marks, never the order’s copy, once lines carry them; a line handed over keeps its mark as who brought it', () => {
    // The order's `taken` (the latest mark) is there, but only the beer carries one.
    const picture = at(1, [beer({ readyAt: LATER, taken: true }), bikini({ readyAt: LATER })], { taken: true });
    assert.deepEqual(picture.lines?.map((l) => [l.id, l.stage]), [['lin_beer', 'onItsWay'], ['lin_bikini', 'ready']]);
    const brought = at(2, [beer({ readyAt: LATER, taken: true, handedOver: true }), bikini({ readyAt: LATER })]);
    assert.deepEqual(brought.lines?.map((l) => [l.id, l.stage]), [['lin_beer', 'withYou'], ['lin_bikini', 'ready']]);
    assert.equal(brought.taken, false);
  });

  it('an order from a comandes before line marks: the order’s mark goes on the lines to bring then', () => {
    const picture = at(1, [beer({ readyAt: LATER }), bikini()], { taken: true });
    assert.deepEqual(picture.lines?.map((l) => [l.id, l.stage]), [['lin_beer', 'onItsWay'], ['lin_bikini', 'making']]);
  });
});

describe('line names (comandes ADR 0011)', () => {
  const estrella = { one: 'Estrella', other: 'Estrelles' };

  it('names each line by its line name, counted: «2 Estrelles», «2 × Patates xips»; the product’s name without one', () => {
    const { pushes } = run([
      pictureOfOrder(
        order({
          seq: 1,
          lines: [
            { id: 'lin_1', name: 'Cervesa', lineName: estrella, quantity: 2, readyAt: LATER },
            { id: 'lin_2', name: 'Patates', lineName: { one: 'Patates xips', other: 'Patates xips' }, quantity: 2, readyAt: LATER },
            { id: 'lin_3', name: 'Bikini', lineName: { one: 'Bikini de pernil', other: 'Bikinis de pernil' } },
          ],
        }),
      ),
    ]);
    assert.deepEqual(pushes[0]?.parts, { now: ['2 Estrelles', '2 × Patates xips'], later: ['Bikini de pernil'] });
    assert.deepEqual(said(pushes[0] ?? null), ['La 23: passa a recollir', "2 Estrelles i 2 × Patates xips. Bikini de pernil: t'avisarem.", 'ring']);
    // Before line names: the product's name, counted the same way.
    const old = decide(null, pictureOfOrder(order({ seq: 1, lines: [beer({ quantity: 3, readyAt: LATER }), bikini()] })), always).push;
    assert.deepEqual(old?.parts, { now: ['3 × Cervesa'], later: ['Bikini'] });
  });

  it('lines of one name in one part count together', () => {
    const push = decide(
      null,
      pictureOfOrder(order({ seq: 1, lines: [{ id: 'lin_1', name: 'Cervesa', lineName: estrella, readyAt: LATER }, bikini(), { id: 'lin_2', name: 'Cervesa', lineName: estrella, quantity: 2, readyAt: LATER }] })),
      always,
    ).push;
    assert.deepEqual(push?.parts, { now: ['3 Estrelles'], later: ['Bikini'] });
  });
});

describe('the webhook’s change (webhooks.md › data.change)', () => {
  const change = (type: OrderChange['type'], lineIds: string[]): OrderChange => ({ type, lineIds });
  const delivery = { handover: { kind: 'delivery' as const, destination: { kind: 'table' as const, tableId: 'k7m2q', tableLabel: 'B3' } } };

  it('routes: money only is skipped, the last handover and an expiry recorded only, any other change (or none) decided', () => {
    assert.equal(changeRoute(change('order.payment_updated', [])), 'skip');
    for (const type of ['order.released', 'order.handover_payment_changed', 'order.hold_claimed', 'order.hold_reminded'] as const) assert.equal(changeRoute(change(type, [])), 'skip', type);
    assert.equal(changeRoute(change('order.held', [])), 'decide');
    assert.equal(changeRoute(change('order.handed_over', ['lin_beer'])), 'record');
    assert.equal(changeRoute(change('order.expired', [])), 'record');
    for (const type of ['order.placed', 'order.ready', 'order.ticket_ready', 'order.ticket_unready', 'order.unready', 'order.taken', 'order.lines_handed_over', 'order.line_removed', 'order.line_given_away', 'order.cancelled', 'unknown'] as const) {
      assert.equal(changeRoute(change(type, [])), 'decide', type);
    }
    assert.equal(changeRoute(null), 'decide');
  });

  it('with the summary alone: a pickup’s part ready rings, unnamed; the order read later names it quietly, never rings for it again', () => {
    const { pushes } = run([
      pictureOfSummary('order.updated', summary('placed'), 1, change('order.ticket_ready', ['lin_beer'])),
      pictureOfOrder(order({ seq: 2, lines: [beer({ readyAt: LATER }), bikini()] })),
      pictureOfOrder(order({ seq: 3, status: 'ready', lines: [beer({ readyAt: LATER }), bikini({ readyAt: LATER })] })),
    ]);
    assert.deepEqual(pushes.map((p) => said(p)), [
      ['La 23: passa a recollir', 'Passa a la barra', 'ring'],
      ['La 23: passa a recollir', "Cervesa. Bikini: t'avisarem.", 'quiet'],
      ['La 23 és llesta!', 'Passa a la barra', 'ring'],
    ]);
    // Without the change (a comandes before it), a part ready can't be told from the summary.
    assert.deepEqual(run([pictureOfSummary('order.updated', summary('placed'), 1)]).pushes, [null]);
  });

  it('with the summary alone: the lines a member took, by id, so the order read later only names them, quietly', () => {
    const { pushes } = run([
      pictureOfSummary('order.taken', summary('placed', { ...delivery, takenAt: TAKEN }), 1, change('order.taken', ['lin_beer'])),
      pictureOfOrder(order({ seq: 2, delivery: true, lines: [beer({ readyAt: LATER, taken: true }), bikini()] })),
      // The bikini taken later, a part of its own: it rings.
      pictureOfSummary('order.taken', summary('ready', { ...delivery, takenAt: TAKEN }), 3, change('order.taken', ['lin_bikini'])),
    ]);
    assert.deepEqual(pushes.map((p) => p && [p.status, p.ring]), [['partOnItsWay', true], ['partOnItsWay', false], ['onItsWay', true]]);
  });

  it('with the summary alone: a part made not ready again rings «preparing» when it was all the phone was told of', () => {
    const told = run([pictureOfSummary('order.updated', summary('placed'), 1, change('order.ticket_ready', ['lin_beer']))]).memory;
    const undone = decide(told, pictureOfSummary('order.updated', summary('placed'), 2, change('order.ticket_unready', ['lin_beer'])), always);
    assert.deepEqual(said(undone.push), ['La 23 encara no és llesta', "T'avisarem quan ho sigui", 'ring']);
    assert.deepEqual(undone.memory?.announced, []);
    // Another part told ready still is: nothing rings.
    const two = run([
      pictureOfSummary('order.updated', summary('placed'), 1, change('order.ticket_ready', ['lin_beer'])),
      pictureOfSummary('order.updated', summary('placed'), 2, change('order.ticket_ready', ['lin_bikini'])),
    ]).memory;
    assert.equal(decide(two, pictureOfSummary('order.updated', summary('placed'), 3, change('order.ticket_unready', ['lin_beer'])), always).push, null);
  });
});

describe('made not ready again', () => {
  it('rings «preparing» when nothing it said is ready any more, and says what still holds, quietly, when something does', () => {
    const lost = run([
      pictureOfOrder(order({ seq: 1, lines: [beer({ readyAt: LATER }), bikini()] })),
      pictureOfOrder(order({ seq: 2, lines: [beer(), bikini()] })),
    ]);
    assert.deepEqual(lost.pushes.map((p) => said(p)), [['La 23: passa a recollir', "Cervesa. Bikini: t'avisarem.", 'ring'], ['La 23 encara no és llesta', "T'avisarem quan ho sigui", 'ring']]);
    // Ready again: it rings again.
    assert.deepEqual(said(decide(lost.memory, pictureOfOrder(order({ seq: 3, lines: [beer({ readyAt: LATER }), bikini()] })), always).push), ['La 23: passa a recollir', "Cervesa. Bikini: t'avisarem.", 'ring']);

    const part = run([
      pictureOfOrder(order({ seq: 1, status: 'ready', lines: [beer({ readyAt: LATER }), bikini({ readyAt: LATER })] })),
      pictureOfOrder(order({ seq: 2, lines: [beer({ readyAt: LATER }), bikini()] })),
    ]);
    assert.deepEqual(part.pushes.map((p) => said(p)), [['La 23 és llesta!', 'Passa a la barra', 'ring'], ['La 23: passa a recollir', "Cervesa. Bikini: t'avisarem.", 'quiet']]);

    // Nothing was said ready: nothing to take back.
    assert.deepEqual(run([pictureOfOrder(order({ seq: 1, lines: [beer(), bikini()] })), pictureOfOrder(order({ seq: 2, lines: [beer(), bikini()] }))]).pushes, [null, null]);
  });
});

describe('decide', () => {
  it('never decides on a picture older than its memory, nor twice on one change', () => {
    const first = decide(null, pictureOfOrder(order({ seq: 5, lines: [beer({ readyAt: LATER }), bikini()] })), always);
    assert.ok(first.push?.ring);
    const memory = first.memory;
    assert.ok(memory);
    assert.deepEqual(decide(memory, pictureOfOrder(order({ seq: 5, lines: [beer({ readyAt: LATER }), bikini()] })), always), { push: null, memory: null });
    assert.deepEqual(decide(memory, pictureOfOrder(order({ seq: 4, lines: [beer(), bikini()] })), always), { push: null, memory: null });
  });

  it('never rings twice for what it told, whether the order or only the webhook’s summary showed it', () => {
    const type = (t: OrderWebhookType) => t;
    const whole = [beer({ readyAt: LATER }), bikini({ readyAt: LATER })];
    // The summary first (the order couldn't be read), then the order.
    assert.deepEqual(run([pictureOfSummary(type('order.ready'), summary('ready'), 1), pictureOfOrder(order({ seq: 2, status: 'ready', lines: whole }))]).pushes.map((p) => p?.status ?? null), ['ready', null]);
    // The order first, then the summary.
    assert.deepEqual(run([pictureOfOrder(order({ seq: 1, status: 'ready', lines: whole })), pictureOfSummary(type('order.payment_updated'), summary('ready'), 2)]).pushes.map((p) => p?.status ?? null), ['ready', null]);
    // A part on its way, named, then the same taken mark read from the summary.
    const delivery = { handover: { kind: 'delivery' as const, destination: { kind: 'table' as const, tableId: 'k7m2q', tableLabel: 'B3' } } };
    assert.deepEqual(
      run([pictureOfOrder(order({ seq: 1, delivery: true, taken: true, lines: [beer({ readyAt: LATER }), bikini()] })), pictureOfSummary(type('order.taken'), summary('placed', { ...delivery, takenAt: TAKEN }), 2)]).pushes.map(
        (p) => p?.status ?? null,
      ),
      ['partOnItsWay', null],
    );
  });

  it('from the summary alone: the whole order’s moves, «preparing» after a whole «ready», and a delivery’s part on its way, unnamed', () => {
    const delivery = { handover: { kind: 'delivery' as const, destination: { kind: 'table' as const, tableId: 'k7m2q', tableLabel: 'B3' } } };
    const { pushes } = run([
      pictureOfSummary('order.placed', summary('placed', delivery), 1),
      // order.taken with only a part ready: the order is still placed.
      pictureOfSummary('order.taken', summary('placed', { ...delivery, takenAt: TAKEN }), 2),
      pictureOfSummary('order.updated', summary('placed', delivery), 3),
      pictureOfSummary('order.ready', summary('ready', delivery), 4),
      // order.taken without takenAt (an older body): taken all the same.
      pictureOfSummary('order.taken', summary('ready', delivery), 5),
      pictureOfSummary('order.updated', summary('placed', delivery), 6),
      pictureOfSummary('order.cancelled', summary('cancelled', delivery), 7),
      pictureOfSummary('order.payment_updated', summary('cancelled', delivery), 8),
    ]);
    assert.deepEqual(pushes.map((p) => said(p, true)), [
      null,
      ['La 23: de camí', 'Una part arriba ara. La resta, després.', 'ring'],
      null,
      ['La 23 és llesta!', 'Te la portaran', 'ring'],
      ['La 23 és de camí', 'Arriba ara', 'ring'],
      ['La 23 encara no és llesta', "T'avisarem quan ho sigui", 'ring'],
      ["La 23 s'ha cancel·lat", 'Obre-la per veure-ho', 'ring'],
      null,
    ]);
  });

  it('a push past its TTL isn’t sent nor remembered as told', () => {
    const late = run([pictureOfOrder(order({ seq: 1, lines: [beer({ readyAt: LATER }), bikini()] }))], () => false);
    assert.deepEqual(late.pushes, [null]);
    assert.deepEqual(late.memory, { seq: 1, shown: false, last: null, announced: [] });
  });

  it('leaves out removed lines', () => {
    const { pushes } = run([pictureOfOrder(order({ seq: 1, status: 'ready', lines: [beer({ readyAt: LATER }), bikini({ removed: true })] }))]);
    assert.deepEqual(said(pushes[0] ?? null), ['La 23 és llesta!', 'Passa a la barra', 'ring']);
  });
});

describe('pushNames', () => {
  it('names one or two lines, then counts the rest; each name once', () => {
    assert.equal(pushNames([]), '');
    assert.equal(pushNames(['Cervesa']), 'Cervesa');
    assert.equal(pushNames(['Cervesa', 'Cervesa']), 'Cervesa');
    assert.equal(pushNames(['Cervesa', 'Bikini']), 'Cervesa i Bikini');
    assert.equal(pushNames(['Cervesa', 'Bikini', 'Aigua']), 'Cervesa i 2 més');
    assert.equal(pushNames(['Cervesa', 'Bikini', 'Aigua', 'Cafè']), 'Cervesa i 3 més');
    // The cloud's names come counted (countedLineName): pushNames says them as they are.
    assert.equal(pushNames(['2 Estrelles', 'Bikini de pernil']), '2 Estrelles i Bikini de pernil');
  });
});

describe('on hold until it’s paid (comandes ADR 0018)', () => {
  it('a member holds it: rings once, collected where the order says they are, else paid at the bar; let through and held again, again', () => {
    const pictures = [
      pictureOfOrder(order({ seq: 1, lines: [beer()] })),
      pictureOfOrder(order({ seq: 2, hold: 'member', lines: [beer()] })),
      pictureOfOrder(order({ seq: 3, hold: 'member', lines: [beer()] })),
      pictureOfOrder(order({ seq: 4, lines: [beer()] })),
      pictureOfOrder(order({ seq: 5, hold: 'member', lines: [beer()] })),
    ];
    const { pushes } = run(pictures);
    const atBar = ['La 23: paga-la a la barra', 'Quan estigui pagada, la preparem.', 'ring'];
    assert.deepEqual(pushes.map((push) => said(push, false, false)), [null, atBar, null, null, atBar], 'a pickup that doesn’t say where they are');
    const there = ['La 23: ara passem a cobrar-te', 'Quan estigui pagada, la preparem.', 'ring'];
    assert.deepEqual(said(pushes[1] ?? null, false, true), there, 'a pickup with its table');
    assert.deepEqual(said(run([pictureOfOrder(order({ seq: 1, delivery: true, hold: 'member', lines: [beer()] }))]).pushes[0] ?? null, true), there);
  });

  it('held by the event’s rule as it was placed: no push (the phone said so as it was ordered), and nothing until it’s let through', () => {
    assert.deepEqual(run([pictureOfOrder(order({ seq: 1, hold: 'rule', lines: [beer({ readyAt: LATER })] }))]).pushes, [null]);
  });

  it('from the webhook’s summary alone: its change says a member held it; once read, not again', () => {
    const held: OrderChange = { type: 'order.held', lineIds: [] };
    const { pushes } = run([
      pictureOfSummary('order.updated', summary('placed', { held: true, paymentState: 'unpaid', balanceCents: 600 }), 2, held),
      pictureOfOrder(order({ seq: 3, hold: 'member', lines: [beer()] })),
    ]);
    assert.deepEqual(pushes.map((push) => push?.status ?? null), ['held', null]);
    assert.deepEqual(run([pictureOfSummary('order.placed', summary('placed', { held: true }), 2)]).pushes, [null], 'held as it was placed');
  });
});
