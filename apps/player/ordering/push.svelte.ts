// «Avisa'm» (D401; UX.md § 9, § 6): this phone following its customer's orders at one comandes event with Web Push.
// One per store (`pushFor(store)`), started when ordering turns on (live.ts followPush): it reads what the browser can
// do (logic/push-offer.ts), what this phone follows (the worker's cache: sw/push.ts), and renews the cloud's link,
// which goes 24 h after its last use. The Order page's switch turns it on (optimistic: on at once, back off with
// «No s'ha pogut activar l'avís.» if the browser or the cloud says no); once it's on, the Order page lets the row go
// (`settled`) and the switch lives in Ajustos (the user, 4 Dec: "when user accepts getting order notifications, we can
// move that option to settings and clean space on the order page"). With notifications already allowed, an order's
// page turns it on by itself, unless the player turned it off at this event.
//
// **Ajustos › Notificacions** (built by the settings' agent) drives the same instance: `pushFor(store)`, then `start()`, and
// it reads `offer` (which row: the switch, the install steps, the «blocked» line, or none), `on`, `busy` and `failed`,
// and calls `set(on)` from its switch's tap (the subscribe starts inside the tap, for iOS). Nothing else is needed.
//
// The subscription is made with the cloud's VAPID key (`/ordering.json`'s `push.vapidPublicKey`) and `userVisibleOnly`;
// `pushManager.subscribe` runs first thing in the tap's handler, since iOS asks for its prompt only inside the gesture.
//
// An order that closes while a page sees it (UX.md § 9) has its notification taken off the lock screen
// (`closeOrderNotifications`): the last part handed over sends no push (a push must show something), so the order's
// last «de camí» or «ja en tens una part» would stay there. A cancelled or expired order's is closed only while the page
// is on screen, which says it itself; in the background the push is how the player hears it.
import type { Order } from '../../../packages/comandes/index.ts';
import { orderPushTag } from '../../../packages/protocol/order-push.ts';
import { closeNotifications } from '../device/notifications.ts';
import { servedAtRoot } from '../device/updates.ts';
import { installPlatform } from '../logic/install.ts';
import {
  FOLLOWS_KEY,
  PUSH_CACHE,
  SONG_FOLLOW_KEY,
  SUBSCRIPTIONS_PATH,
  anyOn,
  followBody,
  followOf,
  keyBytes,
  readFollows,
  readSongFollow,
  readSubscription,
  unfollowBody,
  withFollow,
  type PushFollow,
  type SubscriptionJson,
} from '../sw/push.ts';
import { pushOffer, type PushOffer } from './logic/push-offer.ts';
import type { OrderingStore } from './model.svelte.ts';

/** The browser's push subscription, as far as this uses it. */
export interface SubscriptionLike {
  readonly endpoint: string;
  toJSON(): unknown;
  unsubscribe(): Promise<boolean>;
}

/** The registration's push manager. */
export interface PushManagerLike {
  getSubscription(): Promise<SubscriptionLike | null>;
  subscribe(options: { userVisibleOnly: true; applicationServerKey: Uint8Array<ArrayBuffer> }): Promise<SubscriptionLike>;
}

/** The browser, as «Avisa'm» needs it (tests hand in a fake). */
export interface PushPort {
  readonly ios: boolean;
  readonly pushApi: boolean;
  standalone(): boolean;
  /** The player's worker's push manager, or null without a worker. */
  pushManager(): Promise<PushManagerLike | null>;
  permission(): NotificationPermission;
  readFollows(): Promise<PushFollow[]>;
  /** A preference without a customer yet. The browser asks only during the player's tap. */
  choice?(): boolean | null;
  saveChoice?(on: boolean): void;
  writeFollows(follows: readonly PushFollow[]): Promise<void>;
  /** The cloud's `/push/subscriptions`: taken, refused for the customer's proof (403), or anything else. */
  send(method: 'POST' | 'DELETE', body: Readonly<Record<string, unknown>>): Promise<SendOutcome>;
  /** The page is on screen. */
  visible(): boolean;
  /** Closes the worker's notifications with this tag; how many it closed (0 without a worker or notifications). */
  closeNotifications(tag: string): Promise<number>;
  /** The song pushes are on (Ajustos › Notificacions, device/song-push.svelte.ts): the browser's subscription stays. */
  songsOn(): Promise<boolean>;
}

/**
 * Whether an order's change takes its notification off the lock screen: it closed now (or is read closed for the first
 * time); handed over always (nothing pushes it), cancelled or expired only while the page is on screen.
 */
export function closesNotification(order: Pick<Order, 'status'>, previous: Pick<Order, 'status'> | null, visible: boolean): boolean {
  const open = (o: Pick<Order, 'status'>): boolean => o.status === 'awaitingPayment' || o.status === 'placed' || o.status === 'ready';
  if (open(order) || (previous !== null && !open(previous))) return false;
  if (order.status === 'handedOver') return true;
  return visible && (order.status === 'cancelled' || order.status === 'expired');
}

/** What the cloud did with a follow: `badProof` is its 403 (comandes rotated quina's `cpr_` key, say). */
export type SendOutcome = 'ok' | 'badProof' | 'failed';

/** Who this phone is at the event, as the cloud's follow needs it. */
export interface PushCustomer {
  readonly customerId: string;
  readonly customerProof: string;
}

export interface OrderPushOptions {
  readonly eventId: string;
  /** The cloud's VAPID public key, or null: no «Avisa'm». */
  readonly key: string | null;
  /**
   * The customer to follow: comandes's id and its proof, known once this phone has ordered (null until then: nothing
   * is followed without the proof the cloud checks).
   */
  readonly customer: () => PushCustomer | null;
  /** comandes's proof asked again (the store's `refreshCustomerProof`), after the cloud refused the kept one. */
  readonly refreshProof: () => Promise<string | null>;
  readonly port?: PushPort;
}

export class OrderPush {
  /** Which row the Order page shows. */
  offer = $state<PushOffer>('none');
  /** The switch. */
  on = $state(false);
  /** A change is on its way to the browser or the cloud. */
  busy = $state(false);
  /** The last turn-on failed: «No s'ha pogut activar l'avís.» until the next try. */
  failed = $state(false);
  /** On, and the browser and the cloud agreed: the Order page's row has done its job (Ajustos keeps the switch). */
  readonly settled: boolean = $derived(this.on && !this.busy);

  private readonly options: OrderPushOptions;
  private readonly port: PushPort;
  private manager: PushManagerLike | null = null;
  private follows: PushFollow[] = [];
  private preference: boolean | null = null;
  private started: Promise<void> | null = null;

  constructor(options: OrderPushOptions) {
    this.options = options;
    this.port = options.port ?? browserPort();
  }

  /** Read what the browser can do and what this phone follows; renew this event's follow. Once. */
  start(): Promise<void> {
    this.started ??= this.begin();
    return this.started;
  }

  private async begin(): Promise<void> {
    this.manager = await this.port.pushManager().catch(() => null);
    this.follows = await this.port.readFollows().catch(() => []);
    this.readOffer();
    const follow = followOf(this.follows, this.options.eventId);
    this.preference = this.port.choice?.() ?? null;
    this.on = this.offer === 'switch' && (follow?.on ?? this.preference) === true && this.port.permission() === 'granted';
    if (this.on && follow) await this.renew();
    else if (this.on && this.canFollow()) await this.turnOn(true);
  }

  private readOffer(): void {
    const { port } = this;
    this.offer = pushOffer({
      key: this.options.key,
      ios: port.ios,
      standalone: port.standalone(),
      worker: this.manager !== null,
      pushApi: port.pushApi,
      permission: port.pushApi ? port.permission() : 'default',
    });
  }

  /** The customer is known, with its proof: the switch can follow it (reactive where the store is). */
  canFollow(): boolean {
    return this.options.customer() !== null;
  }

  /**
   * The switch (call it straight from the tap's handler: the subscribe starts before anything is awaited). On: the
   * browser's subscription (its prompt, the first time), then the cloud's link; off: the link goes.
   */
  set(on: boolean): Promise<void> {
    return on ? this.turnOn(false) : this.turnOff();
  }

  /** An order's change, as the store tells it: a closed order's notification goes (`closesNotification`). Never throws. */
  async orderChanged(order: Pick<Order, 'id' | 'status'>, previous: Pick<Order, 'status'> | null): Promise<number> {
    if (!closesNotification(order, previous, this.port.visible())) return 0;
    return this.port.closeNotifications(orderPushTag(order.id)).catch(() => 0);
  }

  /** An order's page with notifications already allowed: on by itself, unless the player turned it off here. */
  async auto(): Promise<void> {
    await this.start();
    if (this.busy || !this.canFollow() || this.offer !== 'switch' || this.port.permission() !== 'granted') return;
    const kept = followOf(this.follows, this.options.eventId);
    if (kept?.on === false || (this.on && kept?.on) || this.preference === false) return;
    await this.turnOn(true);
  }

  private async turnOn(quiet: boolean): Promise<void> {
    const manager = this.manager;
    const key = this.options.key;
    const customer = this.options.customer();
    if (manager === null || key === null || (quiet && !customer)) return;
    // The subscribe starts first, inside the tap (iOS); with a subscription already there it just gives it back.
    const subscribing = manager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    this.on = true;
    this.busy = true;
    this.failed = false;
    try {
      const subscription = readSubscription((await subscribing).toJSON());
      if (subscription === null) throw new Error('no subscription');
      const current = customer ?? this.options.customer();
      if (current) {
        const follow = await this.link({ eventId: this.options.eventId, ...current, on: true, key }, subscription);
        if (follow === null) throw new Error('not followed');
        await this.keep(follow);
      }
      if (!quiet) {
        this.preference = true;
        this.port.saveChoice?.(true);
      }
    } catch {
      this.on = false;
      this.readOffer();
      // Refused by the browser's prompt: the row says where to change it; anything else, the failure line.
      this.failed = !quiet && this.offer === 'switch';
    } finally {
      this.busy = false;
    }
  }

  private async turnOff(): Promise<void> {
    this.preference = false;
    this.port.saveChoice?.(false);
    const follow = followOf(this.follows, this.options.eventId);
    this.on = false;
    this.failed = false;
    this.busy = true;
    try {
      const subscription = await this.manager?.getSubscription().catch(() => null);
      if (follow !== null && subscription !== null && subscription !== undefined) await this.port.send('DELETE', unfollowBody(follow, subscription.endpoint));
      const customer = follow ?? this.options.customer();
      if (customer !== null) {
        const { customerId, customerProof } = customer;
        await this.keep({ eventId: this.options.eventId, customerId, customerProof, on: false, key: follow?.key ?? this.options.key ?? '' });
      }
      // Nothing else follows, and no song pushes: the browser's subscription goes too (the push service then forgets this phone).
      if (!anyOn(this.follows) && !(await this.port.songsOn().catch(() => true))) await subscription?.unsubscribe().catch(() => false);
    } finally {
      this.busy = false;
    }
  }

  /** The cloud's link made fresh (it goes 24 h after its last use), for the customer this phone is now. */
  private async renew(): Promise<void> {
    const kept = followOf(this.follows, this.options.eventId);
    const key = this.options.key;
    if (kept === null || key === null || this.manager === null) return;
    const customer = this.options.customer() ?? kept;
    const subscription = await this.currentSubscription(this.manager, key);
    if (subscription === null) return;
    if (kept.customerId !== customer.customerId) await this.port.send('DELETE', unfollowBody(kept, subscription.endpoint));
    const follow = await this.link({ eventId: this.options.eventId, customerId: customer.customerId, customerProof: customer.customerProof, on: true, key }, subscription);
    if (follow !== null) await this.keep(follow);
  }

  /**
   * The cloud's link for this follow: the follow it took, or null. A refused proof is asked of comandes again
   * (`GET …/customers/me`) and sent once more with the new one.
   */
  private async link(follow: PushFollow, subscription: SubscriptionJson): Promise<PushFollow | null> {
    const sent = await this.port.send('POST', followBody(follow, subscription));
    if (sent === 'ok') return follow;
    if (sent === 'failed') return null;
    const proof = await this.options.refreshProof();
    if (proof === null || proof === follow.customerProof) return null;
    const fresh: PushFollow = { ...follow, customerProof: proof };
    return (await this.port.send('POST', followBody(fresh, subscription))) === 'ok' ? fresh : null;
  }

  /** The browser's subscription, made again if it went (allowed without a tap once notifications are). */
  private async currentSubscription(manager: PushManagerLike, key: string): Promise<SubscriptionJson | null> {
    try {
      const current = (await manager.getSubscription()) ?? (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      return readSubscription(current.toJSON());
    } catch {
      return null;
    }
  }

  private async keep(follow: PushFollow): Promise<void> {
    this.follows = withFollow(this.follows, follow);
    await this.port.writeFollows(this.follows).catch(() => undefined);
  }
}

const instances = new WeakMap<OrderingStore, OrderPush>();

/** The store's «Avisa'm» (one per store, so per event). */
export function pushFor(store: OrderingStore): OrderPush {
  let push = instances.get(store);
  if (push === undefined) {
    push = new OrderPush({ eventId: store.eventId, key: store.pushKey, customer: () => customerOf(store), refreshProof: () => store.refreshCustomerProof() });
    instances.set(store, push);
  }
  return push;
}

/** The store's customer with comandes's proof (from the first order's answer, or `GET …/customers/me`), or null. */
function customerOf(store: OrderingStore): PushCustomer | null {
  const { customerId, customerProof } = store;
  return customerId === null || customerProof === null ? null : { customerId, customerProof };
}

/** The real browser's. */
function browserPort(): PushPort {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const hasCaches = typeof caches !== 'undefined';
  return {
    ios: nav !== null && installPlatform(nav.userAgent, nav.maxTouchPoints) === 'ios',
    pushApi: typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window,
    standalone: () => matchMedia('(display-mode: standalone)').matches || (nav !== null && Reflect.get(nav, 'standalone') === true),
    // A page that registers the worker (device/updates.ts: the cloud's player, at the root, over HTTPS) waits for it
    // to be active, as on a first visit it registers while ordering starts; any other page has none.
    pushManager: async () => {
      if (nav === null || !('serviceWorker' in nav) || !isSecureContext || !servedAtRoot(location.pathname)) return null;
      return (await nav.serviceWorker.ready).pushManager;
    },
    permission: () => Notification.permission,
    choice: () => {
      try {
        const value = localStorage.getItem('quina.orderNotifications');
        return value === null ? null : value === 'on';
      } catch {
        return null;
      }
    },
    saveChoice: (on) => {
      try {
        localStorage.setItem('quina.orderNotifications', on ? 'on' : 'off');
      } catch {
        // Private browsing may allow the choice only for this visit.
      }
    },
    readFollows: async () => {
      if (!hasCaches) return [];
      const kept = await (await caches.open(PUSH_CACHE)).match(FOLLOWS_KEY);
      return kept === undefined ? [] : readFollows(await kept.json());
    },
    writeFollows: async (follows) => {
      if (!hasCaches) return;
      await (await caches.open(PUSH_CACHE)).put(FOLLOWS_KEY, Response.json(follows));
    },
    send: async (method, body) => {
      try {
        const response = await fetch(SUBSCRIPTIONS_PATH, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return response.ok ? 'ok' : response.status === 403 ? 'badProof' : 'failed';
      } catch {
        return 'failed';
      }
    },
    visible: () => typeof document !== 'undefined' && document.visibilityState === 'visible',
    closeNotifications,
    songsOn: async () => {
      if (!hasCaches) return false;
      const kept = await (await caches.open(PUSH_CACHE)).match(SONG_FOLLOW_KEY);
      return kept !== undefined && readSongFollow(await kept.json())?.on === true;
    },
  };
}
