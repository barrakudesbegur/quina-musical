// `npm run comandes:mock:stripe-check`: the mock's `--stripe` mode against Stripe's real sandbox, without a browser.
// It needs the network and the Stripe CLI logged in to the sandbox, so it isn't part of `npm test`.
//   node tools/comandes-mock/stripe-check.ts [--port 8820] [--stripe-publishable-key-file <file>]
// It starts the mock as `npm run comandes:mock -- --stripe` does (its own `stripe listen` included), then, as a phone
// would through packages/comandes's client: a pay-now order, its PaymentIntent confirmed server-side with Stripe's
// test card `pm_card_visa`, the order placed with a number by the real webhook, the customer's cancel refunding it;
// and a second order whose card is declined (`pm_card_chargeDeclined`), left awaiting payment with the reason, then
// cancelled. Every PaymentIntent it made is left cancelled or paid and refunded; the mock and its listener are stopped.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createComandesClient, type CustomerToken, type Order, type OrderCreateInput, type Result } from '../../packages/comandes/index.ts';
import { MOCK_CLIENT_KEY, SEED } from './seed.ts';
import { cliJson, isLiveMode, publishableKeyFrom, stripeCli } from './stripe.ts';
import fs from 'node:fs';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '8820' },
    'stripe-publishable-key-file': { type: 'string' },
    'stripe-payment-method-configuration': { type: 'string' },
  },
});
const port = Number(values.port);
const keyFile = values['stripe-publishable-key-file'];
const expectedKey = publishableKeyFrom(keyFile === undefined ? process.env['STRIPE_PUBLISHABLE_KEY'] ?? '' : fs.readFileSync(keyFile, 'utf8'));
assert.ok(expectedKey !== null, 'a pk_test_ key: --stripe-publishable-key-file or STRIPE_PUBLISHABLE_KEY');

const cli = stripeCli();
const eventId = SEED.eventId;
const intents = new Set<string>();

/** A Stripe answer through the CLI, refusing live mode. */
async function stripe(...args: string[]): Promise<Record<string, unknown>> {
  const value = cliJson(await cli.run(args));
  assert.ok(!isLiveMode(value), 'Stripe answered in live mode');
  assert.ok(typeof value === 'object' && value !== null, `stripe ${args.join(' ')}: no JSON`);
  return { ...value };
}

function step(text: string): void {
  console.log(`· ${text}`);
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
}

const intentOf = (clientSecret: string): string => clientSecret.slice(0, clientSecret.indexOf('_secret_'));

const mockArgs = [
  path.join(import.meta.dirname, 'main.ts'),
  '--port',
  String(port),
  '--stripe',
  ...(keyFile === undefined ? [] : ['--stripe-publishable-key-file', keyFile]),
  ...(values['stripe-payment-method-configuration'] === undefined ? [] : ['--stripe-payment-method-configuration', values['stripe-payment-method-configuration']]),
];
const mock = spawn(process.execPath, mockArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
let mockOutput = '';
mock.stderr.on('data', (chunk: Buffer) => {
  mockOutput += chunk.toString('utf8');
});
await new Promise<void>((resolve, reject) => {
  mock.stdout.on('data', (chunk: Buffer) => {
    mockOutput += chunk.toString('utf8');
    if (mockOutput.includes('comandes mock on')) resolve();
  });
  mock.on('exit', (code) => {
    reject(new Error(`The mock exited (${String(code)}):\n${mockOutput}`));
  });
});
step(`the mock is up on port ${String(port)} in Stripe test mode, with its own stripe listen`);

const client = createComandesClient({ baseUrl: `http://localhost:${String(port)}/v1`, clientKey: MOCK_CLIENT_KEY });
let keys = 0;
const key = (): string => `stripe-check-${String(Date.now())}-${String((keys += 1))}`;

async function until(what: string, orderId: string, token: CustomerToken, done: (order: Order) => boolean): Promise<Order> {
  const deadline = Date.now() + 45_000;
  for (;;) {
    const order = valueOf(await client.getOrder({ eventId, orderId, auth: token }));
    if (done(order)) return order;
    if (Date.now() > deadline) assert.fail(`${what}: still ${order.status} after 45 s`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function aigua(): Promise<OrderCreateInput> {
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

let failed = false;
try {
  const event = valueOf(await client.getEvent({ eventId }));
  assert.equal(event.stripe?.publishableKey, expectedKey);
  assert.equal(event.stripe.captureMethod, 'automatic_async');
  const configuration = event.stripe.paymentMethodConfiguration;
  if (values['stripe-payment-method-configuration'] !== undefined) assert.equal(configuration, values['stripe-payment-method-configuration']);
  step(`the event hands out the sandbox publishable key, automatic_async and the payment method configuration ${configuration}`);

  // 1. Paid with a test card: placed with a number by Stripe's own webhook, then refunded on the customer's cancel.
  const paid = valueOf(await client.createOrder({ eventId, order: await aigua(), idempotencyKey: key() }));
  const token = paid.customer?.token;
  assert.ok(token !== undefined && paid.payment !== undefined);
  const paidIntent = intentOf(paid.payment.clientSecret);
  intents.add(paidIntent);
  assert.equal(paid.order.status, 'awaitingPayment');
  const created = await stripe('get', `/v1/payment_intents/${paidIntent}`);
  assert.equal(created['livemode'], false);
  assert.equal(created['amount'], paid.order.money.dueCents);
  assert.equal(created['currency'], 'eur');
  assert.equal(created['capture_method'], 'automatic_async');
  assert.equal(created['payment_method_configuration_details'] !== null && typeof created['payment_method_configuration_details'] === 'object' ? Reflect.get(created['payment_method_configuration_details'], 'id') : null, configuration);
  assert.deepEqual(created['metadata'], { order_id: paid.order.id, payment_id: paid.payment.paymentId });
  step(`order ${paid.order.id} awaits payment: ${paidIntent}, ${String(created['amount'])} cents, automatic_async, test mode`);

  const confirmed = await stripe('post', `/v1/payment_intents/${paidIntent}/confirm`, '-d', 'payment_method=pm_card_visa', '-d', 'return_url=https://quina.barrakudesbegur.org/');
  assert.equal(confirmed['status'], 'succeeded');
  const placed = await until('paid with pm_card_visa', paid.order.id, token, (order) => order.status === 'placed');
  assert.ok(placed.number !== undefined);
  assert.equal(placed.paymentState, 'paid');
  step(`confirmed with pm_card_visa: the webhook placed it as number ${String(placed.number)}, paid`);

  const cancelled = valueOf(await client.cancelOrder({ eventId, orderId: placed.id, customerToken: token, version: placed.version }));
  assert.equal(cancelled.status, 'cancelled');
  const refunded = await until('refunded', placed.id, token, (order) => order.refunds[0]?.status === 'succeeded');
  const refundId = refunded.refunds[0]?.stripeRefundId;
  assert.ok(refundId !== undefined);
  const refunds = await stripe('get', '/v1/refunds', '-d', `payment_intent=${paidIntent}`);
  const list = refunds['data'];
  assert.ok(Array.isArray(list) && list.length === 1);
  const stripeRefund: unknown = list[0];
  assert.ok(typeof stripeRefund === 'object' && stripeRefund !== null && 'id' in stripeRefund && 'amount' in stripeRefund && 'status' in stripeRefund);
  assert.equal(stripeRefund.id, refundId);
  assert.equal(stripeRefund.amount, placed.money.dueCents);
  assert.equal(stripeRefund.status, 'succeeded');
  step(`the customer cancelled it: refund ${refundId} of ${String(stripeRefund.amount)} cents, succeeded on Stripe`);

  // 2. Declined: the order keeps awaiting payment, with Stripe's reason, until it's cancelled.
  const declined = valueOf(await client.createOrder({ eventId, order: await aigua(), customerToken: token, idempotencyKey: key() }));
  assert.ok(declined.payment !== undefined);
  const declinedIntent = intentOf(declined.payment.clientSecret);
  intents.add(declinedIntent);
  const refusal = await stripe('post', `/v1/payment_intents/${declinedIntent}/confirm`, '-d', 'payment_method=pm_card_chargeDeclined', '-d', 'return_url=https://quina.barrakudesbegur.org/');
  const error = refusal['error'];
  assert.ok(typeof error === 'object' && error !== null && 'code' in error);
  assert.equal(error.code, 'card_declined');
  const waiting = await until('declined', declined.order.id, token, (order) => order.payments[0]?.failureReason !== undefined);
  assert.equal(waiting.status, 'awaitingPayment');
  assert.equal(waiting.number, undefined);
  step(`pm_card_chargeDeclined: still awaiting payment, «${waiting.payments[0]?.failureReason ?? ''}»`);

  valueOf(await client.cancelOrder({ eventId, orderId: waiting.id, customerToken: token, version: waiting.version }));
  const declinedNow = await stripe('get', `/v1/payment_intents/${declinedIntent}`);
  assert.equal(declinedNow['status'], 'canceled');
  step('cancelled by the customer: its PaymentIntent is canceled on Stripe');
} catch (error) {
  failed = true;
  console.error(error);
  console.error(`The mock said:\n${mockOutput}`);
} finally {
  for (const intent of intents) {
    const now = await stripe('get', `/v1/payment_intents/${intent}`);
    if (['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(String(now['status']))) {
      await stripe('post', `/v1/payment_intents/${intent}/cancel`);
      console.log(`· left open, now cancelled: ${intent}`);
    }
  }
  const exited = new Promise((resolve) => mock.once('exit', resolve));
  mock.kill('SIGTERM');
  await exited;
  let listening = '';
  try {
    listening = execFileSync('pgrep', ['-f', `forward-to http://localhost:${String(port)}/stripe/webhook`], { encoding: 'utf8' });
  } catch {
    // pgrep exits 1 when nothing matches: the listener is gone.
  }
  if (listening.trim() !== '') {
    failed = true;
    console.error(`stripe listen outlived the mock: ${listening.trim()}`);
  } else {
    step('the mock stopped, and its stripe listen with it');
  }
}
console.log(failed ? 'FAILED' : 'OK: the mock pays, places, refunds and declines through Stripe test mode');
process.exitCode = failed ? 1 : 0;
