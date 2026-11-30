// The phones' /ordering.json in workerd (D401, D404): the Worker serves it from D1's `ordering_config` row, never the
// GameRoom (whose Durable Object rows can be spent, and then Cloudflare refuses even its reads: the 30 Nov outage), and
// the GameRoom keeps that row as the current Game's config: a link save, a new Game, Admin's resume, D1 down at a save.
// No plan is saved in this file, so no card entry is ever sent to comandes. Its storage carries on from test to test,
// and the first test runs before anything has woken the GameRoom.
import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameRoom } from '../../src/game-room.ts';
import { roomOf } from '../../src/worker.ts';
import { IDS, ORDERING_LINK, nightJournal } from '../support/night-plan.ts';
import { BASE, getJson, laptop, upload } from './clients.ts';

const CONFIG_URL = `${BASE}/ordering.json`;
const ON = { enabled: true, apiBase: ORDERING_LINK.apiBase, clientKey: IDS.clientKey, cardEntries: ORDERING_LINK.cardEntries };

const row = () => env.ORDERING_DB.prepare("SELECT json, updated_at FROM ordering_config WHERE key = 'current'").first<{ json: string; updated_at: number }>();
const stored = async (): Promise<unknown> => {
  const r = await row();
  return r === null ? null : (JSON.parse(r.json) as unknown);
};
const setRow = (json: unknown) =>
  env.ORDERING_DB.prepare("INSERT INTO ordering_config (key, json, updated_at) VALUES ('current', ?1, ?2) ON CONFLICT (key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at")
    .bind(JSON.stringify(json), Date.now())
    .run();
/** This data centre's cached copy, gone (as a link save drops it). */
const dropCache = () => caches.default.delete(new Request(CONFIG_URL));

async function putLink(body: unknown): Promise<Response> {
  return SELF.fetch(`${BASE}/api/ordering/link`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

/**
 * D1 down for the `ordering_config` statements, the Worker's and the GameRoom's alike (both run in the tests' isolate,
 * so D1's prepared statements share one prototype). The undo is afterEach's.
 */
function d1Down(): void {
  const proto = Object.getPrototypeOf(env.ORDERING_DB) as { prepare: (query: string) => D1PreparedStatement };
  const prepare = proto.prepare;
  vi.spyOn(proto, 'prepare').mockImplementation(function (this: D1Database, query: string) {
    if (query.includes('ordering_config') && !query.startsWith("SELECT json, updated_at")) throw new Error('D1_ERROR: the database is unavailable (test)');
    return prepare.call(this, query);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /ordering.json, from D1', () => {
  it('no row yet: ordering off, and the GameRoom is never woken for it', async () => {
    const response = await SELF.fetch(CONFIG_URL);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=30');
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await response.json()).toEqual({ enabled: false });
    // A GameRoom woken would have mirrored its config into the row at once.
    expect(await row()).toBeNull();
    await dropCache();
  });

  it('a row: its config with the Worker’s VAPID key, kept at the edge for 30 s whatever the query string', async () => {
    await setRow({ ...ON, eventId: IDS.quina });
    let response = await SELF.fetch(CONFIG_URL);
    expect(await response.json()).toEqual({ ...ON, eventId: IDS.quina, push: { vapidPublicKey: env.VAPID_PUBLIC_KEY } });
    // The row changes behind the cache: the edge keeps its copy until it's dropped or expires.
    await setRow({ enabled: false });
    response = await SELF.fetch(`${CONFIG_URL}?v=2`);
    expect(await response.json()).toEqual({ ...ON, eventId: IDS.quina, push: { vapidPublicKey: env.VAPID_PUBLIC_KEY } });
    await dropCache();
    expect(await (await SELF.fetch(CONFIG_URL)).json()).toEqual({ enabled: false });
    await dropCache();
  });

  it('D1 down: 503, never cached; back, the row again', async () => {
    const proto = Object.getPrototypeOf(env.ORDERING_DB) as { prepare: (query: string) => D1PreparedStatement };
    vi.spyOn(proto, 'prepare').mockImplementation(() => {
      throw new Error('D1_ERROR: the database is unavailable (test)');
    });
    const down = await SELF.fetch(CONFIG_URL);
    expect(down.status).toBe(503);
    expect(down.headers.get('cache-control')).toBe('no-store');
    vi.restoreAllMocks();
    const back = await SELF.fetch(CONFIG_URL);
    expect(back.status).toBe(200);
    expect(await back.json()).toEqual({ enabled: false });
    await dropCache();
  });
});

describe('the GameRoom keeps the row as the current Game’s config', () => {
  it('a save writes it, without the VAPID key, before the save answers; the same link again writes nothing', async () => {
    const { client } = await laptop('g-assaig');
    await upload(client, 'g-assaig', nightJournal('g-assaig').builder.entries.slice(0, 3));
    // The GameRoom's wake put its config (no link yet: off) in the row.
    await vi.waitFor(async () => expect(await stored()).toEqual({ enabled: false }));
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    expect(await stored()).toEqual({ ...ON, eventId: IDS.assaig });
    // The save dropped this data centre's copy: phones see the event at once.
    expect(await (await SELF.fetch(CONFIG_URL)).json()).toEqual({ ...ON, eventId: IDS.assaig, push: { vapidPublicKey: env.VAPID_PUBLIC_KEY } });
    const before = await row();
    expect((await putLink(ORDERING_LINK)).status).toBe(200);
    expect(await row()).toEqual(before);
    client.ws.close();
  });

  it('a new Game copies the link (the row stays as it is); Admin’s resume of an older Game puts its own', async () => {
    const before = await row();
    const night = await laptop('g-nit');
    await upload(night.client, 'g-nit', nightJournal('g-nit').builder.entries.slice(0, 3));
    expect(await getJson('/api/ordering/link')).toEqual({ gameId: 'g-nit', link: ORDERING_LINK });
    expect(await row()).toEqual(before);
    expect((await putLink({ ...ORDERING_LINK, eventId: IDS.quina })).status).toBe(200);
    expect(await stored()).toEqual({ ...ON, eventId: IDS.quina });
    const resumed = await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-assaig' }) });
    expect(resumed.status).toBe(200);
    await vi.waitFor(async () => expect(await stored()).toEqual({ ...ON, eventId: IDS.assaig }));
    night.client.ws.close();
  });

  it('D1 down at a save: the save succeeds, and the GameRoom’s alarm writes the row once D1 is back', async () => {
    d1Down();
    const startMs = Date.now();
    const saved = await putLink({ ...ORDERING_LINK, enabled: false });
    expect(saved.status).toBe(200);
    expect(await getJson('/api/ordering/link')).toEqual({ gameId: 'g-assaig', link: { ...ORDERING_LINK, enabled: false } });
    // The row is behind; the retry has the alarm (or the laptop's silence check, if that's sooner).
    expect(await stored()).toEqual({ ...ON, eventId: IDS.assaig });
    const alarm = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.getAlarm());
    expect(alarm).not.toBeNull();
    expect(alarm ?? 0).toBeLessThanOrEqual(startMs + 30_000 + 1_000);
    vi.restoreAllMocks();
    expect(await runDurableObjectAlarm(roomOf(env))).toBe(true);
    expect(await stored()).toEqual({ enabled: false });
  });
});
