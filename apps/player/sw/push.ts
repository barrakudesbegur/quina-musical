// «Avisa'm» (D401; apps/player/ordering/UX.md § 9): what the player's page and its service worker share about Web Push.
// Pure, so the tests (apps/show/tests/ui/player/sw.test.ts, ordering/push.test.ts) check the code both run.
//
// - **Following.** A phone follows a comandes customer at one event: the cloud's `POST /push/subscriptions` links the
//   browser's push subscription to `{ eventId, customerId }`, and every order of that customer then pushes. The links
//   go 24 h after their last use (apps/cloud/README.md), so the page renews them each time the app opens. What this
//   phone follows is kept in the worker's own cache (PUSH_CACHE, `/push/follows`), the one store both the page and the
//   worker can read: the worker needs it to subscribe again when the browser replaces the subscription
//   (`pushsubscriptionchange`), with no page open.
// - **The body** of a follow is built in one place (`followBody`, `unfollowBody`): the event, comandes's customer id and
//   its proof (`customerProof`, comandes's HMAC of the two, from the order answer or `GET /customers/me`), which the
//   cloud checks so no one can follow someone else's orders.
// - **Showing a push.** The cloud sends a Declarative Web Push message (packages/protocol/order-push.ts): Safari shows it
//   by itself; Chrome and Firefox hand it to the worker, which shows it as it says, unless a player page is on screen
//   and focused (its own ready moment says it: UX.md § 9; Chrome lets a push show nothing only then). A ring replaces
//   the order's notification and alerts (`renotify`); a quiet update (`renotify: false`, `silent: true`) replaces it
//   with no sound or buzz. Every order push is shown: the subscription is userVisibleOnly, and a push that shows
//   nothing gets Chrome's own «updated in the background» notice. Anything else is ignored.
// - **A tap** focuses a player window and takes it to the order (`/26/?order=<id>`), else opens one.
// - **Song pushes** (the user, 4 Dec 2026; packages/protocol/song-push.ts): a phone that turned them on in Ajustos ›
//   Avisos keeps its choice, its card numbers and the key beside the follows (SONG_FOLLOW_KEY), so the worker can link
//   a replaced subscription again; a song's push is shown the same way (never while a player page is on screen), and a
//   tap opens the app on the card (`/26/123`). Its title is the song's name and its body starts with the cards'
//   labels, no quotes (the user, 5 Dec): the cloud names cards by number only, so the follow also keeps the player's
//   own names for its cards (`names`, on the phone only: songBody never sends them), and the worker writes them in
//   (songLabels: the named cards first, then the numbers, each in the phone's order). The song's cover is the
//   notification's icon; the badge stays the app's.
//   Chrome and Firefox hand the message in as `event.data`; Safari 26.2 and later as `event.notification`, the
//   notification it proposes (songProposal).
import { readOrderPush, type OrderPushData } from '../../../packages/protocol/order-push.ts';
import { cardNumber, readSongPush, readSongPushData, SONG_PUSH_PATH, SONG_PUSH_STRINGS, SONG_PUSH_TAG, type SongPushData } from '../../../packages/protocol/song-push.ts';

export { PUSH_CACHE } from './routing.ts';
/** The key, in that cache, of the list of follows (a cache key only: no request ever goes there). */
export const FOLLOWS_KEY = '/push/follows';
/** The cloud's route (same origin as the player). */
export const SUBSCRIPTIONS_PATH = '/push/subscriptions';
/** The notifications' icon and Android's status-bar badge (the installable app's own). */
export const PUSH_ICON = '/icons/player-192.png';
export const PUSH_BADGE = '/icons/player-badge-96.png';

/** The key, in that cache, of this phone's song pushes (a cache key only). */
export const SONG_FOLLOW_KEY = '/push/song-follow';
export { SONG_PUSH_PATH };

/** A card the player named, as the follow keeps it (the phone's own name: logic/storage.ts SavedCard). */
export interface CardName {
  readonly id: number;
  readonly name: string;
}

/**
 * This phone's song pushes: on or off (off: never turned on by itself), the key, the edition and its card numbers (in
 * the phone's order, as the cloud has them), and the names of the cards the player named (never sent: the worker's
 * words only).
 */
export interface SongFollow {
  readonly on: boolean;
  readonly key: string;
  readonly edition: string;
  readonly cards: readonly number[];
  readonly names: readonly CardName[];
}

/** The kept song follow, checked, or null. A follow kept before the names (4 Dec) has none; a broken name is dropped. */
export function readSongFollow(value: unknown): SongFollow | null {
  if (!isRecord(value)) return null;
  const { on, key, edition, cards, names } = value;
  if (typeof on !== 'boolean' || typeof key !== 'string' || typeof edition !== 'string' || !Array.isArray(cards)) return null;
  const ids: unknown[] = cards;
  if (!ids.every((id): id is number => typeof id === 'number' && Number.isInteger(id))) return null;
  const kept: unknown[] = Array.isArray(names) ? names : [];
  return { on, key, edition, cards: ids, names: kept.flatMap(readCardName) };
}

function readCardName(value: unknown): CardName[] {
  if (!isRecord(value)) return [];
  const { id, name } = value;
  return typeof id === 'number' && Number.isInteger(id) && typeof name === 'string' && name !== '' ? [{ id, name }] : [];
}

/** The names of the cards the player named, from the phone's cards (logic/storage.ts SavedCard). */
export const cardNames = (cards: readonly { readonly id: number; readonly name: string | null }[]): CardName[] =>
  cards.flatMap(({ id, name }) => (name === null ? [] : [{ id, name }]));

/**
 * The cards a song push names, as the phone says them: the ones the player named first, by their names, then the
 * others by their numbers («#123»), each in the push's order (the phone's own, as it sent them to the cloud).
 */
export function songLabels(cardIds: readonly number[], names: readonly CardName[]): string[] {
  const nameOf = (id: number): string | null => names.find((n) => n.id === id)?.name ?? null;
  const named = cardIds.flatMap((id) => {
    const name = nameOf(id);
    return name === null ? [] : [name];
  });
  return [...named, ...cardIds.filter((id) => nameOf(id) === null).map(cardNumber)];
}

/** The body for `POST /push/songs`: this subscription, for these cards. */
export function songBody(follow: Pick<SongFollow, 'edition' | 'cards'>, subscription: SubscriptionJson): Readonly<Record<string, unknown>> {
  return { edition: follow.edition, cards: [...follow.cards], subscription };
}

/** One comandes customer this phone follows, or chose not to («Avisa'm» off: `on` false, so it's never turned on by itself). */
export interface PushFollow {
  readonly eventId: string;
  readonly customerId: string;
  readonly customerProof: string;
  readonly on: boolean;
  /** The VAPID public key the subscription was made with (base64url), to make it again. */
  readonly key: string;
}

/** `PushSubscription.toJSON()`, as the cloud reads it. */
export interface SubscriptionJson {
  readonly endpoint: string;
  readonly expirationTime?: number | null;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

/** Who a follow is for: the cloud's check of it. */
type Customer = Pick<PushFollow, 'eventId' | 'customerId' | 'customerProof'>;

/** The body for `POST /push/subscriptions`: follow that customer from this subscription. */
export function followBody(follow: Customer, subscription: SubscriptionJson): Readonly<Record<string, unknown>> {
  return { eventId: follow.eventId, customerId: follow.customerId, customerProof: follow.customerProof, subscription };
}

/** The body for `DELETE /push/subscriptions`: stop following that customer from this endpoint. */
export function unfollowBody(follow: Customer, endpoint: string): Readonly<Record<string, unknown>> {
  return { eventId: follow.eventId, customerId: follow.customerId, customerProof: follow.customerProof, endpoint };
}

/** A subscription's JSON as the browser gives it, checked (null for anything without an endpoint and both keys). */
export function readSubscription(value: unknown): SubscriptionJson | null {
  if (!isRecord(value)) return null;
  const { endpoint, keys, expirationTime } = value;
  if (typeof endpoint !== 'string' || !isRecord(keys)) return null;
  const { p256dh, auth } = keys;
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  return { endpoint, keys: { p256dh, auth }, ...(typeof expirationTime === 'number' ? { expirationTime } : {}) };
}

/** The kept follows, checked one by one (a broken entry is dropped, never the whole list). */
export function readFollows(value: unknown): PushFollow[] {
  if (!Array.isArray(value)) return [];
  const follows: PushFollow[] = [];
  const items: readonly unknown[] = value;
  for (const item of items) {
    if (!isRecord(item)) continue;
    const { eventId, customerId, customerProof, on, key } = item;
    if (typeof eventId !== 'string' || typeof customerId !== 'string' || typeof customerProof !== 'string') continue;
    if (typeof on === 'boolean' && typeof key === 'string') follows.push({ eventId, customerId, customerProof, on, key });
  }
  return follows;
}

/** This event's follow, or null. */
export const followOf = (follows: readonly PushFollow[], eventId: string): PushFollow | null => follows.find((f) => f.eventId === eventId) ?? null;

/** The list with this event's follow set (one per event: a new customer at the same event replaces the old one). */
export function withFollow(follows: readonly PushFollow[], follow: PushFollow): PushFollow[] {
  return [...follows.filter((f) => f.eventId !== follow.eventId), follow];
}

/** Whether any follow still wants pushes (none: the browser's subscription can go). */
export const anyOn = (follows: readonly PushFollow[]): boolean => follows.some((f) => f.on);

/** The base64url VAPID key as `applicationServerKey` wants it. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---- the worker's side ----------------------------------------------------------------------------------------------

/** What `showNotification(title, options)` gets for a push. */
export interface NotificationToShow {
  readonly title: string;
  readonly options: {
    readonly body: string;
    readonly tag: string;
    /** True: it alerts as it replaces the order's notification; false: a quiet update. */
    readonly renotify: boolean;
    /** Only on a quiet update: no sound, no buzz. */
    readonly silent?: true;
    readonly lang: 'ca';
    readonly timestamp: number;
    /** The app's icon (an order), or the song's cover (a song). */
    readonly icon: string;
    readonly badge: string;
    readonly data: (OrderPushData | SongPushData) & { readonly navigate: string };
  };
}

/**
 * The notification an order's or a song's push asks for, or null for any other message (another format, another
 * sender). A song's names its cards with `names` (songLabels) and shows its cover.
 */
export function notificationOf(message: unknown, names: readonly CardName[] = []): NotificationToShow | null {
  const order = readOrderPush(message);
  if (order !== null) {
    const n = order.notification;
    return {
      title: n.title,
      options: {
        body: n.body,
        tag: n.tag,
        renotify: n.renotify,
        ...(n.silent ? { silent: true as const } : {}),
        lang: 'ca',
        timestamp: n.timestamp,
        icon: PUSH_ICON,
        badge: PUSH_BADGE,
        data: { ...n.data, navigate: n.navigate },
      },
    };
  }
  const song = readSongPush(message);
  if (song === null) return null;
  const n = song.notification;
  return songNotification({ title: songName(n, n.data), icon: n.icon, navigate: n.navigate, timestamp: n.timestamp, data: n.data }, names);
}

/** What Safari's `event.notification` holds of a mutable declarative message (WebKit's Notification). */
export interface ProposedNotification {
  readonly title: string;
  readonly body?: string;
  readonly icon: string;
  readonly data: unknown;
}

/**
 * A song's push as Safari (26.2 and later) hands it to the worker: the notification it proposes, with the cards'
 * numbers; null for anything else (an order's never comes this way: it isn't mutable). The worker's notification
 * replaces it, so its tap is notificationclick's, as on Chrome (to the card: `data.url`).
 */
export function songProposal(proposed: ProposedNotification, names: readonly CardName[], origin: string, nowMs: number): NotificationToShow | null {
  const data = readSongPushData(proposed.data);
  if (data === null || proposed.title === '') return null;
  return songNotification({ title: songName(proposed, data), icon: proposed.icon, navigate: tapUrl(data, origin), timestamp: nowMs, data }, names);
}

/** A notification queued by an older server still carries the song on its first line. */
function songName(n: { title: string; body?: string }, data: SongPushData): string {
  return n.body && n.title === SONG_PUSH_STRINGS.body(data.cardIds.map(cardNumber)) ? n.body : n.title;
}

function songNotification(n: { title: string; icon: string; navigate: string; timestamp: number; data: SongPushData }, names: readonly CardName[]): NotificationToShow {
  return {
    title: SONG_PUSH_STRINGS.body(songLabels(n.data.cardIds, names)),
    options: {
      body: n.title,
      tag: SONG_PUSH_TAG,
      renotify: true,
      lang: 'ca',
      timestamp: n.timestamp,
      icon: n.icon,
      badge: PUSH_BADGE,
      data: { ...n.data, navigate: n.navigate },
    },
  };
}

/** A window of the player's, as `clients.matchAll({ type: 'window' })` lists it. */
export interface WindowLike {
  readonly url: string;
  readonly focused: boolean;
  readonly visibilityState: string;
}

/** A player page is on screen and focused: its own ready moment says it, so the worker shows nothing. */
export const pageOnScreen = (windows: readonly WindowLike[]): boolean => windows.some((w) => w.focused && w.visibilityState === 'visible');

/** The player's own pages (the root and an edition's: /, /26/, /26/123), not the console or Admin. */
function isPlayerWindow(url: string, origin: string): boolean {
  try {
    const u = new URL(url);
    return u.origin === origin && (u.pathname === '/' || /^\/\d{2}(?:\/|$)/.test(u.pathname));
  } catch {
    return false;
  }
}

/** The page a tap opens: the push's own URL, made absolute on this origin (anything else: the player's root). */
export function tapUrl(data: unknown, origin: string): string {
  const url = isRecord(data) ? data['url'] : null;
  if (typeof url === 'string' && url.startsWith('/')) {
    const target = new URL(url, origin);
    if (target.origin === origin) return target.href;
  }
  return new URL('/', origin).href;
}

/** Which open window a tap takes over (its index): a focused player page first, then any player page; null: open one. */
export function windowForTap(windows: readonly WindowLike[], origin: string): number | null {
  let fallback: number | null = null;
  for (const [i, w] of windows.entries()) {
    if (!isPlayerWindow(w.url, origin)) continue;
    if (w.focused) return i;
    fallback ??= i;
  }
  return fallback;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
