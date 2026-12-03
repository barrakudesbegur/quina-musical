// Which push an order's change sends when orders arrive in parts (comandes ADR 0010; src/ordering/order-parts.ts): the
// order's pictures as comandes's order and the webhook's summary give them, one change after another through `decide`,
// with the memory each decision keeps, and the words buildOrderPush then says.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OrderSchema, type Order, type OrderSummary, type OrderWebhookType } from '../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../packages/comandes/fixtures.test-data.ts';
import { buildOrderPush, pushNames } from '../../../../packages/protocol/order-push.ts';
import { decide, pictureOfOrder, pictureOfSummary, type OrderPicture, type PartPush, type PushMemory } from '../../src/ordering/order-parts.ts';

const PLACED = '2026-12-27T20:00:00.000Z';
const LATER = '2026-12-27T20:05:00.000Z';
const TAKEN = '2026-12-27T20:06:00.000Z';
const HANDED = '2026-12-27T20:07:00.000Z';

interface LineSpec {
  id: string;
  name: string;
  readyAt?: string;
  handedOver?: boolean;
  removed?: boolean;
}

interface OrderSpec {
  seq: number;
  status?: string;
  delivery?: boolean;
  taken?: boolean;
  lines: readonly LineSpec[];
}

/** comandes's order, as the secret key reads it: menu lines with their marks, the tickets of the lines still to hand over. */
function order({ seq, status = 'placed', delivery = false, taken = false, lines }: OrderSpec): Order {
  const wire = wireOrder({
    seq,
    status,
    placedAt: PLACED,
    createdAt: PLACED,
    handover: delivery ? { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' } } : { kind: 'pickup' },
    ...(taken ? { taken: { memberId: 'mem_1', at: TAKEN } } : {}),
    lines: lines.map((l) => ({
      id: l.id,
      kind: 'menuEntry',
      menuEntryId: `ent_${l.id}`,
      productId: `prd_${l.id}`,
      productName: l.name,
      variantId: `var_${l.id}`,
      options: [],
      unitPriceCents: 300,
      quantity: 1,
      totalCents: 300,
      vatRate: 10,
      alcohol: false,
      stationId: 'sta_barra',
      ...(l.readyAt === undefined ? {} : { readyAt: l.readyAt }),
      ...(l.handedOver === true ? { handedOver: { memberId: 'mem_1', at: HANDED } } : {}),
      ...(l.removed === true ? { removed: { reason: 'other', at: LATER, memberId: 'mem_1' } } : {}),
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
function said(push: PartPush | null, delivery = false): [string, string, 'ring' | 'quiet'] | null {
  if (push === null) return null;
  const message = buildOrderPush(
    { status: push.status, eventId: 'evt_1', orderId: 'ord_1', number: 23, handover: delivery ? 'delivery' : 'pickup', atMs: 0, ring: push.ring, ...(push.parts ? { parts: push.parts } : {}) },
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
  it('names one or two products, then counts the rest; each name once', () => {
    assert.equal(pushNames([]), '');
    assert.equal(pushNames(['Cervesa']), 'Cervesa');
    assert.equal(pushNames(['Cervesa', 'Cervesa']), 'Cervesa');
    assert.equal(pushNames(['Cervesa', 'Bikini']), 'Cervesa i Bikini');
    assert.equal(pushNames(['Cervesa', 'Bikini', 'Aigua']), 'Cervesa i 2 més');
    assert.equal(pushNames(['Cervesa', 'Bikini', 'Aigua', 'Cafè']), 'Cervesa i 3 més');
  });
});
