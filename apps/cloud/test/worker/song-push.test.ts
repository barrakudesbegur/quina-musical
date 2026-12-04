// `/push/songs` in workerd with the local D1 (the user, 4 Dec 2026; src/ordering/song-route.ts): the key, a phone's
// cards kept and renewed, an empty list or DELETE stopping them, and what it refuses.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { songPushRoute, type SongRouteEnv } from '../../src/ordering/song-route.ts';
import { SongLinkStore } from '../../src/ordering/song-links.ts';
import { fakeBrowser } from '../support/push-browser.ts';

const songs: SongRouteEnv = env;
let ipCount = 0;
const request = (method: string, body?: unknown): Request =>
  new Request('http://localhost/push/songs', {
    method,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': `198.51.100.${String(++ipCount)}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const live = () => new SongLinkStore(env.ORDERING_DB).live(env.EDITION, Date.now());

describe('/push/songs', () => {
  it('hands out the VAPID public key, cacheable', async () => {
    const response = await songPushRoute(request('GET'), songs);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ vapidPublicKey: env.VAPID_PUBLIC_KEY });
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
  });

  it("keeps a phone's card numbers, replaces them, and forgets them on an empty list or DELETE", async () => {
    const browser = await fakeBrowser(`https://fcm.googleapis.com/fcm/send/song-${crypto.randomUUID()}`);
    const post = (cards: number[]) => songPushRoute(request('POST', { edition: env.EDITION, cards, subscription: browser.subscription }), songs);
    expect((await post([123, 57, 123])).status).toBe(200);
    const mine = () => live().then((links) => links.filter((l) => l.endpoint === browser.subscription.endpoint));
    expect((await mine()).map((l) => l.cards)).toEqual([[123, 57]]);
    expect((await post([412])).status).toBe(200);
    expect((await mine()).map((l) => l.cards)).toEqual([[412]]);
    expect(await (await post([])).json()).toEqual({ ok: true, removed: true });
    expect(await mine()).toEqual([]);
    await post([9]);
    const gone = await songPushRoute(request('DELETE', { endpoint: browser.subscription.endpoint }), songs);
    expect(await gone.json()).toEqual({ ok: true, removed: true });
    expect(await mine()).toEqual([]);
  });

  it("refuses another edition's cards, a body that isn't one, and too many cards", async () => {
    const browser = await fakeBrowser(`https://fcm.googleapis.com/fcm/send/song-${crypto.randomUUID()}`);
    expect((await songPushRoute(request('POST', { edition: '25', cards: [1], subscription: browser.subscription }), songs)).status).toBe(409);
    expect((await songPushRoute(request('POST', { edition: env.EDITION, cards: [1] }), songs)).status).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => i + 1);
    expect((await songPushRoute(request('POST', { edition: env.EDITION, cards: many, subscription: browser.subscription }), songs)).status).toBe(400);
    expect((await songPushRoute(request('PUT', {}), songs)).status).toBe(405);
  });
});
