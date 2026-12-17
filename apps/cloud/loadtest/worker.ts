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
    const key = request.headers.get('x-loadtest-key');
    if (key === null) return worker.fetch(request, env, ctx);
    if (!env.LOADTEST_KEY || !(await sameText(key, env.LOADTEST_KEY))) return new Response('forbidden: not the load test\'s key\n', { status: 403 });
    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'localhost';
    return worker.fetch(new Request(url, request) as Parameters<typeof worker.fetch>[0], { ...env, ACCESS_DEV: 'true' }, ctx);
  },
} satisfies ExportedHandler<LoadtestEnv>;

async function sameText(a: string, b: string): Promise<boolean> {
  const digest = (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return crypto.subtle.timingSafeEqual(await digest(a), await digest(b));
}
