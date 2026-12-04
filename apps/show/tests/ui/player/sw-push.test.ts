// The player's service worker itself (apps/player/sw/player-sw.ts), run in a fake worker scope with synthetic events:
// an order's push shows its notification (and nothing while a player page is focused on screen, nor for another
// message), a song's push shows its cover and the player's own names for its cards (from Chrome's `event.data` and from
// Safari's proposed `event.notification`), a tap focuses a player window and takes it to the order or opens one, and a subscription the browser
// replaced is made again and the cloud told, for every customer this phone follows. What the browser does with a real
// push from a push service is tools/e2e/ordering/h-push.spec.ts's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderPush } from '../../../../../packages/protocol/order-push.ts';
import { buildSongPush } from '../../../../../packages/protocol/song-push.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
type Listener = (event: Record<string, unknown>) => void;

interface FakeWindow {
  url: string;
  focused: boolean;
  visibilityState: string;
  navigated: string[];
  focus(): Promise<FakeWindow>;
  navigate(url: string): Promise<FakeWindow>;
}

const fakeWindow = (url: string, focused: boolean, visibilityState = focused ? 'visible' : 'hidden'): FakeWindow => {
  const w: FakeWindow = {
    url,
    focused,
    visibilityState,
    navigated: [],
    focus: async () => {
      w.focused = true;
      return w;
    },
    navigate: async (to) => {
      w.navigated.push(to);
      w.url = to;
      return w;
    },
  };
  return w;
};

// ---- the scope ---------------------------------------------------------------------------------------------------
const listeners = new Map<string, Listener[]>();
const shown: { title: string; options: Record<string, unknown> }[] = [];
const opened: string[] = [];
const sent: { url: string; method: string; body: unknown }[] = [];
let windows: FakeWindow[] = [];
let kept: unknown = null;
let subscribeKeys: Uint8Array[] = [];
const freshSubscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/new', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/new', keys: { p256dh: 'p2', auth: 'a2' } }) };

const scope = {
  location: new URL(`${ORIGIN}/player-sw.js`),
  registration: {
    pushManager: {
      subscribe: async (options: { applicationServerKey: Uint8Array }) => {
        subscribeKeys.push(options.applicationServerKey);
        return freshSubscription;
      },
    },
    showNotification: async (title: string, options: Record<string, unknown>) => {
      shown.push({ title, options });
    },
  },
  clients: {
    claim: async () => {},
    matchAll: async () => windows,
    openWindow: async (url: string) => {
      opened.push(url);
      return null;
    },
  },
  skipWaiting: async () => {},
  addEventListener: (type: string, listener: Listener) => {
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  },
};

Object.assign(globalThis, {
  self: scope,
  __QUINA_BUILD__: 'test',
  __QUINA_PRECACHE__: [],
  caches: {
    open: async () => ({
      match: async () => (kept === null ? undefined : new Response(JSON.stringify(kept))),
      put: async () => {},
    }),
    keys: async () => [],
    match: async () => undefined,
  },
});
// The cloud, for the worker's own fetches (this file runs in its own process).
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push({ url: String(input), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
  return new Response('{}', { status: 201 });
}) as typeof fetch;
await import('../../../../player/sw/player-sw.ts');

/** Dispatch a synthetic event to the worker; resolves once its waitUntil promises settle. */
async function dispatch(type: string, fields: Record<string, unknown>): Promise<void> {
  const waits: Promise<unknown>[] = [];
  const event = { ...fields, waitUntil: (p: Promise<unknown>) => waits.push(p) };
  for (const listener of listeners.get(type) ?? []) listener(event);
  await Promise.all(waits);
}

const pushOf = (message: unknown) => ({ data: { json: () => message } });
const ready = buildOrderPush({ status: 'ready', eventId: 'evt_1', orderId: 'ord_1', number: 23, handover: 'delivery', atMs: 1_800_000_000_000 }, ORIGIN, '26');

function reset(): void {
  shown.length = 0;
  opened.length = 0;
  sent.length = 0;
  subscribeKeys = [];
  windows = [];
  kept = null;
}

test('the worker listens for push, notificationclick and pushsubscriptionchange (and still its fetch)', () => {
  for (const type of ['install', 'activate', 'fetch', 'push', 'notificationclick', 'pushsubscriptionchange']) assert.equal(listeners.get(type)?.length, 1, type);
});

test('push: an order’s message is shown as it says; nothing while a player page is focused; another message ignored', async () => {
  reset();
  windows = [fakeWindow(`${ORIGIN}/26/`, false)];
  await dispatch('push', pushOf(JSON.parse(JSON.stringify(ready))));
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.title, 'La 23 és llesta!');
  assert.equal(shown[0]?.options['body'], 'Te la portaran');
  assert.equal(shown[0]?.options['tag'], 'order-ord_1');

  reset();
  windows = [fakeWindow(`${ORIGIN}/26/`, true)];
  await dispatch('push', pushOf(ready));
  assert.equal(shown.length, 0, 'the page on screen has its own ready moment');

  reset();
  await dispatch('push', pushOf({ hello: 'world' }));
  await dispatch('push', { data: { json: () => { throw new SyntaxError('not JSON'); } } });
  await dispatch('push', { data: null });
  assert.equal(shown.length, 0);
});

test("push: a song's, with its cover and the player's names for its cards (Chrome's event.data, Safari's event.notification)", async () => {
  const song = buildSongPush({ songId: 64, title: 'Waka Waka', cardIds: [123, 57], atMs: 1_800_000_000_000 }, ORIGIN, '26');
  reset();
  kept = { on: true, key: 'k', edition: '26', cards: [123, 57], names: [{ id: 57, name: 'Àvia' }] };
  windows = [fakeWindow(`${ORIGIN}/26/`, false)];
  await dispatch('push', pushOf(JSON.parse(JSON.stringify(song))));
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.title, '«Waka Waka» ha sonat');
  assert.equal(shown[0]?.options['body'], 'Àvia i #123 la tenen');
  assert.equal(shown[0]?.options['icon'], `${ORIGIN}/covers/64.jpg`);
  assert.equal(shown[0]?.options['badge'], '/icons/player-badge-96.png');
  assert.equal(shown[0]?.options['tag'], 'quina-song');

  // Safari 26.2+: the message it proposes as event.notification, event.data null.
  reset();
  kept = { on: true, key: 'k', edition: '26', cards: [123, 57], names: [{ id: 123, name: 'Iaio' }] };
  const proposed = { title: song.notification.title, body: song.notification.body, icon: song.notification.icon, tag: song.notification.tag, data: JSON.parse(JSON.stringify(song.notification.data)) as unknown };
  await dispatch('push', { data: null, notification: proposed });
  assert.equal(shown.length, 1);
  assert.equal(shown[0]?.options['body'], 'Iaio i #57 la tenen');
  assert.equal(shown[0]?.options['icon'], `${ORIGIN}/covers/64.jpg`);

  // No follow kept (or one from before the names): the numbers. A page on screen: nothing (Safari then shows its own).
  reset();
  await dispatch('push', pushOf(song));
  assert.equal(shown[0]?.options['body'], '#123 i #57 la tenen');
  reset();
  windows = [fakeWindow(`${ORIGIN}/26/`, true)];
  await dispatch('push', { data: null, notification: proposed });
  assert.equal(shown.length, 0);
});

test('a tap: the player window focused and taken to the order; none open, a new one', async () => {
  reset();
  const console = fakeWindow(`${ORIGIN}/console/`, false);
  const player = fakeWindow(`${ORIGIN}/26/`, false);
  windows = [console, player];
  let closed = 0;
  const notification = { data: notificationData(), close: () => (closed += 1) };
  await dispatch('notificationclick', { notification });
  assert.equal(closed, 1);
  assert.deepEqual(player.navigated, [`${ORIGIN}/26/?order=ord_1`]);
  assert.equal(player.focused, true);
  assert.deepEqual(console.navigated, []);
  assert.deepEqual(opened, []);

  reset();
  await dispatch('notificationclick', { notification: { data: notificationData(), close: () => {} } });
  assert.deepEqual(opened, [`${ORIGIN}/26/?order=ord_1`]);
});

function notificationData(): unknown {
  return { ...ready.notification.data, navigate: ready.notification.navigate };
}

test('pushsubscriptionchange: subscribed again with the kept key, every followed customer told, the old endpoint dropped', async () => {
  reset();
  const key = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
  kept = [
    { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'p1', on: true, key },
    { eventId: 'evt_0', customerId: 'cus_0', customerProof: 'p0', on: false, key },
  ];
  await dispatch('pushsubscriptionchange', { oldSubscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/old' }, newSubscription: null });
  assert.equal(subscribeKeys.length, 1);
  assert.equal(Buffer.from(subscribeKeys[0] ?? []).toString('base64url'), key);
  assert.deepEqual(
    sent.map((s) => [s.method, s.url, s.body]),
    [
      ['DELETE', '/push/subscriptions', { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'p1', endpoint: 'https://fcm.googleapis.com/fcm/send/old' }],
      ['POST', '/push/subscriptions', { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'p1', subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/new', keys: { p256dh: 'p2', auth: 'a2' } } }],
    ],
  );

  // Firefox hands the new one in: no subscribe of its own.
  reset();
  kept = [{ eventId: 'evt_1', customerId: 'cus_1', customerProof: 'p1', on: true, key }];
  await dispatch('pushsubscriptionchange', { oldSubscription: null, newSubscription: freshSubscription });
  assert.equal(subscribeKeys.length, 0);
  assert.deepEqual(sent.map((s) => s.method), ['POST']);

  // Nothing followed: nothing done.
  reset();
  await dispatch('pushsubscriptionchange', { oldSubscription: null, newSubscription: null });
  assert.deepEqual([subscribeKeys.length, sent.length], [0, 0]);
});
