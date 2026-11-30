// The mock in `--stripe` mode with the Stripe CLI faked (an in-memory sandbox behind an injected CLI): its start-up
// check, the PaymentIntent a pay-now order makes, `stripe listen`'s signed events read back and acted on as comandes
// does (placed with a number, a decline kept as the reason, a refund settled), live mode refused, the listener stopped.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { createComandesClient, type ComandesClient, type OrderCreateInput, type Result } from '../../packages/comandes/index.ts';
import { MOCK_CLIENT_KEY, SEED } from './seed.ts';
import { startMock, type MockServer } from './server.ts';
import type { StripeCli } from './stripe.ts';

const SECRET = 'whsec_fakeListenSecret';
const eventId = SEED.eventId;

interface FakeIntent {
  id: string;
  object: 'payment_intent';
  amount: number;
  client_secret: string;
  status: string;
  livemode: false;
  last_payment_error: { message: string } | null;
}

/** Stripe's sandbox as far as the mock uses it, behind a fake CLI. */
function fakeSandbox(options: { readonly liveBalance?: boolean; readonly configuration?: string } = {}) {
  const intents = new Map<string, FakeIntent>();
  const refunds: { id: string; object: 'refund'; payment_intent: string; status: string }[] = [];
  const calls: (readonly string[])[] = [];
  let listening = false;
  let refundStatus = 'pending';
  const data = (args: readonly string[]): Map<string, string> =>
    new Map(
      args.flatMap((arg, index) => {
        if (args[index - 1] !== '-d') return [];
        const at = arg.indexOf('=');
        return [[arg.slice(0, at), arg.slice(at + 1)] as const];
      }),
    );
  function answer(args: readonly string[]): unknown {
    const [method, path = ''] = args;
    const fields = data(args);
    if (method === 'get' && path === '/v1/balance') return { object: 'balance', livemode: options.liveBalance === true };
    if (method === 'get' && path === '/v1/payment_method_configurations') {
      return {
        object: 'list',
        data: [
          { id: 'pmc_fakeComandes', object: 'payment_method_configuration', is_default: false, active: true, livemode: false },
          { id: 'pmc_fakeDefault', object: 'payment_method_configuration', is_default: true, active: true, livemode: false },
        ],
      };
    }
    if (method === 'post' && path === '/v1/payment_intents') {
      const id = `pi_fake${String(intents.size + 1)}`;
      assert.equal(fields.get('payment_method_configuration'), options.configuration ?? 'pmc_fakeDefault', 'the intent uses the event’s configuration');
      const intent: FakeIntent = {
        id,
        object: 'payment_intent',
        amount: Number(fields.get('amount')),
        client_secret: `${id}_secret_fake`,
        status: 'requires_payment_method',
        livemode: false,
        last_payment_error: null,
      };
      intents.set(id, intent);
      return intent;
    }
    const intentPath = /^\/v1\/payment_intents\/(\w+)(\/cancel)?$/u.exec(path);
    const intent = intentPath?.[1] === undefined ? undefined : intents.get(intentPath[1]);
    if (intent !== undefined && method === 'get') return intent;
    if (intent !== undefined && method === 'post' && intentPath?.[2] === '/cancel') {
      intent.status = 'canceled';
      return intent;
    }
    if (method === 'post' && path === '/v1/refunds') {
      const refund = { id: `re_fake${String(refunds.length + 1)}`, object: 'refund' as const, payment_intent: fields.get('payment_intent') ?? '', status: refundStatus };
      refunds.push(refund);
      return refund;
    }
    if (method === 'get' && path === '/v1/refunds') {
      return { object: 'list', data: refunds.filter((refund) => refund.payment_intent === fields.get('payment_intent')) };
    }
    return { error: { code: 'resource_missing', message: `No such thing: ${path}` } };
  }
  const cli: StripeCli = {
    run: (args) => {
      calls.push(args);
      return Promise.resolve(JSON.stringify(answer(args)));
    },
    listen: ({ forwardTo, events }) => {
      assert.match(forwardTo, /^http:\/\/localhost:\d+\/stripe\/webhook$/u);
      assert.deepEqual(events, ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled', 'charge.refunded']);
      listening = true;
      return Promise.resolve({
        webhookSecret: SECRET,
        stop: () => {
          listening = false;
        },
      });
    },
  };
  return {
    cli,
    calls,
    intents,
    refunds,
    isListening: () => listening,
    setRefundStatus: (status: string) => {
      refundStatus = status;
    },
  };
}

async function started(sandbox: ReturnType<typeof fakeSandbox>, live: string[] = [], configuration: string | null = null): Promise<{ mock: MockServer; client: ComandesClient }> {
  const mock = await startMock({
    port: 0,
    designDir: null,
    payments: { cli: sandbox.cli, publishableKey: 'pk_test_fakeSandbox', paymentMethodConfiguration: configuration, onLiveMode: (what) => live.push(what) },
  });
  return { mock, client: createComandesClient({ baseUrl: `${mock.origin}/v1`, clientKey: MOCK_CLIENT_KEY }) };
}

/** Sends `event` as `stripe listen` would, signed with its secret (or `secret`). */
async function forward(mock: MockServer, event: unknown, secret = SECRET): Promise<number> {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${String(timestamp)}.${body}`).digest('hex');
  const response = await fetch(`${mock.origin}/stripe/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${String(timestamp)},v1=${signature}` },
    body,
  });
  await response.body?.cancel();
  return response.status;
}

const intentEvent = (type: string, id: string, livemode = false) => ({ type, livemode, data: { object: { id, object: 'payment_intent' } } });

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

async function payNowOrder(client: ComandesClient): Promise<OrderCreateInput> {
  const menu = valueOf(await client.getMenu({ eventId }));
  const entry = menu.entries.find((candidate) => candidate.name === 'Aigua');
  const variant = entry?.variants[0];
  assert.ok(entry !== undefined && variant !== undefined);
  return {
    lines: [{ kind: 'menuEntry', menuEntryId: entry.id, variantId: variant.id, optionIds: [], quantity: 1 }],
    handover: { kind: 'pickup' },
    paymentChoice: 'payNow',
    expectedTotalCents: variant.priceCents,
  };
}

let keys = 0;
const key = (): string => `stripe-mode-${String(Date.now())}-${String((keys += 1))}`;

test('paid: the real event is read back, the order is placed with a number; a cancel refunds it and charge.refunded settles it', async () => {
  const sandbox = fakeSandbox();
  const { mock, client } = await started(sandbox);
  try {
    assert.deepEqual(sandbox.calls[0]?.slice(0, 2), ['get', '/v1/balance']);
    assert.ok(sandbox.isListening());
    const event = valueOf(await client.getEvent({ eventId }));
    assert.equal(event.stripe?.publishableKey, 'pk_test_fakeSandbox');
    assert.equal(event.stripe.paymentMethodConfiguration, 'pmc_fakeDefault', 'none given: the sandbox’s default configuration');

    const created = valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() }));
    const token = created.customer?.token;
    assert.ok(token !== undefined);
    assert.equal(created.payment?.clientSecret, 'pi_fake1_secret_fake');
    const intent = sandbox.intents.get('pi_fake1');
    assert.equal(intent?.amount, created.order.money.dueCents);

    // An event that says succeeded while Stripe says otherwise changes nothing: the mock trusts what it reads back.
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_fake1')), 200);
    assert.equal(valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token })).status, 'awaitingPayment');
    // A forged or stale signature is refused.
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_fake1'), 'whsec_wrong'), 400);

    intent.status = 'succeeded';
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_fake1')), 200);
    const placed = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token }));
    assert.equal(placed.status, 'placed');
    assert.equal(placed.number, 1);
    assert.equal(placed.paymentState, 'paid');
    // In Stripe mode the control API can't pay for the phone.
    const awaiting = valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), customerToken: token, idempotencyKey: key() }));
    const pay = await fetch(`${mock.origin}/_mock/orders/${awaiting.order.id}/pay`, { method: 'POST' });
    assert.equal(pay.status, 409);
    // At least once: the same event again changes nothing.
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_fake1')), 200);
    assert.equal(valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token })).version, placed.version);

    valueOf(await client.cancelOrder({ eventId, orderId: placed.id, customerToken: token, version: placed.version }));
    const pending = valueOf(await client.getOrder({ eventId, orderId: placed.id, auth: token }));
    assert.equal(pending.status, 'cancelled');
    assert.deepEqual(
      pending.refunds.map((refund) => [refund.stripeRefundId, refund.status, refund.amountCents]),
      [['re_fake1', 'pending', placed.money.dueCents]],
    );
    assert.ok(sandbox.calls.some((call) => call[1] === '/v1/refunds' && call.includes('payment_intent=pi_fake1')));

    const refund = sandbox.refunds[0];
    assert.ok(refund !== undefined);
    refund.status = 'succeeded';
    assert.equal(await forward(mock, { type: 'charge.refunded', livemode: false, data: { object: { id: 'ch_1', object: 'charge', payment_intent: 'pi_fake1' } } }), 200);
    const settled = valueOf(await client.getOrder({ eventId, orderId: placed.id, auth: token }));
    assert.equal(settled.refunds[0]?.status, 'succeeded');
    assert.equal(settled.refunded, true);
    assert.equal(settled.money.refundedCents, placed.money.dueCents);
  } finally {
    await mock.close();
  }
  assert.equal(sandbox.isListening(), false);
});

test('a configuration given (--stripe-payment-method-configuration): the event hands it out and the intents use it', async () => {
  const sandbox = fakeSandbox({ configuration: 'pmc_fakeComandes' });
  const { mock, client } = await started(sandbox, [], 'pmc_fakeComandes');
  try {
    assert.equal(valueOf(await client.getEvent({ eventId })).stripe?.paymentMethodConfiguration, 'pmc_fakeComandes');
    valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() }));
    assert.equal(sandbox.intents.size, 1);
    assert.equal(sandbox.calls.some((args) => args[1] === '/v1/payment_method_configurations'), false, 'no need to look it up');
  } finally {
    await mock.close();
  }
});

test('a reset, or the mock stopping, cancels the intents still waiting: the sandbox keeps none open', async () => {
  const sandbox = fakeSandbox();
  const { mock, client } = await started(sandbox);
  try {
    valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() }));
    assert.equal(sandbox.intents.get('pi_fake1')?.status, 'requires_payment_method');
    assert.equal((await fetch(`${mock.origin}/_mock/reset`, { method: 'POST' })).status, 200);
    assert.equal(sandbox.intents.get('pi_fake1')?.status, 'canceled', 'reset');
    valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() }));
  } finally {
    await mock.close();
  }
  assert.equal(sandbox.intents.get('pi_fake2')?.status, 'canceled', 'stopped');
});

test('declined: the order keeps awaiting payment with the reason; a canceled intent cancels it', async () => {
  const sandbox = fakeSandbox();
  const { mock, client } = await started(sandbox);
  try {
    const created = valueOf(await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() }));
    const token = created.customer?.token;
    const intent = sandbox.intents.get('pi_fake1');
    assert.ok(token !== undefined && intent !== undefined);
    intent.last_payment_error = { message: 'Your card was declined.' };
    assert.equal(await forward(mock, intentEvent('payment_intent.payment_failed', 'pi_fake1')), 200);
    const declined = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token }));
    assert.equal(declined.status, 'awaitingPayment');
    assert.equal(declined.number, undefined);
    assert.equal(declined.payments[0]?.failureReason, 'Your card was declined.');

    intent.status = 'canceled';
    assert.equal(await forward(mock, intentEvent('payment_intent.canceled', 'pi_fake1')), 200);
    for (let tries = 0; tries < 20; tries += 1) {
      if (valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token })).status === 'cancelled') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const cancelled = valueOf(await client.getOrder({ eventId, orderId: created.order.id, auth: token }));
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.cancellation?.by, 'system');
    // `stripe listen` hears the whole sandbox: an intent the mock didn't make isn't even read.
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_someoneElse')), 200);
    assert.ok(!sandbox.calls.some((call) => call[1]?.includes('pi_someoneElse') === true));
  } finally {
    await mock.close();
  }
});

test('live mode: a live event is refused and reported; a live sandbox at the start stops the mock', async () => {
  const sandbox = fakeSandbox();
  const live: string[] = [];
  const { mock, client } = await started(sandbox, live);
  try {
    assert.equal(await forward(mock, intentEvent('payment_intent.succeeded', 'pi_fake1', true)), 400);
    assert.deepEqual(live, ['a live-mode payment_intent.succeeded event']);
    const calls = sandbox.calls.length;
    const refused = await client.createOrder({ eventId, order: await payNowOrder(client), idempotencyKey: key() });
    assert.ok(!refused.ok && refused.error.kind === 'problem' && refused.error.problem.code === 'paymentProviderUnavailable');
    assert.equal(sandbox.calls.length, calls);
  } finally {
    await mock.close();
  }

  const liveSandbox = fakeSandbox({ liveBalance: true });
  const reported: string[] = [];
  await assert.rejects(started(liveSandbox, reported), /no test-mode answer/u);
  assert.deepEqual(reported, ['GET /v1/balance answered in live mode']);
  assert.equal(liveSandbox.isListening(), false);
});
