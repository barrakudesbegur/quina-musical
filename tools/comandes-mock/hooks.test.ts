// The mock's webhooks to a local receiver (signed with packages/comandes/webhooks.ts, checked with its verifier, and
// read with the client's WebhookPayloadSchema), retried after a failure, in seq order; and its Stripe test mode
// against a fake Stripe API: the PaymentIntent's shape, the signed `payment_intent.succeeded`, a forged one refused.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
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
      response.writeHead(status(received.length - 1)).end();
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
  const hooks = await receiver((index) => (index === 1 ? 500 : 204));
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
    assert.equal(deliveries.find((delivery) => delivery.type === 'order.placed')?.attempts, 2);
    assert.ok(deliveries.every((delivery) => delivery.status === 'delivered'));
  } finally {
    await mock.close();
    await hooks.close();
  }
});

function stripeSignature(body: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const digest = createHmac('sha256', secret).update(`${String(timestamp)}.${body}`).digest('hex');
  return `t=${String(timestamp)},v1=${digest}`;
}

test('Stripe test mode: the deferred-intent PaymentIntent, then its signed succeeded event places the order', async () => {
  const requests: { path: string; form: URLSearchParams; headers: IncomingMessage['headers'] }[] = [];
  const stripe = createServer((request, response) => {
    void bodyOf(request).then((text) => {
      requests.push({ path: request.url ?? '', form: new URLSearchParams(text), headers: request.headers });
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: 'pi_test_1', client_secret: 'pi_test_1_secret_abc', object: 'payment_intent' }));
    });
  });
  await new Promise<void>((resolve) => stripe.listen(0, 'localhost', resolve));
  const address = stripe.address();
  assert.ok(address !== null && typeof address !== 'string');
  const webhookSecret = 'whsec_test_local';
  const mock = await startMock({
    port: 0,
    designDir: null,
    payments: { secretKey: 'sk_test_local', publishableKey: 'pk_test_local', webhookSecret },
    stripeApiBase: `http://localhost:${String(address.port)}`,
  });
  try {
    const { client, created } = await order(mock.origin, 'payNow');
    assert.equal(created.payment?.clientSecret, 'pi_test_1_secret_abc');
    const intent = requests[0];
    assert.equal(intent?.path, '/v1/payment_intents');
    assert.equal(intent.form.get('amount'), '150');
    assert.equal(intent.form.get('currency'), 'eur');
    assert.equal(intent.form.get('automatic_payment_methods[enabled]'), 'true');
    assert.equal(intent.form.get('capture_method'), 'automatic_async');
    assert.equal(intent.form.get('setup_future_usage'), null);
    assert.equal(intent.headers.authorization, 'Bearer sk_test_local');
    assert.match(String(intent.headers['stripe-version']), /\.endive$/u);
    assert.equal(valueOf(await client.getEvent({ eventId: SEED.eventId })).stripe?.publishableKey, 'pk_test_local');

    const event = JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: 'pi_test_1', object: 'payment_intent' } } });
    const forged = await fetch(`${mock.origin}/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': stripeSignature(event, 'whsec_other') }, body: event });
    assert.equal(forged.status, 400);
    const signed = await fetch(`${mock.origin}/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': stripeSignature(event, webhookSecret) }, body: event });
    assert.equal(signed.status, 200);
    const token = created.customer?.token;
    assert.ok(token !== undefined);
    const paid = valueOf(await client.getOrder({ eventId: SEED.eventId, orderId: created.order.id, auth: token }));
    assert.equal(paid.status, 'placed');
    assert.equal(paid.paymentState, 'paid');
    assert.equal(paid.number, 1);
    // In Stripe mode the control API can't pay for the phone.
    const pay = await fetch(`${mock.origin}/_mock/orders/${created.order.id}/pay`, { method: 'POST' });
    assert.equal(pay.status, 409);
  } finally {
    await mock.close();
    await new Promise((resolve) => stripe.close(resolve));
  }
});
