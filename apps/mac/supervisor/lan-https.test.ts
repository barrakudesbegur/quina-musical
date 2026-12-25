// The laptop's name and certificate for its https address (D684, lan-https.ts, acme.ts): when it asks the cloud and
// Let's Encrypt, and what it keeps. With Pebble, Let's Encrypt's own test server (github.com/letsencrypt/pebble), the
// whole way runs for real, from the Worker's DNS route to the address the relay offers:
//   PEBBLE=<a folder with the pebble and pebble-challtestsrv binaries> node --test apps/mac/supervisor/lan-https.test.ts
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { X509Certificate, generateKeyPairSync } from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { LAN_DOMAIN, lanName, secureOrigin } from '@quina/protocol';
import { lanDns } from '../../cloud/src/lan-dns.ts';
import { SecureAddress, namesFile, readNames, readTls, secureDir, tlsFile } from '../../show/relay/secure.ts';
import { throwawayCa } from '../../show/tests/support/throwaway-ca.ts';
import { certificateRequest } from './acme.ts';
import type { Credentials } from './cloud-key.ts';
import { LanHttps, certificateDue } from './lan-https.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-lan-https-'));
const children: ChildProcess[] = [];
after(() => {
  for (const c of children) c.kill('SIGKILL');
  fs.rmSync(root, { recursive: true, force: true });
});
const CLOUD = 'https://cloud.example';
const creds: Credentials = { source: 'key', origin: CLOUD, id: 'laptop', secret: 'the-laptop-secret', by: 'x@example.org' };
const authority = throwawayCa(path.join(root, 'ca'));

function laptop(cloud: (method: string, body: unknown) => Response | Error, o: { home?: string } = {}) {
  const home = o.home ?? fs.mkdtempSync(path.join(root, 'home-'));
  const clock = { now: Date.now() };
  const asked: string[] = [];
  const lines: string[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const { host, pathname } = new URL(url);
    asked.push(host === 'cloud.example' ? `${String(init.method)} ${pathname} ${typeof init.body === 'string' ? init.body : ''}`.trim() : host);
    if (host !== 'cloud.example') throw new Error('no authority here');
    const answer = cloud(String(init.method), init.body ? JSON.parse(String(init.body)) : null);
    if (answer instanceof Error) throw answer;
    return answer;
  }) as unknown as typeof fetch;
  const lan = new LanHttps({ home, log: (l) => lines.push(l), fetcher, sleep: async () => {}, now: () => clock.now });
  return { home, dir: secureDir(home), clock, asked, lines, look: (address: string | null, stopped = true, c = creds) => lan.look({ creds: c, address, stopped }) };
}

test('a new address is named once, also while the show runs, and remembered', async () => {
  const l = laptop((method) => (method === 'GET' ? Response.json({ ready: false }) : Response.json({ ok: true }, { status: 201 })));
  await l.look('172.20.10.2', false);
  await l.look('172.20.10.2', false);
  await l.look('192.168.43.17', false);
  assert.deepEqual(l.asked.filter((x) => x.startsWith('PUT')), ['PUT /api/lan-dns {"address":"172.20.10.2"}', 'PUT /api/lan-dns {"address":"192.168.43.17"}']);
  assert.deepEqual(readNames(namesFile(l.dir)), ['172.20.10.2', '192.168.43.17']);
});

test('a name just made is left half a minute before the show asks for it; one there already is used at once', async () => {
  for (const [status, waited] of [[201, 30_000], [200, 0]] as const) {
    const home = fs.mkdtempSync(path.join(root, 'settles-'));
    const file = namesFile(secureDir(home));
    let slept = 0;
    const fetcher = (async () => Response.json({ ready: false, ok: true }, { status })) as unknown as typeof fetch;
    const lan = new LanHttps({ home, log: () => {}, fetcher, sleep: async (ms) => {
      slept += ms;
      assert.ok(!fs.existsSync(file), 'nobody asks for it yet');
    } });
    await lan.look({ creds, address: '172.17.0.9', stopped: false });
    assert.equal(slept, waited);
    assert.deepEqual(readNames(file), ['172.17.0.9']);
  }
});

test('no internet: asked again a minute later; a cloud that isn\'t set up: ten; unlinked: never', async () => {
  let answer: Response | Error = new Error('offline');
  const l = laptop(() => (answer instanceof Response ? answer.clone() : answer));
  const puts = () => l.asked.filter((a) => a.startsWith('PUT')).length;
  await l.look('10.0.0.5');
  await l.look('10.0.0.5');
  assert.equal(puts(), 1);
  l.clock.now += 61_000;
  answer = Response.json({ ok: false }, { status: 503 });
  await l.look('10.0.0.5');
  l.clock.now += 61_000;
  await l.look('10.0.0.5');
  assert.equal(puts(), 2);
  l.clock.now += 600_000;
  await l.look('10.0.0.5');
  assert.equal(puts(), 3);
  assert.deepEqual([l.lines, fs.existsSync(l.dir)], [[], false], 'as if none of this were here');
  const off = laptop(() => new Error('never'));
  await off.look('10.0.0.5', true, { source: null, problem: 'missing' });
  assert.deepEqual(off.asked, []);
});

test('Let\'s Encrypt hears nothing while the cloud isn\'t set up; the first certificate waits for no show to stop; an order that fails is made again in ten minutes, then twice as long each time, up to six hours, restarts included', async () => {
  let ready = false;
  const cloud = () => Response.json({ ready, ok: true });
  const l = laptop(cloud);
  const orders = (a: string[]) => a.filter((x) => x.includes('letsencrypt')).length;
  await l.look(null);
  assert.equal(orders(l.asked), 0);
  ready = true;
  l.clock.now += 600_000;
  await l.look(null, false);
  assert.equal(orders(l.asked), 1);
  assert.match(l.lines.at(-1)!, /no authority here/);
  const again = laptop(cloud, { home: l.home });
  await again.look(null);
  assert.equal(orders(again.asked), 0);
  // Every minute for two days: 10, 20, 40, 80, 160, 320 and then 360 minutes apart, never closer.
  const at: number[] = [];
  const from = l.clock.now;
  for (let minute = 1; minute <= 48 * 60; minute++) {
    again.clock.now = from + minute * 60_000;
    const before = orders(again.asked);
    await again.look(null);
    if (orders(again.asked) > before) at.push(minute);
  }
  const gaps = at.map((m, i) => m - (at[i - 1] ?? 0));
  assert.deepEqual(gaps.slice(0, 8), [10, 20, 40, 80, 160, 320, 360, 360]);
});

test('a certificate that may have been given counts even if it is lost on its way: six hours, not ten minutes; and each laptop takes its own proof away', async () => {
  // Let's Encrypt as RFC 8555 answers, up to where it breaks: before the certificate is asked for, or after.
  for (const [breaks, minutes] of [['order', 10], ['certificate', 360]] as const) {
    const home = fs.mkdtempSync(path.join(root, 'acme-'));
    const now = Date.now();
    const asked: string[] = [];
    let finalized = false;
    const acme = (what: string, body: object, headers: Record<string, string> = {}, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'replay-nonce': `n${String(asked.push(what))}`, ...headers } });
    const fetcher = (async (url: string, init: RequestInit = {}) => {
      const { host, pathname } = new URL(url);
      if (host === 'cloud.example') {
        asked.push(`${String(init.method)} ${typeof init.body === 'string' ? init.body : ''}`.trim());
        return Response.json({ ready: true, ok: true });
      }
      const at = (name: string) => `https://acme.example/${name}`;
      switch (pathname) {
        case '/dir': return Response.json({ newNonce: at('nonce'), newAccount: at('account'), newOrder: at('order') });
        case '/nonce': return new Response(null, { headers: { 'replay-nonce': 'n0' } });
        case '/account': return acme('account', {}, { location: at('me') }, 201);
        case '/order': return breaks === 'order' ? acme('order', { type: 'urn:ietf:params:acme:error:serverInternal' }, {}, 500) : acme('order', { authorizations: [at('authz')], finalize: at('finalize') }, { location: at('mine') }, 201);
        case '/authz': return acme('authz', { status: asked.includes('challenge') ? 'valid' : 'pending', challenges: [{ type: 'dns-01', url: at('challenge'), token: 'token' }] });
        case '/challenge': return acme('challenge', {});
        case '/finalize': finalized = true; return acme('finalize', {});
        case '/mine': return acme('mine', { status: 'valid', certificate: at('certificate') });
        default: return acme('certificate', { type: 'urn:ietf:params:acme:error:serverInternal' }, {}, 500);
      }
    }) as unknown as typeof fetch;
    const lan = new LanHttps({ home, log: () => {}, directory: 'https://acme.example/dir', fetcher, sleep: async () => {}, now: () => now });
    await lan.look({ creds, address: null, stopped: true });
    assert.equal(finalized, breaks === 'certificate');
    const proofs = asked.filter((x) => /^(PUT|DELETE) /.test(x)).map((x) => [x.split(' ')[0], (JSON.parse(x.slice(x.indexOf('{'))) as { challenge: string }).challenge]);
    assert.deepEqual(proofs.map(([method]) => method), breaks === 'order' ? [] : ['PUT', 'DELETE']);
    assert.equal(proofs[0]?.[1], proofs[1]?.[1], 'the very proof it had set');
    // A new start of the app asks again exactly that much later.
    const tries = async (minute: number) => {
      const before = asked.filter((x) => x === 'account').length;
      const later = new LanHttps({ home, log: () => {}, directory: 'https://acme.example/dir', fetcher, sleep: async () => {}, now: () => now + minute * 60_000 });
      await later.look({ creds, address: null, stopped: true });
      return asked.filter((x) => x === 'account').length - before;
    };
    assert.deepEqual([await tries(minutes - 1), await tries(minutes)], [0, 1], breaks);
  }
});

test('a certificate in its last third is renewed only once no show runs', async () => {
  const l = laptop(() => Response.json({ ready: true, ok: true }));
  const orders = () => l.asked.filter((x) => x.includes('letsencrypt')).length;
  fs.mkdirSync(l.dir, { recursive: true });
  fs.writeFileSync(tlsFile(l.dir), authority.issue([`*.${LAN_DOMAIN}`]));
  const { validFrom, validTo } = new X509Certificate(fs.readFileSync(tlsFile(l.dir), 'utf8'));
  l.clock.now = Date.parse(validFrom) + 0.8 * (Date.parse(validTo) - Date.parse(validFrom));
  await l.look(null, false);
  assert.equal(orders(), 0);
  await l.look(null);
  assert.equal(orders(), 1);
});

test('due: none, another name\'s, or in its last third', () => {
  const file = path.join(root, 'tls.pem');
  const day = 86_400_000;
  assert.equal(certificateDue(file, Date.now()), true);
  fs.writeFileSync(file, authority.issue([`*.${LAN_DOMAIN}`], 90));
  assert.equal(certificateDue(file, Date.now()), false);
  assert.equal(certificateDue(file, Date.now() + 59 * day), false);
  assert.equal(certificateDue(file, Date.now() + 61 * day), true);
  fs.writeFileSync(file, authority.issue(['*.example.org'], 90));
  assert.equal(certificateDue(file, Date.now()), true);
});

test('the certificate request reads back as openssl sees it: the names, and signed by its key', () => {
  const csr = path.join(root, 'r.csr');
  fs.writeFileSync(csr, certificateRequest([`*.${LAN_DOMAIN}`, `${'a'.repeat(60)}.${'b'.repeat(60)}.example.org`], generateKeyPairSync('ec', { namedCurve: 'P-256' })));
  const read = execFileSync('openssl', ['req', '-inform', 'DER', '-in', csr, '-noout', '-text', '-verify'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(read, new RegExp(`DNS:\\*\\.${LAN_DOMAIN.replaceAll('.', '\\.')}, DNS:a{60}`));
  assert.match(read, /ecdsa-with-SHA256/);
});

const pebble = process.env.PEBBLE;
test('the whole way with Let\'s Encrypt\'s test server', { skip: pebble ? false : 'PEBBLE names no folder', timeout: 90_000 }, async () => {
  const server = authority.issue(['localhost']);
  const at = (name: string, text: string) => (fs.writeFileSync(path.join(root, name), text), path.join(root, name));
  const config = { pebble: { listenAddress: '127.0.0.1:14000', managementListenAddress: '127.0.0.1:15000', certificate: at('p.crt', server.slice(server.indexOf('-----BEGIN CERT'))), privateKey: at('p.key', server.slice(0, server.indexOf('-----BEGIN CERT'))), httpPort: 5002, tlsPort: 5001, ocspResponderURL: '', externalAccountBindingRequired: false } };
  children.push(spawn(path.join(pebble!, 'pebble-challtestsrv'), ['-dnsserver', '127.0.0.1:8053', '-http01', '', '-https01', '', '-tlsalpn01', '', '-doh', '', '-management', '127.0.0.1:8055'], { stdio: 'ignore' }));
  // As the real one: a nonce in ten is refused, and proofs are looked for more than once.
  children.push(spawn(path.join(pebble!, 'pebble'), ['-config', at('pebble.json', JSON.stringify(config)), '-dnsserver', '127.0.0.1:8053'], { env: { PEBBLE_WFE_NONCEREJECT: '10', PEBBLE_VA_NOSLEEP: '1' }, stdio: 'ignore' }));
  const get = (url: string, init: RequestInit = {}) => new Promise<Response>((resolve, reject) => {
    const req = https.request(url, { method: init.method ?? 'GET', headers: init.headers as Record<string, string>, ca: authority.ca, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve(new Response(init.method === 'HEAD' || res.statusCode === 204 ? null : Buffer.concat(parts), { status: res.statusCode!, headers: Object.entries(res.headers).map(([k, v]) => [k, String(v)] as [string, string]) })));
    });
    req.on('error', reject);
    req.end(init.body as string | undefined);
  });
  for (let n = 0; ; n++) try { await get('https://localhost:14000/dir'); break; } catch (error) { if (n > 50) throw error; await new Promise((r) => setTimeout(r, 100)); }

  // The Worker's route, its Cloudflare a stand-in that puts the records in the test DNS.
  const manage = (what: string, body: object) => fetch(`http://127.0.0.1:8055/${what}`, { method: 'POST', body: JSON.stringify(body) });
  const seen: string[] = [];
  const cloudflare = (async (input: string, init: RequestInit) => {
    const { pathname } = new URL(input);
    const record = init.body ? (JSON.parse(String(init.body)) as { type: string; name: string; content: string }) : null;
    if (record) seen.push(`${record.type} ${record.name}`);
    if (record?.type === 'TXT') await manage('set-txt', { host: `${record.name}.`, value: record.content.slice(1, -1) });
    if (record?.type === 'A') await manage('add-a', { host: `${record.name}.`, addresses: [record.content] });
    return Response.json({ success: true, result: pathname.endsWith('/zones') ? [{ id: 'z' }] : [] });
  }) as unknown as typeof fetch;
  const requests: string[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    requests.push(String(init.body ?? ''));
    return url.startsWith(CLOUD) ? lanDns(new Request(url, init), { LAN_DNS_TOKEN: 'throwaway' }, cloudflare) : get(url, init);
  }) as unknown as typeof fetch;

  const home = path.join(root, 'laptop');
  const lines: string[] = [];
  const lan = new LanHttps({ home, log: (l) => lines.push(l), directory: 'https://localhost:14000/dir', fetcher, sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 200))) });
  await lan.look({ creds, address: '192.168.43.17', stopped: true });
  assert.deepEqual(seen, [`A ${lanName('192.168.43.17')}`, `TXT _acme-challenge.${LAN_DOMAIN}`], lines.join('\n'));
  const file = tlsFile(secureDir(home));
  const tls = readTls(file, Date.now());
  assert.ok(tls.ok, lines.join('\n'));
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(new X509Certificate(tls.pem).checkHost(lanName('192.168.43.17')), lanName('192.168.43.17').replace('192-168-43-17', '*'));
  const key = tls.pem.split('\n').slice(1, 3).join('').slice(0, 60);
  assert.ok(![...lines, ...requests].some((t) => t.includes(key)), 'the key is in tls.pem alone');

  // What the show does with it: this machine answering as the laptop, the name asked of the test DNS.
  await manage('add-a', { host: `${lanName('127.0.0.1')}.`, addresses: ['127.0.0.1'] });
  fs.writeFileSync(namesFile(secureDir(home)), JSON.stringify({ addresses: ['127.0.0.1'] }));
  const resolver = new dns.promises.Resolver();
  resolver.setServers(['127.0.0.1:8053']);
  const offers: (string | null)[] = [];
  const said: string[] = [];
  const secure = new SecureAddress({
    dir: secureDir(home), host: '127.0.0.1', port: 5561, ca: await (await get('https://localhost:15000/roots/0')).text(),
    request: (_req, res) => void res.writeHead(204).end(), upgrade: (_req, socket) => void socket.destroy(),
    address: async () => '127.0.0.1', offer: (url) => offers.push(url), log: (l) => said.push(l), resolve: (name) => resolver.resolve4(name),
  });
  await secure.look();
  await secure.stop();
  assert.deepEqual(offers, [secureOrigin('127.0.0.1', 5561)], said.join('\n'));
});
