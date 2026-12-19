// Ordering through comandes in workerd, through the real Worker and GameRoom (D401, D403, D404): the phones'
// /ordering.json, Admin's API, the card entries' PATCHes as the laptop's journal moves the windows (comandes faked with a
// fetch mock, as the GameRoom runs in the tests' isolate), the retry on the shared alarm, a Game switch, and the rows.
// The GameRoom's storage carries on from test to test in this file, so each test waits for the state it needs.
import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readOrderingConfig } from '@quina/protocol';
import type { OrderingStatus } from '../../src/ordering/api.ts';
import type { GameRoom } from '../../src/game-room.ts';
import { roomOf } from '../../src/worker.ts';
import { ASSAIG_EVENT, IDS, MENU, NIGHT_PLAN, ORDERING_LINK, nightJournal } from '../support/night-plan.ts';
import { BASE, getJson, laptop, upload } from './clients.ts';

interface Patch {
  url: string;
  body: unknown;
  headers: Headers;
}

/** comandes, faked at both its hosts (production and staging): the event, its menu, and each PATCH, answered with `answer` (200 unless a test changes it). */
const COMANDES_HOSTS: ReadonlySet<string> = new Set(['comandes.barrakudesbegur.org', 'comandes-staging.barrakudesbegur.org']);
const comandes = { patches: [] as Patch[], answer: 200 };

beforeEach(() => {
  comandes.patches = [];
  comandes.answer = 200;
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (!COMANDES_HOSTS.has(url.host)) return realFetch(input, init);
    if (request.method === 'GET') return url.pathname.endsWith('/menu') ? Response.json(MENU) : Response.json(ASSAIG_EVENT);
    comandes.patches.push({ url: request.url, body: await request.json(), headers: request.headers });
    return new Response(null, { status: comandes.answer });
  });
});

afterEach(async () => {
  // Nothing left on its way to comandes before the fake goes.
  await vi.waitFor(async () => expect((await status()).syncing).toBe(false));
  vi.restoreAllMocks();
});

async function putLink(body: unknown): Promise<Response> {
  return SELF.fetch(`${BASE}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

async function savePlan(): Promise<void> {
  const { savedAtMs } = await getJson<{ savedAtMs: number | null }>('/api/plan');
  const response = await SELF.fetch(`${BASE}/api/plan`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-quina-plan-base': savedAtMs === null ? 'none' : String(savedAtMs) }, body: JSON.stringify(NIGHT_PLAN) });
  expect(response.status).toBe(200);
}

const status = () => getJson<OrderingStatus>('/api/ordering/status');

/** Wait until comandes has what the windows want (nothing pending, nothing on its way). */
async function synced(): Promise<OrderingStatus> {
  return vi.waitFor(async () => {
    const now = await status();
    expect(now.syncing).toBe(false);
    expect(now.entries.map((e) => e.pending)).toEqual([false, false]);
    return now;
  });
}

/** The last PATCH body sent to an entry. */
const lastBody = (entryId: string) => comandes.patches.filter((p) => p.url.endsWith(`/menu/entries/${entryId}`)).at(-1)?.body;

/** A card entry's PATCH body: its variant's price when known, with its label (comandes ADR 0013), and its availability. */
const body = (variantId: string, cents: number | null, reason: string | null, label: string | null = null) => ({
  ...(cents === null ? {} : { prices: { variants: [{ variantId, priceCents: cents }] }, priceLabel: label }),
  // «Durant la quina» is off sale to the players only (D496); «Ja no es ven» to everyone.
  availability: reason === null ? { kind: 'available' } : reason === 'Durant la quina' ? { kind: 'unavailable', reason, audience: 'customers' } : { kind: 'unavailable', reason },
});

/**
 * Count the rows the GameRoom writes to its `ordering` table from now (each statement's own rowsWritten, as Cloudflare
 * bills them), and the alarms it sets: the SQL's and the storage's prototypes wrapped in the tests' isolate. Returns the
 * reading and the undo.
 */
async function countWrites(): Promise<{ read: () => { ordering: number; alarms: number }; undo: () => Promise<void> }> {
  const counts = { ordering: 0, alarms: 0 };
  const undo = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
    const sqlProto = Object.getPrototypeOf(state.storage.sql) as { exec: (query: string, ...b: unknown[]) => SqlStorageCursor<Record<string, SqlStorageValue>> };
    const storageProto = Object.getPrototypeOf(state.storage) as { setAlarm: (...a: unknown[]) => Promise<void> };
    const exec = sqlProto.exec;
    const setAlarm = storageProto.setAlarm;
    sqlProto.exec = function (this: unknown, query: string, ...bindings: unknown[]) {
      const cursor = exec.call(this, query, ...bindings);
      if (/^\s*INSERT INTO ordering\b/.test(query)) {
        cursor.toArray();
        counts.ordering += cursor.rowsWritten;
      }
      return cursor;
    };
    storageProto.setAlarm = function (this: unknown, ...a: unknown[]) {
      counts.alarms += 1;
      return setAlarm.apply(this, a);
    };
    return () => {
      sqlProto.exec = exec;
      storageProto.setAlarm = setAlarm;
    };
  });
  return { read: () => ({ ...counts }), undo: () => runInDurableObject(roomOf(env), () => undo()) };
}

describe('/ordering.json (public, cached at the edge)', () => {
  it('says ordering is off while the link is, then names the event, with the cache headers', async () => {
    await putLink({ ...ORDERING_LINK, enabled: false });
    let response = await SELF.fetch(`${BASE}/ordering.json`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=30');
    expect(await response.json()).toEqual({ enabled: false });

    // A save drops this data centre's copy at once; a query string can't make the edge miss.
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    response = await SELF.fetch(`${BASE}/ordering.json?v=2`);
    const config = readOrderingConfig(await response.json());
    expect(config).toEqual({ enabled: true, apiBase: ORDERING_LINK.apiBase, clientKey: IDS.clientKey, eventId: IDS.assaig, cardEntries: ORDERING_LINK.cardEntries, push: { vapidPublicKey: env.VAPID_PUBLIC_KEY } });
  });

  it('needs no sign-in, while the Admin API is Access’s (here the dev bypass, on localhost only)', async () => {
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/ordering.json')).status).toBe(200);
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/api/ordering/status')).status).toBe(403);
    expect((await SELF.fetch(`${BASE}/api/ordering/sync`)).status).toBe(405);
  });
});

describe('Admin’s link (GET and PUT /api/ordering/link)', () => {
  it('refuses a bad body with every issue, and keeps what was there', async () => {
    await putLink(ORDERING_LINK);
    const refused = await putLink({ ...ORDERING_LINK, clientKey: 'csk_live_secret', extra: 1 });
    expect(refused.status).toBe(400);
    const answer = (await refused.json()) as { ok: false; issues: string[] };
    expect(answer.ok).toBe(false);
    expect(answer.issues.some((i) => i.startsWith('clientKey:'))).toBe(true);
    expect(answer.issues.some((i) => i.includes('extra'))).toBe(true);
    expect((await SELF.fetch(`${BASE}/api/ordering/link`, { method: 'PUT', body: 'not json' })).status).toBe(400);
    expect((await getJson<{ link: unknown }>('/api/ordering/link')).link).toEqual(ORDERING_LINK);
  });

  it('refuses the local mock on a deployed cloud (no ORDERING_DEV_HOSTS), and any other https host', async () => {
    await putLink(ORDERING_LINK);
    for (const apiBase of ['http://127.0.0.1:8711/v1', 'https://comandes.barrakudesbegur.org./v1', 'https://evil.barrakudesbegur.org/v1']) {
      const refused = await putLink({ ...ORDERING_LINK, apiBase });
      expect(refused.status, apiBase).toBe(400);
      expect(((await refused.json()) as { issues: string[] }).issues[0], apiBase).toMatch(/^apiBase: https on comandes\.barrakudesbegur\.org or comandes-staging\.barrakudesbegur\.org only/);
    }
    expect((await status()).devHosts).toBe(false);
    expect((await getJson<{ link: unknown }>('/api/ordering/link')).link).toEqual(ORDERING_LINK);
  });

  it('refuses a save from a page on another site (CSRF), and takes Admin’s own', async () => {
    const put = (headers: Record<string, string>) =>
      SELF.fetch(`${BASE}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ ...ORDERING_LINK, enabled: false }) });
    const crossSite = await put({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' });
    expect(crossSite.status).toBe(403);
    expect(await crossSite.text()).toBe('forbidden: a cross-site request\n');
    expect((await put({ origin: 'https://evil.example' })).status).toBe(403);
    expect((await SELF.fetch(`${BASE}/api/ordering/sync`, { method: 'POST', headers: { 'sec-fetch-site': 'same-site' } })).status).toBe(403);
    expect((await getJson<{ link: { enabled: boolean } }>('/api/ordering/link')).link.enabled).toBe(true);
    expect((await put({ 'sec-fetch-site': 'same-origin', origin: BASE })).status).toBe(200);
    expect((await getJson<{ link: { enabled: boolean } }>('/api/ordering/link')).link.enabled).toBe(false);
  });
});

describe('the card entries’ PATCHes from the GameRoom (D403)', () => {
  beforeEach(async () => {
    await savePlan();
  });

  it('follows the laptop’s journal: a round’s Intro takes normal cards off sale, its Bingo puts them back at the next price', async () => {
    const { builder, at } = nightJournal('g-patches');
    const { client } = await laptop('g-patches');
    await upload(client, 'g-patches', builder.entries.slice(0, at.get('doors')));
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    await synced();
    expect(lastBody(IDS.normal)).toEqual(body(IDS.normalVariant, 1500, null, 'Des de la Quina 1'));
    expect(lastBody(IDS.especial)).toEqual(body(IDS.especialVariant, 500, null, 'Desgraciat i Quina Especial'));

    comandes.patches = [];
    await upload(client, 'g-patches', builder.entries.slice(at.get('doors'), at.get('intro 1')));
    await synced();
    expect(comandes.patches).toHaveLength(1);
    const [patch] = comandes.patches;
    expect(patch?.url).toBe(`https://comandes-staging.barrakudesbegur.org/v1/events/${IDS.assaig}/menu/entries/${IDS.normal}`);
    expect(patch?.headers.get('authorization')).toBe('Bearer csk_test_vitest');
    expect(patch?.headers.get('comandes-client')).toBe(IDS.clientKey);
    expect(patch?.headers.get('content-type')).toBe('application/json');
    expect(patch?.body).toEqual(body(IDS.normalVariant, 1350, 'Durant la quina', 'Des de la Quina 2'));

    // Landings and a Check inside the round send nothing; its Bingo does.
    await upload(client, 'g-patches', builder.entries.slice(at.get('intro 1'), at.get('check 1')));
    await synced();
    expect(comandes.patches).toHaveLength(1);
    await upload(client, 'g-patches', builder.entries.slice(at.get('check 1'), at.get('won 1')));
    const now = await synced();
    expect(comandes.patches).toHaveLength(2);
    expect(lastBody(IDS.normal)).toEqual(body(IDS.normalVariant, 1350, null, 'Des de la Quina 2'));
    expect(now.windows?.moment).toEqual({ kind: 'between', comingRound: 2 });
    expect(now.entries.map((e) => [e.cardType, e.last?.ok])).toEqual([['normal', true], ['especial', true]]);
    expect(now.event).toEqual({ ok: true, name: 'Assaig', status: 'open', paused: false });
    expect(now.problems).toEqual([]);
    client.ws.close();
  });

  it('a failure is retried on the GameRoom’s alarm, which the laptop’s silence check shares', async () => {
    const { client } = await laptop('g-retry');
    await synced();
    comandes.patches = [];
    comandes.answer = 503;
    // Another event: both entries are owed.
    expect((await putLink({ ...ORDERING_LINK, eventId: IDS.quina })).status).toBe(200);
    const due = await vi.waitFor(async () => {
      const retry = (await status()).retry;
      expect(retry?.attempt).toBe(1);
      return retry?.atMs ?? 0;
    });
    // The alarm is the retry's (within 2 s), sooner than the laptop's silence check (50 s).
    expect(await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.getAlarm())).toBe(due);
    const sent = comandes.patches.length;
    expect(sent).toBe(2);
    comandes.answer = 200;
    // workerd fires the alarm by itself at \`due\`: run it now if it hasn't yet, else it has (on a busy machine, the gate
    // of 4 Dec, it fired first, and running it again found none). Either way, one retry of both entries.
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThanOrEqual(due), { timeout: 5000, interval: 100 });
    await runDurableObjectAlarm(roomOf(env));
    await vi.waitFor(() => expect(comandes.patches.length).toBe(sent + 2), { timeout: 5000, interval: 50 });
    const after = await synced();
    expect(after.retry).toBeNull();
    expect(after.entries.every((e) => e.last?.ok === true)).toBe(true);
    // The laptop's silence check is set again.
    expect(await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.getAlarm())).toBeGreaterThan(Date.now() + 40_000);
    client.ws.close();
  });

  it('a link on production PATCHes production’s host with production’s secret key; back on staging, staging’s', async () => {
    const production = { ...ORDERING_LINK, apiBase: 'https://comandes.barrakudesbegur.org/v1' };
    expect((await putLink(production)).status).toBe(200);
    const now = await synced();
    expect(now.environment).toEqual({ name: 'production', secrets: { secretKey: true, webhookSecret: true, proofKey: true } });
    const sent = comandes.patches.filter((p) => p.url.startsWith('https://comandes.barrakudesbegur.org/v1/'));
    expect(sent.length).toBeGreaterThan(0);
    expect(new Set(sent.map((p) => p.headers.get('authorization')))).toEqual(new Set(['Bearer csk_test_vitest_production']));

    comandes.patches = [];
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    expect((await synced()).environment?.name).toBe('staging');
    expect(comandes.patches.map((p) => [new URL(p.url).host, p.headers.get('authorization')])).toEqual([
      ['comandes-staging.barrakudesbegur.org', 'Bearer csk_test_vitest'],
      ['comandes-staging.barrakudesbegur.org', 'Bearer csk_test_vitest'],
    ]);
  });

  it('«Sincronitza ara» sends both entries again and answers the status', async () => {
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    await synced();
    const before = comandes.patches.length;
    const response = await SELF.fetch(`${BASE}/api/ordering/sync`, { method: 'POST' });
    expect(response.status).toBe(200);
    const after = (await response.json()) as OrderingStatus;
    expect(comandes.patches.length).toBe(before + 2);
    expect(after.syncing).toBe(false);
    expect(after.entries.every((e) => e.last?.ok === true && !e.pending)).toBe(true);
  });

  it('a new Game starts with the current Game’s link; Admin’s resume of the older Game brings its own back', async () => {
    const { client } = await laptop('g-assaig');
    await upload(client, 'g-assaig', nightJournal('g-assaig').builder.entries.slice(0, 3));
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    client.ws.close();
    const night = await laptop('g-nit');
    await upload(night.client, 'g-nit', nightJournal('g-nit').builder.entries.slice(0, 3));
    expect(await getJson('/api/ordering/link')).toEqual({ gameId: 'g-nit', link: ORDERING_LINK });
    expect((await putLink({ ...ORDERING_LINK, eventId: IDS.quina })).status).toBe(200);
    await synced();
    const resumed = await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-assaig' }) });
    expect(resumed.status).toBe(200);
    expect(await getJson('/api/ordering/link')).toEqual({ gameId: 'g-assaig', link: ORDERING_LINK });
    // Back on «Assaig»: its entries get the windows again.
    await synced();
    expect(comandes.patches.at(-1)?.url).toContain(`/events/${IDS.assaig}/`);
    night.client.ws.close();
  });

  it('writes one row per change: a link, then one per window change, and no alarm while comandes answers', async () => {
    const { builder, at } = nightJournal('g-rows');
    const { client } = await laptop('g-rows');
    await upload(client, 'g-rows', builder.entries.slice(0, at.get('doors')));
    await synced();
    const rows = await countWrites();
    expect((await putLink({ ...ORDERING_LINK, cardEntries: { ...ORDERING_LINK.cardEntries, normal: IDS.otherNormal } })).status).toBe(200);
    await synced();
    for (const name of ['intro 1', 'won 1']) {
      await upload(client, 'g-rows', builder.entries.slice(0, at.get(name)));
      await synced();
    }
    // The link (1), the doors' sync (1), Quina 1's Intro (1) and its Bingo (1); the laptop's alarm was already set.
    expect(rows.read()).toEqual({ ordering: 4, alarms: 0 });
    await rows.undo();
    client.ws.close();
  });
});
