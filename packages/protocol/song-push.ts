// The Web Push message the cloud sends a phone when a song lands on one of its cards (the user, 4 Dec 2026: "If the
// player wants, when player has a song and is not in the app, would be nice we showed a push notification. this can be
// configured in settings. dont prompt the user, simply leave it in settings"). A phone opts in from Ajustos › Avisos:
// it sends the cloud its card numbers (`POST /push/songs`), never names. At a landing (only once the laptop journalled
// it: the feed never carries a song before it lands, D277), the GameRoom pushes to the phones with a card that plays the
// round and holds the song on the round's side. A tap opens the app on the first card (`/26/123`, which shows a card
// already saved).
//
// What it says, the important words first (the user, 5 Dec 2026: "the title starts with the song name, and the
// description with the card label (and if no label, card number)", then "in the notifications, no need to use quotes,
// and title can be just the song name"): the title is the song's name alone, the body the cards that hold it, Àvia la
// té. No quotes anywhere. The cloud knows only numbers (#123 la té); the phone's service worker writes the player's own
// names for its cards in their place (apps/player/sw/push.ts songLabels), where it shows the push itself. And the
// song's cover (the user, 5 Dec: "can we put the album photo in the notification?"), as `icon`: the cloud's own small
// JPEG (/covers/<id>.jpg, at most 256 px a side, kept a day: apps/cloud/scripts/assets.ts, static/_headers), never the
// JPEG XL (Firefox for Android decodes a notification's icon with Android's own decoder, which reads no JPEG XL; Chrome
// before 155 has none) and never WebP.
//
// The same Declarative Web Push shape as an order's (order-push.ts), but `mutable`
// (https://w3c.github.io/push-api/#declarative-push-message: it "causes a push event to be dispatched to a service
// worker"):
// - Chrome (no declarative push) and Firefox until 162 hand it to the player's service worker as `event.data`; the
//   worker shows it with the names, unless a player page is focused on screen (the app is in use: the phone already
//   shows the song). Android shows the cover as the notification's large picture, beside the words, and keeps the
//   app's badge in the status bar.
// - Safari 26.2 and later (iOS, iPadOS, macOS) wake the worker for it with the message as `event.notification` (and
//   `event.data` null; WebKit's ServiceWorkerThread::queueTaskToFireDeclarativePushEvent), and show the worker's
//   notification in its place; if the worker shows none in time, Safari shows the message as it is (with the numbers),
//   and never counts it as a silent push (WebKit's WebPushDaemon). Safari 18.4 to 26.1 read `mutable` only inside
//   `notification` (Safari 26.2's release notes): there it shows the message as it is. Safari ignores `icon` (the app's
//   own icon shows).
// - Firefox is to show declarative messages itself from 162 (Mozilla's intent to ship, 16 Nov 2026), with no
//   `mutable`: the message as it is there, its cover included.

/** The cloud's route: `GET` the VAPID public key, `POST` a phone's cards, `DELETE` them. */
export const SONG_PUSH_PATH = '/push/songs';

/** `GET /push/songs`: the key a phone subscribes with (the same as the order pushes'). */
export interface SongPushKey {
  vapidPublicKey: string;
}

/** The most card numbers a phone sends (as the feed's `?cards=`, protocol/public.ts PUBLIC_FEED.maxCardsPerPhone). */
export const SONG_PUSH_MAX_CARDS = 30;

/** `POST /push/songs`: this phone's subscription and its card numbers (an empty list stops the pushes, as DELETE). */
export interface SongPushSubscribe {
  /** The year tag ('26'): a link is for this edition's cards. */
  edition: string;
  cards: number[];
  subscription: { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } };
}

/** `DELETE /push/songs`: the subscription's endpoint names it. */
export interface SongPushUnsubscribe {
  endpoint: string;
}

/** What the phone's service worker gets, besides the notification's text. */
export interface SongPushData {
  v: 1;
  kind: 'song';
  songId: number;
  /** The phone's cards that hold it, as numbers, in the order the phone sent them. */
  cardIds: number[];
  /** The page a tap opens, on the player's origin: `/26/123`. */
  url: string;
}

export interface SongPushNotification {
  title: string;
  /** With the card numbers: the worker writes the names in their place where it can. */
  body: string;
  /** The song's cover, absolute, on the player's origin (https://quina.barrakudesbegur.org/covers/64.jpg). */
  icon: string;
  /** The absolute URL a tap opens (required by the declarative format). */
  navigate: string;
  lang: 'ca';
  /** One for every song push: a newer landing replaces the last one's notification (where the browser honours tags). */
  tag: string;
  renotify: true;
  silent: false;
  /** When the song landed (ms since the epoch, the cloud's clock). */
  timestamp: number;
  data: SongPushData;
}

/** The push message's JSON. */
export interface SongPushMessage {
  web_push: 8030;
  /** The worker writes the names in (Safari 26.2 and later wake it for this; Chrome and Firefox always do). */
  mutable: true;
  notification: SongPushNotification;
}

/** The notification's tag: one at a time on the lock screen. */
export const SONG_PUSH_TAG = 'quina-song';

/** A card as the cloud names it: its number («#123»). */
export const cardNumber = (id: number): string => `#${String(id)}`;

/** The body's words (Catalan, short, no quotes): «Àvia la té», «#12 i #45 la tenen». The title is the song's name. */
export const SONG_PUSH_STRINGS = Object.freeze({
  /** The cards that hold it, by their labels (a name, else the number), in the order given. */
  body: (labels: readonly string[]) => {
    const list = labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} i ${labels.at(-1) ?? ''}`;
    return `${list} ${labels.length === 1 ? 'la té' : 'la tenen'}`;
  },
});

/** Where the cloud serves a song's cover as a small JPEG (apps/cloud/scripts/assets.ts). */
export const songCoverPath = (songId: number): string => `/covers/${String(songId)}.jpg`;

export interface SongPushInput {
  songId: number;
  title: string;
  cardIds: readonly number[];
  atMs: number;
}

/** The push for a landing on these cards. `origin` is the player's, `edition` its year tag. */
export function buildSongPush(input: SongPushInput, origin: string, edition: string): SongPushMessage {
  const cardIds = [...input.cardIds];
  const url = `/${edition}/${String(cardIds[0] ?? '')}`;
  return {
    web_push: 8030,
    mutable: true,
    notification: {
      title: input.title,
      body: SONG_PUSH_STRINGS.body(cardIds.map(cardNumber)),
      icon: new URL(songCoverPath(input.songId), origin).href,
      navigate: new URL(url, origin).href,
      lang: 'ca',
      tag: SONG_PUSH_TAG,
      renotify: true,
      silent: false,
      timestamp: input.atMs,
      data: { v: 1, kind: 'song', songId: input.songId, cardIds, url },
    },
  };
}

/** A song push read back (the service worker's `event.data.json()`), or null for anything else. */
export function readSongPush(value: unknown): SongPushMessage | null {
  if (!isRecord(value) || value['web_push'] !== 8030 || value['mutable'] !== true) return null;
  const n = value['notification'];
  if (!isRecord(n)) return null;
  const data = readSongPushData(n['data']);
  const { title, body, icon, navigate, tag, timestamp } = n;
  if (data === null || typeof title !== 'string' || typeof body !== 'string' || typeof icon !== 'string' || typeof navigate !== 'string' || typeof tag !== 'string') return null;
  if (typeof timestamp !== 'number' || n['lang'] !== 'ca' || n['renotify'] !== true || n['silent'] !== false) return null;
  return {
    web_push: 8030,
    mutable: true,
    notification: { title, body, icon, navigate, lang: 'ca', tag, renotify: true, silent: false, timestamp, data },
  };
}

/** A song push's `data` read back (from the message, or from the notification Safari proposes), or null. */
export function readSongPushData(value: unknown): SongPushData | null {
  if (!isRecord(value) || value['v'] !== 1 || value['kind'] !== 'song') return null;
  const { songId, cardIds, url } = value;
  if (typeof songId !== 'number' || typeof url !== 'string' || !Array.isArray(cardIds)) return null;
  const ids: unknown[] = cardIds;
  if (!ids.every((id): id is number => typeof id === 'number' && Number.isInteger(id))) return null;
  return { v: 1, kind: 'song', songId, cardIds: ids, url };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
