// Song notifications are off until a deliberate tap in Ajustos or during a round intro.
// On: the browser's push subscription (the one «Avisa'm» uses, made with the same VAPID
// key, `GET /push/songs`) and the phone's card numbers go to the cloud (`POST /push/songs`), which pushes at each
// landing on one of them (packages/protocol/song-push.ts). The cards go again when they change, and the link is renewed
// each time the app opens (the cloud forgets it 24 h after its last use). Off: `DELETE`, and the browser's subscription
// goes too unless an order is followed (ordering/push.svelte.ts keeps it for the songs in turn).
//
// Which row Ajustos shows is the order pushes' rule (ordering/logic/push-offer.ts): the switch; on an iPhone's Safari
// tab the install steps (Web Push is for Home Screen apps there); notifications denied, the line saying where to change
// it; no push at all (development, demos, an in-app browser), none. The choice and the cards are kept in the worker's
// cache (sw/push.ts SONG_FOLLOW_KEY), so the worker links a replaced subscription again with no page open; with them
// the player's own names for its cards (kept up to date as they rename them, never sent), which the worker writes into
// a song's push in place of the numbers (the user, 5 Dec 2026: "the description with the card label").
import type { PushManagerLike } from '../ordering/push.svelte.ts';
import { pushOffer, type PushOffer } from '../ordering/logic/push-offer.ts';
import { installPlatform } from '../logic/install.ts';
import { servedAtRoot } from './updates.ts';
import { FOLLOWS_KEY, PUSH_CACHE, SONG_FOLLOW_KEY, SONG_PUSH_PATH, anyOn, cardNames, keyBytes, readFollows, readSongFollow, readSubscription, songBody, type SongFollow } from '../sw/push.ts';
import type { SavedCard } from '../logic/storage.ts';

/** A phone's card as the song pushes need it: its number, and the player's name for it. */
export type SongCard = Pick<SavedCard, 'id' | 'name'>;

const idsOf = (cards: readonly SongCard[]): number[] => cards.map((c) => c.id);

/** The browser, as the song pushes need it (tests and demos hand in a fake). */
export interface SongPushPort {
  readonly ios: boolean;
  readonly pushApi: boolean;
  standalone(): boolean;
  /** The player's worker's push manager, or null without a worker. */
  pushManager(): Promise<PushManagerLike | null>;
  permission(): NotificationPermission;
  /** The cloud's VAPID public key (`GET /push/songs`), or null: no song pushes. */
  key(): Promise<string | null>;
  readFollow(): Promise<SongFollow | null>;
  writeFollow(follow: SongFollow): Promise<void>;
  /** `POST` or `DELETE /push/songs`: whether the cloud took it. */
  send(method: 'POST' | 'DELETE', body: Readonly<Record<string, unknown>>): Promise<boolean>;
  /** An order is followed («Avisa'm» on at some event): the browser's subscription stays. */
  ordersFollowed(): Promise<boolean>;
}

export class SongPush {
  /** Which row Ajustos shows. */
  offer = $state<PushOffer>('none');
  /** The switch. */
  on = $state(false);
  /** A change is on its way to the browser or the cloud. */
  private activating = $state(false);
  private stopping = $state(false);
  busy = $derived(this.activating || this.stopping);
  /** The last turn-on failed: «No s'ha pogut activar.» until the next try. */
  failed = $state(false);

  private readonly port: SongPushPort;
  private readonly edition: string;
  private manager: PushManagerLike | null = null;
  private key = $state<string | null>(null);
  /** Both notifications use the same browser subscription, even before ordering opens. */
  get publicKey(): string | null {
    return this.key;
  }
  /** Offer only a first choice. A stored off, a failed read or a denied browser permission is not an invitation. */
  get canSuggest(): boolean {
    return this.offer === 'switch' && !this.busy && !this.on && !this.failed && this.follow === null && this.port.permission() !== 'denied';
  }
  private follow: SongFollow | null | undefined;
  private started: Promise<void> | null = null;
  private activation: Promise<void> | null = null;
  private updates = Promise.resolve();
  private cacheWrites = Promise.resolve();
  private pendingCards: readonly SongCard[] | null = null;

  constructor(edition: string, port: SongPushPort = browserPort()) {
    this.edition = edition;
    this.port = port;
  }

  /** Read what the browser can do and what this phone chose; renew the cloud's link with these cards. Once. */
  start(cards: readonly SongCard[]): Promise<void> {
    this.started ??= this.begin(cards);
    return this.started;
  }

  private async begin(cards: readonly SongCard[]): Promise<void> {
    [this.manager, this.key, this.follow] = await Promise.all([
      this.port.pushManager().catch(() => null),
      this.port.key().catch(() => null),
      this.port.readFollow().catch(() => undefined),
    ]);
    this.readOffer();
    this.on = this.offer === 'switch' && this.follow?.on === true && this.port.permission() === 'granted';
    if (this.on) await this.refresh(cards, true);
  }

  private readOffer(): void {
    const { port } = this;
    this.offer = pushOffer({
      key: this.key,
      ios: port.ios,
      standalone: port.standalone(),
      worker: this.manager !== null,
      pushApi: port.pushApi,
      permission: port.pushApi ? port.permission() : 'default',
    });
  }

  /**
   * The switch (call it straight from the tap's handler: the subscribe starts before anything is awaited, as iOS
   * asks for its prompt only inside the gesture).
   */
  async set(on: boolean, cards: readonly SongCard[]): Promise<void> {
    if (!on) return this.turnOff();
    if (this.busy || this.on) return;
    this.activation = this.turnOn(cards);
    await this.activation;
    this.activation = null;
  }

  /**
   * The phone's cards changed (while on): the cloud's link follows their numbers; a card renamed only changes the
   * names the worker keeps (nothing goes to the cloud).
   */
  async cardsChanged(cards: readonly SongCard[]): Promise<void> {
    await this.start(cards);
    if (!this.on) return;
    // The player can edit a card while the permission prompt or the first POST is pending.
    // Keep only the latest list, including an empty one after removing the last card.
    if (this.busy) {
      this.pendingCards = cards;
      return;
    }
    await this.refresh(cards, false);
  }

  /** Serialize renewals and subsequent edits. Stop queued work as soon as the player opts out. */
  private refresh(cards: readonly SongCard[], renew: boolean): Promise<void> {
    this.updates = this.updates.then(() => {
      if (!this.on) return;
      const follow = this.follow;
      if (!renew && follow && follow.cards.join() === idsOf(cards).join()) return this.keep({ ...follow, names: cardNames(cards) });
      return this.link(cards);
    });
    return this.updates;
  }

  private async turnOn(cards: readonly SongCard[]): Promise<void> {
    const { manager, key } = this;
    if (manager === null || key === null) return;
    this.on = true;
    this.activating = true;
    this.failed = false;
    this.pendingCards = cards;
    let linked: { endpoint: string; ids: string } | null = null;
    try {
      const subscribing = manager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
      const subscription = readSubscription((await subscribing).toJSON());
      if (subscription === null) throw new Error('missing subscription');
      while (this.on && this.pendingCards) {
        const latest = this.pendingCards;
        this.pendingCards = null;
        const ids = idsOf(latest);
        if (linked?.ids !== ids.join()) {
          if (!await this.port.send('POST', songBody({ edition: this.edition, cards: ids }, subscription))) throw new Error('not linked');
          linked = { endpoint: subscription.endpoint, ids: ids.join() };
        }
        if (this.on && !this.pendingCards) await this.keep({ on: true, key, edition: this.edition, cards: ids, names: cardNames(latest) });
      }
    } catch {
      // If the first list was accepted but its replacement failed, retire the outdated song link.
      if (linked && this.on) await this.port.send('DELETE', { endpoint: linked.endpoint }).catch(() => false);
      this.on = false;
      this.readOffer();
      // Refused by the browser's prompt: the row says where to change it; anything else, the failure line.
      this.failed = this.offer === 'switch';
    } finally {
      this.pendingCards = null;
      this.activating = false;
    }
  }

  private async turnOff(): Promise<void> {
    if (this.stopping) return;
    this.on = false;
    this.stopping = true;
    try {
      // Remember the opt-out locally now. A delayed POST must finish before the DELETE,
      // but it must never restore the old choice, even if an order keeps the subscription.
      const off = this.keep({ on: false, key: this.key ?? this.follow?.key ?? '', edition: this.edition, cards: this.follow?.cards ?? [], names: [] });
      await Promise.all([off, this.activation, this.updates]);
      this.failed = false;
      const subscription = await this.manager?.getSubscription().catch(() => null);
      if (subscription) await this.port.send('DELETE', { endpoint: subscription.endpoint });
      if (subscription && !(await this.port.ordersFollowed().catch(() => true))) await subscription.unsubscribe().catch(() => false);
    } finally {
      this.stopping = false;
    }
  }

  /** The cloud's link for these cards, from the browser's subscription (made again if it went: allowed once granted). */
  private async link(cards: readonly SongCard[]): Promise<void> {
    const { manager, key } = this;
    if (manager === null || key === null) return;
    try {
      const current = (await manager.getSubscription()) ?? (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      const subscription = readSubscription(current.toJSON());
      if (subscription === null || !this.on) return;
      const ids = idsOf(cards);
      const accepted = await this.port.send('POST', songBody({ edition: this.edition, cards: ids }, subscription));
      if (accepted && this.on) await this.keep({ on: true, key, edition: this.edition, cards: ids, names: cardNames(cards) });
    } catch {
      // The next opening tries again.
    }
  }

  private keep(follow: SongFollow): Promise<void> {
    this.follow = follow;
    // Keep an earlier write already in progress from landing after the opt-out.
    this.cacheWrites = this.cacheWrites.then(() => this.port.writeFollow(follow)).catch(() => undefined);
    return this.cacheWrites;
  }
}

/** The real browser's. */
function browserPort(): SongPushPort {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const hasCaches = typeof caches !== 'undefined';
  const atRoot = () => nav !== null && 'serviceWorker' in nav && isSecureContext && servedAtRoot(location.pathname);
  return {
    ios: nav !== null && installPlatform(nav.userAgent, nav.maxTouchPoints) === 'ios',
    pushApi: typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window,
    standalone: () => matchMedia('(display-mode: standalone)').matches || (nav !== null && Reflect.get(nav, 'standalone') === true),
    pushManager: async () => (nav !== null && atRoot() ? (await nav.serviceWorker.ready).pushManager : null),
    permission: () => Notification.permission,
    // Only where a worker can show pushes (the cloud's player at the root): elsewhere nothing is asked of the cloud.
    key: async () => {
      if (!atRoot()) return null;
      const response = await fetch(SONG_PUSH_PATH);
      if (!response.ok) return null;
      const body: unknown = await response.json();
      const key = typeof body === 'object' && body !== null ? Reflect.get(body, 'vapidPublicKey') : null;
      return typeof key === 'string' && key !== '' ? key : null;
    },
    readFollow: async () => {
      if (!hasCaches) return null;
      const kept = await (await caches.open(PUSH_CACHE)).match(SONG_FOLLOW_KEY);
      return kept === undefined ? null : readSongFollow(await kept.json());
    },
    writeFollow: async (follow) => {
      if (!hasCaches) return;
      await (await caches.open(PUSH_CACHE)).put(SONG_FOLLOW_KEY, Response.json(follow));
    },
    send: async (method, body) => {
      try {
        const response = await fetch(SONG_PUSH_PATH, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return response.ok;
      } catch {
        return false;
      }
    },
    ordersFollowed: async () => {
      if (!hasCaches) return false;
      const kept = await (await caches.open(PUSH_CACHE)).match(FOLLOWS_KEY);
      return kept !== undefined && anyOn(readFollows(await kept.json()));
    },
  };
}
