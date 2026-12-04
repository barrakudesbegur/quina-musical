// The Worker's handlers for ordering through comandes (D401, D403, D404), after its Access check (route-table.ts says
// who may call each): the phones' public /ordering.json, cached at the edge and read from D1 (public-config-store.ts),
// never the GameRoom; and Admin's API (api.ts), answered by the edition's GameRoom (room.ts).
import { CARD_PRICES_MAX_AGE_S, CARD_PRICES_PATH, ORDERING_CONFIG_MAX_AGE_S, ORDERING_CONFIG_PATH, type CardPrices } from '@quina/protocol';
import type { LinkAnswer, LinkSave, OrderingStatus } from './api.ts';
import { readCappedBody } from './body.ts';
import { cardEntryPrices } from './comandes.ts';
import { devHostsOf } from './link.ts';
import { PublicConfigStore } from './public-config-store.ts';
import { servedConfig, type PublicOrderingConfig } from './public-config.ts';
import type { OrderingRouteName } from './route-table.ts';

/** What these handlers call on the edition's GameRoom (its stub, game-room.ts › ordering through comandes). */
export interface OrderingRoomRpc {
  orderingLink(): Promise<LinkAnswer>;
  setOrderingLink(body: unknown): Promise<LinkSave>;
  orderingStatus(): Promise<OrderingStatus>;
  syncOrdering(): Promise<OrderingStatus>;
}

/** What /ordering.json reads of the Worker's environment (wrangler.jsonc). */
export interface OrderingConfigEnv {
  /** D1 `quina-ordering`, whose `ordering_config` row the GameRoom keeps (public-config-store.ts). */
  ORDERING_DB: D1Database;
  /** The VAPID public key phones subscribe with; empty or absent, /ordering.json says `push: null`. */
  VAPID_PUBLIC_KEY?: string;
  /** `true` only under `wrangler dev` and the tests: comandes's mock on plain http at localhost (link.ts devHostsOf). */
  ORDERING_DEV_HOSTS?: string;
}

/** Admin's link is a few hundred bytes. */
const MAX_LINK_BYTES = 4096;

export async function orderingRoute(name: OrderingRouteName, request: Request, env: OrderingConfigEnv, ctx: ExecutionContext, room: OrderingRoomRpc): Promise<Response> {
  switch (name) {
    case 'orderingConfig':
      return orderingConfig(request, env, ctx);
    case 'cardPrices':
      return cardPrices(request, env, ctx);
    case 'orderingLink': {
      if (request.method === 'GET') return json(await room.orderingLink());
      const body = await readJson(request);
      if (!body.ok) return json({ ok: false, issues: [body.issue] }, 400);
      const saved = await room.setOrderingLink(body.value);
      if (saved.ok) ctx.waitUntil(caches.default.delete(configCacheKey(request)));
      return json(saved, saved.ok ? 200 : 400);
    }
    case 'orderingSync':
      return json(await room.syncOrdering());
    case 'orderingStatus':
      return json(await room.orderingStatus());
    default:
      return name satisfies never;
  }
}

/**
 * GET /ordering.json: hundreds of phones open the player on the night, so it is kept in the edge's cache (the Cache API,
 * per data centre, on the custom domain) for ORDERING_CONFIG_MAX_AGE_S, as phones keep it, and a miss reads
 * D1's row (one row read), never the GameRoom. No row yet is ordering off. D1 failing is 503, never cached, so a phone
 * keeps the config it has rather than hiding the bar corner. A saved link drops this data centre's copy at once (the
 * tech's, likely the venue's too), after the GameRoom has written the row; elsewhere it follows within that time.
 */
async function orderingConfig(request: Request, env: OrderingConfigEnv, ctx: ExecutionContext): Promise<Response> {
  const key = configCacheKey(request);
  const cached = await caches.default.match(key);
  if (cached) return cached;
  let stored: PublicOrderingConfig | null;
  try {
    stored = await new PublicConfigStore(env.ORDERING_DB).read();
  } catch (error) {
    console.error(`GET ${ORDERING_CONFIG_PATH}: D1's ordering_config could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return new Response('the ordering config could not be read now: try again', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '5' } });
  }
  const response = new Response(JSON.stringify(servedConfig(stored, env.VAPID_PUBLIC_KEY)), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${String(ORDERING_CONFIG_MAX_AGE_S)}`,
      'x-content-type-options': 'nosniff',
    },
  });
  ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}

/**
 * GET /card-prices.json: what each card costs players now, read from the current Game's comandes event's menu (protocol
 * card-prices.ts; comandes.ts cardEntryPrices), so the projector shows the bar's prices (the user, 4 Dec 2026: "make sure
 * they use the prices from comandes"). Any origin may read it (`Access-Control-Allow-Origin: *`): the projector pages on
 * the laptop's LAN are another origin, and nothing in it is private. Kept in the edge's cache for CARD_PRICES_MAX_AGE_S,
 * so the projectors and the show page ask comandes about twice a minute per data centre at most; no link (D1's row, as
 * /ordering.json reads it) is `linked: false`. D1 or comandes failing is 502, never cached: a screen then shows no price
 * rather than an old one (apps/stage/prices.ts).
 */
async function cardPrices(request: Request, env: OrderingConfigEnv, ctx: ExecutionContext): Promise<Response> {
  const key = new Request(new URL(CARD_PRICES_PATH, request.url).toString());
  const cached = await caches.default.match(key);
  if (cached) return cached;
  let stored: PublicOrderingConfig | null;
  try {
    stored = await new PublicConfigStore(env.ORDERING_DB).read();
  } catch (error) {
    console.error(`GET ${CARD_PRICES_PATH}: D1's ordering_config could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return publicJson({ error: 'the ordering link could not be read now' }, 502, null);
  }
  let body: CardPrices;
  if (stored?.enabled === true) {
    const read = await cardEntryPrices(fetch, stored, devHostsOf(env));
    if (!read.ok) {
      console.error(`GET ${CARD_PRICES_PATH}: comandes's menu: ${read.error}`);
      return publicJson({ error: 'comandes could not be read now' }, 502, null);
    }
    body = { linked: true, prices: read.prices };
  } else body = { linked: false };
  const response = publicJson(body, 200, CARD_PRICES_MAX_AGE_S);
  ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}

/** A public answer any origin may read; `maxAgeS` null: never kept. */
function publicJson(body: unknown, status: number, maxAgeS: number | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAgeS === null ? 'no-store' : `public, max-age=${String(maxAgeS)}`,
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    },
  });
}

/** One cache entry whatever the query string, so a query can't make the edge miss. */
const configCacheKey = (request: Request): Request => new Request(new URL(ORDERING_CONFIG_PATH, request.url).toString());

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; issue: string }> {
  const body = await readCappedBody(request, MAX_LINK_BYTES);
  if (body === null) return { ok: false, issue: `at most ${String(MAX_LINK_BYTES)} bytes` };
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(body));
    return { ok: true, value };
  } catch {
    return { ok: false, issue: 'not JSON' };
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
