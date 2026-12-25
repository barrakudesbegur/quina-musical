// /api/lan-dns (D684, src/lan-dns.ts) against a Cloudflare DNS API made here: what it may write in the zone, and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute } from '../../src/domain/routes.ts';
import { MAX_NAMES, lanDns } from '../../src/lan-dns.ts';

const TOKEN = 'throwaway-dns-token';
type Rec = { id: string; type: string; name: string; content: string; ttl: number; proxied?: boolean; created_on?: string };

function zone(records: Rec[] = [], o: { status?: number; deaf?: boolean } = {}) {
  const calls: string[] = [];
  let n = 0;
  const fetcher = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    calls.push(`${String(init.method)} ${url.pathname}`);
    assert.equal(url.origin, 'https://api.cloudflare.com');
    assert.equal((init.headers as Record<string, string>).authorization, `Bearer ${TOKEN}`);
    const answer = (result: unknown) => Response.json({ success: true, result });
    if (o.status) return Response.json({ success: false, errors: [{ code: 10_000, message: `bad ${TOKEN}` }] }, { status: o.status });
    if (url.pathname === '/client/v4/zones') return answer(url.searchParams.get('name') === 'barrakudesbegur.org' ? [{ id: 'z1' }] : []);
    const q = url.searchParams;
    // An API that takes no notice of what was asked for: every record of the zone.
    if (o.deaf && init.method === 'GET') return answer([...records]);
    if (init.method === 'GET') return answer(records.filter((r) => r.type === q.get('type') && (!q.has('name.exact') || r.name === q.get('name.exact')) && r.name.endsWith(q.get('name.endswith') ?? '')));
    if (init.method === 'POST') return answer(records[records.push({ id: `r${String(++n)}`, created_on: new Date().toISOString(), ...(JSON.parse(String(init.body)) as Omit<Rec, 'id'>) }) - 1]);
    if (init.method === 'DELETE') return answer(records.splice(records.findIndex((r) => url.pathname.endsWith(`/${r.id}`)), 1)[0]);
    throw new Error('unexpected');
  }) as unknown as typeof fetch;
  const ask = (method: string, body?: unknown, env = { LAN_DNS_TOKEN: TOKEN } as { LAN_DNS_TOKEN?: string }) =>
    lanDns(new Request('https://quina.example/api/lan-dns', { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, fetcher);
  return { ask, records, calls };
}

test('the laptop\'s token alone', () => {
  assert.deepEqual(findRoute('/api/lan-dns')?.access, { people: false, services: true });
});

test('a private address gets its name once, for a day, past Cloudflare\'s proxy', async () => {
  const z = zone();
  const first = await z.ask('PUT', { address: '172.20.10.2' });
  assert.deepEqual([first.status, await first.json()], [201, { ok: true, name: '172-20-10-2.quina-lan.barrakudesbegur.org' }]);
  assert.equal((await z.ask('PUT', { address: '172.20.10.2' })).status, 200);
  assert.deepEqual(z.records.map(({ type, name, content, ttl, proxied }) => ({ type, name, content, ttl, proxied })), [{ type: 'A', name: '172-20-10-2.quina-lan.barrakudesbegur.org', content: '172.20.10.2', ttl: 86_400, proxied: false }]);
});

test('nothing else is ever written: a public address, another name, junk', async () => {
  const z = zone();
  for (const body of [{ address: '8.8.8.8' }, { address: '127.0.0.1' }, { address: 'www' }, { name: 'www', address: 5 }, { challenge: 'short' }, { challenge: `${'a'.repeat(43)}"` }, null, 'x']) assert.equal((await z.ask('PUT', body)).status, 400, JSON.stringify(body));
  assert.deepEqual([z.records, z.calls], [[], []]);
});

test('two laptops ask at once, each with its own proof; each takes only its own away, and one left behind goes later', async () => {
  const site: Rec = { id: 'site', type: 'TXT', name: 'barrakudesbegur.org', content: '"v=spf1"', ttl: 1 };
  const z = zone([site]);
  await z.ask('PUT', { challenge: 'a'.repeat(43) });
  await z.ask('PUT', { challenge: 'b'.repeat(43) });
  const proofs = () => z.records.slice(1).map((r) => [r.type, r.name, r.content[1]]);
  const NAME = '_acme-challenge.quina-lan.barrakudesbegur.org';
  assert.deepEqual(proofs(), [['TXT', NAME, 'a'], ['TXT', NAME, 'b']]);
  assert.equal((await z.ask('DELETE', { challenge: 'a'.repeat(43) })).status, 200);
  assert.deepEqual(proofs(), [['TXT', NAME, 'b']]);
  // Its laptop went away; the next one to ask, two hours later, tidies up.
  z.records[1]!.created_on = new Date(Date.now() - 2 * 3600_000).toISOString();
  await z.ask('PUT', { challenge: 'c'.repeat(43) });
  assert.deepEqual(proofs(), [['TXT', NAME, 'c']]);
  await z.ask('DELETE', { challenge: 'c'.repeat(43) });
  assert.deepEqual(z.records, [site]);
  // Without saying which, nothing goes.
  assert.equal((await z.ask('DELETE')).status, 400);
  assert.equal((await z.ask('DELETE', { address: '10.0.0.5' })).status, 400);
});

test('were Cloudflare ever to answer with the whole zone, its mail and its sites keep their records', async () => {
  const others: Rec[] = [
    { id: 'spf', type: 'TXT', name: 'barrakudesbegur.org', content: '"v=spf1"', ttl: 1 }, { id: 'mx', type: 'MX', name: 'barrakudesbegur.org', content: 'mail', ttl: 1 },
    { id: 'other', type: 'TXT', name: '_acme-challenge.barrakudesbegur.org', content: '"another"', ttl: 1 }, { id: 'www', type: 'A', name: 'www.barrakudesbegur.org', content: '192.0.2.1', ttl: 1 },
  ];
  const z = zone([...others], { deaf: true });
  await z.ask('PUT', { challenge: 'a'.repeat(43) });
  assert.equal((await z.ask('DELETE', { challenge: 'a'.repeat(43) })).status, 200);
  assert.deepEqual(z.records, others);
  assert.equal((await z.ask('PUT', { address: '10.0.0.5' })).status, 201);
  assert.deepEqual(z.records.slice(0, 4), others);
});

test('without the secret it says so and asks Cloudflare nothing; a full list refuses; a refusal never says the token', async () => {
  const off = zone();
  assert.deepEqual(await (await off.ask('GET', undefined, {})).json(), { ready: false });
  assert.equal((await off.ask('PUT', { address: '10.0.0.5' }, {})).status, 503);
  assert.deepEqual(off.calls, []);
  assert.deepEqual(await (await off.ask('GET')).json(), { ready: true });
  const full = zone(Array.from({ length: MAX_NAMES }, (_, i) => ({ id: String(i), type: 'A', name: `10-0-0-${String(i)}.quina-lan.barrakudesbegur.org`, content: `10.0.0.${String(i)}`, ttl: 1 })));
  assert.equal((await full.ask('PUT', { address: '10.0.1.1' })).status, 409);
  assert.equal((await full.ask('PUT', { address: '10.0.0.7' })).status, 200);
  await assert.rejects(zone([], { status: 403 }).ask('PUT', { address: '10.0.0.5' }), (e: Error) => /403 \(10000\)/.test(e.message) && !e.message.includes(TOKEN));
});
