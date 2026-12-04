// The player's service worker, served as /player-sw.js with scope / (D222; apps/player/README.md "Updates and
// offline"). The build (apps/show/vite.config.ts) bundles this file on its own and fills in __QUINA_BUILD__ (an id
// of this build's files) and __QUINA_PRECACHE__ (the player page's own files), so every deploy that changes the
// app changes this file's bytes, and the browser's update check (the page registers it with updateViaCache
// 'none'; the cloud serves it no-cache) finds the new version at once.
//
// - Installs and takes over at once (skipWaiting, then clients.claim): no version waits for every tab to close.
//   The page reloads itself into the new version at a quiet moment (apps/player/device/updates.ts).
// - Network first, always: the cache only answers when the network fails (offline), or when an old page asks for a
//   build file the new deploy no longer has (a 404, or a page's HTML where the file should be: never kept or served as
//   the file; the 3 Dec blank player). The cloud also keeps the previous version's files for a deploy
//   (apps/cloud/scripts/carry-live.ts), and the page reloads itself once when a build file fails (apps/player/index.html).
// - Answers only the player's pages and /assets/ (routing.ts), and the night's images (a cover, a sponsor's logo) from
//   its media cache when it holds them; everything else never reaches respondWith, so /push/subscriptions and
//   /ordering.json always reach the cloud.
// - The night's images in the background (the user, 4 Dec 2026: "it should download the covers in the background, so
//   they dont show loading the first time user sees them"): once the app is idle the page sends the list (every cover of
//   the repertoire in the format it shows, then the plan's logos: device/precache.ts); the worker fetches what it doesn't
//   hold, one at a time at low priority, checks again what it has held longer than MEDIA_REFRESH_MS (a conditional
//   request), and lets go of what the list no longer names (a new repertoire's covers replace the old). It stops when
//   the phone asks to save data.
// - «Avisa'm» (D401, push.ts): an order's push is shown as its Declarative Web Push message says (Chrome and Firefox
//   hand it here; Safari shows it by itself), unless a player page is focused on screen; a tap takes a player window to
//   the order, or opens one; a subscription the browser replaced is made again and the cloud told. A song's push (Ajustos
//   › Avisos, the user, 4 Dec 2026) the same way: shown unless a player page is focused on screen, with the song's cover
//   and the player's own names for its cards (kept beside its follow), its tap opening the card, and its link made again
//   with a replaced subscription. Safari 26.2 and later hand a song's push here too (it's `mutable`), as the
//   notification it proposes (`event.notification`); one this worker doesn't replace, Safari shows as it is.
import {
  FOLLOWS_KEY,
  PUSH_CACHE,
  SONG_FOLLOW_KEY,
  SONG_PUSH_PATH,
  SUBSCRIPTIONS_PATH,
  followBody,
  keyBytes,
  notificationOf,
  pageOnScreen,
  readFollows,
  readSongFollow,
  readSubscription,
  songBody,
  songProposal,
  tapUrl,
  unfollowBody,
  windowForTap,
  type CardName,
  type NotificationToShow,
  type ProposedNotification,
  type PushFollow,
} from './push.ts';
import { assetMissing, cacheKeyOf, cacheName, cacheable, isOldCache, MEDIA_CACHE, mediaStale, precacheUrls, routeOf, SHELL_KEY, type SwRoute } from './routing.ts';

declare const __QUINA_BUILD__: string;
declare const __QUINA_PRECACHE__: readonly string[];

// The worker's own globals, typed here: the app's tsconfig has the DOM's lib, not the worker's.
interface ExtendableEventLike extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEventLike {
  readonly request: Request;
  readonly preloadResponse: Promise<Response | undefined>;
  respondWith(response: Promise<Response>): void;
}
interface PushEventLike extends ExtendableEventLike {
  readonly data: { json(): unknown } | null;
  /** Safari 26.2 and later, for a mutable declarative message: the notification it proposes (`data` is then null). */
  readonly notification?: ProposedNotification | null;
}
interface NotificationClickLike extends ExtendableEventLike {
  readonly notification: { readonly data: unknown; close(): void };
}
interface MessageEventLike extends ExtendableEventLike {
  readonly data: unknown;
}
interface SubscriptionChangeLike extends ExtendableEventLike {
  readonly oldSubscription: PushSubscription | null;
  readonly newSubscription: PushSubscription | null;
}
interface WindowClientLike {
  readonly url: string;
  readonly focused: boolean;
  readonly visibilityState: string;
  focus(): Promise<WindowClientLike>;
  navigate(url: string): Promise<WindowClientLike | null>;
}
interface WorkerScope {
  readonly location: Location;
  readonly registration: {
    readonly navigationPreload?: { enable(): Promise<void> };
    readonly pushManager: PushManager;
    showNotification(title: string, options: NotificationOptions): Promise<void>;
  };
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<readonly WindowClientLike[]>;
    openWindow(url: string): Promise<WindowClientLike | null>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
  addEventListener(type: 'push', listener: (event: PushEventLike) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: NotificationClickLike) => void): void;
  addEventListener(type: 'pushsubscriptionchange', listener: (event: SubscriptionChangeLike) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
}
const worker = self as unknown as WorkerScope;

const CACHE = cacheName(__QUINA_BUILD__);

/** The shell and this build's files, each on its own: one that fails never stops the new version installing. */
async function precache(): Promise<void> {
  const cache = await caches.open(CACHE);
  await Promise.allSettled(
    [SHELL_KEY, ...__QUINA_PRECACHE__].map(async (url) => {
      const response = await fetch(url, { cache: 'no-cache' });
      if (cacheable(response, url === SHELL_KEY ? 'page' : 'asset')) await cache.put(url, response);
    }),
  );
}

worker.addEventListener('install', (event) => {
  void worker.skipWaiting();
  event.waitUntil(precache());
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (isOldCache(name, CACHE)) await caches.delete(name);
      // A page load starts its network request while the worker boots (network first costs no start-up time).
      await worker.registration.navigationPreload?.enable().catch(() => {});
      await worker.clients.claim();
    })(),
  );
});

async function fromCache(route: Exclude<SwRoute, null>, request: Request): Promise<Response | undefined> {
  const key = cacheKeyOf(route, request.url);
  return (await caches.match(key, { cacheName: CACHE })) ?? (await caches.match(key));
}

async function networkFirst(event: FetchEventLike, route: Exclude<SwRoute, null>): Promise<Response> {
  const { request } = event;
  try {
    const response = (route === 'page' ? await event.preloadResponse.catch(() => undefined) : undefined) ?? (await fetch(request));
    // A build file gone from the server (an old page after a deploy): the copy kept, if there is one. Else a plain
    // failure, never a page as the file: the page's own recovery reloads it into the version the server has.
    if (assetMissing(route, response)) return (await fromCache(route, request)) ?? (response.ok ? new Response(null, { status: 404, statusText: 'Not Found' }) : response);
    if (cacheable(response, route)) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(cacheKeyOf(route, request.url), copy)));
    }
    return response;
  } catch (error) {
    // Offline: the last copy of the app, so the offline screens still show.
    const cached = await fromCache(route, request);
    if (cached) return cached;
    throw error;
  }
}

/** A night image: the kept copy at once, else the network (the page's precache run keeps it). */
async function mediaFirst(request: Request): Promise<Response> {
  const kept = await (await caches.open(MEDIA_CACHE)).match(request.url);
  return kept ?? fetch(request);
}

worker.addEventListener('fetch', (event) => {
  const route = routeOf(event.request, worker.location.origin);
  if (route === 'media') event.respondWith(mediaFirst(event.request));
  else if (route) event.respondWith(networkFirst(event, route));
});

// ---- the night's images ---------------------------------------------------------------------------------------------

/** The phone asks to save data (Chrome's Save-Data, the worker's own navigator): no background downloads. */
const savingData = (): boolean => Reflect.get(Reflect.get(self.navigator, 'connection') ?? {}, 'saveData') === true;

async function precacheMedia(urls: readonly string[]): Promise<void> {
  const cache = await caches.open(MEDIA_CACHE);
  const wanted = new Set(urls.map((u) => new URL(u, worker.location.origin).href));
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
  for (const url of wanted) {
    if (savingData()) return;
    const kept = await cache.match(url);
    if (kept && !mediaStale(kept.headers.get('date'), Date.now())) continue;
    try {
      // Low priority: the page's own requests (the feed, a card's covers on screen) go first.
      const response = await fetch(url, { cache: kept ? 'no-cache' : 'default', priority: 'low' });
      if (response.ok && response.type === 'basic' && !response.redirected) await cache.put(url, response);
    } catch {
      return; // offline: the next idle moment tries again
    }
  }
}

worker.addEventListener('message', (event) => {
  const urls = precacheUrls(event.data);
  if (urls) event.waitUntil(precacheMedia(urls));
});

// ---- «Avisa'm» -----------------------------------------------------------------------------------------------------

const windows = () => worker.clients.matchAll({ type: 'window', includeUncontrolled: true });

/** The player's own names for its cards, as the song follow keeps them (none: the numbers). */
const keptNames = async (): Promise<readonly CardName[]> => (await keptSongFollow().catch(() => null))?.names ?? [];

worker.addEventListener('push', (event) => {
  const proposed = event.notification ?? null;
  let message: unknown = null;
  if (proposed === null) {
    try {
      message = event.data?.json() ?? null;
    } catch {
      return; // not JSON: not ours
    }
    if (!notificationOf(message)) return;
  }
  event.waitUntil(
    (async () => {
      if (pageOnScreen(await windows())) return;
      const names = await keptNames();
      const shown: NotificationToShow | null = proposed === null ? notificationOf(message, names) : songProposal(proposed, names, worker.location.origin, Date.now());
      if (shown) await worker.registration.showNotification(shown.title, shown.options);
    })(),
  );
});

worker.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const origin = worker.location.origin;
  const url = tapUrl(event.notification.data, origin);
  event.waitUntil(
    (async () => {
      const open = await windows();
      const at = windowForTap(open, origin);
      const target = at === null ? null : open[at];
      if (!target) {
        await worker.clients.openWindow(url);
        return;
      }
      const focused = await target.focus();
      // navigate() works only on a page this worker controls; one it doesn't is left focused where it is.
      await focused.navigate(url).catch(() => null);
    })(),
  );
});

async function keptFollows(): Promise<PushFollow[]> {
  const kept = await (await caches.open(PUSH_CACHE)).match(FOLLOWS_KEY);
  return kept ? readFollows(await kept.json().catch(() => null)) : [];
}

async function keptSongFollow() {
  const kept = await (await caches.open(PUSH_CACHE)).match(SONG_FOLLOW_KEY);
  return kept ? readSongFollow(await kept.json().catch(() => null)) : null;
}

async function tellCloud(method: 'POST' | 'DELETE', body: Readonly<Record<string, unknown>>, path: string = SUBSCRIPTIONS_PATH): Promise<void> {
  await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
}

// The browser replaced (or dropped) the subscription: make it again with the key it was made with, and follow again
// every customer this phone follows, and its cards' songs, so no page has to be opened for the pushes to keep coming.
worker.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const follows = (await keptFollows()).filter((f) => f.on);
      const songs = await keptSongFollow();
      const key = follows[0]?.key ?? (songs?.on ? songs.key : null);
      if (!key) return;
      const fresh =
        event.newSubscription ?? (await worker.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }).catch(() => null));
      const subscription = fresh ? readSubscription(fresh.toJSON()) : null;
      const old = event.oldSubscription?.endpoint ?? null;
      for (const follow of follows) {
        if (old && old !== subscription?.endpoint) await tellCloud('DELETE', unfollowBody(follow, old));
        if (subscription) await tellCloud('POST', followBody(follow, subscription));
      }
      if (songs?.on) {
        if (old && old !== subscription?.endpoint) await tellCloud('DELETE', { endpoint: old }, SONG_PUSH_PATH);
        if (subscription) await tellCloud('POST', songBody(songs, subscription), SONG_PUSH_PATH);
      }
    })(),
  );
});
