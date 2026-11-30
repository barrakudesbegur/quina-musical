// stripe.ts without the network: the CLI runner and `stripe listen` against a fake `stripe` executable, and the API
// layer (its arguments, live mode refused for good, error answers) against an injected fake CLI.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { checkTestMode, cliJson, publishableKeyFrom, refundStatus, stripeApi, stripeCli, stripePayments, type StripeCli } from './stripe.ts';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'comandes-mock-stripe-'));
after(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

/** A fake `stripe`: the banner on stderr, and for `listen` the Ready line, then it waits to be killed. */
function fakeExecutable(name: string, body: string): string {
  const file = path.join(folder, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

const FAKE = fakeExecutable(
  'stripe',
  [
    'echo "▸ Running in Test (acct_x)" >&2',
    'if [ "$1" = "listen" ]; then',
    `  echo "$@" > "${folder}/listen-args"`,
    '  echo "Getting ready..." >&2',
    '  echo "Ready! You are using Stripe API Version [2026-10-28]. Your webhook signing secret is whsec_fakeSecret123 (^C to quit)" >&2',
    `  trap 'echo stopped > "${folder}/listen-stopped"; exit 0' TERM`,
    '  while true; do sleep 0.1; done',
    'fi',
    'echo "A newer version of the Stripe CLI is available"',
    'printf \'{"object":"echo","args":"%s","apiKey":"%s"}\\n\' "$*" "${STRIPE_API_KEY:-none}"',
  ].join('\n'),
);

test('the CLI runner: JSON after any notice, and STRIPE_API_KEY kept out of the CLI', async () => {
  process.env['STRIPE_API_KEY'] = 'sk_test_shouldNotReachTheCli';
  try {
    const cli = stripeCli({ command: FAKE });
    const value = cliJson(await cli.run(['get', '/v1/balance', '-H', 'Stripe-Version: x']));
    assert.deepEqual(value, { object: 'echo', args: 'get /v1/balance -H Stripe-Version: x', apiKey: 'none' });
  } finally {
    delete process.env['STRIPE_API_KEY'];
  }
});

test('stripe listen: forwards the events, gives the printed whsec_, and stops with the mock', async () => {
  const listener = await stripeCli({ command: FAKE }).listen({
    forwardTo: 'http://localhost:8821/stripe/webhook',
    events: ['payment_intent.succeeded', 'charge.refunded'],
  });
  assert.equal(listener.webhookSecret, 'whsec_fakeSecret123');
  assert.equal(
    fs.readFileSync(path.join(folder, 'listen-args'), 'utf8').trim(),
    'listen --forward-to http://localhost:8821/stripe/webhook --events payment_intent.succeeded,charge.refunded --skip-update',
  );
  listener.stop();
  for (let tries = 0; tries < 50 && !fs.existsSync(path.join(folder, 'listen-stopped')); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(fs.existsSync(path.join(folder, 'listen-stopped')));
});

test('stripe listen: a CLI that is not logged in is an error, not a hang', async () => {
  const notLoggedIn = fakeExecutable('stripe-expired', 'echo "Error: your login has expired, run stripe login" >&2\nexit 1');
  await assert.rejects(stripeCli({ command: notLoggedIn }).listen({ forwardTo: 'http://localhost:1/x', events: [] }), /login has expired/u);
  const silent = fakeExecutable('stripe-silent', 'while true; do sleep 0.1; done');
  await assert.rejects(stripeCli({ command: silent, readyTimeoutMs: 200 }).listen({ forwardTo: 'http://localhost:1/x', events: [] }), /no signing secret/u);
});

/** A CLI that answers each call with `answer(args)` and records the calls. */
function scriptedCli(answer: (args: readonly string[]) => unknown): { readonly cli: StripeCli; readonly calls: (readonly string[])[] } {
  const calls: (readonly string[])[] = [];
  return {
    calls,
    cli: {
      run: (args) => {
        calls.push(args);
        return Promise.resolve(`notice\n${JSON.stringify(answer(args))}`);
      },
      listen: () => Promise.reject(new Error('not here')),
    },
  };
}

test('PaymentIntents as comandes makes them: its payment method configuration, automatic_async, pinned version, idempotent; refunds too', async () => {
  const { cli, calls } = scriptedCli((args) =>
    args[1] === '/v1/refunds'
      ? { id: 're_1', object: 'refund', status: 'pending' }
      : { id: 'pi_1', object: 'payment_intent', client_secret: 'pi_1_secret_x', status: 'requires_payment_method', livemode: false },
  );
  const payments = stripePayments(stripeApi({ cli, onLiveMode: () => assert.fail('not live') }), 'pmc_1Comandes');
  assert.deepEqual(await payments.create({ orderId: 'ord_1', paymentId: 'pay_1', amountCents: 750 }), { intentId: 'pi_1', clientSecret: 'pi_1_secret_x' });
  assert.deepEqual(calls[0], [
    'post',
    '/v1/payment_intents',
    '-d',
    'amount=750',
    '-d',
    'currency=eur',
    '-d',
    'automatic_payment_methods[enabled]=true',
    '-d',
    'payment_method_configuration=pmc_1Comandes',
    '-d',
    'capture_method=automatic_async',
    '-d',
    'metadata[order_id]=ord_1',
    '-d',
    'metadata[payment_id]=pay_1',
    '-H',
    'Stripe-Version: 2026-10-28.endive',
    '-i',
    'comandes-mock-pay_1',
  ]);
  assert.deepEqual(await payments.refund('pi_1', 750), { refundId: 're_1', status: 'pending' });
  assert.deepEqual(calls[1]?.slice(0, 6), ['post', '/v1/refunds', '-d', 'payment_intent=pi_1', '-d', 'amount=750']);
  await payments.cancel('pi_1');
  assert.deepEqual(calls[2]?.slice(0, 2), ['post', '/v1/payment_intents/pi_1/cancel']);
});

test('live mode: the first live answer is reported once, and Stripe is never called again', async () => {
  const live: string[] = [];
  const { cli, calls } = scriptedCli(() => ({ id: 'pi_live', object: 'payment_intent', client_secret: 'x_secret_y', status: 'requires_payment_method', livemode: true }));
  const api = stripeApi({ cli, onLiveMode: (what) => live.push(what) });
  const payments = stripePayments(api, 'pmc_1Comandes');
  assert.equal(await payments.create({ orderId: 'ord_1', paymentId: 'pay_1', amountCents: 150 }), null);
  assert.equal(await payments.create({ orderId: 'ord_2', paymentId: 'pay_2', amountCents: 150 }), null);
  assert.deepEqual(live, ['POST /v1/payment_intents answered in live mode']);
  assert.equal(calls.length, 1);
  const list = scriptedCli(() => ({ object: 'list', data: [{ id: 're_1', livemode: true }] }));
  const listLive: string[] = [];
  assert.equal(await stripeApi({ cli: list.cli, onLiveMode: (what) => listLive.push(what) }).call('get', '/v1/refunds'), null);
  assert.equal(listLive.length, 1);
});

test('the start: a test-mode balance passes; live mode, an error or no CLI answer stop the mock', async () => {
  const ok = scriptedCli(() => ({ object: 'balance', livemode: false }));
  await checkTestMode(stripeApi({ cli: ok.cli, onLiveMode: () => assert.fail('not live') }));
  const live: string[] = [];
  const liveCli = scriptedCli(() => ({ object: 'balance', livemode: true }));
  await assert.rejects(checkTestMode(stripeApi({ cli: liveCli.cli, onLiveMode: (what) => live.push(what) })), /no test-mode answer/u);
  assert.equal(live.length, 1);
  const error = scriptedCli(() => ({ error: { code: 'api_key_expired', message: 'Expired API Key provided' } }));
  await assert.rejects(checkTestMode(stripeApi({ cli: error.cli, onLiveMode: () => assert.fail('not live') })), /stripe login/u);
  const broken: StripeCli = { run: () => Promise.reject(new Error('stripe: not found')), listen: () => Promise.reject(new Error('no')) };
  await assert.rejects(checkTestMode(stripeApi({ cli: broken, onLiveMode: () => assert.fail('not live') })), /stripe login/u);
});

test('the small parsers: CLI output, the publishable key, refund statuses', () => {
  assert.equal(cliJson('no json'), null);
  assert.equal(cliJson('notice {broken'), null);
  assert.deepEqual(cliJson('A newer version…\n{"a":1}\n'), { a: 1 });
  assert.equal(publishableKeyFrom('STRIPE_PUBLISHABLE_KEY=pk_test_abc123\n'), 'pk_test_abc123');
  assert.equal(publishableKeyFrom('pk_test_abc123'), 'pk_test_abc123');
  assert.equal(publishableKeyFrom('STRIPE_PUBLISHABLE_KEY=pk_live_abc123\n'), null);
  assert.equal(publishableKeyFrom(''), null);
  assert.deepEqual(
    ['succeeded', 'pending', 'requires_action', 'failed', 'canceled', null].map(refundStatus),
    ['succeeded', 'pending', 'pending', 'failed', 'failed', 'pending'],
  );
});
