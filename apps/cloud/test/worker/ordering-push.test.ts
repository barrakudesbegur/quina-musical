// comandes's webhooks and the players' order pushes (D401) in workerd, with a local D1 (quina-ordering's migrations)
// and the push services mocked at fetch: every push the Worker sends is captured, decrypted as the browser would, and
// answered with the status a test sets (201 by default). Bodies follow comandes's contract draft (044296d). comandes's
// own API (the order read with the secret key, for an order in parts) is mocked at fetch too: it serves the orders a
// test sets, and answers 404 for any other (the cloud then decides from the webhook's summary).
import { createExecutionContext, createScheduledController, env, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerProof } from '../../../../packages/comandes/index.ts';
import { wireOrder } from '../../../../packages/comandes/fixtures.test-data.ts';
import { signWebhook } from '../../../../packages/comandes/webhooks.ts';
import { readOrderPush, type OrderPushMessage } from '../../../../packages/protocol/order-push.ts';
import { orderingPush, type OrderingPushEnv } from '../../src/ordering/hooks-route.ts';
import { ORDER_PUSHES } from '../../src/ordering/push-config.ts';
import { base64UrlDecode, base64UrlEncode } from '../../src/ordering/push-crypto.ts';
import { PushStore } from '../../src/ordering/push-store.ts';
import { comandesSecret, SECRET_NAMES, type ComandesEnvironment, type SecretKind } from '../../src/ordering/secrets.ts';
import { subscriptionId } from '../../src/ordering/subscriptions.ts';
import worker from '../../src/worker.ts';
import { fakeBrowser, type FakeBrowser } from '../support/push-browser.ts';

const ordering: OrderingPushEnv = env;
const BASE = 'http://localhost';

/** One of vitest.config.ts's test secrets: staging's by default, the current link's environment here. */
function testSecret(kind: SecretKind, environment: ComandesEnvironment = 'staging'): string {
  const value = comandesSecret(ordering, environment, kind);
  if (value === null) throw new Error(`vitest.config.ts sets ${SECRET_NAMES[environment][kind]}`);
  return value;
}
const secret = (environment?: ComandesEnvironment) => testSecret('webhookSecret', environment);
const proofKey = (environment?: ComandesEnvironment) => testSecret('proofKey', environment);

/** A ULID-shaped id body, as comandes makes them (lowercase Crockford base32, the first character 0–7). */
function ulid(): string {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  return `0${[...crypto.getRandomValues(new Uint8Array(25))].map((byte) => alphabet[byte % 32] ?? '0').join('')}`;
}
const EVENT = `evt_${ulid()}`;
/** comandes's API, as the link names it (staging). */
const API = 'https://comandes-staging.barrakudesbegur.org/v1';

// The current Game's comandes event is EVENT, on comandes's staging: subscriptions name it (D1's ordering_config row, as
// the GameRoom mirrors it). test/worker/ordering-environments.test.ts has a production one.
beforeAll(async () => {
  const config = { enabled: true, apiBase: API, clientKey: `cpk_${'0'.repeat(32)}`, eventId: EVENT, cardEntries: { normal: `ent_${ulid()}`, especial: `ent_${ulid()}` } };
  await env.ORDERING_DB.prepare("INSERT INTO ordering_config (key, json, updated_at) VALUES ('current', ?1, 0) ON CONFLICT (key) DO UPDATE SET json = excluded.json")
    .bind(JSON.stringify(config))
    .run();
});
const newOrderId = () => `ord_${ulid()}`;
const newCustomerId = () => `cus_${ulid()}`;
let ipCount = 0;
/** A caller of its own, so the per-IP limit of one test never touches another's. */
const newIp = () => `203.0.113.${String(++ipCount)}`;
let endpointCount = 0;
const newEndpoint = (host = 'fcm.googleapis.com') => `https://${host}/fcm/send/test-${String(++endpointCount)}-${crypto.randomUUID()}`;
/** Each push service's own path (push-endpoints.ts). */
const appleEndpoint = () => `https://web.push.apple.com/test-${String(++endpointCount)}-${crypto.randomUUID()}`;
const mozillaEndpoint = () => `https://updates.push.services.mozilla.com/wpush/v2/test-${String(++endpointCount)}-${crypto.randomUUID()}`;
const wnsEndpoint = () => `https://wns2-par02p.notify.windows.com/w/?token=test-${String(++endpointCount)}-${crypto.randomUUID()}`;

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

/**
 * comandes's order (the secret key's read) for a beer and a bikini, each line's marks given: `ready` (its station made
 * it ready, after the order was placed) and `handedOver`; `taken` a member took the delivery.
 */
function inParts(id: string, customerId: string, seq: number, status: string, handover: Record<string, unknown>, marks: { beer?: string[]; bikini?: string[] }, taken = false): Record<string, unknown> {
  const placedAt = new Date(Date.now() - 600_000).toISOString();
  const at = new Date().toISOString();
  const line = (lineId: string, name: string, has: readonly string[]) => ({
    id: lineId,
    kind: 'menuEntry',
    menuEntryId: `ent_${lineId}`,
    productId: `prd_${lineId}`,
    productName: name,
    variantId: `var_${lineId}`,
    options: [],
    unitPriceCents: 300,
    quantity: 1,
    totalCents: 300,
    vatRate: 10,
    alcohol: false,
    stationId: 'sta_barra',
    ...(has.includes('ready') ? { readyAt: at } : {}),
    ...(has.includes('handedOver') ? { handedOver: { memberId: 'mem_1', at } } : {}),
    // A member carries it (comandes ADR 0012: each line's own mark).
    ...(has.includes('taken') ? { taken: { memberId: 'mem_1', at } } : {}),
  });
  const lines = [line('lin_beer', 'Cervesa', marks.beer ?? []), line('lin_bikini', 'Bikini', marks.bikini ?? [])];
  return wireOrder({
    id,
    eventId: EVENT,
    customerId,
    seq,
    status,
    handover,
    placedAt,
    createdAt: placedAt,
    lines,
    tickets: [{ stationId: 'sta_barra', status: 'preparing', lineIds: lines.filter((l) => !('handedOver' in l)).map((l) => l.id) }],
    ...(taken ? { taken: { memberId: 'mem_1', at } } : {}),
  });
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
/** An order webhook as comandes sends it since 6aebd48: with its `change` (the event log entry, the lines it moved). */
const changeHook = (type: string, order: Record<string, unknown>, seq: number, change: { type: string; lineIds: string[] }, options: HookOptions = {}) =>
  hook(type, { order, change }, seq, options);

function subscriptionsRequest(body: unknown, ip: string, method = 'POST'): Request {
  return new Request(`${BASE}/push/subscriptions`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
}

/** comandes's proof that the phone is this customer of EVENT (vitest.config.ts's test cpr_ key). */
const proofOf = (customerId: string, eventId = EVENT): Promise<string> => customerProof(proofKey(), eventId, customerId);

async function follow(browser: FakeBrowser, customerId: string, ip = newIp(), e: OrderingPushEnv = ordering): Promise<Response> {
  return call(subscriptionsRequest({ eventId: EVENT, customerId, customerProof: await proofOf(customerId), subscription: browser.subscription }, ip), e);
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
/** The orders comandes's API serves, by id (wire JSON), and the reads the cloud made (the request's headers). */
const served = new Map<string, Record<string, unknown>>();
const reads: { url: string; headers: Headers }[] = [];

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url.startsWith(`${API}/`)) {
      reads.push({ url: request.url, headers: request.headers });
      const orderId = /\/orders\/([^/?]+)$/u.exec(new URL(request.url).pathname)?.[1] ?? '';
      const order = served.get(orderId);
      const json = { 'content-type': 'application/json' };
      if (order === undefined) return new Response(JSON.stringify({ type: 'about:blank', code: 'notFound', title: 'Not found', status: 404 }), { status: 404, headers: { 'content-type': 'application/problem+json' } });
      return new Response(JSON.stringify(order), { status: 200, headers: json });
    }
    sent.push({ url: request.url, headers: request.headers, body: new Uint8Array(await request.arrayBuffer()) });
    const status = answers.get(request.url)?.shift() ?? 201;
    return new Response(null, { status, headers: status >= 500 || status === 429 ? { 'retry-after': '0' } : {} });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  sent.length = 0;
  answers.clear();
  served.clear();
  reads.length = 0;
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
    expect(await response.json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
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
    const unconfigured = await call(await orderHook('order.ready', ready, 1), { ...ordering, COMANDES_WEBHOOK_SECRET: undefined, COMANDES_STAGING_WEBHOOK_SECRET: undefined });
    expect(unconfigured.status).toBe(503);
    expect(await unconfigured.json()).toMatchObject({ code: 'notConfigured', error: 'neither COMANDES_WEBHOOK_SECRET nor COMANDES_STAGING_WEBHOOK_SECRET is set' });
    // Staging's webhooks need staging's secret: production's alone doesn't take them.
    const productionOnly = await call(await orderHook('order.ready', ready, 1), { ...ordering, COMANDES_STAGING_WEBHOOK_SECRET: undefined });
    expect(productionOnly.status).toBe(401);
    expect(await productionOnly.json()).toMatchObject({ code: 'badSignature' });
    expect(sent).toHaveLength(0);
    // None of them counted: the real webhook at seq 1 still pushes.
    expect(await (await call(await orderHook('order.ready', ready, 1))).json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
    expect(sent).toHaveLength(1);
  });

  it('takes a webhook from either environment: production’s, while the link is on staging, still updates its order, pushes and is logged', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const log = vi.spyOn(console, 'log');
    const ready = await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 7, { key: secret('production') }));
    expect(await ready.json()).toEqual({ ok: true, environment: 'production', push: 'ready' });
    expect(await pushesTo(phone)).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(`webhook order.ready ${orderId} from comandes production, while the current Game's link is staging: taken and pushed all the same`);
    // Dedupe and stale checks are per order, whichever environment signs: staging’s older update is stale.
    expect(await (await call(await orderHook('order.placed', summary(orderId, customerId, 'placed'), 6))).json()).toEqual({ ok: true, environment: 'staging', skipped: 'stale' });
    // The current environment’s webhooks log nothing.
    log.mockClear();
    expect(await (await call(await orderHook('order.taken', summary(orderId, customerId, 'ready'), 8))).json()).toEqual({ ok: true, environment: 'staging', push: 'onItsWay' });
    expect(log.mock.calls.flat().filter((line) => String(line).startsWith('webhook '))).toEqual([]);
  });

  it('drops a duplicate by its webhook-id, and an update older than the order’s last', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const id = `msg_${ulid()}`;
    expect(await (await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 5, { id }))).json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
    // comandes retries it (a lost answer): same id and body, a new attempt's timestamp and signature.
    const retry = await call(await orderHook('order.ready', summary(orderId, customerId, 'ready'), 5, { id, timestampSec: Math.floor(Date.now() / 1000) + 30 }));
    expect(await retry.json()).toEqual({ ok: true, environment: 'staging', skipped: 'duplicate' });
    // An older change arriving late (placed, seq 4) is stale: no «preparing», no state going back.
    expect(await (await call(await orderHook('order.placed', summary(orderId, customerId, 'placed'), 4))).json()).toEqual({ ok: true, environment: 'staging', skipped: 'stale' });
    expect(sent).toHaveLength(1);
    // Two webhooks of one change share its seq under different ids: both count.
    const taken = summary(orderId, customerId, 'ready', { takenAt: new Date().toISOString() });
    expect(await (await call(await orderHook('order.taken', taken, 6))).json()).toEqual({ ok: true, environment: 'staging', push: 'onItsWay' });
    expect(await (await call(await orderHook('order.payment_updated', taken, 6))).json()).toEqual({ ok: true, environment: 'staging', push: null });
    // Another order's newer seq says nothing about this one's.
    const other = newOrderId();
    expect(await (await call(await orderHook('order.ready', summary(other, customerId, 'ready'), 3))).json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
    expect((await pushesTo(phone)).map((p) => p.notification.data.status)).toEqual(['ready', 'onItsWay', 'ready']);
  });

  it('an order in parts (comandes ADR 0010): reads it with the secret key, rings for a part ready, updates quietly once it is collected, rings for the rest, and says nothing at the last handover', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const serve = (seq: number, status: string, marks: { beer?: string[]; bikini?: string[] }) =>
      served.set(orderId, inParts(orderId, customerId, seq, status, { kind: 'pickup' }, marks));
    const hook = async (type: string, status: string, seq: number) =>
      (await (await call(await orderHook(type, summary(orderId, customerId, status, { handover: { kind: 'pickup' } }), seq))).json()) as Record<string, unknown>;
    serve(10, 'placed', {});
    expect(await hook('order.placed', 'placed', 10)).toMatchObject({ push: null });
    serve(11, 'placed', { beer: ['ready'] });
    expect(await hook('order.updated', 'placed', 11)).toMatchObject({ push: 'partReady' });
    // The same change's payment webhook, at a newer seq with nothing new: no second ring.
    serve(12, 'placed', { beer: ['ready'] });
    expect(await hook('order.payment_updated', 'placed', 12)).toMatchObject({ push: null });
    serve(13, 'placed', { beer: ['ready', 'handedOver'] });
    expect(await hook('order.updated', 'placed', 13)).toMatchObject({ push: 'partWithYou' });
    serve(14, 'ready', { beer: ['ready', 'handedOver'], bikini: ['ready'] });
    expect(await hook('order.ready', 'ready', 14)).toMatchObject({ push: 'ready' });
    serve(15, 'handedOver', { beer: ['ready', 'handedOver'], bikini: ['ready', 'handedOver'] });
    expect(await hook('order.handed_over', 'handedOver', 15)).toMatchObject({ push: null });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body, p.notification.renotify, p.notification.silent])).toEqual([
      ['La 12: passa a recollir', "Cervesa. Bikini: t'avisarem.", true, false],
      ['La 12: ja en tens una part', "Bikini: t'avisarem.", false, true],
      ['La 12 és llesta!', 'Passa a la barra', true, false],
    ]);
    expect(sent.map((s) => s.headers.get('urgency'))).toEqual(['high', 'normal', 'high']);
    // One read per open order's webhook (placed, updated, payment, updated, ready), none for the handed-over one; with
    // the secret key and the link's client key, at the link's API.
    expect(reads.map((r) => r.url)).toEqual(Array.from({ length: 5 }, () => `${API}/events/${EVENT}/orders/${orderId}`));
    expect(reads[0]?.headers.get('authorization')).toBe('Bearer csk_test_vitest');
    expect(reads[0]?.headers.get('comandes-client')).toBe(`cpk_${'0'.repeat(32)}`);
  });

  it('a delivery in parts: nothing for a part ready, a ring when a member takes it, and the quiet update to no iPhone (WebKit ignores tags)', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const [android, iphone] = await Promise.all([fakeBrowser(newEndpoint()), fakeBrowser(appleEndpoint())]);
    const ip = newIp();
    await follow(android, customerId, ip);
    await follow(iphone, customerId, ip);
    const delivery = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: '🌵' } };
    const serve = (seq: number, status: string, marks: { beer?: string[]; bikini?: string[] }, taken = false) =>
      served.set(orderId, inParts(orderId, customerId, seq, status, delivery, marks, taken));
    const hook = async (type: string, seq: number, extra: Record<string, unknown> = {}) =>
      (await (await call(await orderHook(type, summary(orderId, customerId, 'placed', extra), seq))).json()) as Record<string, unknown>;
    serve(20, 'placed', { beer: ['ready'] });
    expect(await hook('order.updated', 20)).toMatchObject({ push: null });
    serve(21, 'placed', { beer: ['ready'] }, true);
    expect(await hook('order.taken', 21, { takenAt: new Date().toISOString() })).toMatchObject({ push: 'partOnItsWay' });
    serve(22, 'placed', { beer: ['ready', 'handedOver'] });
    expect(await hook('order.updated', 22)).toMatchObject({ push: 'partWithYou' });
    const words = (p: OrderPushMessage) => [p.notification.title, p.notification.body, p.notification.renotify];
    expect((await pushesTo(android)).map(words)).toEqual([
      ['La 12: de camí', 'Cervesa. Bikini: després.', true],
      ['La 12: ja en tens una part', 'Bikini: després.', false],
    ]);
    expect((await pushesTo(iphone)).map(words)).toEqual([['La 12: de camí', 'Cervesa. Bikini: després.', true]]);
  });

  it('when comandes’s order can’t be read, decides from the webhook alone: the whole order’s moves, and a part taken, unnamed', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const error = vi.spyOn(console, 'error');
    const hook = async (type: string, status: string, seq: number, extra: Record<string, unknown> = {}) =>
      (await (await call(await orderHook(type, summary(orderId, customerId, status, extra), seq))).json()) as Record<string, unknown>;
    const takenAt = new Date().toISOString();
    expect(await hook('order.placed', 'placed', 10)).toMatchObject({ push: null });
    expect(await hook('order.updated', 'placed', 11)).toMatchObject({ push: null }); // a part ready, or anything else
    expect(await hook('order.taken', 'placed', 12, { takenAt })).toMatchObject({ push: 'partOnItsWay' });
    expect(await hook('order.updated', 'placed', 13)).toMatchObject({ push: null }); // that part brought
    expect(await hook('order.ready', 'ready', 14)).toMatchObject({ push: 'ready' });
    expect(await hook('order.taken', 'ready', 15, { takenAt })).toMatchObject({ push: 'onItsWay' });
    expect(await hook('order.handed_over', 'handedOver', 16)).toMatchObject({ push: null });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body])).toEqual([
      ['La 12: de camí', 'Una part arriba ara. La resta, després.'],
      ['La 12 és llesta!', 'Te la portaran'],
      ['La 12 és de camí', 'Arriba ara'],
    ]);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^order.updated ${orderId}: comandes's order could not be read, so the push goes by the webhook alone: HTTP 404`, 'u')));
  });

  it('with `change` (comandes 6aebd48): pushes by the order read, named by its lines’ names, counted; a payment is acknowledged unread and unrecorded', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const pickup = { kind: 'pickup' };
    const serve = (seq: number, status: string, marks: { beer?: string[]; bikini?: string[] }) => {
      const wire = inParts(orderId, customerId, seq, status, pickup, marks);
      const named = { lin_beer: { lineName: { one: 'Estrella', other: 'Estrelles' }, otherPicks: [], quantity: 2, totalCents: 600 }, lin_bikini: { lineName: { one: 'Bikini de pernil', other: 'Bikinis de pernil' }, otherPicks: [] } };
      served.set(orderId, { ...wire, lines: (wire['lines'] as { id: 'lin_beer' | 'lin_bikini' }[]).map((l) => ({ ...l, ...named[l.id] })) });
    };
    const send = async (type: string, status: string, seq: number, change: { type: string; lineIds: string[] }) =>
      (await (await call(await changeHook(type, summary(orderId, customerId, status, { handover: pickup }), seq, change))).json()) as Record<string, unknown>;
    serve(10, 'placed', {});
    expect(await send('order.placed', 'placed', 10, { type: 'order.placed', lineIds: ['lin_beer', 'lin_bikini'] })).toMatchObject({ push: null });
    // One command: the beer ready and paid (two webhooks, seq 11 and 12). The payment's arrives first: it's acknowledged
    // without being recorded, so the part's, arriving after it, is still new and rings.
    serve(12, 'placed', { beer: ['ready'] });
    expect(await send('order.payment_updated', 'placed', 12, { type: 'order.payment_updated', lineIds: [] })).toEqual({ ok: true, environment: 'staging', push: null });
    expect(await send('order.updated', 'placed', 11, { type: 'order.ticket_ready', lineIds: ['lin_beer'] })).toMatchObject({ push: 'partReady' });
    serve(13, 'placed', { beer: ['ready', 'handedOver'] });
    expect(await send('order.updated', 'placed', 13, { type: 'order.lines_handed_over', lineIds: ['lin_beer'] })).toMatchObject({ push: 'partWithYou' });
    serve(14, 'ready', { beer: ['ready', 'handedOver'], bikini: ['ready'] });
    expect(await send('order.ready', 'ready', 14, { type: 'order.ready', lineIds: ['lin_bikini'] })).toMatchObject({ push: 'ready' });
    // The last handover: recorded (an older change arriving late is stale), nothing read, nothing decided.
    expect(await send('order.handed_over', 'handedOver', 15, { type: 'order.handed_over', lineIds: ['lin_bikini'] })).toEqual({ ok: true, environment: 'staging', push: null });
    expect(await send('order.updated', 'placed', 13, { type: 'order.lines_handed_over', lineIds: ['lin_beer'] })).toMatchObject({ skipped: 'stale' });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body, p.notification.renotify])).toEqual([
      ['La 12: passa a recollir', "2 Estrelles. Bikini de pernil: t'avisarem.", true],
      ['La 12: ja en tens una part', "Bikini de pernil: t'avisarem.", false],
      ['La 12 és llesta!', 'Passa a la barra', true],
    ]);
    // Read for the placed, the part ready, the part handed over and the ready: not for the payment nor the last handover.
    expect(reads).toHaveLength(4);
  });

  it('with `change`: «de camí» follows the lines a member carries, not the order’s mark', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    const delivery = { kind: 'delivery', destination: { kind: 'table', tableId: 'k7m2q', tableLabel: '🌵' } };
    const serve = (seq: number, status: string, marks: { beer?: string[]; bikini?: string[] }) => served.set(orderId, inParts(orderId, customerId, seq, status, delivery, marks, true));
    const send = async (type: string, status: string, seq: number, change: { type: string; lineIds: string[] }) =>
      (await (await call(await changeHook(type, summary(orderId, customerId, status, { takenAt: new Date().toISOString() }), seq, change))).json()) as Record<string, unknown>;
    serve(20, 'placed', { beer: ['ready', 'taken'] });
    expect(await send('order.taken', 'placed', 20, { type: 'order.taken', lineIds: ['lin_beer'] })).toMatchObject({ push: 'partOnItsWay' });
    // The bikini gets ready after the member left with the beer: the order is ready, and its mark still set, but
    // nobody carries the bikini. Nothing new to say.
    serve(21, 'ready', { beer: ['ready', 'taken'], bikini: ['ready'] });
    expect(await send('order.ready', 'ready', 21, { type: 'order.ready', lineIds: ['lin_bikini'] })).toMatchObject({ push: null });
    serve(22, 'ready', { beer: ['ready', 'taken'], bikini: ['ready', 'taken'] });
    expect(await send('order.taken', 'ready', 22, { type: 'order.taken', lineIds: ['lin_bikini'] })).toMatchObject({ push: 'onItsWay' });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body])).toEqual([
      ['La 12: de camí', 'Cervesa. Bikini: després.'],
      ['La 12 és de camí', 'Arriba ara'],
    ]);
  });

  it('with `change`, when comandes’s order can’t be read: a pickup’s part ready rings, unnamed', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const at = summary(orderId, customerId, 'placed', { handover: { kind: 'pickup' } });
    expect(await (await call(await changeHook('order.updated', at, 5, { type: 'order.ticket_ready', lineIds: ['lin_beer'] }))).json()).toMatchObject({ push: 'partReady' });
    expect((await pushesTo(phone)).map((p) => [p.notification.title, p.notification.body])).toEqual([['La 12: passa a recollir', 'Passa a la barra']]);
  });

  it('decides an order’s push once when two of its webhooks race: one ring', async () => {
    const [orderId, customerId] = [newOrderId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId);
    served.set(orderId, inParts(orderId, customerId, 31, 'placed', { kind: 'pickup' }, { beer: ['ready'] }));
    const pickup = { handover: { kind: 'pickup' } };
    const answers = await Promise.all([
      call(await orderHook('order.updated', summary(orderId, customerId, 'placed', pickup), 30)),
      call(await orderHook('order.payment_updated', summary(orderId, customerId, 'placed', pickup), 31)),
    ]);
    const pushes = (await Promise.all(answers.map(async (a) => ((await a.json()) as { push: unknown }).push))).filter((p) => p !== null);
    expect(pushes).toEqual(['partReady']);
    expect(await pushesTo(phone)).toHaveLength(1);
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
      expect(await response.json()).toEqual({ ok: true, environment: 'staging', ignored: type });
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
    expect(await later.json()).toEqual({ ok: true, environment: 'staging', push: null });
    const ready = await call(await orderHook('order.ready', summary(newOrderId(), customerId, 'ready', { number: 9, handover: { kind: 'locker', lockerId: 'L4' } }), 2));
    expect(await ready.json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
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
    expect(await (await call(await orderHook('order.handed_over', summary(handed, customerId, 'handedOver'), 1))).json()).toEqual({ ok: true, environment: 'staging', push: null });
    expect(await (await call(await orderHook('order.expired', summary(expired, customerId, 'expired'), 1))).json()).toEqual({ ok: true, environment: 'staging', push: null });
    expect(sent).toHaveLength(4);
    // The customer's link stays for their next orders.
    expect(await linkCount(customerId)).toBe(1);
  });

  it('pushes each order of a customer to that customer’s phones only, saying how to get it, and nothing for a member’s order', async () => {
    const [ana, biel] = [newCustomerId(), newCustomerId()];
    const [anaPhone, anaTablet, bielPhone] = await Promise.all([fakeBrowser(newEndpoint()), fakeBrowser(appleEndpoint()), fakeBrowser(newEndpoint())]);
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
    expect(await membersOrder.json()).toEqual({ ok: true, environment: 'staging', push: null });
    expect(sent).toHaveLength(4);
  });

  it('deletes a subscription the push service says is gone (410, 404) from every customer it follows', async () => {
    const [ana, biel, carla] = [newCustomerId(), newCustomerId(), newCustomerId()];
    const gone = await fakeBrowser(mozillaEndpoint());
    const alive = await fakeBrowser(appleEndpoint());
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
    expect(await response.json()).toEqual({ ok: true, environment: 'staging', push: null });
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
    const proof = await proofOf(customerId);
    const unlink = () => call(subscriptionsRequest({ eventId: EVENT, customerId, customerProof: proof, endpoint: phone.subscription.endpoint }, ip, 'DELETE'));
    expect(await (await unlink()).json()).toEqual({ ok: true, removed: true });
    expect(await (await unlink()).json()).toEqual({ ok: true, removed: false });
    expect(await linkCount(customerId)).toBe(0);
  });

  it('takes only https endpoints of the known push services, and well-formed keys and ids', async () => {
    const customerId = newCustomerId();
    const ip = newIp();
    const phone = await fakeBrowser(newEndpoint());
    const proof = await proofOf(customerId);
    const refused = async (subscription: unknown, ids: Record<string, string> = {}) => {
      const response = await call(subscriptionsRequest({ eventId: EVENT, customerId, customerProof: proof, subscription, ...ids }, ip));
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
      `https://fcm.googleapis.com/fcm/send/${'x'.repeat(1100)}`,
      'https://fcm.googleapis.com/v1/projects/p/messages:send',
      'https://api.push.apple.com/3/device/x',
    ]) {
      await refused(withEndpoint(endpoint));
    }
    await refused({ ...phone.subscription, keys: { p256dh: phone.subscription.keys.p256dh.slice(4), auth: phone.subscription.keys.auth } });
    await refused({ ...phone.subscription, keys: { p256dh: phone.subscription.keys.p256dh, auth: 'AAAA' } });
    await refused(phone.subscription, { customerId: 'cus_bad id' });
    await refused(phone.subscription, { customerId: `ord_${ulid()}` });
    await refused(phone.subscription, { eventId: 'event-1' });
    for (const endpoint of [newEndpoint('fcm.googleapis.com'), appleEndpoint(), mozillaEndpoint(), wnsEndpoint()]) {
      const other = newCustomerId();
      expect((await call(subscriptionsRequest({ eventId: EVENT, customerId: other, customerProof: await proofOf(other), subscription: withEndpoint(endpoint) }, ip))).status).toBe(201);
    }
  });

  it('at the cap of phones per customer, a new phone frees the one used longest ago; a phone over its cap of customers is refused', async () => {
    const ip = newIp();
    const customerId = newCustomerId();
    const store = new PushStore(env.ORDERING_DB);
    const phones: FakeBrowser[] = [];
    // Linked an hour apart, the first longest ago.
    for (let i = 0; i < ORDER_PUSHES.maxSubscriptionsPerCustomer; i++) {
      const phone = await fakeBrowser(newEndpoint());
      phones.push(phone);
      const { endpoint, keys } = phone.subscription;
      const usedAtMs = Date.now() - (ORDER_PUSHES.maxSubscriptionsPerCustomer - i) * 3600_000;
      expect(await store.addLink({ eventId: EVENT, customerId, subId: await subscriptionId(endpoint), endpoint, p256dh: keys.p256dh, auth: keys.auth, usedAtMs })).toBe('added');
    }
    const [oldest, second] = phones;
    if (!oldest || !second) throw new Error('no phones');
    // The real phone, on a stranger's links (or its own stale ones): never locked out.
    const real = await fakeBrowser(newEndpoint());
    const extra = await follow(real, customerId, ip);
    expect(extra.status).toBe(201);
    expect(await extra.json()).toEqual({ ok: true, linked: 'replacedOldest' });
    expect(await linkCount(customerId)).toBe(ORDER_PUSHES.maxSubscriptionsPerCustomer);
    const linked = async (phone: FakeBrowser) =>
      (await env.ORDERING_DB.prepare('SELECT COUNT(*) AS n FROM push_links WHERE customer_id = ?1 AND sub_id = ?2').bind(customerId, await subscriptionId(phone.subscription.endpoint)).first<{ n: number }>())?.n;
    expect(await linked(oldest)).toBe(0);
    expect(await linked(second)).toBe(1);
    expect(await linked(real)).toBe(1);
    // Renewing a link it has is never over a cap, and frees nothing.
    expect((await follow(real, customerId, ip)).status).toBe(200);
    expect(await linkCount(customerId)).toBe(ORDER_PUSHES.maxSubscriptionsPerCustomer);

    const phone = await fakeBrowser(newEndpoint());
    for (let i = 0; i < ORDER_PUSHES.maxCustomersPerSubscription; i++) expect((await follow(phone, newCustomerId(), ip)).status).toBe(201);
    // A phone at its cap of customers, onto a customer at its cap of phones: refused, and nobody's link is freed.
    const full = newCustomerId();
    for (let i = 0; i < ORDER_PUSHES.maxSubscriptionsPerCustomer; i++) await follow(await fakeBrowser(newEndpoint()), full, ip);
    const tooMany = await follow(phone, full, ip);
    expect(tooMany.status).toBe(409);
    expect(await tooMany.json()).toMatchObject({ code: 'tooManyForSubscription' });
    expect(await linkCount(full)).toBe(ORDER_PUSHES.maxSubscriptionsPerCustomer);
  });

  it('needs comandes’s proof that the phone is that customer, to follow and to stop: a missing or wrong one is 403', async () => {
    const [ana, biel] = [newCustomerId(), newCustomerId()];
    const phone = await fakeBrowser(newEndpoint());
    const ip = newIp();
    const post = async (body: Record<string, unknown>) => call(subscriptionsRequest({ eventId: EVENT, customerId: ana, subscription: phone.subscription, ...body }, ip));
    for (const proof of [{}, { customerProof: await proofOf(biel) }, { customerProof: await proofOf(ana, `evt_${ulid()}`) }, { customerProof: 'x'.repeat(43) }, { customerProof: await customerProof('cpr_zyxwvtsrqpnmkjhgfedcba9876543210', EVENT, ana) }]) {
      const response = await post(proof);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ ok: false, code: 'badProof' });
    }
    expect(await linkCount(ana)).toBe(0);
    expect((await follow(phone, ana, ip)).status).toBe(201);
    // Biel can't unlink Ana's phone, even knowing its endpoint.
    const unlink = async (customerProofValue: string | undefined) =>
      call(subscriptionsRequest({ eventId: EVENT, customerId: ana, ...(customerProofValue === undefined ? {} : { customerProof: customerProofValue }), endpoint: phone.subscription.endpoint }, ip, 'DELETE'));
    expect((await unlink(undefined)).status).toBe(403);
    expect((await unlink(await proofOf(biel))).status).toBe(403);
    expect(await linkCount(ana)).toBe(1);
    expect(await (await unlink(await proofOf(ana))).json()).toEqual({ ok: true, removed: true });
    // Without the proof key of the current link's environment (staging) the subscriptions are off; production's isn't needed.
    const off = await follow(phone, ana, ip, { ...ordering, COMANDES_STAGING_PROOF_KEY: undefined });
    expect(off.status).toBe(503);
    expect(await off.json()).toMatchObject({ code: 'pushOff', error: 'order pushes are off: no COMANDES_STAGING_PROOF_KEY (comandes staging)' });
    expect((await follow(phone, ana, ip, { ...ordering, COMANDES_PROOF_KEY: undefined })).status).toBe(201);
  });

  it('checks the proof with the key of the current link’s environment (staging): production’s proof is refused; a phone stops with either', async () => {
    const ana = newCustomerId();
    const phone = await fakeBrowser(newEndpoint());
    const ip = newIp();
    const productionProof = await customerProof(proofKey('production'), EVENT, ana);
    const refused = await call(subscriptionsRequest({ eventId: EVENT, customerId: ana, customerProof: productionProof, subscription: phone.subscription }, ip));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'badProof' });
    expect((await follow(phone, ana, ip)).status).toBe(201);
    // Stopping is at any event, so either environment's proof does (comandes issues one only for its own events).
    const unlink = (proof: string) => call(subscriptionsRequest({ eventId: EVENT, customerId: ana, customerProof: proof, endpoint: phone.subscription.endpoint }, ip, 'DELETE'));
    expect(await (await unlink(productionProof)).json()).toEqual({ ok: true, removed: true });
    expect((await follow(phone, ana, ip)).status).toBe(201);
    expect(await (await unlink(await proofOf(ana))).json()).toEqual({ ok: true, removed: true });
    // Without any proof key, stopping is off too.
    const off = await call(subscriptionsRequest({ eventId: EVENT, customerId: ana, customerProof: productionProof, endpoint: phone.subscription.endpoint }, ip, 'DELETE'), { ...ordering, COMANDES_PROOF_KEY: undefined, COMANDES_STAGING_PROOF_KEY: undefined });
    expect(off.status).toBe(503);
  });

  it('takes only the current Game’s comandes event (D1’s ordering_config), not any well-formed one', async () => {
    const customerId = newCustomerId();
    const other = `evt_${ulid()}`;
    const response = await call(subscriptionsRequest({ eventId: other, customerId, customerProof: await proofOf(customerId, other), subscription: (await fakeBrowser(newEndpoint())).subscription }, newIp()));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, code: 'notCurrentEvent' });
    expect(await linkCount(customerId)).toBe(0);
  });

  it('refuses a p256dh key off the curve (it would only fail at the first push)', async () => {
    const customerId = newCustomerId();
    const phone = await fakeBrowser(newEndpoint());
    const off = new Uint8Array(65).fill(1);
    off[0] = 4;
    const subscription = { ...phone.subscription, keys: { ...phone.subscription.keys, p256dh: base64UrlEncode(off) } };
    const response = await call(subscriptionsRequest({ eventId: EVENT, customerId, customerProof: await proofOf(customerId), subscription }, newIp()));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, code: 'validation' });
    expect(await linkCount(customerId)).toBe(0);
  });

  it('never reads a body past its cap, with or without a content-length (a chunked one is cancelled)', async () => {
    const ip = newIp();
    let pulled = 0;
    const chunk = new Uint8Array(1024).fill(0x20);
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
      },
    });
    const chunked = new Request(`${BASE}/push/subscriptions`, { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: endless });
    expect(chunked.headers.get('content-length')).toBeNull();
    const response = await call(chunked);
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(ORDER_PUSHES.maxSubscribeBytes / 1024 + 4);
    const declared = new Request(`${BASE}/push/subscriptions`, { method: 'POST', headers: { 'cf-connecting-ip': ip, 'content-length': String(ORDER_PUSHES.maxSubscribeBytes + 1) }, body: 'x'.repeat(ORDER_PUSHES.maxSubscribeBytes + 1) });
    expect((await call(declared)).status).toBe(413);
    const hook = new Request(`${BASE}/hooks/comandes`, { method: 'POST', body: new ReadableStream<Uint8Array>({ pull: (controller) => controller.enqueue(chunk) }) });
    expect((await call(hook)).status).toBe(413);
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
    // An IPv6 caller counts by its /64: a new address in it for every request is still the same caller.
    const prefix = `2001:db8:${String(++ipCount)}:7`;
    for (let i = 0; i < ORDER_PUSHES.rate.perIp; i++) expect((await call(subscriptionsRequest({ nonsense: true }, `${prefix}::${(i + 1).toString(16)}`))).status).toBe(400);
    expect((await call(subscriptionsRequest({ nonsense: true }, `${prefix}:ffff:1:2:3`))).status).toBe(429);
    expect((await call(subscriptionsRequest({ nonsense: true }, `2001:db8:${String(++ipCount)}:7::1`))).status).toBe(400);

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

describe('the hourly prune (the Cron Trigger)', () => {
  it('deletes each link 24 h after its last use and each order 48 h after its last update, whether or not anyone calls', async () => {
    const store = new PushStore(env.ORDERING_DB);
    const now = Date.now();
    const link = async (customerId: string, usedAtMs: number) => {
      const { endpoint, keys } = (await fakeBrowser(newEndpoint())).subscription;
      await store.addLink({ eventId: EVENT, customerId, subId: await subscriptionId(endpoint), endpoint, p256dh: keys.p256dh, auth: keys.auth, usedAtMs });
    };
    const [expired, justIn] = [newCustomerId(), newCustomerId()];
    await link(expired, now - ORDER_PUSHES.linkIdleMs);
    await link(justIn, now - ORDER_PUSHES.linkIdleMs + 60_000);
    const [old, recent] = [newOrderId(), newOrderId()];
    await store.recordOrderUpdate({ orderId: old, eventId: EVENT, seq: 1, hookId: 'msg_old', status: 'handedOver', atMs: now - ORDER_PUSHES.orderMemoryMs });
    await store.recordOrderUpdate({ orderId: recent, eventId: EVENT, seq: 1, hookId: 'msg_recent', status: 'handedOver', atMs: now - ORDER_PUSHES.orderMemoryMs + 60_000 });

    // The Worker's scheduled handler, as Cloudflare runs it at minute 17 of every hour (wrangler.jsonc triggers).
    await worker.scheduled(createScheduledController({ scheduledTime: now, cron: '17 * * * *' }), env);
    expect(await linkCount(expired)).toBe(0);
    expect(await linkCount(justIn)).toBe(1);
    const orderKept = async (orderId: string) => (await env.ORDERING_DB.prepare('SELECT COUNT(*) AS n FROM orders WHERE order_id = ?1').bind(orderId).first<{ n: number }>())?.n;
    expect(await orderKept(old)).toBe(0);
    expect(await orderKept(recent)).toBe(1);
    // An hour later the other link is past its 24 h too.
    expect(await store.prune(now + 3600_000)).toMatchObject({ links: expect.any(Number) as number });
    expect(await linkCount(justIn)).toBe(0);
  });

  it('finds what to delete through its indexes (EXPLAIN QUERY PLAN), never by reading the whole table', async () => {
    const plan = async (sql: string) => {
      const { results } = await env.ORDERING_DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(0).run<{ detail: string }>();
      return results.map((r) => r.detail).join(' | ');
    };
    expect(await plan('DELETE FROM push_links WHERE used_at <= ?1')).toMatch(/SEARCH push_links USING (COVERING )?INDEX push_links_by_used \(used_at<\?\)/);
    expect(await plan('DELETE FROM orders WHERE updated_at <= ?1')).toMatch(/SEARCH orders USING (COVERING )?INDEX orders_by_updated \(updated_at<\?\)/);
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

  it('a customer’s phone link writes 3 rows, each of their orders 11 (pickup) or 14 (delivery), and the prune 1 per row it deletes', async () => {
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
    const phone = await fakeBrowser(newEndpoint());
    await follow(phone, customerId, newIp(), metered);
    // The link: the row and its two index entries (push_links_by_sub, push_links_by_used), as local D1 counts them.
    expect(meter.written()).toBe(3);
    // Each webhook that changes the order writes its row and its orders_by_updated entry (2): placed, payment_updated
    // (the same seq, another webhook id), ready, [taken], handed_over. Each change of a followed order also keeps what
    // its phones were told (order-parts.ts's memory, 1 row: no index covers it), once per seq: placed, ready, [taken],
    // handed_over. A push the service took writes nothing while the link's last use is under an hour old; a duplicate
    // or stale webhook writes nothing.
    expect(await order('pickup', 10)).toBe(8 + 3);
    expect(await order('delivery', 20)).toBe(10 + 4);
    expect(sent).toHaveLength(3);
    // With `change` (comandes 6aebd48): the payment's webhook writes nothing, and the last handover no memory (it
    // decides nothing): placed 2 + 1, ready 2 + 1, [taken 2 + 1], handed_over 2.
    const changed = async (kind: 'pickup' | 'delivery', seq: number): Promise<number> => {
      const start = meter.written();
      const orderId = newOrderId();
      const handover = kind === 'pickup' ? { kind } : { kind, destination: { kind: 'place', place: 'Al costat de l’escenari' } };
      const at = (status: string) => summary(orderId, customerId, status, { handover });
      const send = async (type: string, status: string, s: number) => call(await changeHook(type, at(status), s, { type, lineIds: [] }), metered);
      await send('order.placed', 'placed', seq);
      await send('order.payment_updated', 'placed', seq + 1);
      await send('order.ready', 'ready', seq + 2);
      if (kind === 'delivery') await send('order.taken', 'ready', seq + 3);
      await send('order.handed_over', 'handedOver', seq + 4);
      return meter.written() - start;
    };
    expect(await changed('pickup', 30)).toBe(8);
    expect(await changed('delivery', 40)).toBe(11);
    // A renewal an hour on writes the row and its used_at index entry; one sooner writes nothing.
    const store = new PushStore(meter.db);
    const { endpoint, keys } = phone.subscription;
    const renew = async (usedAtMs: number) => {
      const start = meter.written();
      expect(await store.addLink({ eventId: EVENT, customerId, subId: await subscriptionId(endpoint), endpoint, p256dh: keys.p256dh, auth: keys.auth, usedAtMs })).toBe('renewed');
      return meter.written() - start;
    };
    expect(await renew(Date.now() + 60_000)).toBe(0);
    expect(await renew(Date.now() + ORDER_PUSHES.touchEveryMs)).toBe(2);
    // The prune, days on: one row written per row deleted (local D1 counts no index entries for a DELETE), this
    // customer's link and its two orders among whatever else is that old.
    const start = meter.written();
    const pruned = await store.prune(Date.now() + 3 * ORDER_PUSHES.orderMemoryMs);
    expect(meter.written() - start).toBe(pruned.links + pruned.orders);
    expect(pruned.links).toBeGreaterThanOrEqual(1);
    expect(pruned.orders).toBeGreaterThanOrEqual(4);
  });
});
