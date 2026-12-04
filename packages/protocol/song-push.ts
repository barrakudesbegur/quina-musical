// The Web Push message the cloud sends a phone when a song lands on one of its cards (the user, 4 Dec 2026: "If the
// player wants, when player has a song and is not in the app, would be nice we showed a push notification. this can be
// configured in settings. dont prompt the user, simply leave it in settings"). A phone opts in from Ajustos › Avisos:
// it sends the cloud its card numbers (`POST /push/songs`), never names. At a landing (only once the laptop journalled
// it: the feed never carries a song before it lands, D277), the GameRoom pushes to the phones with a card that plays the
// round and holds the song on the round's side. The push names the song and the card numbers, and a tap opens the app
// on the first one (`/26/123`, which shows a card already saved).
//
// The same Declarative Web Push shape as an order's (order-push.ts): Safari shows it with no JavaScript; Chrome and
// Firefox hand it to the player's service worker, which shows it unless a player page is focused on screen (the app is
// in use: the phone already shows the song).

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
  body: string;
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
  notification: SongPushNotification;
}

/** The notification's tag: one at a time on the lock screen. */
export const SONG_PUSH_TAG = 'quina-song';

/** The words (Catalan, short): «Ha sonat «Waka Waka»» over «És al teu cartró #123». */
export const SONG_PUSH_STRINGS = Object.freeze({
  title: (song: string) => `Ha sonat «${song}»`,
  body: (cardIds: readonly number[]) => {
    const numbers = cardIds.map((id) => `#${String(id)}`);
    if (numbers.length === 1) return `És al teu cartró ${numbers[0] ?? ''}`;
    return `És als teus cartrons ${numbers.slice(0, -1).join(', ')} i ${numbers.at(-1) ?? ''}`;
  },
});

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
    notification: {
      title: SONG_PUSH_STRINGS.title(input.title),
      body: SONG_PUSH_STRINGS.body(cardIds),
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
  if (!isRecord(value) || value['web_push'] !== 8030) return null;
  const n = value['notification'];
  if (!isRecord(n)) return null;
  const data = n['data'];
  if (!isRecord(data) || data['v'] !== 1 || data['kind'] !== 'song') return null;
  const { title, body, navigate, tag, timestamp } = n;
  const { songId, cardIds, url } = data;
  if (typeof title !== 'string' || typeof body !== 'string' || typeof navigate !== 'string' || typeof tag !== 'string') return null;
  if (typeof timestamp !== 'number' || n['lang'] !== 'ca' || n['renotify'] !== true || n['silent'] !== false) return null;
  if (typeof songId !== 'number' || typeof url !== 'string' || !Array.isArray(cardIds)) return null;
  const ids: unknown[] = cardIds;
  if (!ids.every((id): id is number => typeof id === 'number' && Number.isInteger(id))) return null;
  return {
    web_push: 8030,
    notification: { title, body, navigate, lang: 'ca', tag, renotify: true, silent: false, timestamp, data: { v: 1, kind: 'song', songId, cardIds: ids, url } },
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
