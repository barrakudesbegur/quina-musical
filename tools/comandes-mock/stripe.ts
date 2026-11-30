// The mock's Stripe test mode (`--stripe`): real PaymentIntents in the shape comandes promises for the deferred-
// intent flow (the amount in EUR, automatic payment methods, automatic capture, no setup_future_usage), cancelled on
// expiry or cancel, refunded on a customer's cancel; and Stripe's events from `stripe listen`, verified with their
// `Stripe-Signature` (https://docs.stripe.com/webhooks#verify-manually). Test-mode keys only: it refuses any other.
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as z from 'zod/mini';
import type { Payments } from './event.ts';

/** Pinned, so the account's default version can't change the shapes under the mock. */
export const STRIPE_API_VERSION = '2026-10-28.endive';

export interface StripeKeys {
  readonly secretKey: string;
  readonly publishableKey: string;
  readonly webhookSecret: string;
}

/** The test-mode keys from the environment, or why not (never echoing a key). */
export function stripeKeysFrom(env: Readonly<Record<string, string | undefined>>): StripeKeys | string {
  const secretKey = env['STRIPE_SECRET_KEY'] ?? '';
  const publishableKey = env['STRIPE_PUBLISHABLE_KEY'] ?? '';
  const webhookSecret = env['STRIPE_WEBHOOK_SECRET'] ?? '';
  if (!/^(?:sk|rk)_test_\w+$/u.test(secretKey)) return 'STRIPE_SECRET_KEY must be a test-mode key (sk_test_… or rk_test_…).';
  if (!/^pk_test_\w+$/u.test(publishableKey)) return 'STRIPE_PUBLISHABLE_KEY must be a test-mode key (pk_test_…).';
  if (!/^whsec_\w+$/u.test(webhookSecret)) return 'STRIPE_WEBHOOK_SECRET must be the whsec_… that `stripe listen --print-secret` prints.';
  return { secretKey, publishableKey, webhookSecret };
}

const IntentSchema = z.object({ id: z.string(), client_secret: z.string() });
const RefundSchema = z.object({ id: z.string(), status: z.string() });

export function stripePayments(options: {
  readonly secretKey: string;
  readonly fetch: typeof fetch;
  /** Stripe's API; tests point it at a fake. */
  readonly apiBase?: string;
}): Payments {
  const apiBase = options.apiBase ?? 'https://api.stripe.com';

  async function post(path: string, form: Record<string, string>, idempotencyKey?: string): Promise<unknown> {
    try {
      const response = await options.fetch(`${apiBase}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Stripe-Version': STRIPE_API_VERSION,
          ...(idempotencyKey === undefined ? {} : { 'Idempotency-Key': idempotencyKey }),
        },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(15_000),
      });
      const value: unknown = await response.json();
      if (!response.ok) {
        console.error(`Stripe ${path}: HTTP ${String(response.status)}`);
        return null;
      }
      return value;
    } catch {
      console.error(`Stripe ${path}: unreachable`);
      return null;
    }
  }

  return {
    mode: 'stripe',
    async create({ orderId, paymentId, amountCents }) {
      const intent = IntentSchema.safeParse(
        await post(
          '/v1/payment_intents',
          {
            amount: String(amountCents),
            currency: 'eur',
            'automatic_payment_methods[enabled]': 'true',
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
      await post(`/v1/payment_intents/${encodeURIComponent(intentId)}/cancel`, {});
    },
    async refund(intentId, amountCents) {
      const refund = RefundSchema.safeParse(
        await post('/v1/refunds', { payment_intent: intentId, amount: String(amountCents) }, `comandes-mock-refund-${intentId}`),
      );
      if (!refund.success) return null;
      return { refundId: refund.data.id, status: refund.data.status === 'succeeded' ? 'succeeded' : 'pending' };
    },
  };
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

/** A Stripe event about a PaymentIntent: its type, the intent's id, and why it failed. */
export const StripeEventSchema = z.object({
  type: z.string(),
  data: z.object({
    object: z.object({
      id: z.string(),
      object: z.string(),
      last_payment_error: z.optional(z.nullable(z.object({ message: z.optional(z.string()) }))),
    }),
  }),
});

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
