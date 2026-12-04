// The laptop's cloud credentials (D382), piece by piece: the key the app sends wins over a developer's `.env.link`
// (the code's apps/cloud/.env.link, else the data root's), what the children get in their env, what /api/ping's answer
// means (a redirect to the login is a refusal), and the setup step it makes. The supervisor end to end:
// cloud-key-supervisor.test.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readAppInbound } from '@quina/protocol';
import {
  CLOUD_ORIGIN, accessHeaders, cloudKeyFact, cloudOriginProblem, cloudVars, credentials, envLinkFile, keyAnswer, pingKey, readCloudKey, readEnvLink,
  showUrlOf, signInUrl,
} from './cloud-key.ts';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-key-'));
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const ENV = 'QUINA_CLOUD_URL=wss://quina.barrakudesbegur.org/ws/show\nCF_ACCESS_CLIENT_ID=file.access\nCF_ACCESS_CLIENT_SECRET=file-secret\n';
const KEY = { id: 'key.access', secret: 'key-secret', cloud: 'https://quina.barrakudesbegur.org', by: 'ana@barrakudesbegur.org' };

test('the sign-in is at the one cloud, its people-only route', () => {
  assert.equal(CLOUD_ORIGIN, 'https://quina.barrakudesbegur.org');
  assert.equal(signInUrl(CLOUD_ORIGIN), 'https://quina.barrakudesbegur.org/api/laptop/key');
  assert.equal(cloudOriginProblem(CLOUD_ORIGIN), null);
  assert.equal(cloudOriginProblem('http://localhost:8787'), null, 'wrangler dev, for verify runs');
  assert.equal(cloudOriginProblem('http://127.0.0.1:5541'), null);
  for (const bad of ['http://quina.barrakudesbegur.org', 'https://quina.barrakudesbegur.org/', 'https://x.org/api', 'ftp://x.org', 'quina', '']) assert.notEqual(cloudOriginProblem(bad), null, bad);
});

test('the key from the app: four strings and a cloud it would talk to, or nothing', () => {
  assert.deepEqual(readCloudKey(KEY), KEY);
  assert.equal(readCloudKey(null), null);
  assert.equal(readCloudKey({ ...KEY, secret: '' }), null);
  assert.equal(readCloudKey({ ...KEY, cloud: 'http://evil.example' }), null);
  assert.equal(readCloudKey({ ...KEY, by: 5 as unknown as string }), null);
  // On the socket: `cloudKey` with a key or null; anything else isn't a message.
  assert.deepEqual(readAppInbound(JSON.stringify({ type: 'cloudKey', key: KEY })), { type: 'cloudKey', key: KEY });
  assert.deepEqual(readAppInbound(JSON.stringify({ type: 'cloudKey', key: null })), { type: 'cloudKey', key: null });
  assert.equal(readAppInbound(JSON.stringify({ type: 'cloudKey' })), null);
  assert.equal(readAppInbound(JSON.stringify({ type: 'cloudKey', key: { id: 'x' } })), null);
});

test(".env.link: all three keys, or it is incomplete; the code's apps/cloud/.env.link, else the data root's", () => {
  const dir = scratch();
  assert.deepEqual(readEnvLink(path.join(dir, 'none')), { ok: false, problem: 'missing' });
  write(path.join(dir, 'half'), 'QUINA_CLOUD_URL=wss://x/ws/show\n');
  assert.deepEqual(readEnvLink(path.join(dir, 'half')), { ok: false, problem: 'incomplete' });
  write(path.join(dir, 'good'), ENV);
  assert.deepEqual(readEnvLink(path.join(dir, 'good')), { ok: true, cloudUrl: 'wss://quina.barrakudesbegur.org/ws/show', id: 'file.access', secret: 'file-secret' });
  // A checkout without QUINA_ROOT: the code's, as the CLIs read it. The app: its code never has one, so the data root's.
  const checkout = scratch();
  assert.equal(envLinkFile(checkout, checkout), path.join(checkout, 'apps', 'cloud', '.env.link'));
  const app = scratch();
  const root = scratch();
  assert.equal(envLinkFile(app, root), path.join(root, '.env.link'));
  // A checkout run with QUINA_ROOT: the checkout's own file still wins.
  write(path.join(checkout, 'apps', 'cloud', '.env.link'), ENV);
  assert.equal(envLinkFile(checkout, root), path.join(checkout, 'apps', 'cloud', '.env.link'));
});

test('the key wins over .env.link; the children get the key in their env, the WebSocket address from its cloud', () => {
  const dir = scratch();
  const file = path.join(dir, '.env.link');
  write(file, ENV);
  const withKey = credentials(KEY, file);
  assert.deepEqual(withKey, { source: 'key', origin: KEY.cloud, id: KEY.id, secret: KEY.secret, by: KEY.by });
  assert.deepEqual(cloudVars(withKey), { QUINA_CLOUD_URL: 'wss://quina.barrakudesbegur.org/ws/show', CF_ACCESS_CLIENT_ID: 'key.access', CF_ACCESS_CLIENT_SECRET: 'key-secret' });
  assert.deepEqual(accessHeaders(withKey), { 'CF-Access-Client-Id': 'key.access', 'CF-Access-Client-Secret': 'key-secret' });
  const fromFile = credentials(null, file);
  assert.equal(fromFile.source, 'file');
  assert.deepEqual(cloudVars(fromFile), { QUINA_CLOUD_URL: 'wss://quina.barrakudesbegur.org/ws/show', CF_ACCESS_CLIENT_ID: 'file.access', CF_ACCESS_CLIENT_SECRET: 'file-secret' });
  const none = credentials(null, path.join(dir, 'missing'));
  assert.deepEqual(none, { source: null, problem: 'missing' });
  assert.deepEqual(cloudVars(none), {});
  assert.deepEqual(accessHeaders(none), {});
  assert.equal(showUrlOf('http://localhost:8787'), 'ws://localhost:8787/ws/show');
});

test("/api/ping's answer: 200 ok; 401, 403 or Access's redirect to the login refused; anything else not known", () => {
  assert.equal(keyAnswer(200), 'ok');
  for (const s of [401, 403, 302, 301, 303, 307]) assert.equal(keyAnswer(s), 'refused', String(s));
  for (const s of [0, 500, 502, 503, 404, 429]) assert.equal(keyAnswer(s), 'unknown', String(s));
});

test('the step: linked by the key until /api/ping refuses it; by .env.link; or not', () => {
  const dir = scratch();
  write(path.join(dir, '.env.link'), ENV);
  assert.deepEqual(cloudKeyFact(credentials(KEY, path.join(dir, '.env.link')), 'unknown'),
    { step: 'cloudKey', done: true, source: 'key', cloudHost: 'quina.barrakudesbegur.org', by: KEY.by, problem: null });
  assert.deepEqual(cloudKeyFact(credentials(KEY, path.join(dir, 'none')), 'refused'),
    { step: 'cloudKey', done: false, source: 'key', cloudHost: 'quina.barrakudesbegur.org', by: KEY.by, problem: 'refused' });
  assert.deepEqual(cloudKeyFact(credentials(null, path.join(dir, '.env.link')), 'refused'),
    { step: 'cloudKey', done: true, source: 'file', cloudHost: 'quina.barrakudesbegur.org', by: null, problem: null }, "a refused file is the cloud light's to say");
  write(path.join(dir, 'half'), 'CF_ACCESS_CLIENT_ID=x\n');
  assert.deepEqual(cloudKeyFact(credentials(null, path.join(dir, 'half')), 'unknown'),
    { step: 'cloudKey', done: false, source: null, cloudHost: null, by: null, problem: 'incomplete' });
});

test('pingKey asks /api/ping with the key and never follows the login redirect', async (t) => {
  const seen: (string | undefined)[] = [];
  let answer = 200;
  const server = http.createServer((req, res) => {
    seen.push(req.headers['cf-access-client-id'] as string | undefined);
    if (answer === 302) res.writeHead(302, { location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login' }).end();
    else res.writeHead(answer, { 'content-type': 'application/json' }).end('{}');
  });
  // A port of its own (a fixed one collided with another copy of the suite running at the same time).
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const key = { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, id: 'key.access', secret: 'key-secret' };
  assert.equal(await pingKey(key), 'ok');
  answer = 302;
  assert.equal(await pingKey(key), 'refused');
  answer = 403;
  assert.equal(await pingKey(key), 'refused');
  answer = 503;
  assert.equal(await pingKey(key), 'unknown');
  assert.equal(await pingKey({ ...key, origin: 'http://127.0.0.1:1' }), 'unknown', 'nothing listening');
  assert.deepEqual(seen, ['key.access', 'key.access', 'key.access', 'key.access']);
});
