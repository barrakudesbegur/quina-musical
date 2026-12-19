// The Worker's handlers for ordering through comandes (D401, D403, D404), after its Access check (route-table.ts says
// who may call each): the phones' public /ordering.json, cached at the edge and read from D1 (public-config-store.ts),
// never the GameRoom; and Admin's API (api.ts), answered by the edition's GameRoom (room.ts).
import { CARD_PRICES_MAX_AGE_S, CARD_PRICES_PATH, ORDERING_CONFIG_MAX_AGE_S, ORDERING_CONFIG_PATH, type CardPrices } from '@quina/protocol';
import type { Choices, LinkAnswer, LinkSave, OrderingStatus } from './api.ts';
import { readCappedBody } from './body.ts';
import { cardEntryPrices, entryChoices, eventChoices, isSecretKey } from './comandes.ts';
import { ORDERING } from './config.ts';
import { COMANDES_API_BASES, COMANDES_CLIENT_KEYS, devHostsOf } from './link.ts';
import { PublicConfigStore } from './public-config-store.ts';
import { servedConfig, type PublicOrderingConfig } from './public-config.ts';
import type { OrderingRouteName } from './route-table.ts';
import { COMANDES_ENVIRONMENTS, comandesSecret, type ComandesSecretsEnv } from './secrets.ts';
import { SharedReads, type SharedAnswer } from './shared-read.ts';

/** What these handlers call on the edition's GameRoom (its stub, game-room.ts › ordering through comandes). */
export interface OrderingRoomRpc {
  orderingLink(): Promise<LinkAnswer>;
  setOrderingLink(body: unknown): Promise<LinkSave>;
  orderingStatus(): Promise<OrderingStatus>;
  syncOrdering(): Promise<OrderingStatus>;
}

/** What /ordering.json reads of the Worker's environment (wrangler.jsonc). */
export interface OrderingConfigEnv extends ComandesSecretsEnv {
  /** D1 `quina-ordering`, whose `ordering_config` row the GameRoom keeps (public-config-store.ts). */
  ORDERING_DB: D1Database;
  /** The VAPID public key phones subscribe with; empty or absent, /ordering.json says `push: null`. */
  VAPID_PUBLIC_KEY?: string;
  /** `true` only under `wrangler dev` and the tests: comandes's mock on plain http at localhost (link.ts devHostsOf). */
  ORDERING_DEV_HOSTS?: string;
}

/** Admin's link is a few hundred bytes. */
const MAX_LINK_BYTES = 4096;
/** The phones' two public reads, each read once for all who ask meanwhile. Those waiting give up only past comandes's own time limit. */
const READS = new SharedReads(ORDERING.requestTimeoutMs + 1_000);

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
      if (saved.ok) {
        // Both follow the link: a read of the old one still under way is never kept either.
        for (const path of [ORDERING_CONFIG_PATH, CARD_PRICES_PATH]) {
          const key = edgeKey(request, path);
          READS.forget(key.url);
          ctx.waitUntil(caches.default.delete(key));
        }
      }
      return json(saved, saved.ok ? 200 : 400);
    }
    case 'orderingSync':
      return json(await room.syncOrdering());
    case 'orderingStatus':
      return json(await room.orderingStatus());
    case 'orderingChoices':
      return orderingChoices(request, env);
    default:
      return name satisfies never;
  }
}

/**
 * A public file of the phones': this data centre's copy, else read once for everyone asking meanwhile (shared-read.ts)
 * and kept if it's a 200. One cache entry whatever the query string, so a query can't make the edge miss.
 */
async function atEdge(request: Request, ctx: ExecutionContext, path: string, read: () => Promise<SharedAnswer>, late: SharedAnswer): Promise<Response> {
  const key = edgeKey(request, path);
  const cached = await caches.default.match(key);
  if (cached) return cached;
  const answer = await READS.get(key.url, read, {
    keep: (kept) => caches.default.put(key, new Response(kept.body, { status: kept.status, headers: kept.headers })),
    late,
    waitUntil: (promise) => {
      ctx.waitUntil(promise);
    },
  });
  return new Response(answer.body, { status: answer.status, headers: answer.headers });
}

const edgeKey = (request: Request, path: string): Request => new Request(new URL(path, request.url).toString());

const CONFIG_FAILED: SharedAnswer = {
  status: 503,
  body: 'the ordering config could not be read now: try again',
  headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '5' },
};

/**
 * GET /ordering.json: hundreds of phones open the player on the night, so it is kept in the edge's cache (the Cache API,
 * per data centre, on the custom domain) for ORDERING_CONFIG_MAX_AGE_S, as phones keep it, and a miss reads
 * D1's row (one row read, shared by those asking meanwhile), never the GameRoom. No row yet is ordering off. D1 failing is 503, never cached, so a phone
 * keeps the config it has rather than hiding the bar corner. A saved link drops this data centre's copy at once (the
 * tech's, likely the venue's too), after the GameRoom has written the row; elsewhere it follows within that time.
 */
function orderingConfig(request: Request, env: OrderingConfigEnv, ctx: ExecutionContext): Promise<Response> {
  const read = async (): Promise<SharedAnswer> => {
    try {
      const stored = await new PublicConfigStore(env.ORDERING_DB).read();
      return publicJson(servedConfig(stored, env.VAPID_PUBLIC_KEY), 200, ORDERING_CONFIG_MAX_AGE_S);
    } catch (error) {
      console.error(`GET ${ORDERING_CONFIG_PATH}: D1's ordering_config could not be read: ${error instanceof Error ? error.message : String(error)}`);
      return CONFIG_FAILED;
    }
  };
  return atEdge(request, ctx, ORDERING_CONFIG_PATH, read, CONFIG_FAILED);
}

/**
 * GET /card-prices.json: what each card costs players now, read from the current Game's comandes event's menu (protocol
 * card-prices.ts; comandes.ts cardEntryPrices), so the projector shows the bar's prices (the user, 4 Dec 2026: "make sure
 * they use the prices from comandes"). Same origin only: the laptop's screens ask their relay, which forwards here
 * (apps/show/relay/card-prices.ts). Kept in the edge's cache for CARD_PRICES_MAX_AGE_S,
 * so the phones, the projectors and the show page ask comandes about twice a minute per data centre, and a room asking
 * as a Break begins asks it once (shared-read.ts); no link (D1's row, as
 * /ordering.json reads it) is `linked: false`. D1 or comandes failing is 502, never cached: a screen then shows no price
 * rather than an old one (apps/stage/prices.ts).
 */
function cardPrices(request: Request, env: OrderingConfigEnv, ctx: ExecutionContext): Promise<Response> {
  const read = async (): Promise<SharedAnswer> => {
    let stored: PublicOrderingConfig | null;
    try {
      stored = await new PublicConfigStore(env.ORDERING_DB).read();
    } catch (error) {
      console.error(`GET ${CARD_PRICES_PATH}: D1's ordering_config could not be read: ${error instanceof Error ? error.message : String(error)}`);
      return publicJson({ error: 'the ordering link could not be read now' }, 502, null);
    }
    if (stored?.enabled !== true) return publicJson({ linked: false } satisfies CardPrices, 200, CARD_PRICES_MAX_AGE_S);
    const prices = await cardEntryPrices(fetch, stored, devHostsOf(env));
    if (prices.ok) return publicJson({ linked: true, prices: prices.prices } satisfies CardPrices, 200, CARD_PRICES_MAX_AGE_S);
    console.error(`GET ${CARD_PRICES_PATH}: comandes's menu: ${prices.error}`);
    return publicJson({ error: 'comandes could not be read now' }, 502, null);
  };
  return atEdge(request, ctx, CARD_PRICES_PATH, read, publicJson({ error: 'comandes did not answer in time' }, 502, null));
}

/** A public answer; `maxAgeS` null: never kept. */
function publicJson(body: unknown, status: number, maxAgeS: number | null): SharedAnswer {
  return {
    status,
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAgeS === null ? 'no-store' : `public, max-age=${String(maxAgeS)}`,
      'x-content-type-options': 'nosniff',
    },
  };
}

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

const EVENT_ID = /^evt_[0-9a-z]{26}$/u;

/**
 * GET /api/ordering/choices?environment=…[&eventId=…]: the environment's events (with its secret key) and, for an
 * event, its menu entries players see (with quina's client key there), so Admin picks both by name. 400 for an unknown
 * environment or a malformed event id; comandes failing is a 200 that says so, per part.
 */
async function orderingChoices(request: Request, env: OrderingConfigEnv): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const environment = COMANDES_ENVIRONMENTS.find((e) => e === query.get('environment'));
  const eventId = query.get('eventId');
  if (environment === undefined || (eventId !== null && !EVENT_ID.test(eventId))) return json({ ok: false, issues: ['environment: production or staging; eventId: evt_…'] }, 400);
  const apiBase = COMANDES_API_BASES[environment];
  const clientKey = COMANDES_CLIENT_KEYS[environment];
  const secretKey = comandesSecret(env, environment, 'secretKey');
  const [events, menu] = await Promise.all([
    secretKey !== null && isSecretKey(secretKey) ? eventChoices(fetch, apiBase, secretKey, devHostsOf(env)) : Promise.resolve({ ok: false as const, error: 'no secret key' }),
    eventId === null ? Promise.resolve(null) : entryChoices(fetch, apiBase, eventId, { clientKey }),
  ]);
  const answer: Choices = { events, menu };
  return json(answer);
}
