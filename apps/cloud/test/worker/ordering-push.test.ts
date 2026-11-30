// comandes's webhooks and the players' order pushes (D401) in workerd, with a local D1 (quina-ordering's migrations)
// and the push services mocked at fetch: every push the Worker sends is captured, decrypted as the browser would, and
// answered with the status a test sets (201 by default). Bodies follow comandes's contract draft (044296d).
import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signWebhook } from '../../../../packages/comandes/webhooks.ts';
import { readOrderPush, type OrderPushMessage } from '../../../../packages/protocol/order-push.ts';
import { orderingPush, type OrderingPushEnv } from '../../src/ordering/hooks-route.ts';
import { ORDER_PUSHES } from '../../src/ordering/push-config.ts';
import { base64UrlDecode } from '../../src/ordering/push-crypto.ts';
import { PushStore } from '../../src/ordering/push-store.ts';
import { subscriptionId } from '../../src/ordering/subscriptions.ts';
import { fakeBrowser, type FakeBrowser } from '../support/push-browser.ts';

const ordering: OrderingPushEnv = env;
const BASE = 'http://localhost';

function secret(): string {
  const value = ordering.COMANDES_WEBHOOK_SECRET;
  if (value === undefined) throw new Error('vitest.config.ts sets COMANDES_WEBHOOK_SECRET');
  return value;
}

/** A ULID-shaped id body, as comandes makes them (lowercase Crockford base32, the first character 0–7). */
function ulid(): string {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  return `0${[...crypto.getRandomValues(new Uint8Array(25))].map((byte) => alphabet[byte % 32] ?? '0').join('')}`;
}
const EVENT = `evt_${ulid()}`;
const newOrderId = () => `ord_${ulid()}`;
const newCustomerId = () => `cus_${ulid()}`;
let ipCount = 0;
/** A caller of its own, so the per-IP limit of one test never touches another's. */
const newIp = () => `203.0.113.${String(++ipCount)}`;
let endpointCount = 0;
const newEndpoint = (host = 'fcm.googleapis.com') => `https://${host}/fcm/send/test-${String(++endpointCount)}-${crypto.randomUUID()}`;

/** A request through the ordering routes, and its after-answer work (the pushes) awaited. */
async function call(request: Request, e: OrderingPushEnv = ordering): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await orderingPush(request, e, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

/** An OrderSummary as comandes sends it: fields without a value left out. */
function summary(id: string, customerId: string | null, status: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    number: 12,
    status,
    channel: customerId === null ? 'member' : 'customer',
    ...(customerId === null ? {} : { customerId }),
    handover: { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: '🌵' } },
    paymentState: 'paid',
    refunded: false,
    totalCents: 600,
    balanceCents: 0,
    updatedAt: new Date().toISOString(),
    version: 3,
    ...extra,
  };
}

interface HookOptions {
  id?: string;
  timestampSec?: number;
  /** The body's `timestamp`: when it happened. */
  at?: string;
  key?: string;
}

async function hook(type: string, data: Record<string, unknown>, seq: number, options: HookOptions = {}): Promise<Request> {
  const body = JSON.stringify({ type, timestamp: options.at ?? new Date().toISOString(), eventId: EVENT, seq, data });
  const id = options.id ?? `msg_${ulid()}`;
  const timestampSec = options.timestampSec ?? Math.floor(Date.now() / 1000);
  const signature = await signWebhook({ id, timestampSec, body, secret: options.key ?? secret() });
  return new Request(`${BASE}/hooks/comandes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(timestampSec), 'webhook-signature': signature },
    body,
  });
}

const orderHook = (type: string, order: Record<string, unknown>, seq: number, options: HookOptions = {}) => hook(type, { order }, seq, options);

function subscriptionsRequest(body: unknown, ip: string, method = 'POST'): Request {
  return new Request(`${BASE}/push/subscriptions`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
}

async function follow(browser: FakeBrowser, customerId: string, ip = newIp(), e: OrderingPushEnv = ordering): Promise<Response> {
  return call(subscriptionsRequest({ eventId: EVENT, customerId, subscription: browser.subscription }, ip), e);
}

/** Every request the Worker sent a push service, in order. */
interface Sent {
  url: string;
  headers: Headers;
  body: Uint8Array<ArrayBuffer>;
}
const sent: Sent[] = [];
/** The statuses a push endpoint answers, in turn (then 201). */
const answers = new Map<string, number[]>();

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    sent.push({ url: request.url, headers: request.headers, body: new Uint8Array(await request.arrayBuffer()) });
    const status = answers.get(request.url)?.shift() ?? 201;
    return new Response(null, { status, headers: status >= 500 || status === 429 ? { 'retry-after': '0' } : {} });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  sent.length = 0;
  answers.clear();
});

/** The pushes a browser got, decrypted and read as its service worker would. */
async function pushesTo(browser: FakeBrowser): Promise<OrderPushMessage[]> {
  const mine = sent.filter((s) => s.url === browser.subscription.endpoint);
  return Promise.all(
    mine.map(async (s) => {
      const message = readOrderPush(JSON.parse(new TextDecoder().decode(await browser.read(s.body))));
      if (message === null) throw new Error('not an order push');
      return message;
    }),
  );
}

async function linkCount(customerId: string): Promise<number> {
  const { results } = await env.ORDERING_DB.prepare('SELECT COUNT(*) AS n FROM push_links WHERE customer_id = ?1').bind(customerId).run<{ n: number }>();
  return results[0]?.n ?? -1;
}

async function usedAt(customerId: string): Promise<number> {
  const { results } = await env.ORDERING_DB.prepare('SELECT used_at FROM push_links WHERE customer_id = ?1').bind(customerId).run<{ used_at: number }>();
  return results[0]?.used_at ?? -1;
}

describe('POST /hooks/comandes', () => {
  it('verifies an order.ready, answers at once, and pushes «ready» to the phone following its customer', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    expect((await follow(phone, customerId)).status).toBe(201);
    await call(await orderHook('order.placed', summary(orderId, customerId, 'placed'), 1));
    expect(sent).toHaveLength(0);

    const response = await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 2));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, push: 'ready' });
    const [push] = await pushesTo(phone);
    expect(push?.web_push).toBe(8030);
    expect(push?.notification).toMatchObject({
      title: 'La 12 és llesta!',
      body: 'Te la portaran',
      navigate: `${BASE}/26/?order=${orderId}`,
      lang: 'ca',
      tag: `order-${orderId}`,
      renotify: true,
    });
    // The number and the status, and the ids that route the tap: nothing else of the order.
    expect(push?.notification.data).toEqual({ v: 1, status: 'ready', eventId: EVENT, orderId, number: 12, url: `/26/?order=${orderId}` });
  });

  it('sends RFC 8030 headers and a VAPID token for the push service’s origin that the cloud’s public key verifies', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    await follow(await fakeBrowser(newEndpoint()), customerId);
    await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 1));
    expect(sent).toHaveLength(1);
    const request = sent[0];
    if (!request) throw new Error('no push');
    expect(request.headers.get('content-encoding')).toBe('aes128gcm');
    expect(request.headers.get('content-type')).toBe('application/octet-stream');
    expect(request.headers.get('ttl')).toBe(String(ORDER_PUSHES.ttlSec.ready));
    expect(request.headers.get('urgency')).toBe('high');
    expect(request.headers.get('topic')).toMatch(/^[A-Za-z0-9_-]{32}$/);
    const auth = /^vapid t=([^,]+), k=(.+)$/.exec(request.headers.get('authorization') ?? '');
    expect(auth?.[2]).toBe(ordering.VAPID_PUBLIC_KEY);
    const [header = '', claims = '', signature = ''] = (auth?.[1] ?? '').split('.');
    const decode = (part: string): unknown => JSON.parse(new TextDecoder().decode(base64UrlDecode(part) ?? new Uint8Array()));
    expect(decode(header)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(decode(claims)).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://quina.barrakudesbegur.org' });
    const key = await crypto.subtle.importKey('raw', base64UrlDecode(ordering.VAPID_PUBLIC_KEY) ?? new Uint8Array(), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const verified = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, base64UrlDecode(signature) ?? new Uint8Array(), new TextEncoder().encode(`${header}.${claims}`));
    expect(verified).toBe(true);
  });

  it('refuses a bad signature, an old timestamp and a missing secret, and records nothing for them', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    await follow(await fakeBrowser(newEndpoint()), customerId);
    const ready = summary(orderId, customerId, 'ready');
    const forged = await call(await orderHook('order.ready', ready, 1, { key: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw' }));
    expect(forged.status).toBe(401);
    expect(await forged.json()).toMatchObject({ ok: false, code: 'badSignature' });
    const old = await call(await orderHook('order.ready', ready, 1, { timestampSec: Math.floor(Date.now() / 1000) - 301 }));
    expect(old.status).toBe(401);
    expect(await old.json()).toMatchObject({ code: 'tooOld' });
    const unsigned = await call(new Request(`${BASE}/hooks/comandes`, { method: 'POST', body: '{}' }));
    expect(await unsigned.json()).toMatchObject({ code: 'missingHeaders' });
    const unconfigured = await call(await orderHook('order.ready', ready, 1), { ...ordering, COMANDES_WEBHOOK_SECRET: undefined });
    expect(unconfigured.status).toBe(503);
    expect(sent).toHaveLength(0);
    // None of them counted: the real webhook at seq 1 still pushes.
    expect(await (await call(await orderHook('order.ready', ready, 1))).json()).toEqual({ ok: true, push: 'ready' });
    expect(sent).toHaveLength(1);
  });

  it('drops a duplicate by its webhook-id, and an update older than the order’s last', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const id = `msg_${ulid()}`;
    expect(await (await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 5, { id }))).json()).toEqual({ ok: true, push: 'ready' });
    // comandes retries it (a lost answer): same id and body, a new attempt's timestamp and signature.
    const retry = await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 5, { id, timestampSec: Math.floor(Date.now() / 1000) + 30 }));
    expect(await retry.json()).toEqual({ ok: true, skipped: 'duplicate' });
    // An older change arriving late (placed, seq 4) is stale: no «preparing», no state going back.
    expect(await (await call(await orderHook('order.placed', summary(orderId, customerId, 'placed'), 4))).json()).toEqual({ ok: true, skipped: 'stale' });
    expect(sent).toHaveLength(1);
    // Two webhooks of one change share its seq under different ids: both count.
    const taken = summary(orderId, customerId, 'ready', { takenAt: new Date().toISOString() });
    expect(await (await call(await orderHook('order.taken', taken, 6))).json()).toEqual({ ok: true, push: 'onItsWay' });
    expect(await (await call(await orderHook('order.payment_updated', taken, 6))).json()).toEqual({ ok: true, push: null });
    // Another order's newer seq says nothing about this one's.
    const other = newOrderId();
    expect(await (await call(await orderHook('order.ready', summary(other, customerId, 'ready'), 3))).json()).toEqual({ ok: true, push: 'ready' });
    expect((await pushesTo(phone)).map((p) => p.notification.data.status)).toEqual(['ready', 'onItsWay', 'ready']);
  });

  it('answers 2xx to types with nothing to do, and 4xx to bodies it can’t read (comandes retries those)', async () => {
    for (const [type, data] of [
      ['menu.entry_updated', { entry: { id: 'ent_1' } }],
      ['event.updated', { event: { id: EVENT } }],
      ['webhook.test', { message: 'Hola' }],
      ['order.refunded_someday', { order: {} }],
    ] as const) {
      const response = await call(await hook(type, data, 1));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, ignored: type });
    }
    const badOrder = await call(await orderHook('order.ready', { id: newOrderId(), status: 'frying' }, 1));
    expect(badOrder.status).toBe(422);
    expect(await badOrder.json()).toMatchObject({ code: 'invalidOrder' });
    const nowSec = Math.floor(Date.now() / 1000);
    const signature = await signWebhook({ id: 'msg_x', timestampSec: nowSec, body: 'hello', secret: secret() });
    const notJson = new Request(`${BASE}/hooks/comandes`, { method: 'POST', headers: { 'webhook-id': 'msg_x', 'webhook-timestamp': String(nowSec), 'webhook-signature': signature }, body: 'hello' });
    expect((await call(notJson)).status).toBe(400);
    expect((await call(new Request(`${BASE}/hooks/comandes`, { method: 'GET' }))).status).toBe(405);
    expect(sent).toHaveLength(0);
  });

  it('reads a status or a handover comandes adds later as unknown: no push for the status, a pickup’s words for the handover', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const later = await call(await orderHook('order.updated', summary(orderId, customerId, 'atTheDoor'), 1));
    expect(await later.json()).toEqual({ ok: true, push: null });
    const ready = await call(await orderHook('order.ready', summary(newOrderId(), customerId, 'ready', { number: 9, handover: { kind: 'locker', lockerId: 'L4' } }), 2));
    expect(await ready.json()).toEqual({ ok: true, push: 'ready' });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body])).toEqual([['La 9 és llesta!', 'Passa a la barra']]);
  });

  it('pushes «on its way», «preparing» (ready undone, as order.updated) and a cancellation, never its reason; nothing for a first placed, a handover or an expiry', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const at = (status: string, extra: Record<string, unknown> = {}) => summary(orderId, customerId, status, { number: 7, ...extra });
    await call(await orderHook('order.placed', at('placed'), 1));
    await call(await orderHook('order.ready', at('ready'), 2));
    await call(await orderHook('order.taken', at('ready', { takenAt: new Date().toISOString() }), 3));
    await call(await orderHook('order.updated', at('placed'), 4));
    await call(await orderHook('order.cancelled', at('cancelled', { reason: 'No t’hem trobat a la taula 4, Maria' }), 5));
    const pushes = await pushesTo(phone);
    expect(pushes.map((p) => [p.notification.title, p.notification.body])).toEqual([
      ['La 7 és llesta!', 'Te la portaran'],
      ['La 7 és de camí', 'Arriba ara'],
      ['La 7 encara no és llesta', "T'avisarem quan ho sigui"],
      ["La 7 s'ha cancel·lat", 'Obre-la per veure-ho'],
    ]);
    expect(sent.map((s) => s.headers.get('urgency'))).toEqual(['high', 'high', 'normal', 'normal']);
    // One Topic per order, so a newer status replaces one the push service still holds.
    expect(new Set(sent.map((s) => s.headers.get('topic'))).size).toBe(1);

    const [handed, expired] = [newOrderId(), newOrderId()];
    expect(await (await call(await orderHook('order.handed_over', summary(handed, customerId, 'handedOver'), 1))).json()).toEqual({ ok: true, push: null });
    expect(await (await call(await orderHook('order.expired', summary(expired, customerId, 'expired'), 1))).json()).toEqual({ ok: true, push: null });
    expect(sent).toHaveLength(4);
    // The customer's link stays for their next orders.
    expect(await linkCount(customerId)).toBe(1);
  });

  it('pushes each order of a customer to that customer’s phones only, saying how to get it, and nothing for a member’s order', async () => {
    const [ana, biel] = [newCustomerId(), newCustomerId()];
    const [anaPhone, anaTablet, bielPhone] = await Promise.all([fakeBrowser(newEndpoint()), fakeBrowser(newEndpoint('web.push.apple.com')), fakeBrowser(newEndpoint())]);
    await follow(anaPhone, ana);
    await follow(anaTablet, ana);
    await follow(bielPhone, biel);
    const [first, second] = [newOrderId(), newOrderId()];
    await call(await orderHook('order.ready', summary(first, ana, 'ready', { number: 3, handover: { kind: 'pickup' } }), 1));
    await call(await orderHook('order.ready', summary(second, ana, 'ready', { number: 4 }), 2));
    expect((await pushesTo(anaPhone)).map((p) => [p.notification.data.number, p.notification.body])).toEqual([
      [3, 'Passa a la barra'],
      [4, 'Te la portaran'],
    ]);
    expect((await pushesTo(anaTablet)).map((p) => p.notification.data.number)).toEqual([3, 4]);
    expect(await pushesTo(bielPhone)).toEqual([]);
    const membersOrder = await call(await orderHook('order.ready', summary(newOrderId(), null, 'ready'), 3));
    expect(await membersOrder.json()).toEqual({ ok: true, push: null });
    expect(sent).toHaveLength(4);
  });

  it('deletes a subscription the push service says is gone (410, 404) from every customer it follows', async () => {
    const [ana, biel, carla] = [newCustomerId(), newCustomerId(), newCustomerId()];
    const gone = await fakeBrowser(newEndpoint('updates.push.services.mozilla.com'));
    const alive = await fakeBrowser(newEndpoint('web.push.apple.com'));
    const ip = newIp();
    for (const customerId of [ana, biel]) await follow(gone, customerId, ip);
    await follow(alive, ana, ip);
    answers.set(gone.subscription.endpoint, [410]);
    await call(await orderHook('order.ready', summary(newOrderId(), ana, 'ready'), 1));
    expect(sent.map((s) => s.url).sort()).toEqual([gone.subscription.endpoint, alive.subscription.endpoint].sort());
    expect(await linkCount(ana)).toBe(1);
    expect(await linkCount(biel)).toBe(0);

    const missing = await fakeBrowser(newEndpoint());
    await follow(missing, carla, ip);
    answers.set(missing.subscription.endpoint, [404]);
    await call(await orderHook('order.ready', summary(newOrderId(), carla, 'ready'), 1));
    expect(await linkCount(carla)).toBe(0);
  });

  it('tries a push once more after a 5xx or 429, and keeps the link when the service is down', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    answers.set(phone.subscription.endpoint, [503]);
    await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 1));
    expect(sent).toHaveLength(2);
    // Each try is encrypted afresh: two different bodies that both read back.
    expect(sent[0]?.body).not.toEqual(sent[1]?.body);
    expect(await pushesTo(phone)).toHaveLength(2);
    answers.set(phone.subscription.endpoint, [429, 500]);
    await call(await orderHook('order.taken', summary(orderId, customerId, 'ready'), 2));
    expect(sent).toHaveLength(4);
    expect(await linkCount(customerId)).toBe(1);
  });

  it('pushes nothing stale: a change older than its TTL (comandes retried through an outage) only updates the record', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    await follow(await fakeBrowser(newEndpoint()), customerId);
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const response = await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 1, { at: twoHoursAgo }));
    expect(await response.json()).toEqual({ ok: true, push: null });
    expect(sent).toHaveLength(0);
  });

  it('keeps a link 24 h after its last use: a push the service took renews it (at most hourly); an idle one is never used and is pruned', async () => {
    const store = new PushStore(env.ORDERING_DB);
    const link = async (customerId: string, usedAtMs: number) => {
      const phone = await fakeBrowser(newEndpoint());
      const { endpoint, keys } = phone.subscription;
      expect(await store.addLink({ eventId: EVENT, customerId, subId: await subscriptionId(endpoint), endpoint, p256dh: keys.p256dh, auth: keys.auth, usedAtMs })).toBe('added');
      return phone;
    };
    const [idle, active, fresh] = [newCustomerId(), newCustomerId(), newCustomerId()];
    await link(idle, Date.now() - ORDER_PUSHES.linkIdleMs - 1000);
    const twoHoursAgo = Date.now() - 2 * 3600 * 1000;
    await link(active, twoHoursAgo);
    const freshAt = Date.now() - 60_000;
    await link(fresh, freshAt);

    await call(await orderHook('order.ready', summary(newOrderId(), idle, 'ready'), 1));
    expect(sent).toHaveLength(0);
    await call(await orderHook('order.ready', summary(newOrderId(), active, 'ready'), 1));
    expect(await usedAt(active)).toBeGreaterThan(twoHoursAgo);
    await call(await orderHook('order.ready', summary(newOrderId(), fresh, 'ready'), 1));
    expect(await usedAt(fresh)).toBe(freshAt);
    expect(sent).toHaveLength(2);

    expect(await store.prune(Date.now())).toMatchObject({ links: 1 });
    expect(await linkCount(idle)).toBe(0);
    expect(await linkCount(active)).toBe(1);
  });
});

describe('POST and DELETE /push/subscriptions', () => {
  it('links a phone to a customer, renews it, and unlinks it', async () => {
    const customerId = newCustomerId();
    const phone = await fakeBrowser(newEndpoint());
    const ip = newIp();
    const first = await follow(phone, customerId, ip);
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ ok: true, linked: 'added' });
    expect(await (await follow(phone, customerId, ip)).json()).toEqual({ ok: true, linked: 'renewed' });
    const unlink = () => call(subscriptionsRequest({ eventId: EVENT, customerId, endpoint: phone.subscription.endpoint }, ip, 'DELETE'));
    expect(await (await unlink()).json()).toEqual({ ok: true, removed: true });
    expect(await (await unlink()).json()).toEqual({ ok: true, removed: false });
    expect(await linkCount(customerId)).toBe(0);
  });

  it('takes only https endpoints of the known push services, and well-formed keys and ids', async () => {
    const customerId = newCustomerId();
    const ip = newIp();
    const phone = await fakeBrowser(newEndpoint());
    const refused = async (subscription: unknown, ids: Record<string, string> = {}) => {
      const response = await call(subscriptionsRequest({ eventId: EVENT, customerId, subscription, ...ids }, ip));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: 'validation' });
    };
    const withEndpoint = (endpoint: string) => ({ ...phone.subscription, endpoint });
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://storage.googleapis.com/bucket/x',
      'https://push.apple.com.evil.example/x',
      'https://xpush.apple.com/x',
      'https://user:pass@fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/push',
      `https://fcm.googleapis.com/${'x'.repeat(1100)}`,
    ]) {
      await refused(withEndpoint(endpoint));
    }
    await refused({ ...phone.subscription, keys: { p256dh: phone.subscription.keys.p256dh.slice(4), auth: phone.subscription.keys.auth } });
    await refused({ ...phone.subscription, keys: { p256dh: phone.subscription.keys.p256dh, auth: 'AAAA' } });
    await refused(phone.subscription, { customerId: 'cus_bad id' });
    await refused(phone.subscription, { customerId: `ord_${ulid()}` });
    await refused(phone.subscription, { eventId: 'event-1' });
    for (const endpoint of [newEndpoint('fcm.googleapis.com'), newEndpoint('web.push.apple.com'), newEndpoint('updates.push.services.mozilla.com'), newEndpoint('wns2-par02p.notify.windows.com')]) {
      expect((await call(subscriptionsRequest({ eventId: EVENT, customerId: newCustomerId(), subscription: withEndpoint(endpoint) }, ip))).status).toBe(201);
    }
  });

  it('caps the phones per customer and the customers per phone', async () => {
    const ip = newIp();
    const customerId = newCustomerId();
    const phones: FakeBrowser[] = [];
    for (let i = 0; i < ORDER_PUSHES.maxSubscriptionsPerCustomer; i++) {
      const phone = await fakeBrowser(newEndpoint());
      phones.push(phone);
      expect((await follow(phone, customerId, ip)).status).toBe(201);
    }
    const extra = await follow(await fakeBrowser(newEndpoint()), customerId, ip);
    expect(extra.status).toBe(409);
    expect(await extra.json()).toMatchObject({ code: 'tooManyForCustomer' });
    expect(await linkCount(customerId)).toBe(ORDER_PUSHES.maxSubscriptionsPerCustomer);
    // Renewing a link it has is never over a cap.
    const [first] = phones;
    if (!first) throw new Error('no phone');
    expect((await follow(first, customerId, ip)).status).toBe(200);

    const phone = await fakeBrowser(newEndpoint());
    for (let i = 0; i < ORDER_PUSHES.maxCustomersPerSubscription; i++) expect((await follow(phone, newCustomerId(), ip)).status).toBe(201);
    const tooMany = await follow(phone, newCustomerId(), ip);
    expect(tooMany.status).toBe(409);
    expect(await tooMany.json()).toMatchObject({ code: 'tooManyForSubscription' });
  });

  it('rate-limits one address, and one subscription, over a minute', async () => {
    const ip = newIp();
    const junk = () => call(subscriptionsRequest({ nonsense: true }, ip));
    for (let i = 0; i < ORDER_PUSHES.rate.perIp; i++) expect((await junk()).status).toBe(400);
    const limited = await junk();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ code: 'rateLimited' });
    // Another address is unaffected.
    expect((await call(subscriptionsRequest({ nonsense: true }, newIp()))).status).toBe(400);

    const phone = await fakeBrowser(newEndpoint());
    const customerId = newCustomerId();
    const results: number[] = [];
    for (let i = 0; i <= ORDER_PUSHES.rate.perSubscription; i++) results.push((await follow(phone, customerId, newIp())).status);
    expect(results[0]).toBe(201);
    expect(results.slice(1, -1).every((status) => status === 200)).toBe(true);
    expect(results.at(-1)).toBe(429);
  });

  it('is off while there is no VAPID key', async () => {
    const response = await follow(await fakeBrowser(newEndpoint()), newCustomerId(), newIp(), { ...ordering, VAPID_PUBLIC_KEY: '' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'pushOff' });
  });
});

describe('the Worker', () => {
  it('routes /hooks/comandes and /push/subscriptions to the ordering pushes, publicly', async () => {
    const unsigned = await SELF.fetch(`${BASE}/hooks/comandes`, { method: 'POST', body: '{}' });
    expect(unsigned.status).toBe(401);
    expect((await SELF.fetch(`${BASE}/push/subscriptions`)).status).toBe(405);
  });
});

describe('rows written', () => {
  /** The D1 binding, counting the rows every statement writes (D1's own meta.rows_written). */
  function counting(db: D1Database): { db: D1Database; written: () => number } {
    let written = 0;
    const real = new WeakMap<object, D1PreparedStatement>();
    const count = <T>(result: D1Result<T>): D1Result<T> => {
      written += result.meta.rows_written;
      return result;
    };
    const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
      const proxy = new Proxy(statement, {
        get(target, prop) {
          if (prop === 'bind') return (...values: unknown[]) => wrap(target.bind(...values));
          if (prop === 'run') return async () => count(await target.run());
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      real.set(proxy, statement);
      return proxy;
    };
    const proxy = new Proxy(db, {
      get(target, prop) {
        if (prop === 'prepare') return (query: string) => wrap(target.prepare(query));
        if (prop === 'batch') return async (statements: D1PreparedStatement[]) => (await target.batch(statements.map((s) => real.get(s) ?? s))).map(count);
        const value: unknown = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    return { db: proxy, written: () => written };
  }

  it('a customer’s phone link writes 2 rows, and each of their orders 4 (pickup) or 5 (delivery)', async () => {
    const meter = counting(env.ORDERING_DB);
    const metered: OrderingPushEnv = { ...ordering, ORDERING_DB: meter.db };
    const customerId = newCustomerId();
    const order = async (kind: 'pickup' | 'delivery', seq: number): Promise<number> => {
      const start = meter.written();
      const orderId = newOrderId();
      const handover = kind === 'pickup' ? { kind } : { kind, destination: { kind: 'place', place: 'Al costat de l’escenari' } };
      const at = (status: string) => summary(orderId, customerId, status, { handover });
      await call(await orderHook('order.placed', at('placed'), seq), metered);
      await call(await orderHook('order.payment_updated', at('placed'), seq), metered);
      await call(await orderHook('order.ready', at('ready'), seq + 1), metered);
      if (kind === 'delivery') await call(await orderHook('order.taken', at('ready'), seq + 2), metered);
      await call(await orderHook('order.handed_over', at('handedOver'), seq + 3), metered);
      return meter.written() - start;
    };
    await follow(await fakeBrowser(newEndpoint()), customerId, newIp(), metered);
    // The link: the row and its index entry (local D1's count).
    expect(meter.written()).toBe(2);
    // placed 1, payment_updated 1 (the same seq, another webhook id), ready 1, [taken 1], handed_over 1. A push the
    // service took writes nothing while the link's last use is under an hour old; a duplicate or stale webhook writes
    // nothing; forgetting the order 48 h later deletes 1 row.
    expect(await order('pickup', 10)).toBe(4);
    expect(await order('delivery', 20)).toBe(5);
    expect(sent).toHaveLength(3);
  });
});
