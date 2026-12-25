// One simulated phone: quina's own comandes client (packages/comandes) with a network that can be taken away, its
// customer's identity, its order stream, and what that stream has told it. Everything it knows, it heard as a real
// phone does; world.ts compares that with what the orders really went through.
import {
  createComandesClient,
  type ComandesClient,
  type ComandesStream,
  type CustomerStreamEvent,
  type CustomerToken,
  type Order,
  type OrderStatus,
  type PublicStreamEvent,
  type ReadyBoard,
} from '../../../packages/comandes/index.ts';
import { Line } from './line.ts';
import { asCustomerWeb, send } from './target.ts';

export interface PhoneSettings {
  readonly name: string;
  readonly baseUrl: string;
  readonly eventId: string;
  /** The client key it sends, or null for comandes's own customer web app (staging, target.ts). */
  readonly clientKey: `cpk_${string}` | null;
}

export interface PhoneHooks {
  /** `before`: the version its stream had given of the order it carries (not for a snapshot). */
  onOrder(phone: Phone, event: Exclude<CustomerStreamEvent, { type: 'unknown' }>, afterResume: boolean, before: number | null): void;
  onBoard(phone: Phone, event: Exclude<PublicStreamEvent, { type: 'unknown' }>): void;
  /** A stream stopped for good, though nobody closed it. */
  onStopped(phone: Phone, stream: 'orders' | 'public', why: string): void;
  /** The orders' stream is open again after a drop. */
  onBack(phone: Phone, downMs: number, resuming: boolean): void;
}

/** A change this phone's stream owes it. */
export interface Owed {
  readonly orderId: string;
  readonly version: number;
  readonly status: OrderStatus;
  /** When it was known to have happened (ms). The tick moves it on when this process itself stood still. */
  since: number;
  /** Once it's overdue: the connection it was awaited on (its `liveSince`). */
  overdueOn: number | null;
}

interface Seen {
  readonly status: OrderStatus;
  readonly version: number;
}

interface OpenRequest {
  readonly controller: AbortController;
  readonly stream: boolean;
}

export class Phone {
  readonly name: string;
  readonly client: ComandesClient;
  readonly #settings: PhoneSettings;
  readonly #hooks: PhoneHooks;
  readonly #open = new Set<OpenRequest>();
  readonly #line = new Line();

  token: CustomerToken | null = null;
  customerId: string | null = null;
  online = true;
  /** One thing at a time, as with one pair of hands. */
  busy = false;
  /** Orders sent that the soak stopped waiting for: comandes may have them. */
  unanswered = 0;
  /** When it last came back in reach. */
  backAt = 0;
  /** What the orders' stream has said of each order. */
  readonly seen = new Map<string, Seen>();
  readonly owed = new Set<Owed>();
  /** Since when the orders' stream is open (null: it isn't). */
  liveSince: number | null = null;
  board: ReadyBoard | null = null;
  publicLiveSince: number | null = null;

  #orders: ComandesStream | null = null;
  #public: ComandesStream | null = null;
  #streamsBlocked = false;
  #downSince: number | null = null;

  constructor(settings: PhoneSettings, hooks: PhoneHooks) {
    this.name = settings.name;
    this.#settings = settings;
    this.#hooks = hooks;
    this.client = createComandesClient({
      baseUrl: settings.baseUrl,
      clientKey: settings.clientKey ?? 'cpk_none',
      fetch: (input, init) => this.#fetch(input, init),
    });
  }

  async #fetch(input: Parameters<typeof fetch>[0], init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const stream = headers.get('Accept') === 'text/event-stream';
    if (!this.online || (stream && this.#streamsBlocked)) throw new TypeError('This phone has no connection (simulated)');
    if (this.#settings.clientKey === null) asCustomerWeb(headers);
    const request: OpenRequest = { controller: new AbortController(), stream };
    const caller = init.signal;
    // The client always ends its signal: at its time limit for a call, as each connection ends for a stream.
    const end = (): void => {
      request.controller.abort();
      this.#open.delete(request);
    };
    if (caller?.aborted === true) throw new DOMException('Aborted', 'AbortError');
    caller?.addEventListener('abort', end, { once: true });
    this.#open.add(request);
    try {
      return await send(input instanceof Request ? input.url : input, { ...init, headers, signal: request.controller.signal }, this.#line);
    } catch (error) {
      caller?.removeEventListener('abort', end);
      this.#open.delete(request);
      throw error;
    }
  }

  #cut(streamsOnly: boolean): void {
    for (const request of [...this.#open]) {
      if (streamsOnly && !request.stream) continue;
      this.#open.delete(request);
      request.controller.abort();
    }
    if (!streamsOnly) this.#line.drop();
  }

  /** No network at all: what's under way fails, and everything after it, until `comeBack`. */
  loseConnection(): void {
    this.online = false;
    this.#cut(false);
  }

  /** The streams die and can't come back until `comeBack`; calls still work (a proxy that cuts long answers). */
  loseStreams(): void {
    this.#streamsBlocked = true;
    this.#cut(true);
  }

  /** As the browser's `online` event: the streams try again at once. */
  comeBack(): void {
    if (this.connected) return;
    this.online = true;
    this.#streamsBlocked = false;
    this.backAt = Date.now();
    this.#orders?.retryNow();
    this.#public?.retryNow();
  }

  get connected(): boolean {
    return this.online && !this.#streamsBlocked;
  }

  get followsOrders(): boolean {
    return this.#orders !== null;
  }

  /** Since when its orders' stream is down (null: it isn't). */
  get downSince(): number | null {
    return this.#downSince;
  }

  /** Follows this customer's orders. `fresh`: the page was closed and opened again, so it starts from a snapshot. */
  followOrders(fresh = false): void {
    const { token } = this;
    if (token === null || (this.#orders !== null && !fresh)) return;
    this.#orders?.close();
    this.liveSince = null;
    let afterResume = false;
    // Null while it opens: its first status comes before there is a stream to compare with.
    let stream: ComandesStream | null = null;
    stream = this.client.streamCustomerOrders({
      eventId: this.#settings.eventId,
      customerToken: token,
      handlers: {
        onStatus: (status) => {
          if (stream === null || this.#orders !== stream) return;
          if (status.kind === 'live') {
            this.liveSince = Date.now();
            afterResume = stream.lastEventId !== null;
            if (this.#downSince !== null) this.#hooks.onBack(this, Date.now() - this.#downSince, afterResume);
            this.#downSince = null;
          } else if (status.kind === 'retrying') {
            this.liveSince = null;
            this.#downSince ??= Date.now();
          } else if (status.kind === 'stopped') {
            this.liveSince = null;
            this.#orders = null;
            this.#hooks.onStopped(this, 'orders', JSON.stringify(status.error ?? 'closed'));
          }
        },
        onEvent: (event) => {
          if (this.#orders !== stream || event.type === 'unknown') return;
          const before = event.type === 'snapshot' ? null : (this.seen.get(event.order.id)?.version ?? null);
          this.#apply(event);
          this.#hooks.onOrder(this, event, afterResume, before);
          afterResume = false;
        },
      },
    });
    this.#orders = stream;
  }

  #apply(event: Exclude<CustomerStreamEvent, { type: 'unknown' }>): void {
    if (event.type === 'snapshot') {
      this.seen.clear();
      for (const order of event.orders) this.seen.set(order.id, { status: order.status, version: order.version });
    } else {
      this.seen.set(event.order.id, { status: event.order.status, version: event.order.version });
    }
  }

  /** Follows the event's public stream: the menu, the ready board. */
  followPublic(): void {
    if (this.#public !== null) return;
    let stream: ComandesStream | null = null;
    stream = this.client.streamEvent({
      eventId: this.#settings.eventId,
      handlers: {
        onStatus: (status) => {
          if (stream === null || this.#public !== stream) return;
          this.publicLiveSince = status.kind === 'live' ? Date.now() : null;
          if (status.kind !== 'stopped') return;
          this.#public = null;
          this.#hooks.onStopped(this, 'public', JSON.stringify(status.error ?? 'closed'));
        },
        onEvent: (event) => {
          if (event.type === 'unknown') return;
          if (event.type === 'snapshot' || event.type === 'ready_board.updated') this.board = event.readyBoard;
          this.#hooks.onBoard(this, event);
        },
      },
    });
    this.#public = stream;
  }

  /** The stream must say this order's version (or a later one) from now on. */
  owe(order: Pick<Order, 'id' | 'version' | 'status'>): void {
    this.owed.add({ orderId: order.id, version: order.version, status: order.status, since: Date.now(), overdueOn: null });
  }

  close(): void {
    const streams = [this.#orders, this.#public];
    this.#orders = null;
    this.#public = null;
    this.liveSince = null;
    this.publicLiveSince = null;
    for (const stream of streams) stream?.close();
    this.#cut(false);
  }
}
