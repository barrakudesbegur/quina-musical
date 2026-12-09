// The player's service worker (D222): which requests it answers (only the player's pages and the hashed build
// files; never the console, Admin, the API, the socket, the audio, last year's /sw.js, the cloud's ordering routes, a
// non-GET or another origin), what it keeps for offline, and its caches' names (kept by the legacy cleanup). «Avisa'm»
// (sw/push.ts, D401): what an order's push shows, when a page on screen says it instead, where a tap goes, and what the
// phone follows (the bodies for the cloud, kept in the worker's own cache across builds).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEGACY } from '../../../../player/config.ts';
import { DEFAULT_CLEANUP } from '../../../../player/logic/cleanup.ts';
import { buildOrderPush } from '../../../../../packages/protocol/order-push.ts';
import {
  PUSH_CACHE,
  anyOn,
  followBody,
  followOf,
  keyBytes,
  notificationOf,
  pageOnScreen,
  readFollows,
  readSubscription,
  tapUrl,
  unfollowBody,
  windowForTap,
  withFollow,
} from '../../../../player/sw/push.ts';
import { assetMissing, cacheKeyOf, cacheName, cacheable, isOldCache, isPlayerPage, routeOf, SHELL_KEY, SW_CACHE_PREFIX } from '../../../../player/sw/routing.ts';

const ORIGIN = 'https://quina.barrakudesbegur.org';
const get = (path: string, mode = 'no-cors') => ({ url: `${ORIGIN}${path}`, method: 'GET', mode });
const page = (path: string) => get(path, 'navigate');

test('the player pages are answered, network first: the root, last year’s ?c= links and card links', () => {
  for (const path of ['/', '/index.html', '/?c=123', '/26/', '/26/123', '/26/123/', '/25/88', '/26']) assert.equal(routeOf(page(path), ORIGIN), 'page', path);
});

test('a table link is a player page too (D406): opened offline, it gets the cached app', () => {
  for (const path of ['/26/t/k7m2q', '/26/t/k7m2q/', '/26/t/3hx9d', '/26/t/a1', '/26/t/fora-1', '/26/t/extra-4', '/26/t/extra-8', '/26/t/extra-8/', '/26/t/preus-barra', '/25/t/k7m2q', `/26/t/${'x'.repeat(32)}`]) assert.equal(routeOf(page(path), ORIGIN), 'page', path);
  assert.equal(cacheKeyOf('page', `${ORIGIN}/26/t/k7m2q`), SHELL_KEY, 'every page is the one app');
  // not a table link: no id, an id the router wouldn't read, more after it, or not a page load
  for (const path of ['/26/t', '/26/t/', `/26/t/${'x'.repeat(33)}`, '/26/t/k7m2q/x', '/t/k7m2q', '/226/t/k7m2q']) assert.equal(routeOf(page(path), ORIGIN), null, path);
  assert.equal(routeOf(get('/26/t/k7m2q'), ORIGIN), null, 'a fetch of it is no page load');
});

test('the hashed build files are answered, whoever asks for them', () => {
  assert.equal(routeOf(get('/assets/player-ZmReeAoJ.js'), ORIGIN), 'asset');
  assert.equal(routeOf(get('/assets/player-Bt18Uwce.css', 'cors'), ORIGIN), 'asset');
});

test('never answered: the console, Admin, the API, the socket, the audio, both workers, the rest of the site', () => {
  const never = [
    page('/console/'),
    page('/console'),
    page('/console/?pair=1'),
    page('/admin/'),
    page('/admin'),
    get('/api/plan'),
    get('/api'),
    get('/ws/feed'),
    get('/media/12.mp3'),
    get('/sw.js'),
    get('/player-sw.js'),
    get('/player-sw.js?v=2'),
    get('/cards/cards.json'),
    // the cloud's ordering routes (D401): always the network's
    get('/ordering.json'),
    get('/push/subscriptions'),
    { ...get('/push/subscriptions'), method: 'POST' },
    { ...get('/push/subscriptions'), method: 'DELETE' },
    { ...get('/hooks/comandes'), method: 'POST' },
    // a cover by its content key is the night's media (precache.test.ts); a cover in another format, or at its plain
    // name (revalidated by the HTTP cache: the user, 5 Dec 2026), never
    get('/covers/12.webp'),
    get('/covers/12.jpg'),
    get('/covers/12.jxl'),
    // the site's version (packages/protocol/site-version.ts): always the network's
    get('/version.json'),
    get('/push/songs'),
    get('/player.webmanifest'),
    get('/icons/player-192.png'),
    page('/stage/'),
    page('/26/123/x'),
    page('/whatever'),
    // a page path, but not a page load
    get('/'),
    get('/26/123'),
  ];
  for (const request of never) assert.equal(routeOf(request, ORIGIN), null, request.url);
  // a folder named like one isn't one of them
  assert.equal(routeOf(get('/assets/admin-x.js'), ORIGIN), 'asset');
});

test('never answered: anything but a GET, and any other origin', () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) assert.equal(routeOf({ ...page('/'), method }, ORIGIN), null, method);
  assert.equal(routeOf({ ...get('/assets/a.js'), method: 'POST' }, ORIGIN), null);
  assert.equal(routeOf({ url: 'https://fonts.example.com/assets/a.js', method: 'GET', mode: 'cors' }, ORIGIN), null);
  assert.equal(routeOf({ url: 'http://quina.barrakudesbegur.org/', method: 'GET', mode: 'navigate' }, ORIGIN), null);
  assert.equal(routeOf({ url: 'not a url', method: 'GET', mode: 'navigate' }, ORIGIN), null);
});

test('isPlayerPage: only the root and card links', () => {
  assert.ok(isPlayerPage('/'));
  assert.ok(isPlayerPage('/26/1234'));
  assert.ok(!isPlayerPage('/26/12345'));
  assert.ok(!isPlayerPage('/2026/12'));
  assert.ok(!isPlayerPage('/player/'));
});

const headersOf = (type: string) => ({ get: (name: string) => (name.toLowerCase() === 'content-type' ? type : null) });

test('only a plain same-origin 200 is kept for offline: never a redirect (Access), an error or an opaque answer', () => {
  const ok = { ok: true, status: 200, type: 'basic', redirected: false, headers: headersOf('text/javascript') };
  for (const route of ['page', 'asset'] as const) {
    assert.ok(cacheable(ok, route));
    assert.ok(!cacheable({ ...ok, redirected: true }, route));
    assert.ok(!cacheable({ ...ok, ok: false, status: 404 }, route));
    assert.ok(!cacheable({ ...ok, ok: false, status: 0, type: 'opaqueredirect' }, route));
    assert.ok(!cacheable({ ...ok, status: 206 }, route));
    assert.ok(!cacheable({ ...ok, type: 'cors' }, route));
  }
});

test("a build file answered with a page (the cloud's old SPA fallback, 3 Dec) is missing: never kept, the old copy served instead", () => {
  const page = { ok: true, status: 200, type: 'basic', redirected: false, headers: headersOf('text/html; charset=utf-8') };
  assert.ok(cacheable(page, 'page'), 'a page is kept as the shell');
  assert.ok(!cacheable(page, 'asset'), 'never under a build file’s name');
  assert.ok(assetMissing('asset', page));
  assert.ok(!assetMissing('page', page));
  assert.ok(assetMissing('asset', { ...page, ok: false, status: 404, headers: headersOf('text/plain') }), 'the cloud’s 404 now');
  assert.ok(!assetMissing('asset', { ...page, headers: headersOf('text/javascript') }));
});

test('every page is kept as the one shell; a build file under its own address', () => {
  assert.equal(cacheKeyOf('page', `${ORIGIN}/26/123`), SHELL_KEY);
  assert.equal(cacheKeyOf('asset', `${ORIGIN}/assets/a.js`), `${ORIGIN}/assets/a.js`);
});

test('caches: one per build, older builds’ deleted, nobody else’s touched; the legacy cleanup keeps them and the worker', () => {
  const current = cacheName('abc123');
  assert.equal(current, 'quina-player-abc123');
  assert.ok(isOldCache('quina-player-old', current));
  assert.ok(!isOldCache(current, current));
  assert.ok(!isOldCache('songs-cache', current));
  assert.equal(SW_CACHE_PREFIX, LEGACY.ourCachePrefix);
  assert.ok(DEFAULT_CLEANUP.isOurCache(current));
  assert.ok(DEFAULT_CLEANUP.isOurWorker(`${ORIGIN}/player-sw.js`));
  assert.ok(!DEFAULT_CLEANUP.isOurWorker(`${ORIGIN}/sw.js`));
});

test('the push cache: kept across builds by the worker, and by the legacy cleanup', () => {
  assert.equal(PUSH_CACHE, 'quina-player-push');
  assert.ok(!isOldCache(PUSH_CACHE, cacheName('abc123')));
  assert.ok(DEFAULT_CLEANUP.isOurCache(PUSH_CACHE));
});

const ready = buildOrderPush({ status: 'ready', eventId: 'evt_1', orderId: 'ord_1', number: 23, handover: 'pickup', atMs: 1_800_000_000_000 }, ORIGIN, '26');

test('an order’s push: shown as its Declarative Web Push message says, with the app’s icon; anything else ignored', () => {
  const shown = notificationOf(JSON.parse(JSON.stringify(ready)));
  assert.deepEqual(shown, {
    title: 'La 23 és llesta!',
    options: {
      body: 'Passa a la barra',
      tag: 'order-ord_1',
      renotify: true,
      lang: 'ca',
      timestamp: 1_800_000_000_000,
      icon: '/icons/player-192.png',
      badge: '/icons/player-badge-96.png',
      data: { v: 1, status: 'ready', eventId: 'evt_1', orderId: 'ord_1', number: 23, url: '/26/?order=ord_1', navigate: `${ORIGIN}/26/?order=ord_1` },
    },
  });
  assert.equal(notificationOf({ title: 'Hola' }), null);
  assert.equal(notificationOf({ web_push: 8030, notification: { title: 'x' } }), null);
  assert.equal(notificationOf(null), null);
});

test('a quiet update (a part handed over, more to come): it replaces the order’s notification silently, never alerting', () => {
  const quiet = buildOrderPush(
    { status: 'partWithYou', eventId: 'evt_1', orderId: 'ord_1', number: 23, handover: 'delivery', atMs: 1_800_000_000_000, ring: false, parts: { now: ['Cervesa'], later: ['Bikini'] } },
    ORIGIN,
    '26',
  );
  const shown = notificationOf(JSON.parse(JSON.stringify(quiet)));
  assert.ok(shown);
  assert.deepEqual([shown.options.tag, shown.options.renotify, shown.options.silent], ['order-ord_1', false, true], 'the same tag, no renotify, silent');
  assert.equal(shown.title, 'La 23: ja en tens una part');
  const ring = notificationOf(JSON.parse(JSON.stringify(ready)));
  assert.ok(ring);
  assert.equal('silent' in ring.options, false, 'a ring leaves the sound to the phone’s settings');
  // A message from before quiet updates (no `silent`) still shows, as a ring.
  const old = JSON.parse(JSON.stringify(ready)) as { notification: Record<string, unknown> };
  delete old.notification['silent'];
  assert.equal(notificationOf(old)?.options.renotify, true);
});

test('a player page on screen and focused says it itself: the worker shows nothing then', () => {
  assert.ok(pageOnScreen([{ url: `${ORIGIN}/26/`, focused: true, visibilityState: 'visible' }]));
  assert.ok(!pageOnScreen([{ url: `${ORIGIN}/26/`, focused: false, visibilityState: 'visible' }]));
  assert.ok(!pageOnScreen([{ url: `${ORIGIN}/26/`, focused: true, visibilityState: 'hidden' }]));
  assert.ok(!pageOnScreen([]));
});

test('a tap: a focused player window first, then any player window, else a new one; at the push’s own page on this origin', () => {
  const windows = [
    { url: `${ORIGIN}/console/`, focused: true, visibilityState: 'visible' },
    { url: `${ORIGIN}/26/123`, focused: false, visibilityState: 'hidden' },
    { url: `${ORIGIN}/26/`, focused: true, visibilityState: 'visible' },
  ];
  assert.equal(windowForTap(windows, ORIGIN), 2);
  assert.equal(windowForTap(windows.slice(0, 2), ORIGIN), 1, 'the console is never taken over');
  assert.equal(windowForTap([windows[0]!, { url: 'https://other.example/26/', focused: false, visibilityState: 'hidden' }], ORIGIN), null);
  assert.equal(windowForTap([{ url: `${ORIGIN}/`, focused: false, visibilityState: 'hidden' }], ORIGIN), 0, 'the root is the player too');
  assert.equal(tapUrl(ready.notification.data, ORIGIN), `${ORIGIN}/26/?order=ord_1`);
  assert.equal(tapUrl({ url: '//evil.example/x' }, ORIGIN), `${ORIGIN}/`, 'another origin: the player instead');
  assert.equal(tapUrl({ url: 'https://evil.example/' }, ORIGIN), `${ORIGIN}/`);
  assert.equal(tapUrl(null, ORIGIN), `${ORIGIN}/`);
});

test('what the phone follows: the cloud’s bodies (the customer’s proof in each), kept per event, read back checked', () => {
  const follow = { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof', on: true, key: 'BPkey' };
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
  assert.deepEqual(followBody(follow, subscription), { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof', subscription });
  assert.deepEqual(unfollowBody(follow, subscription.endpoint), { eventId: 'evt_1', customerId: 'cus_1', customerProof: 'proof', endpoint: subscription.endpoint });
  assert.deepEqual(readSubscription({ ...subscription, expirationTime: null }), subscription);
  assert.equal(readSubscription({ endpoint: 'x', keys: { p256dh: 'p' } }), null);
  const list = withFollow([follow, { ...follow, eventId: 'evt_2', on: false }], { ...follow, customerId: 'cus_2' });
  assert.deepEqual(list.map((f) => [f.eventId, f.customerId]), [['evt_2', 'cus_1'], ['evt_1', 'cus_2']], 'one follow per event');
  assert.equal(followOf(list, 'evt_2')?.on, false);
  assert.ok(anyOn(list));
  assert.ok(!anyOn([{ ...follow, on: false }]));
  assert.deepEqual(readFollows([follow, { eventId: 'evt_3' }, 'junk', { ...follow, customerProof: 7 }]), [follow], 'a broken entry is dropped alone');
  assert.deepEqual(readFollows({ not: 'a list' }), []);
});

test('the VAPID key as applicationServerKey: base64url to its 65 bytes', () => {
  const key = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
  const bytes = keyBytes(key);
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 0x04, 'an uncompressed P-256 point');
  assert.equal(Buffer.from(bytes).toString('base64url'), key);
});
