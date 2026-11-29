// The Mac app's cloud key by one organizers' sign-in (D382, D385). The app opens GET /api/laptop/key?state=… in an
// ephemeral web session; Access asks for the organizers' Google login (the same as Admin's); behind it, this hands the
// app the laptop's existing service token (quina-laptop) by a redirect to the app's own scheme, which the web session
// catches and never shows. No token is made here: the id and secret are two Worker secrets holding that token's values.
// Pure (no Workers runtime), so it is tested in Node with signed Access tokens (test/node/laptop-key.test.ts).
import { list, type AccessIdentity } from './access.ts';

/** The secrets: `wrangler secret put LAPTOP_KEY_ID` and `LAPTOP_KEY_SECRET` (the quina-laptop token's), or .dev.vars. */
export interface LaptopKeyEnv {
  LAPTOP_KEY_ID?: string;
  LAPTOP_KEY_SECRET?: string;
  /** access.ts's: the service tokens' client IDs the Worker accepts. The key is handed out only when it is one. */
  CF_ACCESS_SERVICE_TOKENS?: string;
}

/** The app's callback (ASWebAuthenticationSession's callback scheme): `quinamusical-auth://key?…`. */
export const LAPTOP_KEY_CALLBACK = 'quinamusical-auth://key';

/** The app's random state: base64url, as the app makes it (32 bytes → 43 characters). */
const STATE = /^[A-Za-z0-9_-]{16,128}$/;

/** Never cached anywhere, and the callback URL (with the secret) never sent on as a Referer. */
const HEADERS = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } as const;

const text = (status: number, body: string): Response =>
  new Response(`${body}\n`, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...HEADERS } });

/**
 * The answer to GET /api/laptop/key for someone Access let in (the route is people-only; a service token is refused here
 * too). A 302 to the app's callback with the state it sent, the token's id and secret, this cloud's origin and who signed
 * in; 400 for a bad state; 503 while the secrets are missing or name a token the Worker doesn't accept (so it never
 * hands out a key the cloud would refuse). Nothing here is logged.
 */
export function laptopKey(url: URL, env: LaptopKeyEnv, identity: AccessIdentity): Response {
  if (identity.kind === 'service') return text(403, 'forbidden: only an organizer signs a laptop in');
  const state = url.searchParams.get('state') ?? '';
  if (!STATE.test(state)) return text(400, 'state: 16 to 128 characters of A-Z, a-z, 0-9, - and _');
  const id = env.LAPTOP_KEY_ID?.trim() ?? '';
  const secret = env.LAPTOP_KEY_SECRET?.trim() ?? '';
  if (!id || !secret) return text(503, 'the laptop key is not configured (LAPTOP_KEY_ID, LAPTOP_KEY_SECRET)');
  if (!list(env.CF_ACCESS_SERVICE_TOKENS).includes(id)) return text(503, 'the laptop key is not a service token this cloud accepts (CF_ACCESS_SERVICE_TOKENS)');
  const by = identity.kind === 'person' ? identity.email : 'dev@localhost';
  const query = new URLSearchParams({ state, id, secret, cloud: url.origin, by });
  return new Response(null, { status: 302, headers: { location: `${LAPTOP_KEY_CALLBACK}?${query}`, ...HEADERS } });
}
