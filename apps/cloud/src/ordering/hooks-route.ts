// The routes of comandes's webhooks and the players' order pushes (D401), all public (never behind Access):
// - `POST /hooks/comandes`: comandes's signed webhooks (Standard Webhooks). Verified, then dropped when a duplicate or
//   stale, else recorded; answered at once, and the pushes go out after the answer (ctx.waitUntil), to every phone that
//   follows the order's customer.
// - `POST /push/subscriptions` `{ eventId, customerId, customerProof, subscription }`: a phone follows its customer's
//   orders at the current Game's comandes event. `customerProof` is comandes's proof that the phone is that customer
//   (packages/comandes/customer-proof.ts, checked with COMANDES_PROOF_KEY), so nobody follows someone else's orders.
//   `DELETE /push/subscriptions` `{ eventId, customerId, customerProof, endpoint }`: it stops (the proof again, so
//   nobody unlinks someone else).
// Their rows are in D1 (ORDERING_DB, push-store.ts), never in the GameRoom: these routes never wake it. The Worker's
// hourly Cron Trigger deletes what is past its time (pruneOrdering).
import { ORDER_WEBHOOK_TYPES, verifyCustomerProof, WebhookPayloadSchema, type OrderSummary, type OrderWebhookType, type WebhookPayload } from '../../../../packages/comandes/index.ts';
import { verifyWebhook, WEBHOOK_HEADERS } from '../../../../packages/comandes/webhooks.ts';
import { buildOrderPush, type OrderPushHandover, type OrderPushStatus } from '../../../../packages/protocol/order-push.ts';
import { readCappedBody } from './body.ts';
import { CurrentEvent } from './current-event.ts';
import { PublicConfigStore } from './public-config-store.ts';
import { ORDER_PUSHES } from './push-config.ts';
import { base64UrlDecode, importVapidKey, isOnCurve } from './push-crypto.ts';
import { pushTopic, sendPush, type PushResult, type VapidSigner } from './push-send.ts';
import { PushStore, type PushLink } from './push-store.ts';
import { SubscribeBody, subscriptionId, UnsubscribeBody } from './subscriptions.ts';
import { addressKey, KeyedRate } from './subscriptions-rate.ts';
import { pushFor, stillWorthPushing } from './webhooks.ts';

/** What these routes need of the Worker's environment (wrangler.jsonc, and the secrets). */
export interface OrderingPushEnv {
  /** D1 `quina-ordering`. */
  ORDERING_DB: D1Database;
  /** The year tag in the players' links (/26/…). */
  EDITION: string;
  /** Secret: comandes's endpoint secret for /hooks/comandes, `whsec_…`. Without it the route answers 503. */
  COMANDES_WEBHOOK_SECRET?: string;
  /** Var: the VAPID public key, base64url (the players' applicationServerKey); empty turns the pushes off. */
  VAPID_PUBLIC_KEY: string;
  /** Secret: the VAPID private key, base64url of the 32-byte scalar. */
  VAPID_PRIVATE_KEY?: string;
  /** Var: the VAPID `sub`, the contact push services see: https://quina.barrakudesbegur.org. */
  VAPID_SUBJECT: string;
  /** Secret: comandes's proof key for quina, `cpr_…`, which checks a phone's customerProof. Without it the subscriptions answer 503. */
  COMANDES_PROOF_KEY?: string;
}

const HOOK_PATH = '/hooks/comandes';
const SUBSCRIPTIONS_PATH = '/push/subscriptions';

/** The paths these routes own (wrangler.jsonc's run_worker_first lists `/hooks/*` and `/push/*`). */
export function isOrderingPushPath(pathname: string): boolean {
  return pathname === HOOK_PATH || pathname === SUBSCRIPTIONS_PATH;
}

/** This isolate's rate limits (best effort, subscriptions-rate.ts) and the current Game's event (current-event.ts). */
const perAddress = new KeyedRate(ORDER_PUSHES.rate.perIp, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);
const perSubscription = new KeyedRate(ORDER_PUSHES.rate.perSubscription, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);
const currentEvent = new CurrentEvent(ORDER_PUSHES.currentEventTtlMs);

export async function orderingPush(request: Request, env: OrderingPushEnv, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === HOOK_PATH) return request.method === 'POST' ? receiveWebhook(request, env, ctx) : methodNotAllowed('POST');
  if (request.method === 'POST') return subscribe(request, env);
  if (request.method === 'DELETE') return unsubscribe(request, env);
  return methodNotAllowed('POST, DELETE');
}

/**
 * comandes's webhook. 2xx tells comandes it's done (a duplicate, a stale update and a type with nothing to do
 * included); anything else makes it retry for about 24 h, which is what a missing secret, a bad signature and a body
 * this code can't read want. Never 410: Standard Webhooks senders disable an endpoint that answers it.
 */
async function receiveWebhook(request: Request, env: OrderingPushEnv, ctx: ExecutionContext): Promise<Response> {
  const secret = env.COMANDES_WEBHOOK_SECRET;
  if (secret === undefined || secret === '') return problem(503, 'notConfigured', 'COMANDES_WEBHOOK_SECRET is not set');
  const body = await readCappedBody(request, ORDER_PUSHES.maxHookBytes);
  if (body === null) return problem(413, 'tooLarge', `a webhook of at most ${kb(ORDER_PUSHES.maxHookBytes)}`);
  const nowMs = Date.now();
  const verified = await verifyWebhook({ headers: request.headers, body, secret, nowSec: Math.floor(nowMs / 1000) });
  if (!verified.ok) return problem(401, verified.reason, 'not a webhook signed by comandes');
  const raw = parseJson(body);
  const payload = WebhookPayloadSchema.safeParse(raw);
  if (!payload.success) {
    // Which type the body says it is decides who's wrong: an order webhook the cloud can't read is retried (422); a type
    // the cloud does nothing with is acknowledged whatever it carries, so it never holds up the webhooks behind it.
    const type = typeOf(raw);
    if (type === null) return problem(400, 'invalidBody', 'not a comandes webhook body', payload.error.issues);
    if (isOrderWebhookType(type)) return problem(422, 'invalidOrder', `${type}: not a comandes order webhook`, payload.error.issues);
    return json({ ok: true, ignored: type });
  }
  const hook = payload.data;
  switch (hook.type) {
    // menu.entry_updated, event.updated, webhook.test and any type added later: nothing to do here.
    case 'menu.entry_updated':
    case 'event.updated':
    case 'webhook.test':
      return json({ ok: true, ignored: hook.type });
    case 'unknown':
      return json({ ok: true, ignored: hook.rawType });
    case 'order.placed':
    case 'order.ready':
    case 'order.taken':
    case 'order.handed_over':
    case 'order.cancelled':
    case 'order.payment_updated':
    case 'order.expired':
    case 'order.updated':
      return orderWebhook(request, env, ctx, hook, nowMs);
    default: {
      const unknown: never = hook;
      throw new Error(`no rule for webhook ${JSON.stringify(unknown)}`);
    }
  }
}

type OrderWebhook = Extract<WebhookPayload, { type: OrderWebhookType }>;

/** An order webhook, read: dropped when a duplicate or stale, else recorded, and its push sent after the answer. */
async function orderWebhook(request: Request, env: OrderingPushEnv, ctx: ExecutionContext, hook: OrderWebhook, nowMs: number): Promise<Response> {
  const { type, timestamp, eventId, seq, data } = hook;
  const { order } = data;

  const store = new PushStore(env.ORDERING_DB);
  const hookId = request.headers.get(WEBHOOK_HEADERS.id) ?? '';
  const recorded = await store.recordOrderUpdate({ orderId: order.id, eventId, seq, hookId, status: order.status, atMs: nowMs });
  if (recorded.outcome !== 'new') return json({ ok: true, skipped: recorded.outcome });

  const atMs = Date.parse(timestamp);
  const wanted = pushFor(type, order, recorded.before);
  const push = wanted !== null && stillWorthPushing(wanted, atMs, nowMs) && order.customerId !== undefined ? wanted : null;
  if (push !== null) {
    const origin = new URL(request.url).origin;
    ctx.waitUntil(
      pushOrder(env, store, { type, eventId, order, push, atMs, origin }).catch((error: unknown) => {
        console.error(`${type} ${order.id}: ${String(error)}`);
      }),
    );
  }
  return json({ ok: true, push });
}

interface OrderPushWork {
  type: OrderWebhookType;
  eventId: string;
  order: OrderSummary;
  push: OrderPushStatus;
  atMs: number;
  origin: string;
}

/** After the answer: the push to every phone following the order's customer, and what the services said. */
async function pushOrder(env: OrderingPushEnv, store: PushStore, work: OrderPushWork): Promise<void> {
  const { order, push } = work;
  const vapid = await vapidSigner(env);
  if (vapid === null || order.customerId === undefined) return;
  const links = await store.linksOf(work.eventId, order.customerId, Date.now());
  if (links.length === 0) return;
  const message = buildOrderPush(
    { status: push, eventId: work.eventId, orderId: order.id, number: order.number ?? null, handover: pushHandover(order.handover.kind), atMs: work.atMs },
    work.origin,
    env.EDITION,
  );
  const options = { ttlSec: ORDER_PUSHES.ttlSec[push], urgency: ORDER_PUSHES.urgency[push], topic: await pushTopic(order.id) };
  const text = JSON.stringify(message);
  // Settled one by one: one phone's push failing in any way never keeps the others' from going out or being noted.
  const results = await Promise.allSettled(links.map(async (link): Promise<[PushLink, PushResult]> => [link, await sendPush(link, text, options, vapid)]));
  const reached: PushLink[] = [];
  for (const settled of results) {
    if (settled.status === 'rejected') {
      console.error(`push ${push} for ${order.id}: ${String(settled.reason)}`);
      continue;
    }
    const [link, result] = settled.value;
    if (result.outcome === 'sent') reached.push(link);
    else console.log(`push ${push} for ${order.id}: ${result.outcome} (${result.status === null ? 'no answer' : String(result.status)})`);
    if (result.outcome === 'gone' || result.outcome === 'invalid') await store.removeSubscription(link.subId);
  }
  await store.touch(reached, Date.now());
}

/**
 * How the push says to get the order. A handover kind this cloud doesn't know yet reads as a pickup («Passa a la barra»):
 * the order is ready either way, and the bar is where a customer can always ask.
 */
function pushHandover(kind: OrderSummary['handover']['kind']): OrderPushHandover {
  return kind === 'unknown' ? 'pickup' : kind;
}

function isOrderWebhookType(type: string): type is OrderWebhookType {
  return ORDER_WEBHOOK_TYPES.some((known) => known === type);
}

/** The `type` a body says it is, whatever else it holds; null when it isn't an object with a string `type`. */
function typeOf(raw: unknown): string | null {
  return typeof raw === 'object' && raw !== null && 'type' in raw && typeof raw.type === 'string' ? raw.type : null;
}

/**
 * `POST /push/subscriptions`: a phone follows its customer at the current Game's comandes event. 201 linked (also when
 * it freed the customer's link used longest ago, at the cap), 200 renewed; 400 a body that isn't one; 403 a missing or
 * wrong customerProof; 409 another event than the current Game's, or a phone over its cap of customers; 429; 503 off.
 */
async function subscribe(request: Request, env: OrderingPushEnv): Promise<Response> {
  const proofKey = env.COMANDES_PROOF_KEY;
  if (env.VAPID_PUBLIC_KEY === '' || proofKey === undefined || proofKey === '') return problem(503, 'pushOff', 'order pushes are off: no VAPID key or no COMANDES_PROOF_KEY');
  const nowMs = Date.now();
  if (!perAddress.take(addressKey(clientIp(request)), nowMs)) return rateLimited();
  const body = await readCappedBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = SubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, customerProof, subscription: PushSubscription.toJSON() }', parsed.error.issues);
  const { eventId, customerId, customerProof, subscription } = parsed.data;
  if (!(await provenCustomer(proofKey, eventId, customerId, customerProof))) return badProof();
  const notCurrent = await notTheCurrentEvent(env, eventId, nowMs);
  if (notCurrent !== null) return notCurrent;
  const { p256dh, auth } = subscription.keys;
  if (!(await isOnCurve(base64UrlDecode(p256dh) ?? new Uint8Array(0)))) return problem(400, 'validation', 'keys.p256dh: not a point on P-256');
  const subId = await subscriptionId(subscription.endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  const store = new PushStore(env.ORDERING_DB);
  const added = await store.addLink({ eventId, customerId, subId, endpoint: subscription.endpoint, p256dh, auth, usedAtMs: nowMs });
  switch (added) {
    case 'added':
    case 'replacedOldest':
      return json({ ok: true, linked: added }, 201);
    case 'renewed':
      return json({ ok: true, linked: 'renewed' });
    case 'tooManyForSubscription':
      return problem(409, added, `one phone follows at most ${String(ORDER_PUSHES.maxCustomersPerSubscription)} customers`);
    default: {
      const unknown: never = added;
      throw new Error(`unknown link outcome ${String(unknown)}`);
    }
  }
}

/** `DELETE /push/subscriptions`: a phone stops following its customer (at any event). 200, whether or not there was a link; 403 without the proof. */
async function unsubscribe(request: Request, env: OrderingPushEnv): Promise<Response> {
  const proofKey = env.COMANDES_PROOF_KEY;
  if (proofKey === undefined || proofKey === '') return problem(503, 'pushOff', 'order pushes are off: no COMANDES_PROOF_KEY');
  const nowMs = Date.now();
  if (!perAddress.take(addressKey(clientIp(request)), nowMs)) return rateLimited();
  const body = await readCappedBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = UnsubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, customerProof, endpoint }', parsed.error.issues);
  const { eventId, customerId, customerProof, endpoint } = parsed.data;
  if (!(await provenCustomer(proofKey, eventId, customerId, customerProof))) return badProof();
  const subId = await subscriptionId(endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  const removed = await new PushStore(env.ORDERING_DB).removeLink(eventId, customerId, subId);
  return json({ ok: true, removed });
}

/** Whether the phone proved it is this customer of this event (comandes's customerProof); a missing proof isn't one. */
function provenCustomer(proofKey: string, eventId: string, customerId: string, proof: string | undefined): Promise<boolean> {
  return proof === undefined ? Promise.resolve(false) : verifyCustomerProof(proofKey, eventId, customerId, proof);
}

/**
 * Null when `eventId` is the current Game's comandes event (D1's ordering_config, kept for currentEventTtlMs); else the
 * answer: 409 for another event or none (ordering off), 503 when D1 can't say.
 */
async function notTheCurrentEvent(env: OrderingPushEnv, eventId: string, nowMs: number): Promise<Response | null> {
  let current: string | null;
  try {
    current = await currentEvent.get(nowMs, async () => {
      const config = await new PublicConfigStore(env.ORDERING_DB).read();
      return config?.enabled === true ? config.eventId : null;
    });
  } catch (error) {
    console.error(`push subscriptions: the current event could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return problem(503, 'tryAgain', 'the current event could not be read now: try again');
  }
  return current === eventId ? null : problem(409, 'notCurrentEvent', 'pushes are only for the current Game’s comandes event');
}

/**
 * The hourly prune (the Worker's Cron Trigger, wrangler.jsonc): deletes the links idle past their 24 h and the orders
 * past their 48 h, and logs what went. Throws when D1 refuses it (the next hour's run tries again).
 */
export async function pruneOrdering(env: Pick<OrderingPushEnv, 'ORDERING_DB'>, nowMs: number): Promise<{ links: number; orders: number }> {
  const pruned = await new PushStore(env.ORDERING_DB).prune(nowMs);
  if (pruned.links > 0 || pruned.orders > 0) console.log(`ordering prune: ${String(pruned.links)} push links and ${String(pruned.orders)} orders deleted`);
  return pruned;
}

/** The VAPID identity, or null while its keys aren't both set (or don't make a pair). */
async function vapidSigner(env: OrderingPushEnv): Promise<VapidSigner | null> {
  const privateKey = env.VAPID_PRIVATE_KEY;
  if (env.VAPID_PUBLIC_KEY === '' || privateKey === undefined || privateKey === '') return null;
  const key = await importVapidKey({ publicKey: env.VAPID_PUBLIC_KEY, privateKey });
  if (key === null) {
    console.error('VAPID_PRIVATE_KEY and VAPID_PUBLIC_KEY are not one P-256 key pair: no order pushes');
    return null;
  }
  return { key, publicKey: env.VAPID_PUBLIC_KEY, subject: env.VAPID_SUBJECT };
}

/** The caller's address, as Cloudflare saw it. */
function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
}

function kb(bytes: number): string {
  return `${String(bytes / 1024)} KB`;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

/** A refusal: `{ ok: false, code, error, issues? }`, `code` stable for the player to branch on. */
function problem(status: number, code: string, error: string, issues?: readonly unknown[]): Response {
  return json({ ok: false, code, error, ...(issues === undefined ? {} : { issues }) }, status);
}

function badProof(): Response {
  return problem(403, 'badProof', 'customerProof: comandes’s proof that this phone is that customer');
}

function rateLimited(): Response {
  return problem(429, 'rateLimited', 'too many requests: try again in a minute');
}

function methodNotAllowed(allow: string): Response {
  return new Response(`only ${allow}\n`, { status: 405, headers: { allow, 'content-type': 'text/plain; charset=utf-8' } });
}
