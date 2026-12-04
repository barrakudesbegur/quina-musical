// The mock's webhooks to a local receiver (signed with packages/comandes/webhooks.ts, checked with its verifier, and
// read with the client's WebhookPayloadSchema), retried after a failure, in seq order, each order webhook with its
// `change` (comandes 6aebd48), and a pickup brought instead (comandes 18b3e12, ADR 0014). Stripe test mode is
// stripe-mode.test.ts's.
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import { test } from 'node:test';
import {
  createComandesClient,
  WebhookPayloadSchema,
  type OrderCreateInput,
  type Result,
} from '../../packages/comandes/index.ts';
import { signWebhook, verifyWebhook } from '../../packages/comandes/webhooks.ts';
import { MOCK_CLIENT_KEY, SEED } from './seed.ts';
import { startMock } from './server.ts';

const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

function bodyOf(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
  });
}

/** A local HTTP server answering `status(n)` to its n-th request (0-based), recording each. */
async function receiver(status: (index: number) => number) {
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];
  const server = createServer((request, response) => {
    void bodyOf(request).then((body) => {
      received.push({ headers: request.headers, body });
      const code = status(received.length - 1);
      response.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: code < 300 }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address !== 'string');
  return { url: `http://localhost:${String(address.port)}/hooks/comandes`, received, close: () => new Promise((resolve) => server.close(resolve)) };
}

async function order(origin: string, paymentChoice: OrderCreateInput['paymentChoice']) {
  const client = createComandesClient({ baseUrl: `${origin}/v1`, clientKey: MOCK_CLIENT_KEY });
  const menu = valueOf(await client.getMenu({ eventId: SEED.eventId }));
  const aigua = menu.entries.find((entry) => entry.name === 'Aigua');
  const variant = aigua?.variants[0];
  assert.ok(aigua !== undefined && variant !== undefined);
  const created = valueOf(
    await client.createOrder({
      eventId: SEED.eventId,
      idempotencyKey: `hooks-test-${String(Date.now())}-${paymentChoice}`,
      order: {
        lines: [{ kind: 'menuEntry', menuEntryId: aigua.id, variantId: variant.id, optionIds: [], quantity: 1 }],
        handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } },
        paymentChoice,
        expectedTotalCents: 150,
      },
    }),
  );
  return { client, created };
}

test('webhooks: signed per Standard Webhooks, read by the client, retried after a failure, in seq order', async () => {
  const hooks = await receiver((index) => (index === 1 ? 500 : 200));
  const mock = await startMock({
    port: 0,
    designDir: null,
    payments: 'fake',
    webhook: { url: hooks.url, secret: SECRET, sign: signWebhook },
    webhookRetryDelaysMs: [20, 20],
  });
  try {
    const { created } = await order(mock.origin, 'atHandover');
    await fetch(`${mock.origin}/_mock/orders/${created.order.id}/ready`, { method: 'POST' });
    await fetch(`${mock.origin}/_mock/orders/${created.order.id}/taken`, { method: 'POST' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mock.webhooksIdle();

    const bodies = [];
    for (const delivery of hooks.received) {
      const verified = await verifyWebhook({
        headers: { 'webhook-id': String(delivery.headers['webhook-id']), 'webhook-timestamp': String(delivery.headers['webhook-timestamp']), 'webhook-signature': String(delivery.headers['webhook-signature']) },
        body: delivery.body,
        secret: SECRET,
        nowSec: Math.floor(Date.now() / 1000),
      });
      assert.deepEqual(verified, { ok: true });
      const payload = WebhookPayloadSchema.safeParse(JSON.parse(delivery.body));
      assert.ok(payload.success, delivery.body);
      bodies.push({ id: String(delivery.headers['webhook-id']), payload: payload.data });
    }
    const types = bodies.map((body) => body.payload.type);
    // The first event.updated is the mock's opening entry; order.placed failed once (a 500), so it came twice with
    // the same webhook-id, before anything after it.
    assert.deepEqual(types, ['event.updated', 'order.placed', 'order.placed', 'order.ready', 'order.taken']);
    assert.equal(bodies[1]?.id, bodies[2]?.id);
    const seqs = bodies.map((body) => body.payload.seq);
    assert.deepEqual(seqs, seqs.toSorted((a, b) => a - b));
    const placed = bodies[1]?.payload;
    assert.ok(placed?.type === 'order.placed');
    assert.equal(placed.data.order.customerId, created.order.customerId);
    assert.equal(placed.data.order.totalCents, 150);
    assert.equal(JSON.stringify(placed).includes('ct_'), false);
    const deliveries = mock.webhookDeliveries();
    const placedDelivery = deliveries.find((delivery) => delivery.type === 'order.placed');
    assert.equal(placedDelivery?.attempts, 2);
    assert.equal(placedDelivery.orderId, created.order.id, 'which order it was about');
    assert.equal(placedDelivery.lastAnswer, '{"ok":true}', 'what the receiver answered last');
    assert.ok(deliveries.every((delivery) => delivery.status === 'delivered'));
  } finally {
    await mock.close();
    await hooks.close();
  }
});

test('webhooks for parts (comandes ADR 0010): a part ready or handed over is order.updated; the whole order moves as order.ready and order.handed_over', async () => {
  const hooks = await receiver(() => 200);
  const mock = await startMock({ port: 0, designDir: null, payments: 'fake', webhook: { url: hooks.url, secret: SECRET, sign: signWebhook }, webhookRetryDelaysMs: [20] });
  try {
    const client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY });
    const menu = valueOf(await client.getMenu({ eventId: SEED.eventId }));
    const pick = (name: string) => {
      const entry = menu.entries.find((candidate) => candidate.name === name);
      const variant = entry?.variants[0];
      assert.ok(entry !== undefined && variant !== undefined);
      return { kind: 'menuEntry' as const, menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity: 1 };
    };
    const created = valueOf(
      await client.createOrder({
        eventId: SEED.eventId,
        idempotencyKey: `hooks-parts-${String(Date.now())}`,
        order: { lines: [pick('Aigua'), pick('Birra')], handover: { kind: 'pickup' }, paymentChoice: 'atHandover', expectedTotalCents: 400 },
      }),
    );
    const [aigua, birra] = created.order.lines;
    assert.ok(aigua?.kind === 'menuEntry' && birra?.kind === 'menuEntry');
    const step = (name: string, body: unknown = {}) =>
      fetch(`${mock.origin}/_mock/orders/${created.order.id}/${name}`, { method: 'POST', body: JSON.stringify(body) });
    await step('ready', { lineIds: [aigua.id] });
    await step('handed-over', { lineIds: [aigua.id] });
    await step('ready');
    await step('handed-over');
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mock.webhooksIdle();
    const payloads = hooks.received.map((delivery) => WebhookPayloadSchema.parse(JSON.parse(delivery.body)));
    assert.deepEqual(
      payloads.map((payload) => [payload.type, 'data' in payload && 'order' in payload.data ? payload.data.order.status : null]),
      [
        ['event.updated', null],
        ['order.placed', 'placed'],
        ['order.updated', 'placed'],
        ['order.updated', 'placed'],
        ['order.ready', 'ready'],
        ['order.handed_over', 'handedOver'],
      ],
    );
    // What changed: the event-log entry behind each, and the lines it touched (every line for a new order).
    assert.deepEqual(
      payloads.slice(1).map((payload) => ('data' in payload && 'change' in payload.data ? payload.data.change : null)),
      [
        { type: 'order.placed', lineIds: [aigua.id, birra.id] },
        { type: 'order.ticket_ready', lineIds: [aigua.id] },
        { type: 'order.lines_handed_over', lineIds: [aigua.id] },
        { type: 'order.ready', lineIds: [birra.id] },
        { type: 'order.handed_over', lineIds: [birra.id] },
      ],
    );
  } finally {
    await mock.close();
    await hooks.close();
  }
});

test('webhooks say what changed: a take, a part ready no more and the whole order ready no more, money only, a cancel', async () => {
  const hooks = await receiver(() => 200);
  const mock = await startMock({ port: 0, designDir: null, payments: 'fake', webhook: { url: hooks.url, secret: SECRET, sign: signWebhook }, webhookRetryDelaysMs: [20] });
  try {
    const client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY });
    const menu = valueOf(await client.getMenu({ eventId: SEED.eventId }));
    const pick = (name: string) => {
      const entry = menu.entries.find((candidate) => candidate.name === name);
      const variant = entry?.variants[0];
      assert.ok(entry !== undefined && variant !== undefined);
      return { kind: 'menuEntry' as const, menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity: 1 };
    };
    const created = valueOf(
      await client.createOrder({
        eventId: SEED.eventId,
        idempotencyKey: `hooks-change-${String(Date.now())}`,
        order: {
          lines: [pick('Aigua'), pick('Birra')],
          handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q' } },
          paymentChoice: 'atHandover',
          expectedTotalCents: 400,
        },
      }),
    );
    const [aigua, birra] = created.order.lines;
    assert.ok(aigua?.kind === 'menuEntry' && birra?.kind === 'menuEntry');
    const step = (name: string, body: unknown = {}) =>
      fetch(`${mock.origin}/_mock/orders/${created.order.id}/${name}`, { method: 'POST', body: JSON.stringify(body) });
    await step('ready', { lineIds: [aigua.id] });
    await step('taken');
    await step('unready', { lineIds: [aigua.id] });
    await step('ready');
    await step('unready', { lineIds: [birra.id] });
    await step('pay');
    await step('cancel');
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mock.webhooksIdle();
    const payloads = hooks.received.map((delivery) => WebhookPayloadSchema.parse(JSON.parse(delivery.body))).slice(2);
    assert.deepEqual(
      payloads.map((payload) => [payload.type, 'data' in payload && 'change' in payload.data ? payload.data.change : null]),
      [
        ['order.updated', { type: 'order.ticket_ready', lineIds: [aigua.id] }],
        ['order.taken', { type: 'order.taken', lineIds: [aigua.id] }],
        ['order.updated', { type: 'order.ticket_unready', lineIds: [aigua.id] }],
        ['order.ready', { type: 'order.ready', lineIds: [aigua.id, birra.id] }],
        ['order.updated', { type: 'order.unready', lineIds: [birra.id] }],
        ['order.payment_updated', { type: 'order.payment_updated', lineIds: [] }],
        ['order.cancelled', { type: 'order.cancelled', lineIds: [] }],
      ],
    );
    const taken = payloads[1];
    assert.ok(taken?.type === 'order.taken' && taken.data.order.takenAt !== undefined);
    const unready = payloads[2];
    assert.ok(unready?.type === 'order.updated' && unready.data.order.takenAt === undefined, 'ready no more: carried by nobody');
  } finally {
    await mock.close();
    await hooks.close();
  }
});

test('a pickup brought instead (ADR 0014): order.updated with change order.handover_changed and the delivery fromPickup; with take, then order.taken', async () => {
  const hooks = await receiver(() => 200);
  const mock = await startMock({ port: 0, designDir: null, payments: 'fake', webhook: { url: hooks.url, secret: SECRET, sign: signWebhook }, webhookRetryDelaysMs: [20] });
  try {
    const client = createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY });
    const menu = valueOf(await client.getMenu({ eventId: SEED.eventId }));
    const pick = (name: string) => {
      const entry = menu.entries.find((candidate) => candidate.name === name);
      const variant = entry?.variants[0];
      assert.ok(entry !== undefined && variant !== undefined);
      return { kind: 'menuEntry' as const, menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity: 1 };
    };
    const pickup = (key: string, tableId: string) =>
      client.createOrder({
        eventId: SEED.eventId,
        idempotencyKey: `hooks-bring-${key}-${String(Date.now())}`,
        order: { lines: [pick('Aigua'), pick('Birra')], handover: { kind: 'pickup', destination: { kind: 'table', tableId } }, paymentChoice: 'atHandover', expectedTotalCents: 400 },
      });
    const switched = valueOf(await pickup('only', 'k7m2q')).order;
    const taken = valueOf(await pickup('take', '3hx9d')).order;
    const [aigua] = taken.lines;
    assert.ok(aigua?.kind === 'menuEntry');
    const step = (id: string, name: string, body: unknown = {}) => fetch(`${mock.origin}/_mock/orders/${id}/${name}`, { method: 'POST', body: JSON.stringify(body) });
    await step(switched.id, 'bring');
    await step(switched.id, 'bring');
    await step(taken.id, 'ready', { lineIds: [aigua.id] });
    await step(taken.id, 'bring', { take: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mock.webhooksIdle();
    const payloads = hooks.received.map((delivery) => WebhookPayloadSchema.parse(JSON.parse(delivery.body))).slice(3);
    assert.deepEqual(
      payloads.map((payload) => [
        payload.type,
        'data' in payload && 'order' in payload.data ? payload.data.order.id : null,
        'data' in payload && 'change' in payload.data ? payload.data.change : null,
      ]),
      [
        ['order.updated', switched.id, { type: 'order.handover_changed', lineIds: [] }],
        ['order.updated', taken.id, { type: 'order.ticket_ready', lineIds: [aigua.id] }],
        ['order.updated', taken.id, { type: 'order.handover_changed', lineIds: [aigua.id] }],
        ['order.taken', taken.id, { type: 'order.taken', lineIds: [aigua.id] }],
      ],
      'brought again: nothing sent; with take, both entries name the lines taken (comandes: one step)',
    );
    const brought = payloads[0];
    assert.ok(brought?.type === 'order.updated');
    const { handover } = brought.data.order;
    assert.ok(handover.kind === 'delivery');
    assert.deepEqual([handover.destination, handover.fromPickup?.memberId], [{ kind: 'table', tableId: 'k7m2q', tableLabel: 'B3' }, 'mem_01kdgc5m0000000000000mock0']);
    const [, , withTake, takenHook] = payloads;
    assert.ok(withTake?.type === 'order.updated' && takenHook?.type === 'order.taken');
    assert.equal(withTake.data.order.version, takenHook.data.order.version, 'the same order on both');
    assert.ok(takenHook.data.order.takenAt !== undefined);
  } finally {
    await mock.close();
    await hooks.close();
  }
});
