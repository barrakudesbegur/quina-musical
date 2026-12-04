// `/push/songs` (the user, 4 Dec 2026; packages/protocol/song-push.ts), public, in D1 (never the GameRoom):
// - `GET`: `{ vapidPublicKey }`, the key a phone subscribes with (the order pushes' own), so Ajustos › Avisos works
//   whether or not this Game orders from the bar. Cached by the edge and the phone for an hour.
// - `POST { edition, cards, subscription }`: this phone wants a push when a song lands on one of these cards (numbers
//   only). 200 kept; an empty `cards` removes the link. 400 a body that isn't one; 409 another edition; 429; 503 off.
// - `DELETE { endpoint }`: it doesn't any more. 200, whether or not there was a link.
// The link is the subscription's alone: whoever holds a subscription's endpoint can stop its song pushes, which is what
// the phone that made it can always do; nobody can start someone else's, as the keys come with the endpoint.
import * as z from 'zod';
import { SONG_PUSH_MAX_CARDS, SONG_PUSH_PATH } from '../../../../packages/protocol/song-push.ts';
import { readCappedBody } from './body.ts';
import { ORDER_PUSHES } from './push-config.ts';
import { base64UrlDecode, isOnCurve } from './push-crypto.ts';
import { isAllowedPushEndpoint } from './push-endpoints.ts';
import { SONG_PUSHES } from './song-config.ts';
import { SongLinkStore } from './song-links.ts';
import { PushSubscriptionJson, subscriptionId } from './subscriptions.ts';
import { addressKey, KeyedRate } from './subscriptions-rate.ts';

export interface SongRouteEnv {
  ORDERING_DB: D1Database;
  EDITION: string;
  VAPID_PUBLIC_KEY: string;
}

const SubscribeBody = z.object({
  edition: z.string().regex(/^\d{2}$/u),
  cards: z.array(z.int().min(1).max(9999)).max(SONG_PUSH_MAX_CARDS),
  subscription: PushSubscriptionJson,
});
const UnsubscribeBody = z.object({ endpoint: z.string().refine(isAllowedPushEndpoint, 'an https endpoint of a known push service') });

/** How long a phone and the edge keep the key. */
const KEY_MAX_AGE_S = 60 * 60;

/** This isolate's rate limits (best effort, as the order subscriptions'). */
const perAddress = new KeyedRate(ORDER_PUSHES.rate.perIp, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);
const perSubscription = new KeyedRate(ORDER_PUSHES.rate.perSubscription, ORDER_PUSHES.rate.windowMs, ORDER_PUSHES.rate.maxKeys);

export const isSongPushPath = (pathname: string): boolean => pathname === SONG_PUSH_PATH;

export async function songPushRoute(request: Request, env: SongRouteEnv): Promise<Response> {
  if (env.VAPID_PUBLIC_KEY === '') return problem(503, 'pushOff', 'pushes are off: no VAPID key');
  if (request.method === 'GET') return json({ vapidPublicKey: env.VAPID_PUBLIC_KEY }, 200, `public, max-age=${String(KEY_MAX_AGE_S)}`);
  if (request.method !== 'POST' && request.method !== 'DELETE') return new Response('only GET, POST, DELETE\n', { status: 405, headers: { allow: 'GET, POST, DELETE' } });
  const nowMs = Date.now();
  if (!perAddress.take(addressKey(request.headers.get('cf-connecting-ip') ?? 'unknown'), nowMs)) return rateLimited();
  const body = await readCappedBody(request, SONG_PUSHES.maxBodyBytes);
  if (body === null) return problem(413, 'tooLarge', `at most ${String(SONG_PUSHES.maxBodyBytes / 1024)} KB`);
  const raw = parseJson(body);
  const store = new SongLinkStore(env.ORDERING_DB);
  if (request.method === 'DELETE') {
    const parsed = UnsubscribeBody.safeParse(raw);
    if (!parsed.success) return problem(400, 'validation', 'send { endpoint }', parsed.error.issues);
    const subId = await subscriptionId(parsed.data.endpoint);
    if (!perSubscription.take(subId, nowMs)) return rateLimited();
    return json({ ok: true, removed: await store.remove(subId) });
  }
  const parsed = SubscribeBody.safeParse(raw);
  if (!parsed.success) return problem(400, 'validation', 'send { edition, cards, subscription: PushSubscription.toJSON() }', parsed.error.issues);
  const { edition, cards, subscription } = parsed.data;
  if (edition !== env.EDITION) return problem(409, 'otherEdition', `this cloud's cards are edition ${env.EDITION}'s`);
  const { p256dh, auth } = subscription.keys;
  if (!(await isOnCurve(base64UrlDecode(p256dh) ?? new Uint8Array(0)))) return problem(400, 'validation', 'keys.p256dh: not a point on P-256');
  const subId = await subscriptionId(subscription.endpoint);
  if (!perSubscription.take(subId, nowMs)) return rateLimited();
  if (cards.length === 0) return json({ ok: true, removed: await store.remove(subId) });
  await store.put({ subId, edition, endpoint: subscription.endpoint, p256dh, auth, cards: [...new Set(cards)], usedAtMs: nowMs });
  return json({ ok: true });
}

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
}

function json(body: unknown, status = 200, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
}

function problem(status: number, code: string, error: string, issues?: readonly unknown[]): Response {
  return json({ ok: false, code, error, ...(issues === undefined ? {} : { issues }) }, status);
}

function rateLimited(): Response {
  return problem(429, 'rateLimited', 'too many requests: try again in a minute');
}
