// GET /api/laptop/key (D382): Access for its route as the Worker checks it (tokens signed with a local key pair, as in
// access.test.ts), then laptop-key.ts. A signed-in organizer gets the 302 to the app's callback; a service token, no
// login, a bad state or missing secrets never get the key; nothing of it may be cached or sent on as a Referer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { requireAccess, type AccessEnv } from '../../src/access.ts';
import { findRoute } from '../../src/domain/routes.ts';
import { LAPTOP_KEY_CALLBACK, laptopKey, type LaptopKeyEnv } from '../../src/laptop-key.ts';

const TEAM = 'https://quina-test.cloudflareaccess.com';
const AUD = 'aud-organizers';
const ID = 'laptop-token.access';
const SECRET = 's3cret-laptop-value';
const STATE = 'q0pS3iBnW1hXyZ-_abcdefghijklmnopqrstuvwxyzA';
const ORIGIN = 'https://quina.example';

const { publicKey, privateKey } = await generateKeyPair('RS256');
const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });

const token = (payload: JWTPayload): Promise<string> =>
  new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(TEAM).setAudience(AUD).setIssuedAt().setExpirationTime('5m').sign(privateKey);

const ENV: AccessEnv & LaptopKeyEnv = {
  CF_ACCESS_TEAM_DOMAIN: TEAM,
  CF_ACCESS_AUD: AUD,
  CF_ACCESS_EMAIL_DOMAIN: 'barrakudes.test',
  CF_ACCESS_SERVICE_TOKENS: `other.access, ${ID}`,
  LAPTOP_KEY_ID: ID,
  LAPTOP_KEY_SECRET: SECRET,
};

/** The Worker's path for this route: its Access rule, then the handler. */
async function get(jwt: string | undefined, o: { query?: string; env?: Partial<AccessEnv & LaptopKeyEnv>; origin?: string } = {}): Promise<Response> {
  const url = new URL(`${o.origin ?? ORIGIN}/api/laptop/key${o.query ?? `?state=${STATE}`}`);
  const route = findRoute(url.pathname);
  assert.ok(route?.access, 'the route needs Access');
  const env = { ...ENV, ...o.env };
  const who = await requireAccess(new Request(url, { headers: jwt ? { 'cf-access-jwt-assertion': jwt } : {} }), env, route.access, keys);
  return who instanceof Response ? who : laptopKey(url, env, who);
}

const callback = (res: Response): URL => new URL(res.headers.get('location') ?? '');

test('the route: people only, GET only', () => {
  assert.deepEqual(findRoute('/api/laptop/key'), { name: 'laptopKey', websocket: false, access: { people: true, services: false }, methods: ['GET'] });
  assert.equal(findRoute('/api/laptop/key/'), null);
  assert.equal(findRoute('/api/laptop'), null);
});

test('a signed-in organizer gets the 302 to the app with the state, the key, the cloud and who signed in', async () => {
  const res = await get(await token({ email: 'Ana@Barrakudes.test' }));
  assert.equal(res.status, 302);
  const to = callback(res);
  assert.equal(`${to.protocol}//${to.host}`, LAPTOP_KEY_CALLBACK);
  assert.equal(LAPTOP_KEY_CALLBACK, 'quinamusical-auth://key');
  assert.deepEqual(Object.fromEntries(to.searchParams), { state: STATE, id: ID, secret: SECRET, cloud: ORIGIN, by: 'ana@barrakudes.test' });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(await res.text(), '');
});

test('the cloud is the origin the organizer signed in at (wrangler dev: localhost)', async () => {
  const res = await laptopKey(new URL(`http://localhost:8787/api/laptop/key?state=${STATE}`), ENV, { kind: 'dev' });
  assert.equal(res.status, 302);
  assert.equal(callback(res).searchParams.get('cloud'), 'http://localhost:8787');
  assert.equal(callback(res).searchParams.get('by'), 'dev@localhost');
});

test('a service token never gets the key, even its own (the route and the handler both refuse it)', async () => {
  const res = await get(await token({ common_name: ID }));
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('location'), null);
  assert.doesNotMatch(await res.text(), new RegExp(SECRET));
  const direct = laptopKey(new URL(`${ORIGIN}/api/laptop/key?state=${STATE}`), ENV, { kind: 'service', clientId: ID });
  assert.equal(direct.status, 403);
  assert.equal(direct.headers.get('location'), null);
});

test('no login, someone not allowed, or a forged token: 403, no key', async () => {
  for (const res of [await get(undefined), await get(await token({ email: 'stranger@example.org' })), await get('not.a.jwt')]) {
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('location'), null);
    assert.doesNotMatch(await res.text(), new RegExp(SECRET));
  }
});

test('a missing or bad state: 400, no key', async () => {
  const jwt = await token({ email: 'ana@barrakudes.test' });
  for (const query of ['', '?state=', '?state=short', `?state=${STATE}%20`, `?state=${'a'.repeat(129)}`, `?state=${STATE.slice(0, 20)}%2Fx${STATE.slice(20)}`, '?state=<script>alert(1)</script>xxxxxx']) {
    const res = await get(jwt, { query });
    assert.equal(res.status, 400, query);
    assert.equal(res.headers.get('location'), null, query);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await res.text(), new RegExp(SECRET));
  }
});

test("missing secrets, or an id this cloud doesn't accept: 503, no key", async () => {
  const jwt = await token({ email: 'ana@barrakudes.test' });
  for (const env of [{ LAPTOP_KEY_ID: '' }, { LAPTOP_KEY_SECRET: undefined }, { LAPTOP_KEY_ID: ' ', LAPTOP_KEY_SECRET: ' ' }, { CF_ACCESS_SERVICE_TOKENS: 'other.access' }, { CF_ACCESS_SERVICE_TOKENS: undefined }]) {
    const res = await get(jwt, { env });
    assert.equal(res.status, 503, JSON.stringify(env));
    assert.equal(res.headers.get('location'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.doesNotMatch(await res.text(), new RegExp(SECRET));
  }
});
