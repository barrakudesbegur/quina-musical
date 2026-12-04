// Ajustos › Avisos's song pushes (apps/player/device/song-push.svelte.ts; the user, 4 Dec 2026): off until the player
// turns the switch on, and nothing asks by itself; on, the browser's subscription and the cards go to the cloud; the
// cards follow when they change; off tells the cloud and lets the subscription go unless an order is followed; an
// iPhone's Safari tab waits for the app to be installed; notifications denied say where to change it. And the songs'
// push, as the worker reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../support/svelte-modules.ts';
import type { SongFollow } from '../../../../player/sw/push.ts';
import { notificationOf, readSongFollow, songBody } from '../../../../player/sw/push.ts';
import { buildSongPush } from '../../../../../packages/protocol/song-push.ts';
import { noticesGate } from '../../../../player/logic/notices.ts';

registerSvelteModules();
const { SongPush } = await import('../../../../player/device/song-push.svelte.ts');
type Port = NonNullable<ConstructorParameters<typeof SongPush>[1]>;

const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';

function fakeBrowser(options: { permission?: NotificationPermission; follow?: SongFollow; subscribed?: boolean; ios?: boolean; refuse?: 'prompt' | 'cloud'; orders?: boolean } = {}) {
  const state = {
    permission: options.permission ?? 'default',
    follow: options.follow ?? null,
    subscribed: options.subscribed ?? false,
    prompts: 0,
    sent: [] as { method: string; body: Readonly<Record<string, unknown>> }[],
    unsubscribed: 0,
  };
  const subscription = {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p256', auth: 'auth' } }),
    unsubscribe: async () => {
      state.subscribed = false;
      state.unsubscribed += 1;
      return true;
    },
  };
  const port: Port = {
    ios: options.ios ?? false,
    pushApi: !(options.ios ?? false),
    standalone: () => false,
    pushManager: async () => (options.ios ? null : {
      getSubscription: async () => (state.subscribed ? subscription : null),
      subscribe: async () => {
        if (state.permission !== 'granted') state.prompts += 1;
        if (options.refuse === 'prompt') {
          state.permission = 'denied';
          throw new DOMException('denied', 'NotAllowedError');
        }
        state.permission = 'granted';
        state.subscribed = true;
        return subscription;
      },
    }),
    permission: () => state.permission,
    key: async () => KEY,
    readFollow: async () => state.follow,
    writeFollow: async (follow) => {
      state.follow = follow;
    },
    send: async (method, body) => {
      state.sent.push({ method, body });
      return options.refuse !== 'cloud';
    },
    ordersFollowed: async () => options.orders ?? false,
  };
  return { port, state };
}

const subscriptionJson = { endpoint: ENDPOINT, keys: { p256dh: 'p256', auth: 'auth' } };

test('off by default: opening the app asks nothing and sends nothing', async () => {
  const { port, state } = fakeBrowser();
  const songs = new SongPush('26', port);
  await songs.start([123, 57]);
  assert.equal(songs.offer, 'switch');
  assert.equal(songs.on, false);
  assert.deepEqual([state.prompts, state.sent.length], [0, 0]);
});

test('the switch on: the browser\'s subscription, then the cloud gets the cards; the choice is kept', async () => {
  const { port, state } = fakeBrowser();
  const songs = new SongPush('26', port);
  await songs.start([123, 57]);
  await songs.set(true, [123, 57]);
  assert.equal(songs.on, true);
  assert.equal(state.prompts, 1, "the browser's own prompt, from the tap");
  assert.deepEqual(state.sent, [{ method: 'POST', body: { edition: '26', cards: [123, 57], subscription: subscriptionJson } }]);
  assert.deepEqual(state.follow, { on: true, key: KEY, edition: '26', cards: [123, 57] });
  // The cards change: the cloud follows them.
  await songs.cardsChanged([123, 57, 412]);
  assert.deepEqual(state.sent.at(-1)?.body['cards'], [123, 57, 412]);
});

test('refused by the prompt: back off, and the row says where to change it; refused by the cloud: the failure line', async () => {
  const prompt = fakeBrowser({ refuse: 'prompt' });
  const a = new SongPush('26', prompt.port);
  await a.start([1]);
  await a.set(true, [1]);
  assert.deepEqual([a.on, a.offer, a.failed], [false, 'blocked', false]);
  const cloud = fakeBrowser({ refuse: 'cloud' });
  const b = new SongPush('26', cloud.port);
  await b.start([1]);
  await b.set(true, [1]);
  assert.deepEqual([b.on, b.offer, b.failed], [false, 'switch', true]);
});

test('the app opening renews the link of a phone that turned it on; cards changing while off send nothing', async () => {
  const on = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: true, key: KEY, edition: '26', cards: [5] } });
  const songs = new SongPush('26', on.port);
  await songs.start([5, 6]);
  assert.equal(songs.on, true);
  assert.deepEqual(on.state.sent.map((s) => [s.method, s.body['cards']]), [['POST', [5, 6]]]);
  const off = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: false, key: KEY, edition: '26', cards: [5] } });
  const quiet = new SongPush('26', off.port);
  await quiet.start([5]);
  await quiet.cardsChanged([5, 6]);
  assert.deepEqual([quiet.on, off.state.sent.length], [false, 0], 'turned off stays off, even with notifications allowed');
});

test('off: the cloud forgets the cards, the choice is kept, and the subscription goes unless an order is followed', async () => {
  const lone = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: true, key: KEY, edition: '26', cards: [5] } });
  const a = new SongPush('26', lone.port);
  await a.start([5]);
  lone.state.sent = [];
  await a.set(false, [5]);
  assert.deepEqual(lone.state.sent, [{ method: 'DELETE', body: { endpoint: ENDPOINT } }]);
  assert.equal(lone.state.follow?.on, false);
  assert.equal(lone.state.unsubscribed, 1);
  const withOrders = fakeBrowser({ permission: 'granted', subscribed: true, orders: true, follow: { on: true, key: KEY, edition: '26', cards: [5] } });
  const b = new SongPush('26', withOrders.port);
  await b.start([5]);
  await b.set(false, [5]);
  assert.equal(withOrders.state.unsubscribed, 0, "an order's «Avisa'm» keeps it");
});

test("an iPhone's Safari tab: install first (the switches wait); denied: where to change it", async () => {
  const iphone = fakeBrowser({ ios: true });
  const songs = new SongPush('26', iphone.port);
  await songs.start([1]);
  assert.equal(songs.offer, 'install');
  const row = (offer: 'switch' | 'install' | 'blocked' | 'none') => ({ offer, on: false, busy: false, failed: false });
  assert.equal(noticesGate([row('install'), row('switch')]), 'install');
  assert.equal(noticesGate([row('switch'), row('blocked')]), 'blocked');
  assert.equal(noticesGate([row('switch')]), null);
});

test("the worker shows a song's push as it says, and keeps the follow it reads back", () => {
  const message = buildSongPush({ songId: 64, title: 'Waka Waka', cardIds: [123], atMs: 7 }, 'https://quina.barrakudesbegur.org', '26');
  const shown = notificationOf(JSON.parse(JSON.stringify(message)));
  assert.equal(shown?.title, 'Ha sonat «Waka Waka»');
  assert.equal(shown?.options.body, 'És al teu cartró #123');
  assert.equal(shown?.options.data.navigate, 'https://quina.barrakudesbegur.org/26/123');
  assert.deepEqual(readSongFollow({ on: true, key: KEY, edition: '26', cards: [1, 2] }), { on: true, key: KEY, edition: '26', cards: [1, 2] });
  assert.equal(readSongFollow({ on: true, key: KEY, edition: '26', cards: ['1'] }), null);
  assert.deepEqual(songBody({ edition: '26', cards: [1] }, subscriptionJson), { edition: '26', cards: [1], subscription: subscriptionJson });
});
