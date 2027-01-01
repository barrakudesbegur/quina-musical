// Ajustos › Notificacions's song pushes (apps/player/device/song-push.svelte.ts; the user, 4 Dec 2026): off until the player
// turns the switch on, and nothing asks by itself; on, the browser's subscription and the cards go to the cloud; the
// cards follow when they change; off tells the cloud and lets the subscription go unless an order is followed; an
// iPhone's Safari tab waits for the app to be installed; notifications denied say where to change it. The player's own
// names for its cards are kept beside the follow, on the phone only (never sent), and follow renames. And the songs'
// push as the worker shows it (the user, 5 Dec 2026: "the title starts with the song name, and the description with the
// card label (and if no label, card number)"; the album photo in it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../support/svelte-modules.ts';
import type { SongFollow } from '../../../../player/sw/push.ts';
import { notificationOf, readSongFollow, songBody, songLabels, songProposal } from '../../../../player/sw/push.ts';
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
/** The phone's cards as the app keeps them (logic/storage.ts SavedCard): a number, and a name or none. */
const cards = (...list: (number | [number, string])[]) => list.map((c) => (typeof c === 'number' ? { id: c, name: null } : { id: c[0], name: c[1] }));

test('off by default: opening the app asks nothing and sends nothing', async () => {
  const { port, state } = fakeBrowser();
  const songs = new SongPush('26', port);
  await songs.start(cards(123, 57));
  assert.equal(songs.offer, 'switch');
  assert.equal(songs.canSuggest, true);
  assert.equal(songs.on, false);
  assert.deepEqual([state.prompts, state.sent.length], [0, 0]);
});

test('only an available first choice is suggested, independently of order consent', async () => {
  const follow = { on: false, edition: '26', cards: [128], key: KEY, names: [] };
  const optedOut = fakeBrowser({ permission: 'granted', follow, orders: true });
  const denied = fakeBrowser({ permission: 'denied' });
  const unsupported = fakeBrowser({ ios: true });
  const unreadable = fakeBrowser();
  unreadable.port.readFollow = async () => { throw new Error('unavailable'); };
  for (const { port, state } of [optedOut, denied, unsupported, unreadable]) {
    const songs = new SongPush('26', port);
    assert.equal(songs.canSuggest, false, 'still loading');
    await songs.start(cards(128));
    assert.equal(songs.canSuggest, false);
    assert.deepEqual([state.prompts, state.sent.length], [0, 0]);
  }
  const orders = fakeBrowser({ permission: 'granted', orders: true });
  const songs = new SongPush('26', orders.port);
  await songs.start(cards(128));
  assert.equal(songs.canSuggest, true, 'order alerts alone leave song alerts optional');
  orders.state.permission = 'denied';
  assert.equal(songs.canSuggest, false, 'recheck when permission changes');
});

test('the switch on: the browser\'s subscription, then the cloud gets the cards; the choice is kept', async () => {
  const { port, state } = fakeBrowser();
  const songs = new SongPush('26', port);
  await songs.start(cards(123, 57));
  const activation = songs.set(true, cards(123, 57));
  assert.equal(state.prompts, 1, 'subscribe starts synchronously in the gesture');
  assert.equal(songs.canSuggest, false, 'busy');
  await activation;
  assert.equal(songs.canSuggest, false, 'already activated');
  assert.equal(songs.on, true);
  assert.equal(state.prompts, 1, "the browser's own prompt, from the tap");
  assert.deepEqual(state.sent, [{ method: 'POST', body: { edition: '26', cards: [123, 57], subscription: subscriptionJson } }]);
  assert.deepEqual(state.follow, { on: true, key: KEY, edition: '26', cards: [123, 57], names: [] });
  // The cards change: the cloud follows them.
  await songs.cardsChanged(cards(123, 57, 412));
  assert.deepEqual(state.sent.at(-1)?.body['cards'], [123, 57, 412]);
});

// Hold the cloud's first response until the player has changed the cards or opted out.
async function delayedActivation(rejectReplacement = false) {
  const { port, state } = fakeBrowser({ orders: true });
  const posted = Promise.withResolvers<void>();
  const response = Promise.withResolvers<boolean>();
  const send = port.send;
  port.send = async (method, body) => {
    const sent = await send(method, body);
    if (state.sent.length > 1) return sent && !(method === 'POST' && rejectReplacement);
    posted.resolve();
    return response.promise;
  };
  const songs = new SongPush('26', port);
  await songs.start(cards(123));
  const activation = songs.set(true, cards(123));
  await posted.promise;
  return { songs, state, activation, reply: response.resolve };
}

test('while opting in, only the latest card list is replayed, and names stay local', async () => {
  const { songs, state, activation, reply } = await delayedActivation();
  await songs.cardsChanged(cards(88));
  await songs.cardsChanged(cards([57, 'Prova']));
  reply(true);
  await activation;
  assert.deepEqual(state.sent.map(s => s.body['cards']), [[123], [57]]);
  assert.deepEqual(state.follow?.cards, [57]);
  assert.deepEqual(state.follow?.names, [{ id: 57, name: 'Prova' }]);
  assert.equal(state.prompts, 1);
  assert.ok(state.sent.every(s => !JSON.stringify(s.body).includes('Prova')));
});

test('while opting in, renaming stays local and removing the last card clears the song link', async () => {
  const renamed = await delayedActivation();
  await renamed.songs.cardsChanged(cards([123, 'Prova']));
  renamed.reply(true);
  await renamed.activation;
  assert.equal(renamed.state.sent.length, 1);
  assert.deepEqual(renamed.state.follow?.names, [{ id: 123, name: 'Prova' }]);

  const removed = await delayedActivation();
  await removed.songs.cardsChanged([]);
  removed.reply(true);
  await removed.activation;
  assert.deepEqual(removed.state.sent.map(s => s.body['cards']), [[123], []]);
  assert.deepEqual(removed.state.follow?.cards, []);
  assert.equal(removed.state.unsubscribed, 0);
});

test('an unsuccessful activation or opt-out discards queued edits', async () => {
  const refused = await delayedActivation();
  await refused.songs.cardsChanged(cards(57));
  refused.reply(false);
  await refused.activation;
  assert.equal(refused.state.sent.length, 1);
  assert.equal(refused.state.follow, null);
  assert.equal(refused.songs.failed, true);

  const stale = await delayedActivation(true);
  await stale.songs.cardsChanged(cards(57));
  stale.reply(true);
  await stale.activation;
  assert.deepEqual(stale.state.sent.map(s => s.method), ['POST', 'POST', 'DELETE']);
  assert.equal(stale.state.follow, null);
  assert.equal(stale.songs.failed, true);

  const stopped = await delayedActivation();
  await stopped.songs.cardsChanged(cards(57));
  const off = stopped.songs.set(false, cards(57));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped.state.sent.length, 1, 'DELETE must follow the outstanding POST');
  stopped.reply(true);
  await Promise.all([stopped.activation, off]);
  assert.deepEqual(stopped.state.sent.map(s => s.method), ['POST', 'DELETE']);
  assert.equal(stopped.state.follow?.on, false);
  assert.equal(stopped.state.unsubscribed, 0);
  assert.equal(stopped.songs.busy, false);
});

test('refused by the prompt: back off, and the row says where to change it; refused by the cloud: the failure line', async () => {
  const prompt = fakeBrowser({ refuse: 'prompt' });
  const a = new SongPush('26', prompt.port);
  await a.start(cards(1));
  await a.set(true, cards(1));
  assert.deepEqual([a.on, a.offer, a.failed], [false, 'blocked', false]);
  const cloud = fakeBrowser({ refuse: 'cloud' });
  const b = new SongPush('26', cloud.port);
  await b.start(cards(1));
  await b.set(true, cards(1));
  assert.deepEqual([b.on, b.offer, b.failed], [false, 'switch', true]);
});

test('the app opening renews the link of a phone that turned it on; cards changing while off send nothing', async () => {
  const on = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: true, key: KEY, edition: '26', cards: [5], names: [] } });
  const songs = new SongPush('26', on.port);
  await songs.start(cards(5, 6));
  assert.equal(songs.on, true);
  assert.deepEqual(on.state.sent.map((s) => [s.method, s.body['cards']]), [['POST', [5, 6]]]);
  const off = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: false, key: KEY, edition: '26', cards: [5], names: [] } });
  const quiet = new SongPush('26', off.port);
  await quiet.start(cards(5));
  await quiet.cardsChanged(cards(5, 6));
  assert.deepEqual([quiet.on, off.state.sent.length], [false, 0], 'turned off stays off, even with notifications allowed');
});

for (const path of ['renewal', 'edit'] as const) {
  test(`opting out during a delayed ${path} survives reload and keeps order alerts`, async () => {
    const { port, state } = fakeBrowser({ permission: 'granted', subscribed: true, orders: true, follow: { on: true, key: KEY, edition: '26', cards: [5], names: [] } });
    const songs = new SongPush('26', port);
    if (path === 'edit') await songs.start(cards(5));
    state.sent = [];
    const posted = Promise.withResolvers<void>();
    const response = Promise.withResolvers<boolean>();
    const send = port.send;
    port.send = async (method, body) => {
      await send(method, body);
      if (method === 'DELETE') return true;
      posted.resolve();
      return response.promise;
    };
    const pending = path === 'edit' ? songs.cardsChanged(cards(128)) : songs.start(cards(128));
    await posted.promise;
    const off = songs.set(false, cards(128));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(state.sent.map(s => s.method), ['POST'], 'the deletion must be last');
    assert.equal(state.follow?.on, false, 'the local opt-out need not wait for the network');
    response.resolve(true);
    await Promise.all([pending, off]);
    assert.deepEqual(state.sent.map(s => s.method), ['POST', 'DELETE']);
    assert.equal(state.follow?.on, false);
    assert.equal(state.unsubscribed, 0);
    const reloaded = new SongPush('26', port);
    await reloaded.start(cards(128));
    assert.equal(reloaded.on, false);
    assert.equal(reloaded.canSuggest, false);
    assert.equal(state.sent.length, 2);
  });
}

test('a late local name write cannot overwrite an opt-out', async () => {
  const { port, state } = fakeBrowser({ permission: 'granted', subscribed: true, orders: true, follow: { on: true, key: KEY, edition: '26', cards: [5], names: [] } });
  const songs = new SongPush('26', port);
  await songs.start(cards(5));
  const writing = Promise.withResolvers<void>();
  const delayed = Promise.withResolvers<void>();
  const write = port.writeFollow;
  port.writeFollow = async follow => {
    if (follow.on) {
      writing.resolve();
      await delayed.promise;
    }
    await write(follow);
  };
  const rename = songs.cardsChanged(cards([5, 'Prova']));
  await writing.promise;
  const off = songs.set(false, cards(5));
  delayed.resolve();
  await Promise.all([rename, off]);
  assert.equal(state.follow?.on, false);
  assert.deepEqual(state.follow?.names, []);
  assert.equal(state.unsubscribed, 0);
});

test('renumbering and removing the last card update the song link and keep the order subscription', async () => {
  const { port, state } = fakeBrowser({ orders: true });
  const songs = new SongPush('26', port);
  await songs.start(cards(123));
  await songs.set(true, cards(123));
  await songs.cardsChanged(cards([57, 'Prova']));
  await songs.cardsChanged([]);
  assert.deepEqual(state.sent.map(request => request.body['cards']), [[123], [57], []]);
  assert.deepEqual(state.follow?.names, []);
  assert.equal(state.unsubscribed, 0);
  assert.equal(songs.on, true);
});

test('off: the cloud forgets the cards, the choice is kept, and the subscription goes unless an order is followed', async () => {
  const lone = fakeBrowser({ permission: 'granted', subscribed: true, follow: { on: true, key: KEY, edition: '26', cards: [5], names: [] } });
  const a = new SongPush('26', lone.port);
  await a.start(cards(5));
  lone.state.sent = [];
  await a.set(false, cards(5));
  assert.deepEqual(lone.state.sent, [{ method: 'DELETE', body: { endpoint: ENDPOINT } }]);
  assert.equal(lone.state.follow?.on, false);
  assert.equal(lone.state.unsubscribed, 1);
  const withOrders = fakeBrowser({ permission: 'granted', subscribed: true, orders: true, follow: { on: true, key: KEY, edition: '26', cards: [5], names: [] } });
  const b = new SongPush('26', withOrders.port);
  await b.start(cards(5));
  await b.set(false, cards(5));
  assert.equal(withOrders.state.unsubscribed, 0, "an order's «Avisa'm» keeps it");
});

test("an iPhone's Safari tab: install first (the switches wait); denied: where to change it", async () => {
  const iphone = fakeBrowser({ ios: true });
  const songs = new SongPush('26', iphone.port);
  await songs.start(cards(1));
  assert.equal(songs.offer, 'install');
  const row = (offer: 'switch' | 'install' | 'blocked' | 'none') => ({ offer, on: false, busy: false, failed: false });
  assert.equal(noticesGate([row('install'), row('switch')]), 'install');
  assert.equal(noticesGate([row('switch'), row('blocked')]), 'blocked');
  assert.equal(noticesGate([row('switch')]), null);
});

test("the player's names for its cards: kept beside the follow, never sent; a rename only updates them; a move links the new order", async () => {
  const { port, state } = fakeBrowser();
  const songs = new SongPush('26', port);
  await songs.start(cards(123, [57, 'Àvia']));
  await songs.set(true, cards(123, [57, 'Àvia']));
  assert.deepEqual(state.follow?.names, [{ id: 57, name: 'Àvia' }]);
  assert.deepEqual(state.sent.at(-1)?.body, { edition: '26', cards: [123, 57], subscription: subscriptionJson }, 'numbers only: names never leave the phone');
  const posts = state.sent.length;
  await songs.cardsChanged(cards([123, 'Iaio'], [57, 'Àvia']));
  assert.equal(state.sent.length, posts, 'a rename sends nothing');
  assert.deepEqual(state.follow?.names, [{ id: 123, name: 'Iaio' }, { id: 57, name: 'Àvia' }]);
  await songs.cardsChanged(cards([57, 'Àvia'], [123, 'Iaio']));
  assert.deepEqual(state.sent.at(-1)?.body['cards'], [57, 123], 'moved in Ajustos: the cloud gets the new order');
  await songs.set(false, cards([57, 'Àvia'], [123, 'Iaio']));
  assert.deepEqual(state.follow?.names, [], 'off: the names go');
  assert.ok(state.sent.every((s) => !JSON.stringify(s.body).includes('Àvia')));
});

test('a follow kept before the names (4 Dec) still reads, with none; a broken name is dropped', () => {
  assert.deepEqual(readSongFollow({ on: true, key: KEY, edition: '26', cards: [1, 2] }), { on: true, key: KEY, edition: '26', cards: [1, 2], names: [] });
  assert.deepEqual(readSongFollow({ on: true, key: KEY, edition: '26', cards: [1, 2], names: [{ id: 2, name: 'Àvia' }, { id: 1, name: '' }, { id: '1', name: 'x' }, null] }), {
    on: true,
    key: KEY,
    edition: '26',
    cards: [1, 2],
    names: [{ id: 2, name: 'Àvia' }],
  });
  assert.equal(readSongFollow({ on: true, key: KEY, edition: '26', cards: ['1'] }), null);
  assert.deepEqual(songBody({ edition: '26', cards: [1] }, subscriptionJson), { edition: '26', cards: [1], subscription: subscriptionJson });
});

const ORIGIN = 'https://quina.barrakudesbegur.org';
const push = (cardIds: number[]) => JSON.parse(JSON.stringify(buildSongPush({ songId: 64, title: 'Waka Waka', cardIds, atMs: 7 }, ORIGIN, '26'))) as unknown;

test("the worker's words: the song's name; the card's name first, else its number; the cover beside them, the app's badge", () => {
  const named = notificationOf(push([123]), [{ id: 123, name: 'Àvia' }]);
  assert.equal(named?.options.body, 'Waka Waka');
  assert.doesNotMatch(`${named?.title ?? ''} ${named?.options.body ?? ''}`, /[«»"“”]/u, 'no quotes (the user, 5 Dec)');
  assert.equal(named?.title, 'Àvia la té');
  assert.equal(named?.options.icon, `${ORIGIN}/covers/64.jpg`);
  assert.equal(named?.options.badge, '/icons/player-badge-96.png');
  assert.equal(named?.options.tag, 'quina-song');
  assert.equal(named?.options.renotify, true);
  assert.equal(named?.options.data.navigate, `${ORIGIN}/26/123`);
  assert.equal(notificationOf(push([123]))?.title, '#123 la té', 'no name: its number');
  assert.equal(notificationOf(push([123]), [{ id: 57, name: 'Àvia' }])?.title, '#123 la té', "another card's name");
});

test("several cards: the named ones first, then the numbers, each in the phone's order", () => {
  const names = [
    { id: 45, name: 'Àvia' },
    { id: 9, name: 'Iaio' },
  ];
  assert.deepEqual(songLabels([12, 45, 123, 9], names), ['Àvia', 'Iaio', '#12', '#123']);
  assert.equal(notificationOf(push([12, 45, 123, 9]), names)?.title, 'Àvia, Iaio, #12 i #123 la tenen');
  assert.equal(notificationOf(push([12, 45]), names)?.title, 'Àvia i #12 la tenen');
  assert.equal(notificationOf(push([12, 123]))?.title, '#12 i #123 la tenen');
});

test('a long name (the 20 characters a name may have) shows whole, first: the phone ellipsizes the line, never the worker', () => {
  const long = 'Tieta Remei de Ca la';
  assert.equal(long.length, 20);
  assert.equal(notificationOf(push([123, 57]), [{ id: 57, name: long }])?.title, `${long} i #123 la tenen`);
});

test("Safari 26.2+: the notification it proposes (event.notification), with the names written in; anything else isn't ours", () => {
  const message = buildSongPush({ songId: 64, title: 'Waka Waka', cardIds: [123, 57], atMs: 7 }, ORIGIN, '26');
  const proposed = { title: message.notification.title, body: message.notification.body, icon: message.notification.icon, data: JSON.parse(JSON.stringify(message.notification.data)) as unknown };
  const shown = songProposal(proposed, [{ id: 57, name: 'Àvia' }], ORIGIN, 1000);
  assert.equal(shown?.options.body, 'Waka Waka');
  assert.equal(shown?.title, 'Àvia i #123 la tenen');
  assert.equal(shown?.options.icon, `${ORIGIN}/covers/64.jpg`);
  assert.equal(shown?.options.data.navigate, `${ORIGIN}/26/123`);
  assert.equal(songProposal({ ...proposed, data: { v: 1, kind: 'order' } }, [], ORIGIN, 0), null);
  assert.equal(songProposal({ ...proposed, data: null }, [], ORIGIN, 0), null);
});
