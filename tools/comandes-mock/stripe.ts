// The mock's Stripe test mode (`--stripe`), through the logged-in Stripe CLI, so the mock never reads, prints or
// stores a secret key: the CLI holds its own. PaymentIntents in the shape comandes promises for the deferred-intent
// flow (the amount in EUR, automatic payment methods from the event's Payment Method Configuration, `automatic_async`
// capture, no setup_future_usage), cancelled on
// expiry or cancel, refunded on a customer's cancel; and Stripe's events from a `stripe listen` child, verified with
// their `Stripe-Signature` (https://docs.stripe.com/webhooks#verify-manually) against the secret it prints. Each event
// is only a nudge: the mock reads the PaymentIntent (or its refunds) back and acts on that, because Stripe sends
// events at least once and in no guaranteed order (https://docs.stripe.com/webhooks#event-ordering). The sandbox only:
// any answer or event with `livemode: true` stops the mock's use of Stripe and is reported.
import { execFile, spawn } from 'node:child_process';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as z from 'zod/mini';
import type { Payments, StripeUpdate } from './event.ts';

/** Pinned, so the account's default version can't change the shapes under the mock. */
export const STRIPE_API_VERSION = '2026-10-28.endive';

/** The events `stripe listen` forwards: the ones comandes acts on. */
export const STRIPE_EVENTS = [
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'payment_intent.canceled',
  'charge.refunded',
] as const;

/** The Stripe CLI, as the mock uses it. Tests pass a fake. */
export interface StripeCli {
  /** Runs `stripe <args>` and gives its standard output (the API's JSON, errors included). */
  run(args: readonly string[]): Promise<string>;
  /** Starts `stripe listen` forwarding `events` to `forwardTo`; ready once the CLI has printed its signing secret. */
  listen(options: { readonly forwardTo: string; readonly events: readonly string[] }): Promise<StripeListener>;
}

export interface StripeListener {
  /** The `whsec_…` that signs the forwarded events. */
  readonly webhookSecret: string;
  stop(): void;
}

/** What `--stripe` mode needs. */
export interface StripeMode {
  readonly cli: StripeCli;
  /** The sandbox's `pk_test_…`, handed to phones in the event. */
  readonly publishableKey: string;
  /**
   * The sandbox's Payment Method Configuration (`pmc_…`) the event hands out and the intents use, as comandes's own
   * (card, Apple Pay and Google Pay); null: the sandbox's default configuration, read through the CLI at the start.
   */
  readonly paymentMethodConfiguration: string | null;
  /** Stripe answered in live mode: the mock has stopped calling Stripe; main.ts exits. */
  readonly onLiveMode: (what: string) => void;
}

/** The test-mode publishable key in `text`: a bare `pk_test_…`, or a `STRIPE_PUBLISHABLE_KEY=pk_test_…` line. */
export function publishableKeyFrom(text: string): string | null {
  return /(?:^|\n|=)\s*(pk_test_[A-Za-z0-9]+)\s*(?:$|\n)/u.exec(text)?.[1] ?? null;
}

const SECRET_IN_READY_LINE = /\b(whsec_[A-Za-z0-9]+)\b/u;

/** The real CLI on PATH (or `command`), with `STRIPE_API_KEY` left out of its environment so it uses its login. */
export function stripeCli(options: { readonly command?: string; readonly readyTimeoutMs?: number } = {}): StripeCli {
  const command = options.command ?? 'stripe';
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'STRIPE_API_KEY'));
  return {
    run: (args) =>
      new Promise((resolve, reject) => {
        execFile(command, [...args], { env, timeout: 30_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
          if (error === null) {
            resolve(stdout);
            return;
          }
          const why = stderr.split('\n').find((line) => line.trim() !== '' && !line.includes('Running in')) ?? error.message;
          reject(new Error(`stripe ${args[0] ?? ''} ${args[1] ?? ''}: ${why.trim()}`));
        });
      }),
    listen: ({ forwardTo, events }) =>
      new Promise((resolve, reject) => {
        const child = spawn(command, ['listen', '--forward-to', forwardTo, '--events', events.join(','), '--skip-update'], {
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const stop = (): void => {
          process.off('exit', stop);
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
        };
        process.once('exit', stop);
        let output = '';
        let ready = false;
        const timer = setTimeout(() => {
          stop();
          reject(new Error('stripe listen printed no signing secret in time (is the CLI logged in? `stripe login`)'));
        }, options.readyTimeoutMs ?? 30_000);
        const read = (chunk: Buffer): void => {
          if (ready) return;
          output += chunk.toString('utf8');
          const secret = SECRET_IN_READY_LINE.exec(output)?.[1];
          if (secret === undefined) return;
          ready = true;
          clearTimeout(timer);
          resolve({ webhookSecret: secret, stop });
        };
        child.stdout.on('data', read);
        child.stderr.on('data', read);
        child.on('error', (error) => {
          clearTimeout(timer);
          process.off('exit', stop);
          if (!ready) reject(new Error(`stripe listen: ${error.message}`));
        });
        child.on('exit', (code) => {
          process.off('exit', stop);
          if (ready) return;
          clearTimeout(timer);
          const why = output.split('\n').find((line) => /error|login|expired/iu.test(line)) ?? `exited with ${String(code)}`;
          reject(new Error(`stripe listen: ${why.trim()}`));
        });
      }),
  };
}

/** The CLI's standard output as JSON: from the first `{` (it may print a notice before it), or null. */
export function cliJson(stdout: string): unknown {
  const start = stdout.indexOf('{');
  if (start === -1) return null;
  try {
    const value: unknown = JSON.parse(stdout.slice(start));
    return value;
  } catch {
    return null;
  }
}

const LivemodeSchema = z.object({ livemode: z.optional(z.boolean()), data: z.optional(z.array(z.object({ livemode: z.optional(z.boolean()) }))) });
const ErrorAnswerSchema = z.object({ error: z.object({ message: z.optional(z.string()), code: z.optional(z.string()) }) });

/** Whether a Stripe answer (an object, or a list of them) is from live mode. */
export function isLiveMode(value: unknown): boolean {
  const parsed = LivemodeSchema.safeParse(value);
  return parsed.success && (parsed.data.livemode === true || (parsed.data.data ?? []).some((item) => item.livemode === true));
}

export interface StripeApi {
  /** A Stripe answer, or null when it's an error, the CLI failed, or Stripe answered in live mode. */
  call(method: 'get' | 'post', path: string, data?: Readonly<Record<string, string>>, idempotencyKey?: string): Promise<unknown>;
  /** Refuses live mode from here on, as if an answer had said `livemode: true`. */
  refuseLiveMode(what: string): void;
}

/** Stripe's API through the CLI: pinned to STRIPE_API_VERSION, and refusing live mode for good once it's seen. */
export function stripeApi(mode: Pick<StripeMode, 'cli' | 'onLiveMode'>): StripeApi {
  let refused = false;
  const refuseLiveMode = (what: string): void => {
    if (refused) return;
    refused = true;
    mode.onLiveMode(what);
  };
  return {
    refuseLiveMode,
    async call(method, path, data = {}, idempotencyKey) {
      if (refused) return null;
      const args = [
        method,
        path,
        ...Object.entries(data).flatMap(([name, value]) => ['-d', `${name}=${value}`]),
        '-H',
        `Stripe-Version: ${STRIPE_API_VERSION}`,
        ...(idempotencyKey === undefined ? [] : ['-i', idempotencyKey]),
      ];
      let stdout: string;
      try {
        stdout = await mode.cli.run(args);
      } catch (error) {
        console.error(`Stripe ${path}: ${error instanceof Error ? error.message : 'the CLI failed'}`);
        return null;
      }
      const value = cliJson(stdout);
      if (isLiveMode(value)) {
        refuseLiveMode(`${method.toUpperCase()} ${path} answered in live mode`);
        return null;
      }
      const error = ErrorAnswerSchema.safeParse(value);
      if (error.success) {
        console.error(`Stripe ${path}: ${error.data.error.code ?? 'error'}: ${error.data.error.message ?? ''}`);
        return null;
      }
      return value;
    },
  };
}

/** Before anything else: the CLI answers, and in test mode. Throws why not. */
export async function checkTestMode(api: StripeApi): Promise<void> {
  const balance = z.object({ object: z.literal('balance'), livemode: z.literal(false) }).safeParse(await api.call('get', '/v1/balance'));
  if (!balance.success) throw new Error('The Stripe CLI gave no test-mode answer (logged in to the sandbox? `stripe login`, `stripe whoami`)');
}

const ConfigurationListSchema = z.object({
  object: z.literal('list'),
  data: z.array(z.object({ id: z.string().check(z.regex(/^pmc_[A-Za-z0-9]+$/u)), is_default: z.boolean(), active: z.boolean() })),
});

/** The sandbox's default Payment Method Configuration (the one every account has). Throws when there's none. */
export async function defaultPaymentMethodConfiguration(api: StripeApi): Promise<string> {
  const list = ConfigurationListSchema.safeParse(await api.call('get', '/v1/payment_method_configurations', { limit: '100' }));
  const found = list.success ? list.data.data.find((configuration) => configuration.is_default && configuration.active) : undefined;
  if (found === undefined) throw new Error('The Stripe sandbox has no default payment method configuration (pass --stripe-payment-method-configuration)');
  return found.id;
}

const IntentSchema = z.object({
  id: z.string(),
  object: z.literal('payment_intent'),
  client_secret: z.string(),
  status: z.string(),
  last_payment_error: z.optional(z.nullable(z.object({ message: z.optional(z.string()) }))),
});
const RefundSchema = z.object({ id: z.string(), object: z.literal('refund'), status: z.nullable(z.string()) });
const RefundListSchema = z.object({ object: z.literal('list'), data: z.array(RefundSchema) });

/** Stripe's refund statuses as comandes's: `pending` and `requires_action` wait, `failed` and `canceled` failed. */
export function refundStatus(status: string | null): 'succeeded' | 'pending' | 'failed' {
  if (status === 'succeeded') return 'succeeded';
  return status === 'failed' || status === 'canceled' ? 'failed' : 'pending';
}

/** PaymentIntents with this Payment Method Configuration (`pmc_…`), as the event hands it to the phones. */
export function stripePayments(api: StripeApi, paymentMethodConfiguration: string): Payments {
  return {
    mode: 'stripe',
    async create({ orderId, paymentId, amountCents }) {
      const intent = IntentSchema.safeParse(
        await api.call(
          'post',
          '/v1/payment_intents',
          {
            amount: String(amountCents),
            currency: 'eur',
            'automatic_payment_methods[enabled]': 'true',
            payment_method_configuration: paymentMethodConfiguration,
            capture_method: 'automatic_async',
            'metadata[order_id]': orderId,
            'metadata[payment_id]': paymentId,
          },
          `comandes-mock-${paymentId}`,
        ),
      );
      return intent.success ? { clientSecret: intent.data.client_secret, intentId: intent.data.id } : null;
    },
    async cancel(intentId) {
      await api.call('post', `/v1/payment_intents/${encodeURIComponent(intentId)}/cancel`);
    },
    async refund(intentId, amountCents) {
      const refund = RefundSchema.safeParse(
        await api.call('post', '/v1/refunds', { payment_intent: intentId, amount: String(amountCents) }, `comandes-mock-refund-${intentId}`),
      );
      if (!refund.success) return null;
      return { refundId: refund.data.id, status: refundStatus(refund.data.status) };
    },
  };
}

/** A Stripe event as `stripe listen` forwards it: what the mock needs to know which object to read back. */
export const StripeEventSchema = z.object({
  type: z.string(),
  livemode: z.boolean(),
  data: z.object({
    object: z.object({
      id: z.string(),
      object: z.string(),
      payment_intent: z.optional(z.nullable(z.string())),
    }),
  }),
});
export type StripeEvent = z.infer<typeof StripeEventSchema>;

/** The PaymentIntent an event is about: its own id, or a charge's intent. */
export function intentOfEvent(event: StripeEvent): string | null {
  const object = event.data.object;
  if (object.object === 'payment_intent') return object.id;
  return object.object === 'charge' ? object.payment_intent ?? null : null;
}

/** The PaymentIntent's or its refunds' state now, read back from Stripe for an event; null when there's nothing to do. */
export async function readStripeEvent(api: StripeApi, event: StripeEvent): Promise<StripeUpdate | null> {
  const object = event.data.object;
  if (object.object === 'payment_intent') {
    const intent = IntentSchema.safeParse(await api.call('get', `/v1/payment_intents/${encodeURIComponent(object.id)}`));
    if (!intent.success) return null;
    switch (intent.data.status) {
      case 'succeeded':
        return { kind: 'intent', intentId: intent.data.id, status: 'succeeded' };
      case 'canceled':
        return { kind: 'intent', intentId: intent.data.id, status: 'canceled' };
      case 'requires_payment_method': {
        const failure = intent.data.last_payment_error;
        if (failure === undefined || failure === null) return null;
        return { kind: 'intent', intentId: intent.data.id, status: 'failed', failureMessage: failure.message ?? 'The payment failed' };
      }
      default:
        return null;
    }
  }
  if (object.object === 'charge' && typeof object.payment_intent === 'string') {
    const refunds = RefundListSchema.safeParse(await api.call('get', '/v1/refunds', { payment_intent: object.payment_intent, limit: '100' }));
    if (!refunds.success) return null;
    return {
      kind: 'refunds',
      intentId: object.payment_intent,
      refunds: refunds.data.data.map((refund) => ({ refundId: refund.id, status: refundStatus(refund.status) })),
    };
  }
  return null;
}

/** Whether `Stripe-Signature` (`t=…,v1=…`) signs `body` with `secret`, within `toleranceSec` of `nowSec`. */
export function verifyStripeSignature(input: {
  readonly header: string;
  readonly body: string;
  readonly secret: string;
  readonly nowSec: number;
  readonly toleranceSec?: number;
}): boolean {
  const parts = input.header.split(',').map((part) => part.split('='));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value ?? '');
  if (!Number.isSafeInteger(timestamp) || signatures.length === 0) return false;
  if (Math.abs(input.nowSec - timestamp) > (input.toleranceSec ?? 300)) return false;
  const expected = createHmac('sha256', input.secret).update(`${String(timestamp)}.${input.body}`).digest();
  return signatures.some((signature) => {
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** The fake mode: the control API pays; client secrets are placeholders Stripe.js can't confirm. */
export function fakePayments(): Payments {
  let next = 0;
  return {
    mode: 'fake',
    create: ({ paymentId }) => {
      next += 1;
      const id = `pi_mock_${paymentId.slice(-10)}${String(next)}`;
      return Promise.resolve({ intentId: id, clientSecret: `${id}_secret_mock` });
    },
    cancel: () => Promise.resolve(),
    refund: (intentId) => Promise.resolve({ status: 'succeeded', refundId: `re_mock_${intentId.slice(8)}` }),
  };
}
