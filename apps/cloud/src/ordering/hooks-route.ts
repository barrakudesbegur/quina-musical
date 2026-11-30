// The routes of comandes's webhooks and the players' order pushes (D401), all public (never behind Access):
// - `POST /hooks/comandes`: comandes's signed webhooks (Standard Webhooks). Verified, then dropped when a duplicate or
//   stale, else recorded; answered at once, and the pushes go out after the answer (ctx.waitUntil), to every phone that
//   follows the order's customer.
// - `POST /push/subscriptions` `{ eventId, customerId, subscription }`: a phone follows a customer's orders at an event.
//   `DELETE /push/subscriptions` `{ eventId, customerId, endpoint }`: it stops.
// Their rows are in D1 (ORDERING_DB, push-store.ts), never in the GameRoom: these routes never wake it.
import { ORDER_WEBHOOK_TYPES, WebhookPayloadSchema, type OrderSummary, type OrderWebhookType, type WebhookPayload } from '../../../../packages/comandes/index.ts';
import { verifyWebhook, WEBHOOK_HEADERS } from '../../../../packages/comandes/webhooks.ts';
import { buildOrderPush, type OrderPushHandover, type OrderPushStatus } from '../../../../packages/protocol/order-push.ts';
import { ORDER_PUSHES } from './push-config.ts';
import { importVapidKey } from './push-crypto.ts';
import { pushTopic, sendPush, type PushResult, type VapidSigner } from './push-send.ts';
import { PushStore, type PushLink } from './push-store.ts';
import { SubscribeBody, subscriptionId, UnsubscribeBody } from './subscriptions.ts';
import { KeyedRate } from './subscriptions-rate.ts';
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
}

const HOOK_PATH = '/hooks/comandes';
const SUBSCRIPTIONS_PATH = '/push/subscriptions';

/** The paths these routes own (wrangler.jsonc's run_worker_first lists `/hooks/*` and `/push/*`). */
export function isOrderingPushPath(pathname: string): boolean {
  return pathname === HOOK_PATH || pathname === SUBSCRIPTIONS_PATH;
}

/** This isolate's rate limits and last prune (best effort, subscriptions-rate.ts). */
const perIp = new KeyedRate(ORDER_PUSHES.rate.perIp, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);
const perSubscription = new KeyedRate(ORDER_PUSHES.rate.perSubscription, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);
let lastPruneMs = 0;

export async function orderingPush(request: Request, env: OrderingPushEnv, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === HOOK_PATH) return request.method === 'POST' ? receiveWebhook(request, env, ctx) : methodNotAllowed('POST');
  if (request.method === 'POST') return subscribe(request, env, ctx);
  if (request.method === 'DELETE') return unsubscribe(request, env, ctx);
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
  const body = await readBody(request, ORDER_PUSHES.maxHookBytes);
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
  maybePrune(ctx, store, nowMs);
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
  const results = await Promise.all(links.map(async (link): Promise<[PushLink, PushResult]> => [link, await sendPush(link, text, options, vapid)]));
  const reached: PushLink[] = [];
  for (const [link, result] of results) {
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

/** `POST /push/subscriptions`: a phone follows a customer. 201 linked, 200 renewed; 409 over a cap; 429. */
async function subscribe(request: Request, env: OrderingPushEnv, ctx: ExecutionContext): Promise<Response> {
  if (env.VAPID_PUBLIC_KEY === '') return problem(503, 'pushOff', 'order pushes are off: no VAPID key');
  const nowMs = Date.now();
  if (!perIp.take(clientIp(request), nowMs)) return rateLimited();
  const body = await readBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = SubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, subscription: PushSubscription.toJSON() }', parsed.error.issues);
  const { eventId, customerId, subscription } = parsed.data;
  const subId = await subscriptionId(subscription.endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  const store = new PushStore(env.ORDERING_DB);
  const { p256dh, auth } = subscription.keys;
  const added = await store.addLink({ eventId, customerId, subId, endpoint: subscription.endpoint, p256dh, auth, usedAtMs: nowMs });
  maybePrune(ctx, store, nowMs);
  switch (added) {
    case 'added':
      return json({ ok: true, linked: 'added' }, 201);
    case 'renewed':
      return json({ ok: true, linked: 'renewed' });
    case 'tooManyForCustomer':
      return problem(409, added, `at most ${String(ORDER_PUSHES.maxSubscriptionsPerCustomer)} phones follow one customer`);
    case 'tooManyForSubscription':
      return problem(409, added, `one phone follows at most ${String(ORDER_PUSHES.maxCustomersPerSubscription)} customers`);
    default: {
      const unknown: never = added;
      throw new Error(`unknown link outcome ${String(unknown)}`);
    }
  }
}

/** `DELETE /push/subscriptions`: a phone stops following a customer. 200, whether or not there was a link. */
async function unsubscribe(request: Request, env: OrderingPushEnv, ctx: ExecutionContext): Promise<Response> {
  const nowMs = Date.now();
  if (!perIp.take(clientIp(request), nowMs)) return rateLimited();
  const body = await readBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = UnsubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, endpoint }', parsed.error.issues);
  const { eventId, customerId, endpoint } = parsed.data;
  const subId = await subscriptionId(endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  const store = new PushStore(env.ORDERING_DB);
  const removed = await store.removeLink(eventId, customerId, subId);
  maybePrune(ctx, store, nowMs);
  return json({ ok: true, removed });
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

/** Deletes idle links and forgotten orders, at most every pruneEveryMs in this isolate, after the answer. */
function maybePrune(ctx: ExecutionContext, store: PushStore, nowMs: number): void {
  if (nowMs - lastPruneMs < ORDER_PUSHES.pruneEveryMs) return;
  lastPruneMs = nowMs;
  ctx.waitUntil(
    store.prune(nowMs).then(
      () => undefined,
      (error: unknown) => {
        console.error(`push prune: ${String(error)}`);
      },
    ),
  );
}

/** The caller's address, as Cloudflare saw it. */
function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}

/** The request body's bytes, or null when it is bigger than `limit`. */
async function readBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) return null;
  const body = new Uint8Array(await request.arrayBuffer());
  return body.length > limit ? null : body;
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

function rateLimited(): Response {
  return problem(429, 'rateLimited', 'too many requests: try again in a minute');
}

function methodNotAllowed(allow: string): Response {
  return new Response(`only ${allow}\n`, { status: 405, headers: { allow, 'content-type': 'text/plain; charset=utf-8' } });
}
