// The load test's own Worker (quina-loadtest, loadtest/cloud.ts): the real Worker and the real GameRoom, from the same
// source, in a Worker of their own, so nothing here can reach edition 26 (another script's Durable Objects are another
// namespace). The phones' routes run exactly as in production. The only difference is who may use the private ones: no
// Cloudflare Access stands in front of this hostname, so a request with the run's key (`x-loadtest-key`, a secret made
// for the deploy) goes in through the dev bypass, which src/access.ts only opens for a localhost URL; without it those
// routes answer 403, as production does to a stranger.
import worker from '../src/worker.ts';

export { GameRoom } from '../src/worker.ts';

type LoadtestEnv = Env & { LOADTEST_KEY?: string };

export default {
  async fetch(request, env, ctx): Promise<Response> {
    // The Mac app's laptop link knows only an Access service token's headers: the run's key goes in its secret (tools/soak).
    const key = request.headers.get('x-loadtest-key') ?? request.headers.get('cf-access-client-secret');
    if (key === null) return READ_PATHS.has(new URL(request.url).pathname) ? countingReads(request, env, ctx) : worker.fetch(request, env, ctx);
    if (!env.LOADTEST_KEY || !(await sameText(key, env.LOADTEST_KEY))) return new Response('forbidden: not the load test\'s key\n', { status: 403 });
    const url = new URL(request.url);
    // The edge forgets both, as a data centre where no phone has asked for half a minute.
    if (url.pathname === '/loadtest/cold') {
      await Promise.all([...READ_PATHS].map((path) => caches.default.delete(new Request(new URL(path, url)))));
      return Response.json({ ok: true });
    }
    url.protocol = 'http:';
    url.host = 'localhost';
    return worker.fetch(new Request(url, request) as Parameters<typeof worker.fetch>[0], { ...env, ACCESS_DEV: 'true' }, ctx);
  },
} satisfies ExportedHandler<LoadtestEnv>;

/** What phones ask that reads something behind the edge's cache: D1, and for the prices comandes's menu after it. */
const READ_PATHS = new Set(['/card-prices.json', '/ordering.json']);
/** This cloud has no link to comandes, so its read of D1 takes as long as the two together would. */
const READ_MS = 200;

/** The real route, its answer marked `x-loadtest-read` when this request was the one that read (not the cache's, not another's). */
async function countingReads(request: Parameters<typeof worker.fetch>[0], env: LoadtestEnv, ctx: ExecutionContext): Promise<Response> {
  let read = false;
  const prepare = (sql: string): unknown => ({
    bind: (...values: unknown[]) => ({
      first: async () => {
        read = true;
        await new Promise((resolve) => setTimeout(resolve, READ_MS));
        return env.ORDERING_DB.prepare(sql).bind(...values).first();
      },
    }),
  });
  const answer = await worker.fetch(request, { ...env, ORDERING_DB: { prepare } as D1Database }, ctx);
  if (!read) return answer;
  const marked = new Response(answer.body, answer);
  marked.headers.set('x-loadtest-read', '1');
  return marked;
}

async function sameText(a: string, b: string): Promise<boolean> {
  const digest = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return crypto.subtle.timingSafeEqual(await digest(a), await digest(b));
}
