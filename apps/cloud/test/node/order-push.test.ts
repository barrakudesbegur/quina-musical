// The order push's message (packages/protocol/order-push.ts): its texts, its declarative JSON, and the service worker's
// reader. And the cloud's rules around it: which webhook pushes what, which endpoints and statuses mean what, the
// retry, and the subscribe routes' rate limit.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildOrderPush, orderPushPath, readOrderPush, type OrderPushInput } from '../../../../packages/protocol/order-push.ts';
import { ORDER_PUSHES } from '../../src/ordering/push-config.ts';
import { generateVapidKeys, importVapidKey } from '../../src/ordering/push-crypto.ts';
import { isAllowedPushEndpoint } from '../../src/ordering/push-endpoints.ts';
import { outcomeOf, pushTopic, sendPush, type SendDeps, type VapidSigner } from '../../src/ordering/push-send.ts';
import { KeyedRate } from '../../src/ordering/subscriptions-rate.ts';
import { pushFor, stillWorthPushing } from '../../src/ordering/webhooks.ts';
import type { OrderSummary } from '../../../../packages/comandes/index.ts';
import { fakeBrowser } from '../support/push-browser.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
const base: OrderPushInput = { status: 'ready', eventId: 'evt_1', orderId: 'ord_01JABC', number: 12, handover: 'pickup', atMs: 1_798_400_000_000 };

describe('buildOrderPush', () => {
  it('is a declarative push message: web_push 8030, a title, an absolute navigate URL, one tag per order', () => {
    assert.deepEqual(buildOrderPush(base, ORIGIN, '26'), {
      web_push: 8030,
      notification: {
        title: 'La 12 és llesta!',
        body: 'Passa a la barra',
        navigate: 'https://quina.barrakudesbegur.org/26/?order=ord_01JABC',
        lang: 'ca',
        tag: 'order-ord_01JABC',
        renotify: true,
        timestamp: base.atMs,
        data: { v: 1, status: 'ready', eventId: 'evt_1', orderId: 'ord_01JABC', number: 12, url: '/26/?order=ord_01JABC' },
      },
    });
  });

  it('says each status in UX.md § 13.8’s words, with or without a number, and nothing more of the order', () => {
    const text = (input: Partial<OrderPushInput>) => {
      const { title, body } = buildOrderPush({ ...base, ...input }, ORIGIN, '26').notification;
      return [title, body];
    };
    assert.deepEqual(text({}), ['La 12 és llesta!', 'Passa a la barra']);
    assert.deepEqual(text({ handover: 'onTheSpot' }), ['La 12 és llesta!', 'Passa a la barra']);
    // Ready, a delivery waits for a waiter: no «now», which only order.taken's «on its way» says.
    assert.deepEqual(text({ handover: 'delivery' }), ['La 12 és llesta!', 'Te la portaran']);
    assert.deepEqual(text({ number: null }), ['La teva comanda és llesta!', 'Passa a la barra']);
    assert.deepEqual(text({ status: 'onItsWay', handover: 'delivery' }), ['La 12 és de camí', 'Arriba ara']);
    assert.deepEqual(text({ status: 'preparing' }), ['La 12 encara no és llesta', "T'avisarem quan ho sigui"]);
    assert.deepEqual(text({ status: 'cancelled' }), ["La 12 s'ha cancel·lat", 'Obre-la per veure-ho']);
    assert.deepEqual(text({ status: 'cancelled', number: null }), ["La teva comanda s'ha cancel·lat", 'Obre-la per veure-ho']);
  });

  it('opens the order on the player’s origin, its id escaped', () => {
    assert.equal(orderPushPath('26', 'ord_1'), '/26/?order=ord_1');
    assert.equal(buildOrderPush({ ...base, orderId: 'ord_a&b' }, 'http://localhost:8787', '26').notification.navigate, 'http://localhost:8787/26/?order=ord_a%26b');
  });

  it('fits one push record many times over', () => {
    const longest = buildOrderPush({ ...base, eventId: `evt_${'x'.repeat(64)}`, orderId: `ord_${'y'.repeat(64)}` }, ORIGIN, '26');
    assert.ok(new TextEncoder().encode(JSON.stringify(longest)).length < 1000);
  });
});

describe('readOrderPush', () => {
  it('reads back what the cloud sends, through JSON', () => {
    for (const status of ['ready', 'onItsWay', 'cancelled', 'preparing'] as const) {
      const message = buildOrderPush({ ...base, status, number: status === 'ready' ? null : 3 }, ORIGIN, '26');
      assert.deepEqual(readOrderPush(JSON.parse(JSON.stringify(message))), message);
    }
  });

  it('refuses anything else', () => {
    const good: unknown = JSON.parse(JSON.stringify(buildOrderPush(base, ORIGIN, '26')));
    const broken = (change: (m: { web_push: unknown; notification: Record<string, unknown> & { data: Record<string, unknown> } }) => void) => {
      const copy = structuredClone(good) as { web_push: unknown; notification: Record<string, unknown> & { data: Record<string, unknown> } };
      change(copy);
      return readOrderPush(copy);
    };
    assert.equal(readOrderPush(null), null);
    assert.equal(readOrderPush('La 12 és llesta'), null);
    assert.equal(readOrderPush({ title: 'x' }), null);
    assert.equal(broken((m) => (m.web_push = 8031)), null);
    assert.equal(broken((m) => (m.notification.data.status = 'frying')), null);
    assert.equal(broken((m) => (m.notification.data.number = 1.5)), null);
    assert.equal(broken((m) => (m.notification.data.v = 2)), null);
    assert.equal(broken((m) => delete m.notification.navigate), null);
  });
});

function order(status: OrderSummary['status']): OrderSummary {
  return {
    id: 'ord_01jabc',
    number: 4,
    status,
    channel: 'customer',
    customerId: 'cus_01jabc',
    handover: { kind: 'pickup' },
    paymentState: 'paid',
    refunded: false,
    totalCents: 600,
    balanceCents: 0,
    updatedAt: '2026-12-27T20:00:00.000Z',
    version: 2,
  };
}

describe('pushFor', () => {
  it('pushes ready, on its way, cancelled, and ready undone; nothing else', () => {
    assert.equal(pushFor('order.ready', order('ready'), 'placed'), 'ready');
    assert.equal(pushFor('order.ready', order('ready'), null), 'ready');
    assert.equal(pushFor('order.taken', order('ready'), 'ready'), 'onItsWay');
    assert.equal(pushFor('order.cancelled', order('cancelled'), 'placed'), 'cancelled');
    assert.equal(pushFor('order.updated', order('placed'), 'ready'), 'preparing');
    assert.equal(pushFor('order.placed', order('placed'), 'ready'), 'preparing');
    assert.equal(pushFor('order.placed', order('placed'), null), null);
    assert.equal(pushFor('order.placed', order('placed'), 'awaitingPayment'), null);
    assert.equal(pushFor('order.updated', order('ready'), 'ready'), null);
    assert.equal(pushFor('order.handed_over', order('handedOver'), 'ready'), null);
    assert.equal(pushFor('order.payment_updated', order('placed'), 'placed'), null);
    assert.equal(pushFor('order.expired', order('expired'), 'awaitingPayment'), null);
    // A type whose order says otherwise (an inconsistent body) pushes nothing.
    assert.equal(pushFor('order.ready', order('handedOver'), 'ready'), null);
    assert.equal(pushFor('order.taken', order('handedOver'), 'ready'), null);
  });

  it('pushes a change only within its TTL', () => {
    const at = 1_000_000;
    assert.equal(stillWorthPushing('ready', at, at + 3600 * 1000), true);
    assert.equal(stillWorthPushing('ready', at, at + 3600 * 1000 + 1), false);
    assert.equal(stillWorthPushing('onItsWay', at, at + 16 * 60 * 1000), false);
  });
});

describe('isAllowedPushEndpoint', () => {
  it('takes the browsers’ push services and nothing else', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:APA91b',
      'https://fcm.googleapis.com/wp/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGuQyavXutnMH',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB',
    ]) {
      assert.equal(isAllowedPushEndpoint(ok), true, ok);
    }
    for (const bad of [
      'not a url',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://android.googleapis.com/gcm/send/x',
      'https://storage.googleapis.com/x',
      'https://push.apple.com/x',
      'https://evilpush.apple.com/x',
      'https://a@web.push.apple.com/x',
      'https://web.push.apple.com:444/x',
      'https://10.0.0.1/x',
      'https://[::1]/x',
      `https://fcm.googleapis.com/${'a'.repeat(1024)}`,
    ]) {
      assert.equal(isAllowedPushEndpoint(bad), false, bad);
    }
  });
});

describe('sendPush', () => {
  const vapid = async (): Promise<VapidSigner> => {
    const keys = await generateVapidKeys();
    const key = await importVapidKey(keys);
    assert.ok(key);
    return { key, publicKey: keys.publicKey, subject: ORIGIN };
  };
  const options = { ttlSec: 60, urgency: 'high' as const, topic: 'x' };
  const deps = (statuses: (number | Error)[], waits: number[]): SendDeps => ({
    fetcher: async () => {
      const next = statuses.shift() ?? 201;
      if (next instanceof Error) throw next;
      return new Response(null, { status: next, headers: next === 503 ? { 'retry-after': '3' } : {} });
    },
    sleep: async (ms) => void waits.push(ms),
    nowSec: () => 1_798_400_000,
  });

  it('maps the push service’s statuses', () => {
    assert.deepEqual([201, 202, 404, 410, 429, 500, 503, 400, 401, 403, 413, 301].map(outcomeOf), ['sent', 'sent', 'gone', 'gone', 'retry', 'retry', 'retry', 'refused', 'refused', 'refused', 'refused', 'refused']);
  });

  it('retries once, after Retry-After within its cap, and then gives up', async () => {
    const signer = await vapid();
    const target = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/1')).subscription;
    const target2 = { endpoint: target.endpoint, ...target.keys };
    const waits: number[] = [];
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([503, 201], waits)), { outcome: 'sent', status: 201 });
    assert.deepEqual(waits, [3000]);
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([new Error('reset'), 500], waits)), { outcome: 'failed', status: 500 });
    assert.deepEqual(waits, [3000, ORDER_PUSHES.retryDelayMs]);
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([410], waits)), { outcome: 'gone', status: 410 });
    assert.deepEqual(await sendPush(target2, '{}', options, signer, deps([403], waits)), { outcome: 'refused', status: 403 });
    assert.deepEqual(waits.length, 2);
  });

  it('never sends to a stored subscription it may not send to', async () => {
    const signer = await vapid();
    const { keys } = (await fakeBrowser('https://fcm.googleapis.com/fcm/send/1')).subscription;
    const waits: number[] = [];
    const sent: number[] = [];
    const counting: SendDeps = { ...deps([], waits), fetcher: async () => (sent.push(1), new Response(null, { status: 201 })) };
    assert.deepEqual(await sendPush({ endpoint: 'https://example.com/push', ...keys }, '{}', options, signer, counting), { outcome: 'invalid', status: null });
    assert.deepEqual(await sendPush({ endpoint: 'https://fcm.googleapis.com/x', p256dh: 'AAAA', auth: keys.auth }, '{}', options, signer, counting), { outcome: 'invalid', status: null });
    assert.equal(sent.length, 0);
  });

  it('makes a 32-character base64url Topic from any id, the same each time', async () => {
    const topic = await pushTopic('ord_01JABC');
    assert.match(topic, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(await pushTopic('ord_01JABC'), topic);
    assert.notEqual(await pushTopic('ord_01JABD'), topic);
  });
});

describe('KeyedRate', () => {
  it('counts each key over a sliding window, and forgets the oldest keys past its size', () => {
    const rate = new KeyedRate(3, 60_000, 2);
    const t = 1_000_000;
    assert.deepEqual([1, 2, 3, 4].map(() => rate.take('a', t)), [true, true, true, false]);
    assert.equal(rate.take('b', t), true);
    assert.equal(rate.take('a', t + 61_000), true);
    // A third key pushes out the least recently used one (b), whose count starts again.
    assert.equal(rate.take('c', t), true);
    assert.deepEqual([1, 2, 3].map(() => rate.take('b', t)), [true, true, true]);
  });
});
