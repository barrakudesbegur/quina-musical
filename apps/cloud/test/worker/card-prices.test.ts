// The projectors' /card-prices.json in workerd (the user, 4 Dec 2026: "make sure they use the prices from comandes"):
// the Worker reads the current Game's link from D1's `ordering_config` row (as /ordering.json does) and comandes's menu
// (faked with a fetch mock), and answers each card type's price to players now, same origin only (no CORS: the laptop's relay forwards), kept at the edge 30 s; no
// link is `linked: false`; comandes or D1 failing is 502, never kept, so a screen shows no price rather than an old one.
import { env, SELF } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readCardPrices, type CardPrices } from '@quina/protocol';
import type { Menu, MenuEntry } from '../../../../packages/comandes/index.ts';
import { IDS, MENU, ORDERING_LINK } from '../support/night-plan.ts';
import { SharedReads } from '../../src/ordering/shared-read.ts';
import { BASE } from './clients.ts';

const URL_ = `${BASE}/card-prices.json`;
const ON = { enabled: true, apiBase: ORDERING_LINK.apiBase, clientKey: IDS.clientKey, eventId: IDS.assaig, cardEntries: ORDERING_LINK.cardEntries };

const setRow = (json: unknown) =>
  env.ORDERING_DB.prepare("INSERT INTO ordering_config (key, json, updated_at) VALUES ('current', ?1, ?2) ON CONFLICT (key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at")
    .bind(JSON.stringify(json), Date.now())
    .run();
const dropCache = () => caches.default.delete(new Request(URL_));

/**
 * comandes's menu as the fake answers it, and how many times it was asked; `status` other than 200 fails it. With
 * `holdUntil` n, comandes answers only once n asks have reached the shared read (shared-read.ts), the first reading and
 * the rest waiting for it: a room asking at once, however slowly the machine lets their requests in. (A fixed delay
 * instead let a late ask on a busy machine find the read over and read again, the gate of 18 Dec 2026.)
 */
const comandes = { menu: MENU as Menu, status: 200, asked: 0, holdUntil: 0 };
/** The asks that have reached the shared read, and the release of a held answer once they are `holdUntil`. */
const atRead = { count: 0, allIn: Promise.resolve(), release: (): void => undefined };

/** The menu with one entry changed. */
const withEntry = (id: string, change: (e: MenuEntry) => MenuEntry): Menu => ({ ...MENU, entries: MENU.entries.map((e) => (e.id === id ? change(e) : e)) });

beforeEach(() => {
  comandes.menu = MENU;
  comandes.status = 200;
  comandes.asked = 0;
  comandes.holdUntil = 0;
  atRead.count = 0;
  atRead.allIn = new Promise((resolve) => {
    atRead.release = resolve;
  });
  // The Worker runs in this isolate (SELF), so its SharedReads are this module's: count each ask as it joins or starts
  // the read (get registers it before its first await), and release the held answer when the room is all in.
  const get = SharedReads.prototype.get;
  vi.spyOn(SharedReads.prototype, 'get').mockImplementation(function (this: SharedReads, ...args: Parameters<SharedReads['get']>) {
    const answer = get.apply(this, args);
    if (++atRead.count === comandes.holdUntil) atRead.release();
    return answer;
  });
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.host !== 'comandes-staging.barrakudesbegur.org') return realFetch(input, init);
    comandes.asked++;
    expect(url.pathname).toBe(`/v1/events/${IDS.assaig}/menu`);
    expect(request.headers.get('comandes-client')).toBe(IDS.clientKey);
    if (comandes.holdUntil > 0) await atRead.allIn;
    return comandes.status === 200 ? Response.json(comandes.menu) : Response.json({ type: 'about:blank', title: 'down', status: comandes.status }, { status: comandes.status });
  });
});

afterEach(async () => {
  await dropCache();
  vi.restoreAllMocks();
});

async function prices(): Promise<{ status: number; body: CardPrices | null; headers: Headers }> {
  const response = await SELF.fetch(URL_, { headers: { origin: 'http://192.168.1.20:8080' } });
  return { status: response.status, body: response.status === 200 ? readCardPrices(await response.json()) : null, headers: response.headers };
}

describe('GET /card-prices.json, from comandes', () => {
  it("no link: linked false, no CORS (same origin only), and comandes isn't asked", async () => {
    await setRow({ enabled: false });
    const { status, body, headers } = await prices();
    expect(status).toBe(200);
    expect(body).toEqual({ linked: false });
    expect(headers.get('access-control-allow-origin')).toBeNull();
    expect(comandes.asked).toBe(0);
  });

  it("linked: each card entry's price on comandes's menu, kept at the edge for 30 s", async () => {
    await setRow(ON);
    const first = await prices();
    expect(first.body).toEqual({ linked: true, prices: { normal: 1500, especial: 500 } });
    expect(first.headers.get('cache-control')).toBe('public, max-age=30');
    // A new price on comandes: the edge's copy stands until it expires (or is dropped).
    comandes.menu = withEntry(IDS.normal, (e) => ({ ...e, variants: e.variants.map((v) => ({ ...v, priceCents: 1200 })) }));
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: 500 } });
    expect(comandes.asked).toBe(1);
    await dropCache();
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1200, especial: 500 } });
  });

  it("a card players can't buy now has no price: off sale to them («Durant la quina»), sold out, or not on their menu", async () => {
    await setRow(ON);
    comandes.menu = withEntry(IDS.normal, (e) => ({ ...e, availability: { kind: 'unavailable', reason: 'Durant la quina', audience: 'customers' } }));
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: null, especial: 500 } });
    await dropCache();
    comandes.menu = withEntry(IDS.especial, (e) => ({ ...e, variants: e.variants.map((v) => ({ ...v, soldOut: true })) }));
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: null } });
    await dropCache();
    comandes.menu = { ...MENU, entries: MENU.entries.filter((e) => e.id !== IDS.especial) };
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: null } });
    await dropCache();
    comandes.menu = withEntry(IDS.normal, (e) => ({ ...e, availability: { kind: 'limited', remaining: 3 } }));
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: 500 } });
  });

  it("comandes failing: 502, never kept, so the next ask reads comandes again", async () => {
    await setRow(ON);
    comandes.status = 503;
    const down = await prices();
    expect(down.status).toBe(502);
    expect(down.headers.get('cache-control')).toBe('no-store');
    comandes.status = 200;
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: 500 } });
    expect(comandes.asked).toBe(2);
  });

  it('a room asking at once, with nothing at the edge: comandes is asked once and everyone gets its price', async () => {
    await setRow(ON);
    comandes.holdUntil = 60;
    const room = await Promise.all(Array.from({ length: 60 }, () => prices()));
    expect(room.every((r) => r.status === 200 && r.body?.linked === true && r.body.prices.normal === 1500)).toBe(true);
    expect(comandes.asked).toBe(1);
  });

  it('a room asking at once while comandes is down: no price for anyone, nothing kept, and the next ask reads again', async () => {
    await setRow(ON);
    comandes.holdUntil = 20;
    comandes.status = 503;
    const room = await Promise.all(Array.from({ length: 20 }, () => prices()));
    expect(room.every((r) => r.status === 502 && r.headers.get('cache-control') === 'no-store')).toBe(true);
    expect(comandes.asked).toBe(1);
    comandes.status = 200;
    expect((await prices()).body).toEqual({ linked: true, prices: { normal: 1500, especial: 500 } });
    expect(comandes.asked).toBe(2);
  });
});
