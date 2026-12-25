// The laptop's https address (D684, relay/secure.ts): offered only while it is proved, the reasons it isn't, and the
// names both sides read (@quina/protocol lan-address.ts). With certificates of a throwaway authority.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import vm from 'node:vm';
import { LAN_DOMAIN, SECURE_CHECK_PATH, isPrivateIPv4, lanName, lanNameAddress, plainOrigin, readRelaySecure, relaySecureMessage, secureOrigin, securePort } from '@quina/protocol';
import { SecureAddress, namesFile, readTls, tlsFile, type SecureOptions } from '../relay/secure.ts';
import { SECURE_WORKER } from '../relay/secure-worker.ts';
import { throwawayCa } from './support/throwaway-ca.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-secure-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const authority = throwawayCa(path.join(root, 'ca'));
const good = authority.issue([`*.${LAN_DOMAIN}`]);
// This machine, standing for the laptop on the hotspot: the only address a test may listen on.
const HERE = '127.0.0.1';

/** Two free ports in a row. */
async function freePort(): Promise<number> {
  const free = (port: number) => new Promise<number | null>((resolve) => {
    const s = net.createServer().once('error', () => resolve(null));
    s.listen(port, HERE, () => { const { port: p } = s.address() as net.AddressInfo; s.close(() => resolve(p)); });
  });
  for (;;) {
    const port = await free(0);
    if (port && await free(port + 1)) return port;
  }
}

async function laptop(o: Partial<SecureOptions> & { pem?: string | null; names?: string[] } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'home-'));
  if (o.pem !== null) fs.writeFileSync(tlsFile(dir), o.pem ?? good);
  fs.writeFileSync(namesFile(dir), JSON.stringify({ addresses: o.names ?? [HERE] }));
  const offers: (string | null)[] = [];
  const lines: string[] = [];
  const state = { address: HERE as string | null, found: [HERE], now: Date.now() };
  const port = await freePort();
  const secure = new SecureAddress({
    dir, host: HERE, port, ca: authority.ca,
    request: (req, res) => void res.writeHead(req.url === SECURE_CHECK_PATH ? 204 : 200).end(),
    upgrade: (_req, socket) => void socket.destroy(),
    address: async () => state.address, offer: (url) => offers.push(url), log: (line) => lines.push(line),
    resolve: async () => { if (!state.found.length) throw Object.assign(new Error('x'), { code: 'ESERVFAIL' }); return state.found; },
    now: () => state.now, ...o,
  });
  return { secure, dir, port, offers, lines, state, later: () => { state.now += 31_000; return secure.look(); } };
}

test('a private address has a name, and the name gives it back; nothing else has one', () => {
  assert.equal(lanName('172.20.10.2'), '172-20-10-2.quina-lan.barrakudesbegur.org');
  for (const a of ['172.20.10.2', '172.20.10.14', '192.168.43.17', '10.0.0.5']) assert.equal(lanNameAddress(lanName(a)), a);
  for (const a of ['8.8.8.8', '172.32.0.1', '127.0.0.1', '192.168.1.256', '192.168.01.2', '10.0.0']) assert.equal(isPrivateIPv4(a), false, a);
  for (const h of [LAN_DOMAIN, `8-8-8-8.${LAN_DOMAIN}`, `x.172-20-10-2.${LAN_DOMAIN}`, '172-20-10-2.example.org', `172.20.10.2.${LAN_DOMAIN}`]) assert.equal(lanNameAddress(h), null, h);
});

test('a page under the name knows the http address by itself; any other page has none', () => {
  assert.equal(plainOrigin(`${secureOrigin('172.20.10.2', 5174)}/console/?x=1`), 'http://172.20.10.2:5174');
  for (const u of ['http://172.20.10.2:5174/console/', 'https://quina.barrakudesbegur.org/console/', `http://${lanName('172.20.10.2')}:5175/`]) assert.equal(plainOrigin(u), null, u);
});

test('relay.secure: only one of our own https origins is ever followed', () => {
  const url = secureOrigin('192.168.43.17', 5174);
  assert.equal(readRelaySecure(relaySecureMessage(url)), url);
  assert.equal(readRelaySecure(relaySecureMessage(null)), null);
  for (const bad of ['https://example.org:5175', `${url}/console/`, 'javascript:alert(1)', 'nonsense']) assert.equal(readRelaySecure(relaySecureMessage(bad)), null, bad);
  assert.equal(readRelaySecure({ v: 1, type: 'state' }), undefined);
});

test('proved from the laptop: offered once, and the listener is the relay\'s own', async () => {
  const l = await laptop();
  await l.secure.look();
  await l.later();
  assert.deepEqual(l.offers, [secureOrigin(HERE, l.port)]);
  assert.equal(l.lines.length, 1, l.lines.join('\n'));
  await l.secure.stop();
});

test('nothing without a certificate: no offer, no listener, not a word', async () => {
  const l = await laptop({ pem: null });
  await l.secure.look();
  assert.deepEqual([l.offers, l.lines], [[], []]);
  await assert.rejects(new Promise((resolve, reject) => net.connect(securePort(l.port), HERE, () => resolve(null)).on('error', reject)));
  await l.secure.stop();
});

test('each thing that can be wrong keeps it from being offered, and says so without the key', async () => {
  const other = authority.issue([`*.${LAN_DOMAIN}`]);
  const cases: [string, Parameters<typeof laptop>[0], RegExp][] = [
    ['the name isn\'t made yet', { names: ['10.0.0.9'] }, /no name for 127\.0\.0\.1 yet/],
    ['the name says another address', { resolve: async () => ['10.0.0.9'] }, /says 10\.0\.0\.9/],
    ['the hotspot drops private answers', { resolve: async () => { throw Object.assign(new Error('x'), { code: 'ENODATA' }); } }, /doesn't resolve on this network \(ENODATA\)/],
    ['it runs out tonight', { pem: authority.issue([`*.${LAN_DOMAIN}`], 1), now: () => Date.now() + 3600_000 }, /the certificate is good from/],
    ['another name\'s certificate', { pem: authority.issue(['*.example.org']) }, /ERR_TLS_CERT_ALTNAME_INVALID/],
    ['nobody trusts who signed it', { ca: undefined }, /https doesn't answer/],
    ['the key is another\'s', { pem: good.slice(0, good.indexOf('-----BEGIN CERT')) + other.slice(other.indexOf('-----BEGIN CERT')) }, /another certificate's/],
    ['the file is broken', { pem: 'half a file' }, /malformed/],
    ['no network', { address: async () => null }, /no network/],
  ];
  for (const [what, o, says] of cases) {
    const l = await laptop(o);
    await l.secure.look();
    await l.secure.look();
    assert.deepEqual(l.offers.filter(Boolean), [], what);
    assert.match(l.lines.join('\n'), says, what);
    assert.doesNotMatch(l.lines.join('\n'), /PRIVATE|BEGIN/, what);
    await l.secure.stop();
  }
});

test('the port taken by something else: not offered, and it tries again', async () => {
  const l = await laptop();
  const taken = http.createServer().listen(securePort(l.port), HERE);
  await new Promise((resolve) => taken.once('listening', resolve));
  await l.secure.look();
  assert.match(l.lines.join('\n'), /EADDRINUSE/);
  await new Promise((resolve) => taken.close(resolve));
  await l.later();
  assert.deepEqual(l.offers, [secureOrigin(HERE, l.port)]);
  await l.secure.stop();
});

test('the internet drops: one lost answer changes nothing, two take the offer away, and it comes back by itself', async () => {
  const l = await laptop();
  await l.secure.look();
  l.state.found = [];
  await l.later();
  assert.equal(l.offers.length, 1);
  await l.later();
  assert.deepEqual(l.offers, [secureOrigin(HERE, l.port), null]);
  l.state.found = [HERE];
  await l.later();
  assert.equal(l.offers.length, 3);
  // Another network: the old address is never offered on it.
  l.state.address = null;
  await l.secure.look();
  assert.equal(l.offers.at(-1), null);
  await l.secure.stop();
});

test('a renewed certificate is taken without a restart', async () => {
  const l = await laptop();
  await l.secure.look();
  fs.writeFileSync(tlsFile(l.dir), authority.issue(['*.example.org']));
  await l.secure.look();
  await l.later();
  assert.equal(l.offers.at(-1), null, 'the new one is served, and it is the wrong one');
  fs.writeFileSync(tlsFile(l.dir), authority.issue([`*.${LAN_DOMAIN}`]));
  await l.later();
  assert.equal(l.offers.at(-1), secureOrigin(HERE, l.port));
  assert.equal(readTls(tlsFile(l.dir), Date.now()).ok, true);
  await l.secure.stop();
});

test('the worker\'s page leads to the same http address, with the token and this tablet\'s settings', async () => {
  let handler: ((event: { request: { mode: string }; respondWith(r: Promise<Response>): void }) => void) | undefined;
  const page = await new Promise<string>((resolve, reject) => {
    vm.runInNewContext(SECURE_WORKER, {
      addEventListener: (type: string, f: typeof handler) => { if (type === 'fetch') handler = f; },
      Response, Promise, setTimeout: () => 0, fetch: () => Promise.reject(new Error('ERR_NAME_NOT_RESOLVED')),
    });
    handler!({ request: { mode: 'no-cors' }, respondWith: () => reject(new Error('it touches nothing but the page')) });
    handler!({ request: { mode: 'navigate' }, respondWith: (r) => void r.then((x) => x.text()).then(resolve, reject) });
  });
  const stored: Record<string, string> = { 'quina.relay.token.v1': 'ABCDEFGH', 'quina.console.label.v1': 'Tauleta', other: 'x' };
  const link = { href: null as URL | null };
  const origin = new URL(secureOrigin('172.20.10.2', 5174));
  vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(page)![1]!, {
    localStorage: Object.assign(Object.create({ getItem: (key: string) => stored[key] ?? null }), stored),
    location: origin, URL, document: { getElementById: () => link }, setInterval: () => 0,
  });
  assert.equal(link.href?.origin, plainOrigin(origin));
  assert.equal(link.href?.searchParams.get('t'), 'ABCDEFGH');
  assert.equal(decodeURIComponent(link.href!.hash), '#device={"quina.console.label.v1":"Tauleta"}');
});
