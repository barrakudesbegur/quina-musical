// The routes of comandes's webhooks and the players' order pushes (D401), all public (never behind Access):
// - `POST /hooks/comandes`: comandes's signed webhooks (Standard Webhooks), from either of its environments: verified
//   with production's webhook secret or staging's (secrets.ts), then dropped when a duplicate or stale, else recorded.
//   For an order whose customer has phones following it, the push is decided (order-parts.ts, reading comandes's order
//   with its lines for one in parts) before the answer, which says which environment signed it and the push; the push
//   goes out after the answer (ctx.waitUntil), to every phone that follows the order's customer. A webhook from the environment the current Game's link isn't on (a
//   staging test order that gets ready after the link moved to production) still updates its order and pushes, and is
//   logged with its environment.
// - `POST /push/subscriptions` `{ eventId, customerId, customerProof, subscription }`: a phone follows its customer's
//   orders at the current Game's comandes event. `customerProof` is comandes's proof that the phone is that customer
//   (packages/comandes/customer-proof.ts, checked with the proof key of the current link's environment), so nobody
//   follows someone else's orders. `DELETE /push/subscriptions` `{ eventId, customerId, customerProof, endpoint }`: it
//   stops, at any event (the proof again, from either environment, so nobody unlinks someone else).
// Their rows are in D1 (ORDERING_DB, push-store.ts), never in the GameRoom: these routes never wake it. The Worker's
// hourly Cron Trigger deletes what is past its time (pruneOrdering).
import { collectedWhereTheyAre, ORDER_WEBHOOK_TYPES, verifyCustomerProof, WebhookPayloadSchema, type ClientKey, type OrderSummary, type OrderWebhookType, type WebhookPayload } from '../../../../packages/comandes/index.ts';
import { WEBHOOK_HEADERS } from '../../../../packages/comandes/webhooks.ts';
import { buildOrderPush, type OrderPushStatus } from '../../../../packages/protocol/order-push.ts';
import { readCappedBody } from './body.ts';
import { isSecretKey, readOrder } from './comandes.ts';
import { CurrentEvent, type ComandesEventRef } from './current-event.ts';
import { devHostsOf, environmentOf } from './link.ts';
import { decide, pictureOfOrder, pictureOfSummary, pushHandover, type OrderPicture, type PartPush } from './order-parts.ts';
import { PublicConfigStore } from './public-config-store.ts';
import { ORDER_PUSHES } from './push-config.ts';
import { base64UrlDecode, importVapidKey, isOnCurve } from './push-crypto.ts';
import { pushTopic, sendPush, type PushResult, type VapidSigner } from './push-send.ts';
import { COMANDES_ENVIRONMENTS, comandesSecret, SECRET_NAMES, type ComandesEnvironment, type ComandesSecretsEnv, type SecretKind } from './secrets.ts';
import { PushStore, type PushLink } from './push-store.ts';
import { SubscribeBody, subscriptionId, UnsubscribeBody } from './subscriptions.ts';
import { addressKey, KeyedRate } from './subscriptions-rate.ts';
import { ignoresTags } from './push-endpoints.ts';
import { changeRoute, stillWorthPushing, verifyFromEither } from './webhooks.ts';

/**
 * What these routes need of the Worker's environment (wrangler.jsonc, and the secrets): comandes's webhook secret
 * (`whsec_…`) and proof key (`cpr_…`) for each of its environments (secrets.ts). Without any webhook secret the hook
 * answers 503; without the current environment's proof key the subscriptions do.
 */
export interface OrderingPushEnv extends ComandesSecretsEnv {
  /** D1 `quina-ordering`. */
  ORDERING_DB: D1Database;
  /** The year tag in the players' links (/26/…). */
  EDITION: string;
  /** Var: the VAPID public key, base64url (the players' applicationServerKey); empty turns the pushes off. */
  VAPID_PUBLIC_KEY: string;
  /** Secret: the VAPID private key, base64url of the 32-byte scalar. */
  VAPID_PRIVATE_KEY?: string;
  /** Var: the VAPID `sub`, the contact push services see: https://quina.barrakudesbegur.org. */
  VAPID_SUBJECT: string;
  /** `true` takes comandes on plain http at localhost, as staging (link.ts): `wrangler dev` and the tests only. */
  ORDERING_DEV_HOSTS?: string;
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
  const secrets = secretsOf(env, 'webhookSecret');
  if (secrets.length === 0) return problem(503, 'notConfigured', `neither ${namesOf('webhookSecret')} is set`);
  const body = await readCappedBody(request, ORDER_PUSHES.maxHookBytes);
  if (body === null) return problem(413, 'tooLarge', `a webhook of at most ${kb(ORDER_PUSHES.maxHookBytes)}`);
  const nowMs = Date.now();
  const verified = await verifyFromEither({ headers: request.headers, body, secrets, nowSec: Math.floor(nowMs / 1000) });
  if (!verified.ok) return problem(401, verified.reason, 'not a webhook signed by comandes');
  const { environment } = verified;
  const raw = parseJson(body);
  const payload = WebhookPayloadSchema.safeParse(raw);
  if (!payload.success) {
    // Which type the body says it is decides who's wrong: an order webhook the cloud can't read is retried (422); a type
    // the cloud does nothing with is acknowledged whatever it carries, so it never holds up the webhooks behind it.
    const type = typeOf(raw);
    if (type === null) return problem(400, 'invalidBody', 'not a comandes webhook body', payload.error.issues);
    if (isOrderWebhookType(type)) return problem(422, 'invalidOrder', `${type}: not a comandes order webhook`, payload.error.issues);
    return json({ ok: true, environment, ignored: type });
  }
  const hook = payload.data;
  switch (hook.type) {
    // menu.entry_updated, event.updated, webhook.test and any type added later: nothing to do here.
    case 'menu.entry_updated':
    case 'event.updated':
    case 'webhook.test':
      return json({ ok: true, environment, ignored: hook.type });
    case 'unknown':
      return json({ ok: true, environment, ignored: hook.rawType });
    case 'order.placed':
    case 'order.ready':
    case 'order.taken':
    case 'order.handed_over':
    case 'order.cancelled':
    case 'order.payment_updated':
    case 'order.expired':
    case 'order.updated':
      return orderWebhook(request, env, ctx, { hook, environment, nowMs });
    default: {
      const unknown: never = hook;
      throw new Error(`no rule for webhook ${JSON.stringify(unknown)}`);
    }
  }
}

type OrderWebhook = Extract<WebhookPayload, { type: OrderWebhookType }>;

/** A verified order webhook, and the comandes environment whose secret signed it. */
interface VerifiedOrderWebhook {
  hook: OrderWebhook;
  environment: ComandesEnvironment;
  nowMs: number;
}

/**
 * An order webhook, read: a change that moves no line (its payment) is acknowledged as it is (webhooks.ts changeRoute);
 * else dropped when a duplicate or stale (per order, by comandes's event log `seq`: every webhook of an order has a
 * higher one than the changes before it, and the webhooks of one command share the order's `version`, so seq is the finer
 * of the two), else recorded; one from the environment the current Game's link isn't on is logged. For an order whose
 * customer has phones following it, the push is decided before the answer (order-parts.ts: from comandes's order with
 * its lines, read with the secret key, else from the webhook's summary and change) and sent after it.
 */
async function orderWebhook(request: Request, env: OrderingPushEnv, ctx: ExecutionContext, { hook, environment, nowMs }: VerifiedOrderWebhook): Promise<Response> {
  const { type, timestamp, eventId, seq, data } = hook;
  const { order } = data;
  const change = data.change ?? null;
  const route = changeRoute(change);
  if (route === 'skip') return json({ ok: true, environment, push: null });

  const store = new PushStore(env.ORDERING_DB);
  const hookId = request.headers.get(WEBHOOK_HEADERS.id) ?? '';
  const recorded = await store.recordOrderUpdate({ orderId: order.id, eventId, seq, hookId, status: order.status, atMs: nowMs });
  if (recorded.outcome !== 'new') return json({ ok: true, environment, skipped: recorded.outcome });
  ctx.waitUntil(logIfNotCurrent(env, `${type} ${order.id}`, environment, nowMs));
  if (route === 'record') return json({ ok: true, environment, push: null });

  // Nobody follows a member's order, and an order nobody follows needs no reading nor deciding.
  const links = order.customerId === undefined ? [] : await store.linksOf(eventId, order.customerId, nowMs);
  if (links.length === 0) return json({ ok: true, environment, push: null });

  const atMs = Date.parse(timestamp);
  const worth = (status: OrderPushStatus) => stillWorthPushing(status, atMs, nowMs);
  const picture = await pictureFor(env, { type, eventId, order, environment, summary: pictureOfSummary(type, order, seq, change), nowMs });
  let told = recorded.told;
  let push: PartPush | null = null;
  // A compare-and-set: should another webhook of this order keep its memory between the read and the write, read again.
  for (let attempt = 0; attempt < MEMORY_ATTEMPTS; attempt++) {
    const decision = decide(told.memory, picture, worth);
    if (decision.memory === null) break;
    if (await store.savePushMemory(order.id, told, decision.memory)) {
      push = decision.push;
      break;
    }
    told = await store.toldOf(order.id);
  }
  if (push !== null) {
    const work: OrderPushWork = { type, eventId, order, number: picture.number, push, atMs, origin: new URL(request.url).origin, links };
    ctx.waitUntil(
      pushOrder(env, store, work).catch((error: unknown) => {
        console.error(`${type} ${order.id}: ${String(error)}`);
      }),
    );
  }
  return json({ ok: true, environment, push: push?.status ?? null });
}

/** How often a webhook tries to keep its order's memory while other webhooks of the order keep theirs at the same time. */
const MEMORY_ATTEMPTS = 3;

interface PictureInput {
  type: OrderWebhookType;
  eventId: string;
  order: OrderSummary;
  environment: ComandesEnvironment;
  summary: OrderPicture;
  nowMs: number;
}

/**
 * The order as the push decides on it: comandes's order with its lines, read with the secret key, for an open order
 * (placed or ready) of the current Game's event and environment (whose link has the client key); else, or when the read
 * fails (logged), the webhook's summary. A closed order's push (cancelled, handed over) needs no lines.
 */
async function pictureFor(env: OrderingPushEnv, { type, eventId, order, environment, summary, nowMs }: PictureInput): Promise<OrderPicture> {
  if (order.status !== 'placed' && order.status !== 'ready') return summary;
  const secretKey = comandesSecret(env, environment, 'secretKey');
  if (secretKey === null || !isSecretKey(secretKey)) return summary;
  let current: ComandesEventRef | null;
  try {
    current = await readCurrentEvent(env, nowMs);
  } catch (error) {
    console.error(`${type} ${order.id}: the current event could not be read, so the push goes by the webhook alone: ${errorText(error)}`);
    return summary;
  }
  const devHosts = devHostsOf(env);
  if (current?.eventId !== eventId || environmentOf(current.apiBase, devHosts) !== environment || !isClientKey(current.clientKey)) return summary;
  const target = { apiBase: current.apiBase, eventId, orderId: order.id };
  const read = await readOrder(fetch, target, { clientKey: current.clientKey, secretKey }, ORDER_PUSHES.orderReadTimeoutMs, devHosts);
  if (!read.ok) {
    console.error(`${type} ${order.id}: comandes's order could not be read, so the push goes by the webhook alone: ${read.error}`);
    return summary;
  }
  // The order as comandes has it now: at least as new as the webhook, else the webhook says more.
  return read.order.seq >= summary.seq ? pictureOfOrder(read.order) : summary;
}

const isClientKey = (value: string): value is ClientKey => value.startsWith('cpk_');

/**
 * Logs a webhook signed by the environment the current Game's link isn't on (or while ordering is off): it was still
 * taken, and pushed. Never throws: a D1 failure here only loses the line.
 */
async function logIfNotCurrent(env: OrderingPushEnv, what: string, environment: ComandesEnvironment, nowMs: number): Promise<void> {
  try {
    const current = await readCurrentEvent(env, nowMs);
    const currentEnvironment = current === null ? null : environmentOf(current.apiBase, devHostsOf(env));
    if (currentEnvironment === environment) return;
    console.log(`webhook ${what} from comandes ${environment}, while the current Game's link is ${currentEnvironment ?? 'off'}: taken and pushed all the same`);
  } catch (error) {
    console.error(`webhook ${what} from comandes ${environment}: the current link could not be read: ${errorText(error)}`);
  }
}

interface OrderPushWork {
  type: OrderWebhookType;
  eventId: string;
  order: OrderSummary;
  number: number | null;
  push: PartPush;
  atMs: number;
  origin: string;
  /** The phones following the order's customer. */
  links: readonly PushLink[];
}

/**
 * After the answer: the push to every phone following the order's customer, and what the services said. A quiet update
 * goes to no Apple endpoint: WebKit ignores `tag` (https://webkit.org/b/258922), so on an iPhone it would replace
 * nothing and only add a notification.
 */
async function pushOrder(env: OrderingPushEnv, store: PushStore, work: OrderPushWork): Promise<void> {
  const { order, push } = work;
  const vapid = await vapidSigner(env);
  if (vapid === null) return;
  const links = push.ring ? work.links : work.links.filter((link) => !ignoresTags(link.endpoint));
  if (links.length === 0) return;
  const message = buildOrderPush(
    {
      status: push.status,
      eventId: work.eventId,
      orderId: order.id,
      number: work.number,
      handover: pushHandover(order.handover.kind),
      whereTheyAre: collectedWhereTheyAre(order.handover),
      atMs: work.atMs,
      ring: push.ring,
      ...(push.parts === undefined ? {} : { parts: push.parts }),
      ...(push.brought === undefined ? {} : { brought: push.brought }),
    },
    work.origin,
    env.EDITION,
  );
  const options = { ttlSec: ORDER_PUSHES.ttlSec[push.status], urgency: ORDER_PUSHES.urgency[push.status], topic: await pushTopic(order.id) };
  const text = JSON.stringify(message);
  // Settled one by one: one phone's push failing in any way never keeps the others' from going out or being noted.
  const results = await Promise.allSettled(links.map(async (link): Promise<[PushLink, PushResult]> => [link, await sendPush(link, text, options, vapid)]));
  const reached: PushLink[] = [];
  for (const settled of results) {
    if (settled.status === 'rejected') {
      console.error(`push ${push.status} for ${order.id}: ${String(settled.reason)}`);
      continue;
    }
    const [link, result] = settled.value;
    if (result.outcome === 'sent') reached.push(link);
    else console.log(`push ${push.status} for ${order.id}: ${result.outcome} (${result.status === null ? 'no answer' : String(result.status)})`);
    if (result.outcome === 'gone' || result.outcome === 'invalid') await store.removeSubscription(link.subId);
  }
  await store.touch(reached, Date.now());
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
  if (env.VAPID_PUBLIC_KEY === '') return problem(503, 'pushOff', 'order pushes are off: no VAPID key');
  const nowMs = Date.now();
  if (!perAddress.take(addressKey(clientIp(request)), nowMs)) return rateLimited();
  const body = await readCappedBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = SubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, customerProof, subscription: PushSubscription.toJSON() }', parsed.error.issues);
  const { eventId, customerId, customerProof, subscription } = parsed.data;
  const proofKey = await currentProofKey(env, eventId, nowMs);
  if (!proofKey.ok) return proofKey.refusal;
  if (!(await provenCustomer([proofKey.key], eventId, customerId, customerProof))) return badProof();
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

/**
 * `DELETE /push/subscriptions`: a phone stops following its customer (at any event, so with a proof from either
 * environment: comandes issues one only for its own events). 200, whether or not there was a link; 403 without the proof.
 */
async function unsubscribe(request: Request, env: OrderingPushEnv): Promise<Response> {
  const proofKeys = secretsOf(env, 'proofKey').map(({ secret }) => secret);
  if (proofKeys.length === 0) return problem(503, 'pushOff', `order pushes are off: neither ${namesOf('proofKey')} is set`);
  const nowMs = Date.now();
  if (!perAddress.take(addressKey(clientIp(request)), nowMs)) return rateLimited();
  const body = await readCappedBody(request, ORDER_PUSHES.maxSubscribeBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${kb(ORDER_PUSHES.maxSubscribeBytes)}`);
  const parsed = UnsubscribeBody.safeParse(parseJson(body));
  if (!parsed.success) return problem(400, 'validation', 'send { eventId, customerId, customerProof, endpoint }', parsed.error.issues);
  const { eventId, customerId, customerProof, endpoint } = parsed.data;
  if (!(await provenCustomer(proofKeys, eventId, customerId, customerProof))) return badProof();
  const subId = await subscriptionId(endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  const removed = await new PushStore(env.ORDERING_DB).removeLink(eventId, customerId, subId);
  return json({ ok: true, removed });
}

/** Whether the phone proved it is this customer of this event (comandes's customerProof) with one of the keys; a missing proof isn't one. */
async function provenCustomer(proofKeys: readonly string[], eventId: string, customerId: string, proof: string | undefined): Promise<boolean> {
  if (proof === undefined) return false;
  for (const key of proofKeys) if (await verifyCustomerProof(key, eventId, customerId, proof)) return true;
  return false;
}

/**
 * The proof key a subscription to `eventId` is checked with: the one of the current Game's link's comandes environment,
 * when `eventId` is that link's event (D1's ordering_config, kept for currentEventTtlMs). Else the answer: 409 for another
 * event or none (ordering off); 503 when D1 can't say, or that environment's proof key isn't set.
 */
async function currentProofKey(env: OrderingPushEnv, eventId: string, nowMs: number): Promise<{ ok: true; key: string } | { ok: false; refusal: Response }> {
  let current: ComandesEventRef | null;
  try {
    current = await readCurrentEvent(env, nowMs);
  } catch (error) {
    console.error(`push subscriptions: the current event could not be read: ${errorText(error)}`);
    return { ok: false, refusal: problem(503, 'tryAgain', 'the current event could not be read now: try again') };
  }
  if (current?.eventId !== eventId) return { ok: false, refusal: problem(409, 'notCurrentEvent', 'pushes are only for the current Game’s comandes event') };
  const environment = environmentOf(current.apiBase, devHostsOf(env));
  if (environment === null) return { ok: false, refusal: problem(503, 'pushOff', `order pushes are off: ${current.apiBase} is no comandes environment of this cloud's`) };
  const key = comandesSecret(env, environment, 'proofKey');
  if (key === null) return { ok: false, refusal: problem(503, 'pushOff', `order pushes are off: no ${SECRET_NAMES[environment].proofKey} (comandes ${environment})`) };
  return { ok: true, key };
}

/** The current Game's comandes event and its link's API base (null: ordering off), kept for currentEventTtlMs; throws when D1 fails. */
function readCurrentEvent(env: OrderingPushEnv, nowMs: number): Promise<ComandesEventRef | null> {
  return currentEvent.get(nowMs, async () => {
    const config = await new PublicConfigStore(env.ORDERING_DB).read();
    return config?.enabled === true ? { eventId: config.eventId, apiBase: config.apiBase, clientKey: config.clientKey } : null;
  });
}

/** The secrets of one kind the Worker has, with their environment (production's first). */
function secretsOf(env: OrderingPushEnv, kind: SecretKind): { environment: ComandesEnvironment; secret: string }[] {
  return COMANDES_ENVIRONMENTS.flatMap((environment) => {
    const secret = comandesSecret(env, environment, kind);
    return secret === null ? [] : [{ environment, secret }];
  });
}

/** Both environments' names for one kind of secret: «COMANDES_WEBHOOK_SECRET nor COMANDES_STAGING_WEBHOOK_SECRET». */
function namesOf(kind: SecretKind): string {
  return COMANDES_ENVIRONMENTS.map((environment) => SECRET_NAMES[environment][kind]).join(' nor ');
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
export async function vapidSigner(env: Pick<OrderingPushEnv, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'VAPID_SUBJECT'>): Promise<VapidSigner | null> {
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

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
