// The Worker's handlers for ordering through comandes (D401, D403, D404), after its Access check (route-table.ts says
// who may call each): the phones' public /ordering.json, cached at the edge, and Admin's API (api.ts), answered by the
// edition's GameRoom (room.ts).
import { ORDERING_CONFIG_MAX_AGE_S, ORDERING_CONFIG_PATH, type OrderingConfig } from '@quina/protocol';
import type { LinkAnswer, LinkSave, OrderingStatus } from './api.ts';
import type { OrderingRouteName } from './route-table.ts';

/** What these handlers call on the edition's GameRoom (its stub, game-room.ts › ordering through comandes). */
export interface OrderingRoomRpc {
  orderingLink(): Promise<LinkAnswer>;
  setOrderingLink(body: unknown): Promise<LinkSave>;
  orderingStatus(): Promise<OrderingStatus>;
  syncOrdering(): Promise<OrderingStatus>;
  orderingConfig(): Promise<OrderingConfig>;
}

/** Admin's link is a few hundred bytes. */
const MAX_LINK_BYTES = 4096;

export async function orderingRoute(name: OrderingRouteName, request: Request, ctx: ExecutionContext, room: OrderingRoomRpc): Promise<Response> {
  switch (name) {
    case 'orderingConfig':
      return orderingConfig(request, ctx, room);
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
 * per data centre; it does nothing on workers.dev) for ORDERING_CONFIG_MAX_AGE_S, as phones keep it, and only a miss wakes
 * the GameRoom. A saved link drops this data centre's copy at once (the tech's, likely the venue's too); elsewhere it
 * follows within that time.
 */
async function orderingConfig(request: Request, ctx: ExecutionContext, room: OrderingRoomRpc): Promise<Response> {
  const key = configCacheKey(request);
  const cached = await caches.default.match(key);
  if (cached) return cached;
  const response = new Response(JSON.stringify(await room.orderingConfig()), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${String(ORDERING_CONFIG_MAX_AGE_S)}`,
      'x-content-type-options': 'nosniff',
    },
  });
  ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}

/** One cache entry whatever the query string, so a query can't make the edge miss. */
const configCacheKey = (request: Request): Request => new Request(new URL(ORDERING_CONFIG_PATH, request.url).toString());

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; issue: string }> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_LINK_BYTES) return { ok: false, issue: `at most ${String(MAX_LINK_BYTES)} bytes` };
  const text = await request.text();
  if (text.length > MAX_LINK_BYTES) return { ok: false, issue: `at most ${String(MAX_LINK_BYTES)} bytes` };
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false, issue: 'not JSON' };
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
