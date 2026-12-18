// Cloudflare Access: fail-closed, multi-AUD, people by email list or domain, service tokens by allow-list, the dev
// bypass on localhost only, and each route lets in only who it should. Tokens are signed with a local key pair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { crossSiteProblem, requireAccess, type AccessEnv, type AccessIdentity, type AccessRule } from '../../src/access.ts';
import { ROUTES, findRoute, syncTarget } from '../../src/domain/routes.ts';

const TEAM = 'https://quina-test.cloudflareaccess.com';
const AUD_APP = 'aud-app';
const AUD_PREVIEW = 'aud-preview';
const PEOPLE: AccessRule = { people: true, services: false };
const SERVICES: AccessRule = { people: false, services: true };

const { publicKey, privateKey } = await generateKeyPair('RS256');
const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
const other = await generateKeyPair('RS256');

async function token(payload: JWTPayload, { aud = AUD_APP, iss = TEAM, key = privateKey, expiresIn = '5m' } = {}): Promise<string> {
  return new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(expiresIn).sign(key);
}

const env: AccessEnv = {
  CF_ACCESS_TEAM_DOMAIN: TEAM,
  CF_ACCESS_AUD: `${AUD_APP}, ${AUD_PREVIEW}`,
  CF_ACCESS_EMAILS: 'Organizer@Example.org',
  CF_ACCESS_EMAIL_DOMAIN: 'barrakudes.test',
  CF_ACCESS_SERVICE_TOKENS: 'laptop-token.access',
};

function request(jwt?: string, url = 'https://quina.example/api/export'): Request {
  return new Request(url, { headers: jwt ? { 'cf-access-jwt-assertion': jwt } : {} });
}

async function check(jwt: string | undefined, rule: AccessRule, overrides: Partial<AccessEnv> = {}, url?: string): Promise<AccessIdentity | number> {
  const result = await requireAccess(request(jwt, url), { ...env, ...overrides }, rule, keys);
  return result instanceof Response ? result.status : result;
}

test('people pass by email list or domain, on people routes only', async () => {
  assert.deepEqual(await check(await token({ email: 'organizer@example.org' }), PEOPLE), { kind: 'person', email: 'organizer@example.org' });
  assert.deepEqual(await check(await token({ email: 'Ana@Barrakudes.test' }), PEOPLE), { kind: 'person', email: 'ana@barrakudes.test' });
  assert.equal(await check(await token({ email: 'stranger@example.org' }), PEOPLE), 403);
  assert.equal(await check(await token({ email: 'organizer@example.org' }), SERVICES), 403, 'a person on the laptop route');
  assert.equal(await check(await token({ email: 'ana@notbarrakudes.test' }), PEOPLE), 403, 'the domain must match exactly');
});

test('with no email list or domain configured, no person passes (fail closed)', async () => {
  const jwt = await token({ email: 'organizer@example.org' });
  assert.equal(await check(jwt, PEOPLE, { CF_ACCESS_EMAILS: '', CF_ACCESS_EMAIL_DOMAIN: '' }), 403);
});

test('service tokens pass by client ID allow-list, on service routes only', async () => {
  assert.deepEqual(await check(await token({ common_name: 'laptop-token.access' }), SERVICES), { kind: 'service', clientId: 'laptop-token.access' });
  assert.equal(await check(await token({ common_name: 'other.access' }), SERVICES), 403);
  assert.equal(await check(await token({ common_name: 'laptop-token.access' }), PEOPLE), 403, 'the laptop on an admin route');
  assert.equal(await check(await token({ common_name: 'laptop-token.access' }), SERVICES, { CF_ACCESS_SERVICE_TOKENS: '' }), 403);
});

test('any of the configured AUDs is accepted; anything else about the token is refused', async () => {
  const person = { email: 'organizer@example.org' };
  assert.equal(typeof (await check(await token(person, { aud: AUD_PREVIEW }), PEOPLE)), 'object');
  assert.equal(await check(await token(person, { aud: 'aud-other' }), PEOPLE), 403);
  assert.equal(await check(await token(person, { iss: 'https://evil.cloudflareaccess.com' }), PEOPLE), 403);
  assert.equal(await check(await token(person, { key: other.privateKey }), PEOPLE), 403, 'signed by another key');
  assert.equal(await check(await token(person, { expiresIn: '-1m' }), PEOPLE), 403, 'expired');
  assert.equal(await check(await token({}), PEOPLE), 403, 'no identity');
  assert.equal(await check(undefined, PEOPLE), 403, 'no token');
  assert.equal(await check('not.a.jwt', PEOPLE), 403);
});

test('without a team domain or an AUD, everything is refused (fail closed)', async () => {
  const jwt = await token({ email: 'organizer@example.org' });
  assert.equal(await check(jwt, PEOPLE, { CF_ACCESS_TEAM_DOMAIN: '' }), 403);
  assert.equal(await check(jwt, PEOPLE, { CF_ACCESS_AUD: ' , ' }), 403);
});

test('the dev bypass works on localhost only', async () => {
  assert.deepEqual(await check(undefined, PEOPLE, { ACCESS_DEV: 'true' }, 'http://localhost:8787/api/export'), { kind: 'dev' });
  assert.deepEqual(await check(undefined, SERVICES, { ACCESS_DEV: 'true' }, 'http://127.0.0.1:8787/ws/show'), { kind: 'dev' });
  assert.equal(await check(undefined, PEOPLE, { ACCESS_DEV: 'true' }, 'https://quina-cloud.example.workers.dev/api/export'), 403);
  assert.equal(await check(undefined, PEOPLE, { ACCESS_DEV: 'yes' }, 'http://localhost:8787/api/export'), 403, 'only the exact value');
});

test('a browser request that changes something must come from this origin (CSRF), whoever signed in', async () => {
  const url = 'https://quina.barrakudesbegur.org/api/plan';
  const call = async (init: RequestInit, jwt?: string, overrides: Partial<AccessEnv> = {}, at = url): Promise<AccessIdentity | number> => {
    const headers = new Headers(init.headers);
    if (jwt) headers.set('cf-access-jwt-assertion', jwt);
    const result = await requireAccess(new Request(at, { ...init, headers }), { ...env, ...overrides }, { people: true, services: true }, keys);
    return result instanceof Response ? result.status : result;
  };
  const person = await token({ email: 'organizer@example.org' });
  const laptop = await token({ common_name: 'laptop-token.access' });
  const signedIn = { kind: 'person', email: 'organizer@example.org' };
  // A form on another site posting with the organizer's Access cookie: refused before anything else.
  const crossSite = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' };
  assert.equal(await call({ method: 'POST', headers: crossSite, body: 'x=1' }, person), 403);
  assert.equal(await call({ method: 'PUT', headers: { 'sec-fetch-site': 'same-site', origin: 'https://fitxes.barrakudesbegur.org' } }, person), 403, 'a sibling subdomain');
  assert.equal(await call({ method: 'DELETE', headers: { origin: 'https://evil.example' } }, person), 403, 'an older browser: Origin alone');
  assert.equal(await call({ method: 'POST', headers: { origin: 'null' } }, person), 403, 'a sandboxed page');
  assert.equal(await call({ method: 'PUT', headers: { 'sec-fetch-site': 'none' } }, person), 403);
  // Even the dev bypass checks it.
  assert.equal(await call({ method: 'POST', headers: crossSite }, undefined, { ACCESS_DEV: 'true' }, 'http://localhost:8787/api/plan'), 403);
  // The console's and Admin's own requests (same origin) pass; GET and HEAD are never refused for it.
  assert.deepEqual(await call({ method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', origin: 'https://quina.barrakudesbegur.org' } }, person), signedIn);
  assert.deepEqual(await call({ method: 'POST', headers: { origin: 'https://quina.barrakudesbegur.org' } }, person), signedIn);
  assert.deepEqual(await call({ method: 'GET', headers: { 'sec-fetch-site': 'cross-site' } }, person), signedIn);
  assert.equal(crossSiteProblem(new Request(url, { method: 'HEAD', headers: { origin: 'https://evil.example' } })), null);
  // The laptop's link, the Mac app and the tools send neither header, with the service token: they pass.
  assert.deepEqual(await call({ method: 'PUT' }, laptop), { kind: 'service', clientId: 'laptop-token.access' });
  assert.deepEqual(await call({ method: 'POST' }, undefined, { ACCESS_DEV: 'true' }, 'http://localhost:8787/api/plan'), { kind: 'dev' });
});

test('routes: phones, health and the Mac app’s links are public, the laptop needs its service token, admin routes need a person', () => {
  assert.equal(findRoute('/feed')?.access, null);
  assert.equal(findRoute('/api/health')?.access, null);
  assert.deepEqual(findRoute('/ws/show')?.access, SERVICES);
  assert.deepEqual(findRoute('/api/export')?.access, PEOPLE);
  assert.deepEqual(findRoute('/api/stats')?.access, { people: true, services: true }, 'counts only: the preflight reads the daily usage');
  assert.deepEqual(findRoute('/api/plan')?.access, { people: true, services: true }, 'a spare laptop reads the plan; the edition tool saves it (D116)');
  assert.deepEqual(findRoute('/api/media')?.access, { people: true, services: true }, "the edition tool uploads the sponsors' logos");
  assert.deepEqual(findRoute(`/api/media/${'0'.repeat(32)}.jxl`)?.access, { people: true, services: true });
  assert.deepEqual(findRoute('/api/ping')?.access, { people: true, services: true }, 'the preflight signs in with the laptop token');
  assert.deepEqual(findRoute('/api/games')?.access, { people: true, services: true }, "the Mac app's start sheet lists the cloud's Games (D633)");
  assert.deepEqual(findRoute('/api/resume')?.access, { people: true, services: true }, "the Mac app's start sheet takes one over (D633)");
  assert.deepEqual(findRoute('/api/review/2026')?.access, { people: true, services: true }, "the Mac app's review saves with the laptop's key (D630)");
  assert.deepEqual(findRoute('/api/review/2026/hooks/12')?.methods, ['GET', 'POST']);
  assert.equal(findRoute('/api/review/2026/hooks/0'), null);
  assert.equal(findRoute('/api/review/../x'), null);
  assert.equal(findRoute('/'), null);
  assert.equal(findRoute('/toString'), null, 'no prototype keys');
  assert.equal(findRoute('/feed/'), null);
  // The media sync (D248): blobs, manifests, the list and the prune are the laptop token's only, never public.
  for (const path of ['/api/sync', '/api/sync/blobs', `/api/sync/blobs/${'a'.repeat(64)}`, '/api/sync/manifests/2026', '/api/sync/prune']) assert.deepEqual(findRoute(path)?.access, SERVICES, path);
  for (const path of ['/api/sync/', '/api/sync/blobs/', `/api/sync/blobs/${'A'.repeat(64)}`, '/api/sync/2026/manifest', '/api/sync/2026/file', '/api/sync/manifests/2026.json', '/blobs/x', '/manifests/2026.json']) assert.equal(findRoute(path), null, path);
  assert.deepEqual(syncTarget(`/api/sync/blobs/${'a'.repeat(64)}`), { resource: 'blob', sha256: 'a'.repeat(64) });
  assert.deepEqual(syncTarget('/api/sync/manifests/2026'), { resource: 'manifest', repertoire: '2026' });
  assert.deepEqual([syncTarget('/api/sync'), syncTarget('/api/sync/blobs'), syncTarget('/api/sync/prune')], [{ resource: 'overview' }, { resource: 'blobs' }, { resource: 'prune' }]);
  const open = Object.entries(ROUTES).filter(([, r]) => r.access === null).map(([path]) => path);
  assert.equal(findRoute('/ws/projector')?.websocket, true);
  // The Mac app's download and Sparkle feed (D379): redirects to GitHub, for anyone; nothing else under /mac/.
  for (const path of ['/mac/QuinaMusical.dmg', '/mac/appcast.xml']) assert.deepEqual([findRoute(path)?.name, findRoute(path)?.access], ['macRelease', null], path);
  for (const path of ['/mac', '/mac/', '/mac/QuinaMusical.dmg/', '/mac/appcast.xml.sig']) assert.equal(findRoute(path), null, path);
  // /ordering.json: the phones' comandes link (D401, D404), nothing secret in it (ordering/route-table.ts).
  // /card-prices.json: the cards' prices on comandes's menu, for the projectors (the user, 4 Dec 2026).
  assert.deepEqual(open.sort(), ['/api/health', '/card-prices.json', '/feed', '/mac/QuinaMusical.dmg', '/mac/appcast.xml', '/ordering.json', '/ws/projector'], 'nothing else is public (the online projector: U249, no login)');
});
