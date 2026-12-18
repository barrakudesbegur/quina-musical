// The mock's webhooks to quina's cloud, as comandes sends them: Standard Webhooks headers (the same `webhook-id` on
// every retry, a fresh `webhook-timestamp` and signature on each attempt), the body `{ type, timestamp, eventId, seq,
// data }` (an order's `data`: its summary and `change { type, lineIds }`, comandes 6aebd48), at least once, retried with backoff, one at a time in seq order. The signer is injected (main.ts passes
// packages/comandes/webhooks.ts's signWebhook), so tests can watch what's signed.
import type { Order, OrderSummary } from '../../packages/comandes/index.ts';
import type { LogEntry } from './event.ts';
import { newId } from './ids.ts';

export type Sign = (input: {
  readonly id: string;
  readonly timestampSec: number;
  readonly body: string;
  readonly secret: string;
}) => Promise<string>;

export interface Delivery {
  readonly id: string;
  readonly type: string;
  readonly seq: number;
  /** The order it's about (the `order.*` types). */
  readonly orderId?: string;
  attempts: number;
  status: 'pending' | 'delivered' | 'failed';
  /** The receiver's last HTTP status, or 0 when it couldn't be reached. */
  lastStatus: number;
  /** The start of the receiver's last answer (what quina's cloud decided), or '' when it couldn't be reached. */
  lastAnswer: string;
}

/** How much of the receiver's answer a delivery keeps. */
const ANSWER_KEPT = 500;

export interface WebhookSender {
  /** Queues the webhook `entry` becomes, if any. */
  publish(entry: LogEntry, eventId: string): void;
  deliveries(): readonly Delivery[];
  /** Resolves once the queue is empty. */
  idle(): Promise<void>;
  close(): void;
}

/** What a webhook says about an order: never the customer token, never personal data. */
export function orderSummary(order: Order): OrderSummary {
  return {
    id: order.id,
    ...(order.number === undefined ? {} : { number: order.number }),
    status: order.status,
    channel: order.channel,
    ...(order.customerId === undefined ? {} : { customerId: order.customerId }),
    ...(order.apiClientId === undefined ? {} : { apiClientId: order.apiClientId }),
    handover: order.handover,
    paymentState: order.paymentState,
    refunded: order.refunded,
    totalCents: order.money.dueCents,
    balanceCents: order.money.balanceCents,
    ...(order.hold === undefined ? {} : { held: true }),
    ...(order.taken === undefined ? {} : { takenAt: order.taken.at }),
    ...(order.cancellation?.reason === undefined ? {} : { reason: order.cancellation.reason }),
    updatedAt: order.updatedAt,
    version: order.version,
  };
}

/**
 * The webhook body for a log entry, or null (the ready board, the venue map, a category, a payment try and
 * `order.created` have none).
 */
export function webhookBody(entry: LogEntry, eventId: string): Record<string, unknown> | null {
  const envelope = { timestamp: entry.at, eventId, seq: entry.seq };
  switch (entry.kind) {
    case 'order':
      return entry.type === 'order.created'
        ? null
        : { type: entry.type, ...envelope, data: { order: orderSummary(entry.order), change: { type: entry.change.type, lineIds: [...entry.change.lineIds] } } };
    case 'menu':
      return { type: 'menu.entry_updated', ...envelope, data: { entry: entry.entry } };
    case 'event':
      return { type: 'event.updated', ...envelope, data: { event: { id: eventId, ...entry.event } } };
    case 'readyBoard':
    case 'venueMap':
    case 'category':
    case 'payment':
      return null;
    default:
      return entry satisfies never;
  }
}

export function createWebhookSender(options: {
  readonly url: string;
  readonly secret: string;
  readonly sign: Sign;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  /** The waits before each retry; after the last, the delivery is given up. */
  readonly retryDelaysMs: readonly number[];
}): WebhookSender {
  const queue: { readonly delivery: Delivery; readonly body: string }[] = [];
  const all: Delivery[] = [];
  let running: Promise<void> | null = null;
  let closed = false;
  /** Read through a call: close() sets it while a delivery awaits, which TypeScript's narrowing can't see. */
  const isClosed = (): boolean => closed;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms);
    });

  async function attempt(delivery: Delivery, body: string): Promise<{ readonly status: number; readonly answer: string }> {
    const timestampSec = Math.floor(options.now() / 1000);
    const signature = await options.sign({ id: delivery.id, timestampSec, body, secret: options.secret });
    try {
      const response = await options.fetch(options.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': delivery.id,
          'webhook-timestamp': String(timestampSec),
          'webhook-signature': signature,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      const answer = await response.text().catch(() => '');
      return { status: response.status, answer: answer.slice(0, ANSWER_KEPT) };
    } catch {
      return { status: 0, answer: '' };
    }
  }

  async function drain(): Promise<void> {
    for (let next = queue.shift(); next !== undefined && !closed; next = queue.shift()) {
      const { delivery, body } = next;
      for (let tries = 0; !isClosed(); tries += 1) {
        delivery.attempts += 1;
        const answered = await attempt(delivery, body);
        delivery.lastStatus = answered.status;
        delivery.lastAnswer = answered.answer;
        if (delivery.lastStatus >= 200 && delivery.lastStatus < 300) {
          delivery.status = 'delivered';
          break;
        }
        const delay = options.retryDelaysMs[tries];
        if (delay === undefined) {
          delivery.status = 'failed';
          break;
        }
        await wait(delay);
      }
    }
    running = null;
  }

  return {
    publish(entry, eventId) {
      const body = webhookBody(entry, eventId);
      if (body === null || closed) return;
      const delivery: Delivery = {
        id: newId('msg', options.now()),
        type: String(body['type']),
        seq: entry.seq,
        ...(entry.kind === 'order' ? { orderId: entry.order.id } : {}),
        attempts: 0,
        status: 'pending',
        lastStatus: 0,
        lastAnswer: '',
      };
      all.push(delivery);
      queue.push({ delivery, body: JSON.stringify(body) });
      running ??= drain();
    },
    deliveries: () => all,
    idle: () => running ?? Promise.resolve(),
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
