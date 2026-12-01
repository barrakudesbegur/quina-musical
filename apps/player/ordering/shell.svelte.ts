// Whether ordering is on, and the door to it (D401, D404): the small, always-loaded part of the player's ordering. It
// asks the cloud's `GET /ordering.json` when the app opens and again when it comes back to the foreground (at most
// once a minute), keeps the last answer on the phone, and while the answer names a comandes event it loads the rest
// on demand (live.ts: comandes's client, the store and the bar's screens, in their own chunk), so a Game without
// ordering never downloads them. A change of event (the «Assaig» rehearsal, then the night) starts a new store; its
// cart and customer are that event's own.
import type { OrderingConfig, OrderingOn } from '../../../packages/protocol/ordering-config.ts';
import { ORDERING_CONFIG_PATH, readOrderingConfig } from '../../../packages/protocol/ordering-config.ts';
import type { CookieJarLike, StorageLike } from '../logic/storage.ts';
import { openBar, showOrder, type BarNav, type BarTarget } from './logic/bar-nav.ts';
import { configDue, configFromMock, eventKey, mockControlUrl, nextConfig, readKeptConfig } from './logic/config.ts';
import type { TableArrival } from './logic/table.ts';
import type * as Live from './live.ts';
import type { DestinationPort, OrderingStore } from './model.svelte.ts';

/** The lazily loaded part (live.ts). */
export type OrderingLive = typeof Live;

/** Where the last `/ordering.json` is kept (its own key: the shell reads it before the store's code is loaded). */
export const CONFIG_KEY = 'quina.ordering.config';
/** A config ask that takes longer is given up (the kept copy stays in use). */
const CONFIG_TIMEOUT_MS = 8000;

export interface OrderingShellOptions {
  readonly storage: StorageLike | null;
  /** The page's cookies at the app's home path (the customer token's copy). */
  readonly cookies: CookieJarLike | null;
  readonly destination: DestinationPort;
  /** The mock's API (`&comandes=`, development and demos only: main.ts decides), else the cloud's /ordering.json. */
  readonly mockApi?: string | null;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  /** Loads live.ts (tests hand in their own). */
  readonly load?: () => Promise<OrderingLive>;
}

export class OrderingShell {
  /** The config in use: the last answer, or the kept copy until one comes. */
  config = $state.raw<OrderingConfig | null>(null);
  /** The store of the event the config names, once its code has loaded; null while ordering is off. */
  store = $state.raw<OrderingStore | null>(null);
  /** The lazily loaded screens and rules (live.ts), once ordering has been on in this visit. */
  live = $state.raw<OrderingLive | null>(null);
  /** The bar corner shows: ordering is on and its store is ready. */
  on: boolean = $derived(this.store !== null);
  /** The bar drawer's tab and pages (logic/bar-nav.ts), set as it opens and kept while it's open. */
  bar = $state.raw<BarNav>({ tab: 'menu', pages: [] });

  private readonly options: OrderingShellOptions;
  private readonly now: () => number;
  private lastAskMs: number | null = null;
  private asking: Promise<void> | null = null;
  /** Settles once the first ask has been answered (or failed). */
  private readonly first: Promise<void>;
  private answered: () => void = () => {
    // replaced in the constructor by the first answer's resolver
  };
  private stopStore: (() => void) | null = null;
  private stops: (() => void)[] = [];
  private visible = true;

  constructor(options: OrderingShellOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.config = readKeptConfig(this.readKept());
    this.first = new Promise((resolve) => {
      this.answered = resolve;
    });
  }

  /** Ask for the config now and whenever the app comes back to the foreground. Returns a stop. */
  start(): () => void {
    if (this.config?.enabled === true) void this.use(this.config);
    void this.ask();
    if (typeof document !== 'undefined') {
      const onVisibility = (): void => {
        this.visible = document.visibilityState === 'visible';
        this.store?.setVisible(this.visible);
        if (this.visible) void this.ask();
      };
      document.addEventListener('visibilitychange', onVisibility);
      this.stops.push(() => {
        document.removeEventListener('visibilitychange', onVisibility);
      });
    }
    return () => {
      for (const stop of this.stops) stop();
      this.stops = [];
      this.stopStore?.();
      this.stopStore = null;
    };
  }

  /** Where the bar drawer opens (`fresh`: it's opening now) or goes (it's open: a push, the ready pill). */
  navigate(target: BarTarget, fresh: boolean): void {
    const hasOpenOrder = (this.store?.openOrders.length ?? 0) > 0;
    if (fresh) this.bar = openBar(target, hasOpenOrder);
    else if (target.kind === 'order') this.bar = showOrder(this.bar, target.orderId);
    else if (target.kind !== 'auto') this.bar = openBar(target, hasOpenOrder);
  }

  setBar(nav: BarNav): void {
    this.bar = nav;
  }

  /** Settles once the first answer is in (or failed): for a link that needs to know whether ordering is on. */
  ready(): Promise<void> {
    return this.first;
  }

  /**
   * A table link (D406): with ordering on, the store checks the id against the event's tables and saves it; with
   * ordering off, an id of the right shape is saved for later. Waits for the config's first answer.
   */
  async arriveAtTable(raw: string): Promise<TableArrival> {
    await this.ready();
    const store = this.store;
    if (store !== null) return store.arrive(raw);
    const live = await this.loadLive();
    const arrival = live.tableArrival(raw, null, false);
    if (arrival.kind === 'savedForLater') this.options.destination.set({ kind: 'table', tableId: arrival.tableId });
    return arrival;
  }

  /** Ask for the config (at most once a minute; `force` asks anyway). */
  ask(force = false): Promise<void> {
    if (this.asking !== null) return this.asking;
    const now = this.now();
    if (!force && !configDue(this.lastAskMs, now)) return Promise.resolve();
    this.lastAskMs = now;
    this.asking = this.fetchConfig()
      .then((answer) => this.apply(nextConfig(answer, this.config)))
      .finally(() => {
        this.asking = null;
        this.answered();
      });
    return this.asking;
  }

  private async fetchConfig(): Promise<OrderingConfig | null> {
    const fetchImpl = this.options.fetch ?? globalThis.fetch.bind(globalThis);
    const mock = this.options.mockApi ?? null;
    try {
      const response = await fetchImpl(mock === null ? ORDERING_CONFIG_PATH : mockControlUrl(mock), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(CONFIG_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const json: unknown = await response.json();
      return mock === null ? readOrderingConfig(json) : configFromMock(json);
    } catch {
      return null;
    }
  }

  private async apply(config: OrderingConfig | null): Promise<void> {
    const before = eventKey(this.config);
    this.config = config;
    this.keep(config);
    if (config?.enabled !== true) {
      this.drop();
      return;
    }
    if (before !== eventKey(config) || this.store === null) await this.use(config);
  }

  /** The store for this event (the code loaded first, once). */
  private async use(config: OrderingOn): Promise<void> {
    const live = await this.loadLive();
    if (eventKey(this.config) !== eventKey(config) && this.config !== null) return;
    if (this.store !== null && this.store.eventId === config.eventId && this.store.config.apiBase === config.apiBase) return;
    this.drop();
    const store = live.createOrderingStore({ config, storage: this.options.storage, cookies: this.options.cookies, destination: this.options.destination });
    if (store === null) return;
    store.setVisible(this.visible);
    this.stopStore = store.start();
    live.followPush(store);
    this.store = store;
  }

  private drop(): void {
    this.stopStore?.();
    this.stopStore = null;
    this.store = null;
  }

  private async loadLive(): Promise<OrderingLive> {
    if (this.live !== null) return this.live;
    const live = await (this.options.load ?? (() => import('./live.ts')))();
    this.live = live;
    return live;
  }

  private readKept(): string | null {
    try {
      return this.options.storage?.getItem(CONFIG_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private keep(config: OrderingConfig | null): void {
    try {
      if (config === null) this.options.storage?.removeItem(CONFIG_KEY);
      else this.options.storage?.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch {
      // private mode: asked again next time
    }
  }
}
