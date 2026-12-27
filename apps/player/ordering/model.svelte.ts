// The player's ordering store (D401; apps/player/ordering/README.md is its interface, UX.md its spec): one comandes
// event, as this Game's `/ordering.json` names it. Svelte 5 runes over the pure logic in logic/, so the screens (agents
// F, G and H) stay thin. It holds:
// - the event's info, its menu and its tables, read when ordering turns on and kept fresh by the public stream while
//   the app is in the foreground (closed in the background; back in the foreground it resumes, and reads again only
//   what a fresh snapshot may have missed, never polling);
// - the customer (the `ct_…` token, its id and comandes's proof of it for quina's cloud, per event, in localStorage
//   with a cookie copy: token-cookie.ts); a phone with a token but no proof asks comandes for it (`GET …/customers/me`);
// - the cart, per event, kept on the phone and reconciled with the menu as it changes (logic/cart.ts);
// - this phone's orders, read with `GET /orders` and kept live by the customer stream (a skipped version reads them
//   again), with an order being placed shown as `placing` and a cancel shown at once (`cancelling`) and rolled back if
//   comandes refuses it;
// - paying on Redsys (P6, logic/bank-pay.ts): the order placed for the bank's page, another try on it, Bizum's request
//   from this page, the Bizum number kept 12 h, the returns from the bank's page, and the fall back to Stripe;
// - where the player is (D406, the table map): the player's data (logic/storage.ts), a table of the venue map or a place
//   typed in, shown with the table's label from the event's list; the list and its map are read again when comandes
//   says the venue map changed (`venue_map.updated`, or a snapshot's newer `venueMapVersion`), and a saved table that's
//   gone from it becomes none.
// Side effects (storage, cookies, requests, streams) happen here, never in components. It loads only once ordering is
// on (shell.svelte.ts imports it on demand), so phones on a Game without ordering never download comandes's client.
import {
  checkAdd,
  orderingBlock,
  priceCart,
  priceLine,
  stockUse,
  type ComandesClient,
  type ComandesStream,
  type EventState,
  type HandoverInput,
  type Menu,
  type MenuEntry,
  type OnlinePayment,
  type HandoverPayment,
  type Order,
  type OrderCreated,
  type OrderCreateInput,
  type OrderingBlock,
  type PaymentChoice,
  type PaymentRedirect,
  type PricingProblem,
  type PublicEvent,
  type SavedCard,
  type CardForm,
  type Result,
  type SentHandoverPayment,
  type LegalTexts,
  type StreamStatus,
  type Tables,
} from '../../../packages/comandes/index.ts';
import type { OrderingOn } from '../../../packages/protocol/ordering-config.ts';
import type { PayChoice } from './logic/pay-method.ts';
import { NO_CASH, type CashCount } from './logic/handover-payment.ts';
import {
  bankRefusal,
  bankView,
  bizumNext,
  freshPhone,
  keepsCards,
  keptNext,
  keptRefusal,
  paysNow,
  phoneKeptUntil,
  type BankNext,
  type BankReturn,
  type BankView,
  type BizumSent,
  type KeptNext,
  type KeptPhone,
} from './logic/bank-pay.ts';
import { typedNext, typedRefusal, type TypedCard, type TypedNext } from './logic/card-frame.ts';
import type { BrowserInfo } from '../../../packages/comandes/index.ts';
import { cleanPlace, type CookieJarLike, type StorageLike } from '../logic/storage.ts';
import {
  acknowledgePrices,
  addToCart,
  cartFingerprint,
  reconcileCart,
  replaceLine,
  setLineQuantity,
  unitsOf,
  type CartChange,
  type CartLine,
  type CartPick,
  type CartView,
} from './logic/cart.ts';
import { barBadge, type BarBadge } from './logic/corner.ts';
import { NONE, createListeners, withMember, withoutMember } from './logic/listeners.ts';
import { switchRefused, switchedTo, type HandoverSwitch } from './logic/pay-later.ts';
import { menuStale, missingCategory, publicResumeSeq, withEventState, withMenuChange, type MenuChange } from './logic/menu.ts';
import {
  beingCharged,
  canCancel,
  cancelBlockedBy,
  customerIdOf,
  isOpen,
  isoAt,
  mergeOrders,
  noticeKey,
  openOrders,
  ordersSeq,
  owesPlaced,
  pastOrders,
  upsertOrder,
} from './logic/orders.ts';
import {
  DEFAULT_CHECKOUT,
  ORDERING_KEY,
  eventData,
  readOrderingData,
  withBankReturn,
  withBizumPhone,
  withCheckout,
  withPayChoice,
  withEventData,
  type CheckoutChoices,
  type EventData,
  type KeptCustomer,
  type OrderingData,
} from './logic/persist.ts';
import {
  PLACE_RETRY_WINDOW_MS,
  attemptFor,
  cancelRefusalOf,
  placeStep,
  type CancelRefusal,
  type OrderRefusal,
} from './logic/place.ts';
import {
  keptDestination,
  sameDestination,
  tableArrival,
  tableLabel,
  tablesStale,
  usableDestination,
  type Destination,
  type TableArrival,
} from './logic/table.ts';
import { readTokenCookie, tokenCookieWrite, withCustomer } from './logic/token-cookie.ts';

/** Where the player is (logic/storage.ts PlayerData's table and place), read reactively and written through the app. */
export interface DestinationPort {
  readonly destination: Destination | null;
  set(destination: Destination | null): void;
}

export interface OrderingStoreOptions {
  readonly config: OrderingOn;
  readonly client: ComandesClient;
  /** localStorage (or a fake): the cart, the customer, the choices. */
  readonly storage: StorageLike | null;
  /** The page's cookies at the app's home path (the token's copy). */
  readonly cookies: CookieJarLike | null;
  readonly destination: DestinationPort;
  readonly now?: () => number;
  /** A fresh id: an idempotency key, a cart line's id. */
  readonly newId?: () => string;
  /** Waits `ms`, or less if the connection comes back (`online`): an order's retries. */
  readonly sleep?: (ms: number) => Promise<void>;
}

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type StreamState = StreamStatus['kind'] | 'closed';

interface StreamedState {
  readonly seq: number;
  readonly event: EventState;
}

/** What the Cistella's choices send (agent G). */
export interface PlaceInput {
  readonly handover: HandoverInput;
  readonly paymentChoice: PaymentChoice;
  /** «Com et cridem?»; null or empty: none. */
  readonly customerName: string | null;
  /** Paying at the handover: «Efectiu» (with what they'll bring) or «Datàfon» (logic/handover-payment.ts). */
  readonly handoverPayment?: SentHandoverPayment;
}

export interface PlaceOptions {
  /** How long a lost connection is retried with the same key (UX.md § 3.9: 60 s; a wallet's sheet may want less). */
  readonly retryWindowMs?: number;
  /**
   * Paying now on Redsys (P6): the order goes to `paymentProvider: 'redsys'`, and the bank's page sends the player back
   * here. `saveCard`: the player ticked «Recorda-la per a la propera» (sent only then).
   */
  readonly bank?: { readonly returnUrl: string; readonly saveCard?: boolean };
}

export type PlaceResult =
  /**
   * Placed: `payment` (paying now with Stripe) is what Stripe.js confirms; `redirect` (on Redsys) is the bank's page;
   * the order's number comes once it's paid.
   */
  | { readonly ok: true; readonly order: Order; readonly payment: OnlinePayment | null; readonly redirect: PaymentRedirect | null }
  | { readonly ok: false; readonly refusal: OrderRefusal };

/** The order being placed (an optimistic placeholder: no number, no state, nothing invented). */
export interface Placing {
  readonly key: string;
  readonly paymentChoice: PaymentChoice;
  readonly totalCents: number;
  readonly count: number;
  /** `reconnecting`: the request is being sent again, with the same key, until the connection is back. */
  readonly state: 'sending' | 'reconnecting';
}

export type PayResult =
  | { readonly ok: true; readonly payment: OnlinePayment }
  /** `charging`: a card is being charged for the order already: its page waits. */
  | { readonly ok: false; readonly refusal: 'notSent' | 'failed' | 'charging' };

export type CancelResult = { readonly ok: true; readonly order: Order } | { readonly ok: false; readonly refusal: CancelRefusal };

/** One order as it changed (a stream event, an answer, a reading): what the screens' moments follow. */
export interface OrderChange {
  readonly order: Order;
  readonly previous: Order | null;
}

/** A card comandes charges itself waits this long for its answer: the bank's two calls at their longest. */
const CHARGE_TIMEOUT_MS = 70_000;
const MENU_RETRY_MS = [2000, 5000, 15_000, 30_000] as const;
const ORDER_PAGES = 4;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    addEventListener('online', done);
  });
}

export class OrderingStore {
  readonly config: OrderingOn;
  readonly eventId: string;
  /** The card entries («Cartró normal», «Cartró especial»: D403): their lines get their own words. */
  readonly cardEntryIds: readonly string[];
  /** Web Push's key (agent H): null while the cloud has none, and then no «Avisa'm». */
  readonly pushKey: string | null;

  // ---- what comandes said ---------------------------------------------------------------------------------------
  event = $state.raw<PublicEvent | null>(null);
  eventStatus = $state<LoadStatus>('idle');
  menu = $state.raw<Menu | null>(null);
  menuStatus = $state<LoadStatus>('idle');
  tables = $state.raw<Tables | null>(null);
  tablesStatus = $state<LoadStatus>('idle');
  /** The legal texts (comandes's `GET …/legal`): read when the Cistella's info drawer first opens; null until then. */
  legal = $state.raw<LegalTexts | null>(null);
  legalStatus = $state<LoadStatus>('idle');
  /** Where the legal drawer opens (the Cistella's «Política de privadesa» or «Qui ven», D632); null: at the top. */
  legalAt = $state<'privacy' | 'sale' | null>(null);
  /** The venue map's version comandes last said (the public snapshot, `venue_map.updated`); null until it does. */
  venueMapVersion = $state<number | null>(null);
  /** This phone's orders at the event, newest first. */
  orders = $state.raw<readonly Order[]>([]);
  ordersStatus = $state<LoadStatus>('idle');
  publicStream = $state<StreamState>('closed');
  customerStream = $state<StreamState>('closed');

  // ---- what the phone keeps --------------------------------------------------------------------------------------
  cart = $state.raw<readonly CartLine[]>([]);
  checkout = $state.raw<CheckoutChoices>(DEFAULT_CHECKOUT);
  customer = $state.raw<KeptCustomer | null>(null);
  /**
   * «Com pagues?»'s way picked on this visit, starting on the one this phone used last (`usedPay`, kept on the phone:
   * D500; the user, 18 Dec: "last method used has preference to be preselected"); null: never used, so Bizum on the
   * phone's first order, else the first (logic/pay-method.ts `shownChoice`). The Cistella and an order's page share it.
   * «Esborrar dades» forgets it.
   */
  payPick = $state<PayChoice | null>(null);
  /** «Amb què pagaràs?» under «Efectiu» in the Cistella, until the order is placed (logic/handover-payment.ts). */
  cashDraft = $state.raw<CashCount>(NO_CASH);
  /**
   * The tiles as the player set them, by order, on this visit: comandes keeps only the total (`cashCents`), so the order
   * page shows them as they were picked, not as the fewest pieces.
   */
  cashSaid = $state.raw<Readonly<Partial<Record<string, CashCount>>>>({});

  // ---- what's happening ------------------------------------------------------------------------------------------
  placing = $state.raw<Placing | null>(null);
  /** Orders whose cancel was asked for and not yet answered: shown cancelled at once. */
  cancelling = $state.raw<ReadonlySet<string>>(NONE);
  /** «Com pagaràs?» said on this phone and not answered yet, by order (null: taken back): shown at once. */
  sayingHow = $state.raw<Readonly<Partial<Record<string, SentHandoverPayment | null>>>>({});
  /** Orders this phone's payment confirmed (Stripe said so) before comandes says it: «Pagada ✓» at once. */
  paidHere = $state.raw<ReadonlySet<string>>(NONE);
  /** The Cistella's payment is in progress (agent G: Stripe's sheet, a 3-D Secure step): the app never reloads then. */
  checkoutBusy = $state(false);
  /**
   * comandes said to pay with Stripe instead of the bank's page (`paymentProviderChanged`, P6): paying now is Stripe's on
   * this page until a payment goes through (then the next order tries the bank again), whatever the event still says.
   */
  bankFallback = $state(false);
  /** The Bizum number kept on this phone (P6; fresh for 12 h: `bizumPhoneNow`), for every event. */
  keptPhone = $state.raw<KeptPhone | null>(null);
  /** Returns from the bank's page by order (`?payment=ok|ko`), kept on the phone: logic/bank-pay.ts `bankView`. */
  bankReturns = $state.raw<Readonly<Record<string, BankReturn>>>({});
  /** The answer to the last Bizum request this phone sent, by order: its try and deadline («Tens 3:58»). */
  bizumSent = $state.raw<Readonly<Record<string, BizumSent>>>({});
  /**
   * The card Redsys keeps for this customer at this event (pay-by-reference, comandes 18 Dec), while the event keeps
   * cards (`redsys.savedCards`); null: none, or not read. Read with the event, and again when an order turns paid on
   * Redsys (the payment may have asked to keep the card).
   */
  savedCard = $state.raw<SavedCard | null>(null);
  /** Ignore reads started before a newer read, deletion, or change of customer. */
  private cardRevision = 0;
  private forgettingCard = false;
  /** «Una altra targeta» on this visit (or the card kept was refused): «Targeta» is the bank's page, not the card kept. */
  otherCard = $state(false);
  /** «Recorda-la per a la propera», ticked on this visit (never ticked to start with). */
  saveCardTicked = $state(false);
  /** Redsys's card frame can't be shown on this visit (this site isn't listed, or it didn't load): «Targeta» is the bank's page. */
  cardFrameRefused = $state(false);
  /**
   * What the player has seen on their Order page («ready», «onItsWay», each with its moment: logic/orders.ts noticeKey):
   * the ready pill stops showing it until a newer part is ready or it's taken again.
   */
  seen = $state.raw<ReadonlySet<string>>(NONE);
  /**
   * The order whose page is on top of the bar drawer now (BarDrawer sets it), or null. Its «ready» or «on its way» is
   * on that page already: the banner never mounts for it, so a ready or taken step never pushes the page down.
   */
  viewing = $state<string | null>(null);
  /**
   * The last table link's outcome, for the menu (the drawer opens on it at once): `unknown`, «No trobem aquesta
   * taula.» (a toast can't show over the open drawer); `saved` shows nothing there (the Cistella's destination line
   * says the table). Null until a link comes.
   */
  arrival = $state.raw<TableArrival | null>(null);

  // ---- derived ---------------------------------------------------------------------------------------------------
  cartView: CartView = $derived.by(() => reconcileCart(this.cart, this.menu, this.cardEntryIds));
  /** Why nothing can be ordered now (not open, paused), or null. */
  block: OrderingBlock | null = $derived(this.event === null ? null : orderingBlock(this.event));
  openOrders: readonly Order[] = $derived(openOrders(this.orders, this.cancelling));
  pastOrders: readonly Order[] = $derived(pastOrders(this.orders, this.cancelling));
  /** The corner's badge: only the cart's count (UX.md § 5.1; the pill owns the orders). */
  badge: BarBadge = $derived(barBadge(this.cartView.count));
  /**
   * The newest ready (or on its way) order the player hasn't opened since: the drawers' banner. A
   * part newly ready (comandes ADR 0010) shows it again (`noticeKey`). Never the order whose page is showing
   * (`viewing`): that page says it, and the banner would push it down only to go once the page marked it seen.
   */
  readyNotice: Order | null = $derived(
    this.openOrders.find((order) => {
      const key = noticeKey(order);
      return key !== null && order.id !== this.viewing && !this.seen.has(key);
    }) ?? null,
  );
  /**
   * Where the player is: a table, a place typed in, or null (nowhere saved). Getters, not deriveds: the port is the
   * app's data (reactive there), read fresh each time.
   */
  get destination(): Destination | null {
    return usableDestination(this.destinationPort.destination);
  }

  get tableId(): string | null {
    const destination = this.destination;
    return destination?.kind === 'table' ? destination.tableId : null;
  }

  get tableLabel(): string | null {
    return tableLabel(this.tables, this.tableId);
  }
  /** Mid-checkout: an order being placed, or a payment in progress (the update gate's). */
  busy: boolean = $derived(this.placing !== null || this.checkoutBusy);
  customerId: string | null = $derived(this.customer?.customerId ?? customerIdOf(this.orders));
  /**
   * comandes's proof of `customerId` for quina's cloud (push subscriptions send `{ eventId, customerId, customerProof }`,
   * never the token); null until comandes has given it (`refreshCustomerProof`).
   */
  customerProof: string | null = $derived(this.customer?.customerProof ?? null);

  // ---- wiring ----------------------------------------------------------------------------------------------------
  private readonly client: ComandesClient;
  private readonly storage: StorageLike | null;
  private readonly cookies: CookieJarLike | null;
  private readonly destinationPort: DestinationPort;
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly sleep: (ms: number) => Promise<void>;
  private data: OrderingData;
  private visible = true;
  private started = false;
  private publicConnection: ComandesStream | null = null;
  private customerConnection: ComandesStream | null = null;
  /** Where each stream resumes (its last event's id). */
  private publicSeq: string | null = null;
  private customerSeq: string | null = null;
  /** Full GET positions in this log. A stream update covers only part of the event or menu. */
  private readAt = { event: 0, menu: 0, eventRequest: 0 };
  private eventRead = 0;
  private streamedState: StreamedState | null = null;
  /** While a menu is on its way, also keep the changes to replay on top of it. */
  private menuChanges: MenuChange[] | null = null;
  private menuRetry: ReturnType<typeof setTimeout> | null = null;
  private menuAttempt = 0;
  private ordersReading: Promise<void> | null = null;
  private tablesReading: Promise<void> | null = null;
  /** The venue map changed while a reading was on its way (it may predate the change): read once more after it. */
  private tablesAgain = false;
  private proofReading: Promise<string | null> | null = null;
  private readonly listeners = createListeners<OrderChange>();
  private stops: (() => void)[] = [];

  constructor(options: OrderingStoreOptions) {
    this.config = options.config;
    this.eventId = options.config.eventId;
    this.cardEntryIds = [options.config.cardEntries.normal, options.config.cardEntries.especial];
    this.pushKey = options.config.push?.vapidPublicKey ?? null;
    this.client = options.client;
    this.storage = options.storage;
    this.cookies = options.cookies;
    this.destinationPort = options.destination;
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? (() => crypto.randomUUID());
    this.sleep = options.sleep ?? defaultSleep;
    this.data = readOrderingData(this.read());
    this.adopt();
  }

  // ---- lifecycle -------------------------------------------------------------------------------------------------
  /** Read the event, the menu, the tables and the orders, and follow the streams while visible. Returns a stop. */
  start(): () => void {
    if (this.started) {
      return () => {
        // the first start's stop does it
      };
    }
    this.started = true;
    if (typeof window !== 'undefined') {
      const onOnline = (): void => {
        this.wakeStreams();
        if (this.menuStatus === 'error') void this.loadMenu();
        void this.ensureProof();
      };
      const onStorage = (e: StorageEvent): void => {
        if (e.key === null || e.key === ORDERING_KEY) {
          this.data = readOrderingData(this.read());
          this.adopt();
        }
      };
      addEventListener('online', onOnline);
      addEventListener('storage', onStorage);
      this.stops.push(() => {
        removeEventListener('online', onOnline);
        removeEventListener('storage', onStorage);
      });
    }
    void this.refresh();
    return () => {
      this.started = false;
      for (const stop of this.stops) stop();
      this.stops = [];
      this.closeStreams();
      if (this.menuRetry !== null) clearTimeout(this.menuRetry);
    };
  }

  /**
   * The app came to the foreground (streams resume) or went to the background (streams close). Shown again while the
   * store still had it visible (no hidden in between), the streams are woken instead: one that heard nothing for 25 s
   * reconnects at once (`retryNow`).
   */
  setVisible(visible: boolean): void {
    if (visible === this.visible) {
      if (visible && this.started) this.wakeStreams();
      return;
    }
    this.visible = visible;
    if (!this.started) return;
    if (!visible) {
      this.closeStreams();
      return;
    }
    this.openPublic();
    this.openCustomer();
    if (this.menuStatus === 'error') void this.loadMenu();
    void this.ensureProof();
  }

  /** Everything read again (the first activation, and «Torna-ho a provar»). */
  async refresh(): Promise<void> {
    await Promise.all([this.loadEvent(), this.loadMenu(), this.loadTables(), this.loadOrders(), this.ensureProof()]);
    this.openPublic();
    this.openCustomer();
  }

  /** Follow this phone's order changes (the screens' moments: ready, paid, cancelled). Returns the unfollow. */
  onOrderChange(listener: (change: OrderChange) => void): () => void {
    return this.listeners.add(listener);
  }

  // ---- reading ---------------------------------------------------------------------------------------------------
  async loadEvent(): Promise<void> {
    this.eventStatus = this.event === null ? 'loading' : this.eventStatus;
    const log = this.readAt;
    const request = ++this.eventRead;
    const before = this.streamedState;
    const read = await this.client.getEvent({ eventId: this.eventId });
    if (log !== this.readAt) return;
    if (read.ok) {
      const { seq } = read.value;
      // When either GET lacks a log position, fall back to request order among successful reads.
      if (seq === undefined || log.event === 0 ? request < log.eventRequest : seq < log.event) return;
      log.eventRequest = Math.max(request, log.eventRequest);
      log.event = seq ?? 0;
      // A newer pause or resume wins, but the GET can still tell us who takes payments.
      const state = this.streamedState;
      this.event = state !== null && (seq === undefined ? state !== before : state.seq > seq)
        ? withEventState(read.value, state.event)
        : read.value;
      this.eventStatus = 'ready';
      void this.loadSavedCard();
    } else if (this.event === null && request === this.eventRead) {
      this.eventStatus = 'error';
    }
  }

  /** The menu; a failure is retried by itself with the app's backoff (and at once when the connection is back). */
  async loadMenu(): Promise<void> {
    if (this.menuRetry !== null) clearTimeout(this.menuRetry);
    this.menuRetry = null;
    if (this.menu === null) this.menuStatus = 'loading';
    const changes: MenuChange[] = [];
    this.menuChanges = changes;
    const read = await this.client.getMenu({ eventId: this.eventId });
    if (changes !== this.menuChanges) return;
    this.menuChanges = null;
    if (read.ok) {
      this.readAt.menu = read.value.seq ?? 0;
      this.applyMenuChanges(read.value, changes.filter((change) => change.seq > this.readAt.menu));
      this.menuStatus = 'ready';
      this.menuAttempt = 0;
      return;
    }
    if (this.menu === null) this.menuStatus = 'error';
    if (!this.started) return;
    const delay = MENU_RETRY_MS[Math.min(this.menuAttempt, MENU_RETRY_MS.length - 1)] ?? 30_000;
    this.menuAttempt += 1;
    this.menuRetry = setTimeout(() => void this.loadMenu(), delay);
  }

  /**
   * The legal texts for the info drawer (D12, 4 Dec): read once, and again after a failure (the drawer's «Torna-ho a
   * provar»); a comandes without the route answers 404 and the drawer shows only what the event itself says.
   */
  async loadLegal(): Promise<void> {
    if (this.legalStatus === 'loading' || this.legal !== null) return;
    this.legalStatus = 'loading';
    const read = await this.client.getLegalTexts({ eventId: this.eventId });
    if (read.ok) this.legal = read.value;
    this.legalStatus = read.ok ? 'ready' : 'error';
  }

  /**
   * The event's tables and their venue map: when ordering starts, again when comandes says the map changed, and from
   * the picker's «Torna-ho a provar»; one reading at a time, and a caller during one waits for it (a table link opened
   * as the app starts checks its id against the list, never against a list still on its way). A saved table the new
   * list doesn't have becomes none.
   */
  loadTables(): Promise<void> {
    this.tablesReading ??= this.readTables().finally(() => (this.tablesReading = null));
    return this.tablesReading;
  }

  private async readTables(): Promise<void> {
    do {
      if (this.tables === null) this.tablesStatus = 'loading';
      const read = await this.client.listTables({ eventId: this.eventId });
      if (read.ok) {
        this.tables = read.value;
        const kept = keptDestination(this.destination, read.value);
        if (!sameDestination(kept, this.destination)) this.destinationPort.set(kept);
      }
      this.tablesStatus = read.ok ? 'ready' : this.tables === null ? 'error' : 'ready';
    } while (this.takeTablesAgain());
  }

  /** Whether the map changed during the reading just done (and forget it: the next reading covers it). */
  private takeTablesAgain(): boolean {
    const again = this.tablesAgain;
    this.tablesAgain = false;
    return again;
  }

  /** comandes said the venue map changed: read the tables again (after a reading already on its way, once more). */
  private venueMapChanged(version: number): void {
    this.venueMapVersion = Math.max(version, this.venueMapVersion ?? 0);
    if (this.tablesReading === null) void this.loadTables();
    else this.tablesAgain = true;
  }

  /** The picker opens: the tables read if they aren't yet (or failed), or again if the snapshot says they're old. */
  openedPicker(): void {
    if (this.tables === null ? this.tablesStatus !== 'loading' : tablesStale(this.tables, this.venueMapVersion)) void this.loadTables();
  }

  /** This customer's orders (`GET /orders`), merged with what the phone has; one reading at a time. */
  loadOrders(): Promise<void> {
    this.ordersReading ??= this.readOrders().finally(() => (this.ordersReading = null));
    return this.ordersReading;
  }

  private async readOrders(): Promise<void> {
    const token = this.customer?.token;
    if (token === undefined) {
      this.ordersStatus = 'ready';
      return;
    }
    if (this.orders.length === 0) this.ordersStatus = 'loading';
    const since = isoAt(this.now());
    const items: Order[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < ORDER_PAGES; page += 1) {
      const read = await this.client.listOrders({ eventId: this.eventId, auth: token, limit: 50, ...(cursor === undefined ? {} : { cursor }) });
      if (!read.ok) {
        if (this.orders.length === 0) this.ordersStatus = 'error';
        return;
      }
      items.push(...read.value.items);
      cursor = read.value.nextCursor;
      if (cursor === undefined) break;
    }
    this.setOrders(mergeOrders(this.orders, items, since));
    this.ordersStatus = 'ready';
  }

  /**
   * comandes's proof of this customer for quina's cloud (`GET …/customers/me`), kept with the token: the store asks by
   * itself when a phone has a token but no proof (one from before proofs); push asks again when quina's cloud refuses
   * the kept one (comandes rotated quina's key). The new proof, or null (no token, or comandes didn't give one). One
   * request at a time; never throws.
   */
  refreshCustomerProof(): Promise<string | null> {
    this.proofReading ??= this.readProof().finally(() => (this.proofReading = null));
    return this.proofReading;
  }

  private async readProof(): Promise<string | null> {
    const token = this.customer?.token;
    if (token === undefined) return null;
    const read = await this.client.getMyCustomer({ eventId: this.eventId, customerToken: token });
    const customer = this.customer;
    // The customer may have gone meanwhile («Esborrar dades»), or be another one.
    if (!read.ok || customer?.token !== token) return null;
    this.keepCustomer({ ...customer, customerId: read.value.customerId, customerProof: read.value.customerProof });
    return read.value.customerProof;
  }

  /** A token without its proof: ask comandes once (`refreshCustomerProof`). */
  private async ensureProof(): Promise<void> {
    if (this.customer !== null && this.customer.customerProof === null) await this.refreshCustomerProof();
  }

  // ---- the streams -----------------------------------------------------------------------------------------------
  private applyMenuChanges(menu: Menu, changes: readonly MenuChange[]): void {
    for (const change of changes) menu = withMenuChange(menu, change);
    this.menu = menu;
    // Only a new stream change can trigger this read. A pending GET handles the check when it replays the changes.
    if (this.menuChanges === null && changes.some((change) => missingCategory(menu, change))) void this.loadMenu();
  }

  private eventChanged({ seq, event }: StreamedState): void {
    if (seq <= this.readAt.event) return;
    this.streamedState = { seq, event };
    if (this.event !== null) this.event = withEventState(this.event, event);
  }

  private openPublic(): void {
    if (!this.started || !this.visible || this.publicConnection !== null) return;
    const resume = this.publicSeq ?? numberText(publicResumeSeq(this.menu, this.event));
    let lastSeq = Number(resume);
    this.publicConnection = this.client.streamEvent({
      eventId: this.eventId,
      ...(resume === null ? {} : { lastEventId: resume }),
      handlers: {
        onStatus: (status) => {
          this.publicStream = status.kind;
        },
        onEvent: (event) => {
          const previousSeq = lastSeq;
          lastSeq = event.seq;
          switch (event.type) {
            case 'snapshot': {
              // A snapshot behind the stream's last id starts a new log (packages/comandes/stream.ts).
              const restarted = event.seq < previousSeq;
              if (restarted) this.readAt = { event: 0, menu: 0, eventRequest: 0 };
              this.eventChanged(event);
              // A gap can hide a provider switch. A first connection without a cursor just read both resources.
              const gap = previousSeq > 0 && event.seq > previousSeq;
              if (restarted || (gap && event.seq > this.readAt.event)) void this.loadEvent();
              if (restarted || menuStale(this.menu, event.seq, previousSeq === 0)) void this.loadMenu();
              this.venueMapVersion = event.venueMapVersion;
              if (tablesStale(this.tables, event.venueMapVersion)) this.venueMapChanged(event.venueMapVersion);
              return;
            }
            case 'venue_map.updated':
              this.venueMapChanged(event.version);
              return;
            case 'event.updated':
              this.eventChanged(event);
              // A manager's change: what the state doesn't carry (who takes payments, `payFirst`, `askCashAmount`) is read again.
              void this.loadEvent();
              return;
            case 'menu.entry_updated':
            case 'menu.entry_removed':
            case 'menu.category_updated':
              this.menuChanges?.push(event);
              if (this.menu !== null && event.seq > this.readAt.menu) this.applyMenuChanges(this.menu, [event]);
              return;
            case 'ready_board.updated':
            case 'unknown':
              return;
            default:
              event satisfies never;
          }
        },
      },
    });
  }

  private openCustomer(): void {
    const token = this.customer?.token;
    if (!this.started || !this.visible || this.customerConnection !== null || token === undefined) return;
    const resume = this.customerSeq ?? numberText(ordersSeq(this.orders));
    this.customerConnection = this.client.streamCustomerOrders({
      eventId: this.eventId,
      customerToken: token,
      ...(resume === null ? {} : { lastEventId: resume }),
      handlers: {
        onStatus: (status) => {
          this.customerStream = status.kind;
        },
        onEvent: (event) => {
          switch (event.type) {
            case 'snapshot':
              this.setOrders(mergeOrders(this.orders, event.orders, event.at));
              this.ordersStatus = 'ready';
              return;
            case 'unknown':
              return;
            case 'order.created':
            case 'order.placed':
            case 'order.ready':
            case 'order.taken':
            case 'order.handed_over':
            case 'order.cancelled':
            case 'order.payment_updated':
            case 'order.expired':
            case 'order.updated':
              if (this.upsert(event.order).gap) void this.loadOrders();
              return;
            default:
              event satisfies never;
          }
        },
      },
    });
  }

  /**
   * `online`, or the page shown again: a stream waiting to retry goes now, and an open one that heard nothing for 25 s
   * (a phone that slept, a network that came back) reconnects at once and catches up from its last event.
   */
  private wakeStreams(): void {
    this.publicConnection?.retryNow();
    this.customerConnection?.retryNow();
  }

  private closeStreams(): void {
    if (this.publicConnection !== null) {
      this.publicSeq = this.publicConnection.lastEventId ?? this.publicSeq;
      this.publicConnection.close();
      this.publicConnection = null;
    }
    if (this.customerConnection !== null) {
      this.customerSeq = this.customerConnection.lastEventId ?? this.customerSeq;
      this.customerConnection.close();
      this.customerConnection = null;
    }
    this.publicStream = 'closed';
    this.customerStream = 'closed';
  }

  // ---- the cart (optimistic: local, instant, kept) ---------------------------------------------------------------
  /** The entry on the menu now, or null. */
  entry(menuEntryId: string): MenuEntry | null {
    return this.menu?.entries.find((entry) => entry.id === menuEntryId) ?? null;
  }

  /** `entry` as a function to hand the cart's rules (the stock items entries share). */
  readonly entryOf = (menuEntryId: string): MenuEntry | null => this.entry(menuEntryId);

  /** An order of this phone, or null. */
  order(orderId: string): Order | null {
    return this.orders.find((order) => order.id === orderId) ?? null;
  }

  /** Add `quantity` of a pick («+», «Afegeix»): into its line when there's one, capped by the stock left. */
  add(pick: CartPick, quantity = 1): CartChange {
    const entry = this.entry(pick.menuEntryId);
    if (entry === null) return { ok: false, reason: 'unknown' };
    const priced = priceLine(entry, { kind: 'menuEntry', menuEntryId: entry.id, variantId: pick.variantId, optionIds: [...pick.optionIds], quantity: 1 });
    if (!priced.ok) return { ok: false, reason: addReason(priced.problem) };
    return this.changeCart(addToCart(this.cart, entry, pick, quantity, priced.value.unitPriceCents, this.newId(), this.entryOf));
  }

  /** A line's quantity (a stepper); 0 removes it. */
  setQuantity(lineId: string, quantity: number): CartChange {
    const line = this.cart.find((candidate) => candidate.id === lineId);
    return this.changeCart(setLineQuantity(this.cart, lineId, quantity, line === undefined ? null : this.entry(line.menuEntryId), this.entryOf));
  }

  remove(lineId: string): CartChange {
    return this.changeCart(setLineQuantity(this.cart, lineId, 0, null, this.entryOf));
  }

  /** A line edited on the product page («Desa»). */
  replace(lineId: string, pick: CartPick, quantity: number): CartChange {
    const entry = this.entry(pick.menuEntryId);
    if (entry === null) return { ok: false, reason: 'unknown' };
    const priced = priceLine(entry, { kind: 'menuEntry', menuEntryId: entry.id, variantId: pick.variantId, optionIds: [...pick.optionIds], quantity: 1 });
    if (!priced.ok) return { ok: false, reason: addReason(priced.problem) };
    return this.changeCart(replaceLine(this.cart, lineId, entry, pick, quantity, priced.value.unitPriceCents, this.entryOf));
  }

  clearCart(): void {
    this.setCart([]);
  }

  /** The changed prices have been shown («Han canviat els preus»): they're the ones seen now. */
  acknowledgePrices(): void {
    const next = acknowledgePrices(this.cart, this.cartView);
    if (next !== this.cart) this.setCart(next);
  }

  /**
   * «Repeteix» / «Torna a demanar»: a past order's lines back in the cart, each as the menu has it now; lines no longer
   * on sale are skipped (`skipped`: «Alguna cosa ja no hi és»).
   */
  reorder(orderId: string): { readonly added: number; readonly skipped: number } {
    const order = this.order(orderId);
    if (order === null) return { added: 0, skipped: 0 };
    let added = 0;
    let skipped = 0;
    for (const line of order.lines) {
      if (line.kind !== 'menuEntry' || line.removed !== undefined) continue;
      const change = this.add(
        { menuEntryId: line.menuEntryId, variantId: line.variantId, optionIds: line.options.map((option) => option.optionId), note: line.note ?? null },
        line.quantity,
      );
      if (change.ok) added += 1;
      else skipped += 1;
    }
    return { added, skipped };
  }

  /** Whether a pick can go in at all now (comandes's checkAdd against the cart): a row's «+» before it's tapped. */
  addable(entry: MenuEntry, variantId: string | null = null, optionIds: readonly string[] = []): boolean {
    return checkAdd(entry, { variantId, optionIds, inCart: unitsOf(this.cart, entry.id), stockUsed: stockUse(this.entryOf, this.cart) }).ok;
  }

  /** The Cistella's choices, kept for the next order. */
  setCheckout(patch: Partial<CheckoutChoices>): void {
    this.data = withCheckout(this.data, patch);
    this.checkout = this.data.checkout;
    this.save();
  }

  /** «Com pagues?»: a way picked (null: back to the last used, else the default). Looking isn't using: nothing is kept. */
  setPayPick(pick: PayChoice | null): void {
    this.payPick = pick ?? this.data.payChoice;
  }

  /**
   * A way to pay used (comandes d857012): picked in the Cistella as it orders, «Efectiu» or «Datàfon» said on an order's
   * page, or a payment started there (Bizum sent, the bank's page opened, Stripe's form). Kept on the phone: the next
   * order starts on it. A wallet is kept as it is, and reads as «Targeta» where the bank takes the card.
   */
  usedPay(choice: PayChoice): void {
    this.payPick = choice;
    if (this.data.payChoice === choice) return;
    this.data = withPayChoice(this.data, choice);
    this.save();
  }

  /** «Amb què pagaràs?»'s tiles in the Cistella. */
  setCashDraft(count: CashCount): void {
    this.cashDraft = count;
  }

  /** «Amb què pagaràs?»'s tiles on an order's page (saved with `setHandoverPayment`). */
  setCashSaid(orderId: string, count: CashCount): void {
    this.cashSaid = { ...this.cashSaid, [orderId]: count };
  }

  /** The Cistella's notes and coins go with the order they were said for; the next order starts with none. */
  private startAfresh(orderId: string, payment: SentHandoverPayment | undefined): void {
    if (payment?.method === 'cash') this.cashSaid = { ...this.cashSaid, [orderId]: this.cashDraft };
    this.cashDraft = NO_CASH;
  }

  /** The Cistella's payment started or ended (agent G): the app never reloads into an update meanwhile. */
  setCheckoutBusy(busy: boolean): void {
    this.checkoutBusy = busy;
  }

  // ---- where the player is (D406, the table map) ----------------------------------------------------------------
  /** The table map's pick, a place typed, «Treu la taula» (null): the phone's saved destination, for every order. */
  setDestination(destination: Destination | null): void {
    if (!sameDestination(destination, this.destination)) this.destinationPort.set(destination);
  }

  /** «Un altre lloc»'s words as typed (logic/place-saver.ts): the phone's place; an emptied field chooses nothing. */
  savePlace(text: string): void {
    const place = cleanPlace(text);
    this.setDestination(place === '' ? null : { kind: 'place', place });
  }

  /** A table link's id (`/26/t/<id>`): checked against the event's list (read first if it isn't yet), then saved. */
  async arrive(raw: string): Promise<TableArrival> {
    if (this.tables === null) await this.loadTables();
    const arrival = tableArrival(raw, this.tables, true);
    if (arrival.kind === 'saved') this.setDestination({ kind: 'table', tableId: arrival.tableId });
    this.arrival = arrival;
    return arrival;
  }

  // ---- orders ----------------------------------------------------------------------------------------------------
  /**
   * Place the cart as an order (agent G; from Stripe's `confirm` handler too): one request, nothing read first, the
   * same Idempotency-Key for every retry of the same order. A lost connection is retried until it's back, for at most
   * `retryWindowMs`. Never throws.
   */
  async placeOrder(input: PlaceInput, options: PlaceOptions = {}): Promise<PlaceResult> {
    if (this.placing !== null) return { ok: false, refusal: { kind: 'busy' } };
    const view = this.cartView;
    if (!view.orderable) {
      const check = priceCart((id) => this.entry(id) ?? undefined, view.order, view.totalCents);
      return { ok: false, refusal: { kind: 'cart', problem: check.ok ? null : check.problem } };
    }
    const name = input.customerName?.trim() ?? '';
    const order: OrderCreateInput = {
      lines: [...view.order],
      handover: input.handover,
      paymentChoice: input.paymentChoice,
      ...(name === '' ? {} : { customerName: name }),
      ...(input.paymentChoice === 'atHandover' && input.handoverPayment !== undefined ? { handoverPayment: input.handoverPayment } : {}),
      expectedTotalCents: view.totalCents,
      ...(options.bank === undefined || input.paymentChoice !== 'payNow' ? {} : { paymentProvider: 'redsys' as const, returnUrl: options.bank.returnUrl }),
      ...(options.bank?.saveCard === true && input.paymentChoice === 'payNow' ? { saveCard: true } : {}),
    };
    const fingerprint = JSON.stringify(order);
    const attempt = attemptFor(this.eventData().attempt, fingerprint, this.newId);
    this.saveEvent({ attempt });
    const cart = cartFingerprint(this.cart);
    const placing: Placing = { key: attempt.key, paymentChoice: input.paymentChoice, totalCents: view.totalCents, count: view.count, state: 'sending' };
    this.placing = placing;
    const window = options.retryWindowMs ?? PLACE_RETRY_WINDOW_MS;
    const started = this.now();
    try {
      for (let tries = 0; ; tries += 1) {
        const token = this.customer?.token;
        const sent = await this.client.createOrder({
          eventId: this.eventId,
          order,
          idempotencyKey: attempt.key,
          ...(token === undefined ? {} : { customerToken: token }),
        });
        if (sent.ok) {
          this.placed(sent.value, input, cart);
          return { ok: true, order: sent.value.order, payment: sent.value.payment ?? null, redirect: sent.value.redirect ?? null };
        }
        const step = placeStep(sent.error, tries);
        if (step.kind === 'refused') {
          this.refused(step.refusal);
          return { ok: false, refusal: step.refusal };
        }
        const left = window - (this.now() - started);
        if (left <= 0) return { ok: false, refusal: { kind: 'notSent' } };
        this.placing = { ...placing, state: 'reconnecting' };
        await this.sleep(Math.min(step.afterMs, left));
      }
    } finally {
      this.placing = null;
    }
  }

  /** The PaymentIntent for an order awaiting payment («Torna-ho a provar», «Paga» on the Order page: agent G). */
  async payOrder(orderId: string): Promise<PayResult> {
    const token = this.customer?.token;
    if (token === undefined) return { ok: false, refusal: 'failed' };
    const idempotencyKey = this.newId();
    for (let tries = 0; tries < 3; tries += 1) {
      const paid = await this.client.createOnlinePayment({ eventId: this.eventId, orderId, customerToken: token, idempotencyKey });
      if (paid.ok) return { ok: true, payment: paid.value };
      if (paid.error.kind !== 'network') {
        void this.loadOrders();
        return { ok: false, refusal: paid.error.kind === 'problem' && paid.error.problem.code === 'conflict' ? 'charging' : 'failed' };
      }
      await this.sleep(1000 * (tries + 1));
    }
    return { ok: false, refusal: 'notSent' };
  }

  /**
   * Stripe confirmed this phone's payment (agent G, after `confirmPayment` succeeds): «Pagada ✓» at once, and the cart
   * it was made from is emptied; the number and «Rebuda» follow from comandes.
   */
  paymentSucceeded(orderId: string): void {
    this.paidHere = withMember(this.paidHere, orderId);
    this.settleAwaiting(orderId, true);
  }

  /**
   * «Efectiu» or «Datàfon» for an order left unpaid (17 Dec; logic/pay-later.ts): it goes to the bar now, with its number,
   * to pay when it's handed over, saying how (`handoverPayment`). A lost answer is sent again (the same order, whatever was done with the first), and the order
   * read if none comes. A return from the bank's page has nothing left to say. Never throws.
   */
  async payAtHandover(orderId: string, handoverPayment?: SentHandoverPayment): Promise<HandoverSwitch> {
    const token = this.customer?.token;
    if (token === undefined) return { kind: 'refused', failure: { kind: 'failed' } };
    for (let tries = 0; tries < 3; tries += 1) {
      const sent = await this.client.payOrderAtHandover({ eventId: this.eventId, orderId, customerToken: token, ...(handoverPayment === undefined ? {} : { handoverPayment }) });
      if (sent.ok) {
        const next = switchedTo(sent.value);
        if (next.kind === 'placed') {
          this.forgetReturn(orderId);
          this.startAfresh(orderId, handoverPayment);
        }
        this.upsert(sent.value);
        return next;
      }
      if (sent.error.kind !== 'network') {
        const next = switchRefused(sent.error);
        if (next.kind === 'changed') await this.refreshOrder(orderId);
        else if (next.kind === 'refused' && next.failure.kind === 'closed') void this.loadEvent();
        return next;
      }
      await this.sleep(1000 * (tries + 1));
    }
    void this.refreshOrder(orderId);
    return { kind: 'refused', failure: { kind: 'notSent' } };
  }

  /** How the player said they'll pay at the handover: what this phone just said, else the order's. */
  handoverPaymentOf(order: Pick<Order, 'id' | 'handoverPayment'>): HandoverPayment | undefined {
    const saying = this.sayingHow[order.id];
    if (saying === undefined) return order.handoverPayment;
    return saying ?? undefined;
  }

  /**
   * «Com pagaràs?» (logic/handover-payment.ts): shown at once, sent (`PUT …/handover-payment`, a lost connection sent
   * again), the order as comandes answers it; refused, it shows what it was. Never throws.
   */
  async setHandoverPayment(orderId: string, payment: SentHandoverPayment | null): Promise<{ readonly ok: true } | { readonly ok: false; readonly refusal: 'notSent' | 'failed' }> {
    const token = this.customer?.token;
    if (token === undefined) return { ok: false, refusal: 'failed' };
    this.sayingHow = { ...this.sayingHow, [orderId]: payment };
    const done = (): void => {
      this.sayingHow = Object.fromEntries(Object.entries(this.sayingHow).filter(([id]) => id !== orderId));
    };
    for (let tries = 0; tries < 3; tries += 1) {
      const sent = await this.client.setHandoverPayment({ eventId: this.eventId, orderId, customerToken: token, handoverPayment: payment });
      // A later tap is on its way: its answer decides.
      const latest = this.sayingHow[orderId] === payment;
      if (sent.ok) {
        this.upsert(sent.value);
        if (latest) done();
        return { ok: true };
      }
      if (sent.error.kind !== 'network') {
        if (latest) done();
        void this.refreshOrder(orderId);
        return { ok: false, refusal: 'failed' };
      }
      await this.sleep(1000 * (tries + 1));
    }
    if (this.sayingHow[orderId] === payment) done();
    return { ok: false, refusal: 'notSent' };
  }

  // ---- paying on Redsys (P6; UX.md § 4.5, § 4.7, § 7.5) ---------------------------------------------------------
  /**
   * Another try on the bank's page for an order awaiting its payment («Pagar 12,50 €» · «amb targeta» after Back
   * or `payment=ko`): its URL, or what to do instead (logic/bank-pay.ts `BankNext`: Stripe instead, the order changed,
   * no answer). One key per try (comandes reuses a pending try for the same amount and `returnUrl`); a lost connection
   * is sent again with it. Never throws.
   */
  async bankRedirect(
    orderId: string,
    returnUrl: string,
    saveCard = false,
  ): Promise<{ readonly ok: true; readonly url: string } | { readonly ok: false; readonly next: BankNext }> {
    const token = this.customer?.token;
    if (token === undefined) return { ok: false, next: { kind: 'failed' } };
    const idempotencyKey = this.newId();
    for (let tries = 0; tries < 3; tries += 1) {
      const sent = await this.client.createPaymentRedirect({
        eventId: this.eventId,
        orderId,
        customerToken: token,
        idempotencyKey,
        returnUrl,
        ...(saveCard ? { saveCard: true } : {}),
      });
      if (sent.ok) {
        this.forgetReturn(orderId);
        return { ok: true, url: sent.value.url };
      }
      if (sent.error.kind !== 'network') return { ok: false, next: this.bankRefused(orderId, bankRefusal(sent.error)) };
      await this.sleep(1000 * (tries + 1));
    }
    return { ok: false, next: { kind: 'notSent' } };
  }

  /**
   * Bizum from this page for an order awaiting its payment (`POST …/bizum-request`, `phone` in E.164): `sent` waits in
   * the player's bank app (its deadline kept for the Order page, the order read again: the stream doesn't carry payment
   * tries), `redirect` is Redsys's page on Bizum, `notBizum` and the refusals are the panel's. The number is kept 12 h
   * once Bizum has seen it. One key per request (a resend is a new one). Never throws.
   */
  async requestBizum(orderId: string, phone: string, returnUrl: string): Promise<BankNext> {
    const token = this.customer?.token;
    if (token === undefined) return { kind: 'failed' };
    const idempotencyKey = this.newId();
    for (let tries = 0; tries < 3; tries += 1) {
      const sent = await this.client.requestBizumPayment({ eventId: this.eventId, orderId, customerToken: token, idempotencyKey, phone, returnUrl });
      if (sent.ok) {
        const next = bizumNext(sent.value);
        if (next.kind === 'wait' || next.kind === 'leave') {
          this.rememberPhone(phone);
          this.forgetReturn(orderId);
        }
        if (next.kind === 'wait') {
          this.bizumSent = { ...this.bizumSent, [orderId]: { paymentId: next.paymentId, expiresAtMs: next.expiresAtMs } };
          await this.refreshOrder(orderId);
        }
        return next;
      }
      if (sent.error.kind !== 'network') return this.bankRefused(orderId, bankRefusal(sent.error));
      await this.sleep(1000 * (tries + 1));
    }
    return { kind: 'notSent' };
  }

  // ---- the card kept at the bank (pay-by-reference, comandes 18 Dec; UX.md § 4.5, § 7.5) ---------------------------
  /**
   * The card kept for this customer, read again (`GET …/customers/me/saved-card`) while the event keeps cards: none
   * without a token or with the feature off; a lost connection keeps what was read. Never throws.
   */
  async loadSavedCard(): Promise<void> {
    if (this.forgettingCard) return;
    const revision = ++this.cardRevision;
    const token = this.customer?.token;
    if (token === undefined || !keepsCards(this.event, false)) {
      this.savedCard = null;
      return;
    }
    const read = await this.client.getSavedCard({ eventId: this.eventId, customerToken: token });
    if (revision !== this.cardRevision || token !== this.customer?.token) return;
    if (read.ok) this.savedCard = read.value.card;
    else if (read.error.kind !== 'network') this.savedCard = null;
  }

  /** Hide the card immediately. If deletion cannot be confirmed, let the player retry without selecting it for payment. */
  async forgetSavedCard(): Promise<boolean> {
    const token = this.customer?.token;
    const card = this.savedCard;
    if (token === undefined || card === null || this.forgettingCard) return false;
    const revision = ++this.cardRevision;
    this.forgettingCard = true;
    this.savedCard = null;
    this.otherCard = false;
    this.saveCardTicked = false;
    try {
      for (let tries = 0; tries < 3; tries += 1) {
        const sent = await this.client.forgetSavedCard({ eventId: this.eventId, customerToken: token });
        if (sent.ok) return true;
        if (sent.error.kind !== 'network' || tries === 2) break;
        await this.sleep(1000 * (tries + 1));
      }
      if (revision === this.cardRevision && token === this.customer?.token) {
        this.savedCard = card;
        this.otherCard = true;
      }
      return false;
    } finally {
      this.forgettingCard = false;
    }
  }

  /** «Una altra targeta» (true), or back to the card kept (false). */
  setOtherCard(other: boolean): void {
    this.otherCard = other;
  }

  /** «Recorda-la per a la propera». */
  setSaveCard(ticked: boolean): void {
    this.saveCardTicked = ticked;
  }

  /**
   * Pays what an order awaiting its payment owes with the card kept (`POST …/saved-card-payment`, from the player's own
   * browser, `browser` for 3-D Secure): `paid`; `leave` for the bank's 3-D Secure; `pending` waits on the order's page as
   * a return with `payment=ok` does («Confirmant el pagament…», never charged again); `refused` offers the bank's page
   * (the card dropped when comandes forgot it); `noCard` hides it. One key per payment, kept across a lost connection.
   * Never throws.
   */
  async payKeptCard(orderId: string, browser: BrowserInfo, returnUrl: string): Promise<KeptNext> {
    const token = this.customer?.token;
    if (token === undefined) return { kind: 'failed' };
    const sent = await this.sendCharge(orderId, (idempotencyKey) =>
      this.client.paySavedCard({ eventId: this.eventId, orderId, customerToken: token, idempotencyKey, browser, returnUrl, timeoutMs: CHARGE_TIMEOUT_MS }),
    );
    if (sent === 'lost') return { kind: 'notSent' };
    const next: KeptNext = sent === 'stands' ? { kind: 'pending' } : sent.ok ? keptNext(sent.value) : keptRefusal(sent.error);
    switch (next.kind) {
      case 'pending':
        this.chargePending(orderId);
        await this.refreshOrder(orderId);
        break;
      case 'leave':
        this.forgetReturn(orderId);
        break;
      case 'refused':
        if (next.forgotten) {
          this.cardRevision++;
          this.savedCard = null;
        }
        this.otherCard = true;
        await this.refreshOrder(orderId);
        break;
      case 'noCard':
        this.cardRevision++;
        this.savedCard = null;
        if (next.off) void this.loadEvent();
        break;
      case 'providerChanged':
      case 'changed':
        this.bankRefused(orderId, next);
        break;
      case 'paid':
      case 'notSent':
      case 'failed':
        break;
      default:
        next satisfies never;
    }
    return next;
  }

  /**
   * A card comandes charges itself, kept or typed here: one key, kept while its answer is lost or still coming, so it's
   * never charged twice. With no answer at all, the order says whether it's being charged all the same, or was
   * (`stands`), or it never got there (`lost`).
   */
  private async sendCharge<A>(orderId: string, send: (idempotencyKey: string) => Promise<Result<A>>): Promise<Result<A> | 'stands' | 'lost'> {
    const idempotencyKey = this.newId();
    for (let tries = 0; tries < 4; tries += 1) {
      const sent = await send(idempotencyKey);
      if (sent.ok) return sent;
      const { error } = sent;
      if (error.kind !== 'network' && !(error.kind === 'problem' && error.problem.code === 'idempotencyKeyInUse')) return sent;
      await this.sleep(1000 * (tries + 1));
    }
    await this.refreshOrder(orderId);
    const order = this.order(orderId);
    return order !== null && (beingCharged(order) || (order.status !== 'awaitingPayment' && order.money.balanceCents === 0)) ? 'stands' : 'lost';
  }

  // ---- the card typed on this page (Redsys's frame, comandes ADR 0021; UX.md § 7.5) --------------------------------
  /** What Redsys's card frame needs for one payment (`POST …/card-form`); null: none now. Never throws. */
  async newCardForm(): Promise<CardForm | null> {
    const made = await this.client.createCardForm({ eventId: this.eventId });
    return made.ok ? made.value : null;
  }

  /**
   * Pays what an order awaiting its payment owes with the card typed (`POST …/card-form-payment`): `paid`; `leave` for
   * the bank's own check, or its page; `pending` waits on the order's page as a return with `payment=ok` does («Confirmant
   * el pagament…», never charged again); `refused`, `again`: another form; `off`: the bank's page. One key per payment,
   * kept while its answer is lost or still coming. Never throws.
   */
  async payTypedCard(orderId: string, card: TypedCard, saveCard: boolean, browser: BrowserInfo, returnUrl: string): Promise<TypedNext> {
    const token = this.customer?.token;
    if (token === undefined) return { kind: 'failed' };
    const sent = await this.sendCharge(orderId, (idempotencyKey) =>
      this.client.payCardForm({
        eventId: this.eventId,
        orderId,
        customerToken: token,
        idempotencyKey,
        form: card.form,
        operationId: card.operationId,
        browser,
        returnUrl,
        ...(saveCard ? { saveCard: true } : {}),
        timeoutMs: CHARGE_TIMEOUT_MS,
      }),
    );
    if (sent === 'lost') return { kind: 'notSent' };
    return this.typedAnswered(orderId, sent === 'stands' ? { kind: 'pending' } : sent.ok ? typedNext(sent.value) : typedRefusal(sent.error));
  }

  private async typedAnswered(orderId: string, next: TypedNext): Promise<TypedNext> {
    switch (next.kind) {
      case 'pending':
        this.chargePending(orderId);
        await this.refreshOrder(orderId);
        break;
      case 'leave':
        this.forgetReturn(orderId);
        break;
      case 'refused':
        await this.refreshOrder(orderId);
        break;
      case 'off':
        // Switched off at the event, or too many refused cards on this order.
        void this.loadEvent();
        break;
      case 'providerChanged':
      case 'changed':
        this.bankRefused(orderId, next);
        break;
      case 'paid':
      case 'again':
      case 'notSent':
      case 'failed':
        break;
      default:
        next satisfies never;
    }
    return next;
  }

  /** What a refusal changes here: Stripe instead (and the event read again when a manager switched), or the order read again. */
  private bankRefused(orderId: string, next: BankNext): BankNext {
    if (next.kind === 'providerChanged') {
      this.bankFallback = true;
      if (next.reason === 'switched') void this.loadEvent();
    }
    // Being charged already: its page says «Confirmant el pagament…» as soon as it's read.
    if (next.kind === 'changed' || next.kind === 'charging') void this.refreshOrder(orderId);
    return next;
  }

  /** One order read again (`GET …/orders/{id}`): a Bizum request's rejection, which the customer stream doesn't carry. */
  async refreshOrder(orderId: string): Promise<void> {
    const token = this.customer?.token;
    if (token === undefined) return;
    const read = await this.client.getOrder({ eventId: this.eventId, orderId, auth: token });
    if (read.ok) this.upsert(read.value);
  }

  /** The Bizum number kept on this phone, while it's fresh (12 h), or null. */
  bizumPhoneNow(nowMs = this.now()): string | null {
    return freshPhone(this.keptPhone, nowMs);
  }

  /** Kept until the event ends, 12 h at most (D632), once Bizum has seen it (`sent` or `redirect`), for every event on this phone. */
  rememberPhone(phone: string): void {
    const atMs = this.now();
    this.keptPhone = { phone, atMs, untilMs: phoneKeptUntil(atMs, this.event?.endsAt) };
    this.data = withBizumPhone(this.data, this.keptPhone);
    this.save();
  }

  /** «Oblida'l». */
  forgetPhone(): void {
    this.keptPhone = null;
    this.data = withBizumPhone(this.data, null);
    this.save();
  }

  /** Back from the bank's page (`?payment=ok|ko&orderId=…`): kept with the order, so the cleaned address's reload still knows. */
  bankReturned(orderId: string, outcome: 'ok' | 'ko'): void {
    this.keepReturn(orderId, { outcome, atMs: this.now() });
  }

  /** A card comandes is charging itself, and nobody knows yet: the order's page waits, for as long as the order says so. */
  private chargePending(orderId: string): void {
    this.keepReturn(orderId, { outcome: 'ok', atMs: this.now(), charge: true });
  }

  /** The return is done with: the order paid or closed, or a new try started. */
  forgetReturn(orderId: string): void {
    if (this.bankReturns[orderId] !== undefined) this.keepReturn(orderId, null);
  }

  private keepReturn(orderId: string, record: BankReturn | null): void {
    const bankReturns = withBankReturn(this.eventData().bankReturns, orderId, record, this.now());
    this.saveEvent({ bankReturns });
    this.bankReturns = bankReturns;
  }

  /** Where an order's payment stands on Redsys now (logic/bank-pay.ts `bankView`): Bizum waiting, a return being confirmed… */
  bankViewOf(order: Order, nowMs: number): BankView | null {
    return bankView(order, this.bankReturns[order.id] ?? null, this.bizumSent[order.id] ?? null, nowMs);
  }

  /** The open orders whose pill says «Pagant» now (a Bizum request waiting, a bank payment being confirmed), as one key. */
  payingKey(nowMs: number): string {
    return this.openOrders
      .filter((order) => paysNow(this.bankViewOf(order, nowMs)))
      .map((order) => order.id)
      .join(' ');
  }

  /**
   * Cancel an order (optimistic: it shows cancelled at once, and comes back if comandes refuses). Never throws. A stale
   * version is read again and retried once; a refusal comandes doesn't explain (`forbidden`: ready, or part of it
   * handed over) is read again to say which.
   */
  async cancelOrder(orderId: string): Promise<CancelResult> {
    const token = this.customer?.token;
    const order = this.order(orderId);
    if (token === undefined || order === null) return { ok: false, refusal: 'failed' };
    if (!canCancel(order)) return { ok: false, refusal: cancelBlockedBy(order) };
    this.cancelling = withMember(this.cancelling, orderId);
    let version = order.version;
    try {
      for (let tries = 0; tries < 2; tries += 1) {
        const sent = await this.client.cancelOrder({ eventId: this.eventId, orderId, customerToken: token, version });
        if (sent.ok) {
          this.upsert(sent.value);
          return { ok: true, order: sent.value };
        }
        const why = cancelRefusalOf(sent.error);
        if (why !== 'stale' && why !== 'recheck') return { ok: false, refusal: why };
        const fresh = await this.client.getOrder({ eventId: this.eventId, orderId, auth: token });
        if (!fresh.ok) return { ok: false, refusal: 'failed' };
        this.upsert(fresh.value);
        if (!canCancel(fresh.value)) return { ok: false, refusal: cancelBlockedBy(fresh.value) };
        if (why === 'recheck') return { ok: false, refusal: 'failed' };
        version = fresh.value.version;
      }
      return { ok: false, refusal: 'failed' };
    } finally {
      this.cancelling = withoutMember(this.cancelling, orderId);
    }
  }

  /** The player opened this order's page: its «ready» (or «on its way») is seen, and the pill stops showing it. */
  markSeen(orderId: string): void {
    const order = this.order(orderId);
    const key = order === null ? null : noticeKey(order);
    if (key === null) return;
    this.seen = withMember(this.seen, key);
  }

  /** «Esborrar dades»: the carts, the customers and the choices (the way to pay too) go (the cookie copy too). */
  wipe(): void {
    this.closeStreams();
    try {
      this.storage?.removeItem(ORDERING_KEY);
    } catch {
      // nothing to remove
    }
    this.writeCookie(true);
    this.data = readOrderingData(null);
    this.adopt();
    this.orders = [];
    this.bizumSent = {};
    this.bankFallback = false;
    this.cardRevision++;
    this.savedCard = null;
    this.otherCard = false;
    this.saveCardTicked = false;
    this.publicSeq = null;
    this.customerSeq = null;
    if (this.started && this.visible) this.openPublic();
  }

  // ---- internals -------------------------------------------------------------------------------------------------
  private placed(created: OrderCreated, input: PlaceInput, cart: string): void {
    const { order } = created;
    const customer: KeptCustomer | null =
      created.customer === undefined
        ? this.customer === null
          ? null
          : { ...this.customer, customerId: this.customer.customerId ?? order.customerId ?? null }
        : { token: created.customer.token, customerId: created.customer.customerId, customerProof: created.customer.customerProof };
    this.data = withCheckout(this.data, { handover: input.handover.kind, name: input.customerName?.trim() ?? '' });
    this.checkout = this.data.checkout;
    // The next order starts with no notes said, unless this one still waits for its payment here.
    if (order.status !== 'awaitingPayment') this.startAfresh(order.id, input.paymentChoice === 'atHandover' ? input.handoverPayment : undefined);
    const fresh = customer !== null && customer.token !== this.customer?.token;
    this.saveEvent({
      customer,
      attempt: null,
      awaiting: input.paymentChoice === 'payNow' && order.status === 'awaitingPayment' ? { orderId: order.id, fingerprint: cart } : null,
    });
    this.customer = customer;
    if (fresh) this.writeCookie();
    if (input.paymentChoice === 'atHandover' && cartFingerprint(this.cart) === cart) this.setCart([]);
    this.upsert(order);
    if (fresh) {
      this.customerConnection?.close();
      this.customerConnection = null;
      this.customerSeq = null;
      this.openCustomer();
    }
  }

  private refused(refusal: OrderRefusal): void {
    switch (refusal.kind) {
      case 'priceChanged':
      case 'soldOut':
      case 'optionSoldOut':
      case 'unavailable':
      case 'invalid':
        void this.loadMenu();
        break;
      case 'orderingPaused':
      case 'eventNotOpen':
        void this.loadEvent();
        break;
      case 'unpaidLimitReached':
        void this.loadOrders();
        break;
      case 'unknownTable':
        void this.loadTables();
        break;
      case 'providerChanged':
        // Nothing was created: the next placing (with Stripe) gets a new key. A manager switched: read the event again.
        this.bankFallback = true;
        if (refusal.reason === 'switched') void this.loadEvent();
        break;
      case 'amountTooLow':
      case 'rateLimited':
      case 'blocked':
      case 'cart':
      case 'busy':
        break;
      case 'notSent':
      case 'failed':
        // The same key stays for the next tap: comandes replays a request it already took.
        return;
      default:
        refusal satisfies never;
    }
    this.saveEvent({ attempt: null });
  }

  /** One order as an event or an answer has it; the screens' moments hear it when it's news. */
  private upsert(order: Order): { readonly gap: boolean } {
    const result = upsertOrder(this.orders, order);
    if (!result.changed) return { gap: false };
    this.orders = result.orders;
    this.afterChange(order, result.previous);
    return { gap: result.gap };
  }

  private setOrders(next: readonly Order[]): void {
    const before = this.orders;
    this.orders = next;
    for (const order of next) {
      const previous = before.find((candidate) => candidate.id === order.id) ?? null;
      if (previous?.version !== order.version) this.afterChange(order, previous);
    }
  }

  private afterChange(order: Order, previous: Order | null): void {
    if (this.customer !== null && this.customer.customerId === null && order.customerId !== undefined) {
      this.keepCustomer({ ...this.customer, customerId: order.customerId });
    }
    const awaiting = this.eventData().awaiting;
    if (awaiting?.orderId === order.id && order.status !== 'awaitingPayment') this.settleAwaiting(order.id, isOpen(order) || order.status === 'handedOver');
    // Paid, closed, or switched to pay at the handover: a return from the bank's page has nothing left to say (the Order
    // page plays the paid moment first). One placed and left to pay may have been paid on the bank's page since: kept.
    const back = this.bankReturns[order.id];
    // Back from the bank's own check while its card is still being charged: what's kept is about that.
    if (back?.outcome === 'ok' && back.charge !== true && beingCharged(order)) this.keepReturn(order.id, { ...back, charge: true });
    const stillPaying = order.status === 'awaitingPayment' || (owesPlaced(order) && previous?.status !== 'awaitingPayment');
    if (!stillPaying && this.bankReturns[order.id] !== undefined) this.forgetReturnSoon(order.id);
    // Paid on Redsys: the payment may have asked to keep the card (`saveCard`), so the card kept is read again.
    if (previous !== null && previous.money.balanceCents > 0 && order.money.balanceCents === 0 && paidOnRedsys(order) && keepsCards(this.event, false)) {
      void this.loadSavedCard();
    }
    this.listeners.emit({ order, previous });
  }

  /** After the change's listeners and the screens' effects (the Order page's paid moment reads the return as it was). */
  private forgetReturnSoon(orderId: string): void {
    setTimeout(() => {
      this.forgetReturn(orderId);
    }, 0);
  }

  /** The order paid now stopped waiting: placed (its cart goes, if unchanged since) or gone (the cart stays). */
  private settleAwaiting(orderId: string, paid: boolean): void {
    // Paid: the next order tries the bank's page again (a fall back to Stripe was for that payment).
    if (paid) this.bankFallback = false;
    const awaiting = this.eventData().awaiting;
    if (awaiting?.orderId !== orderId) return;
    if (paid && cartFingerprint(this.cart) === awaiting.fingerprint) this.setCart([]);
    this.saveEvent({ awaiting: null, attempt: null });
  }

  /** The same customer, with something new about it (its id, its proof): kept, the cookie copy too. */
  private keepCustomer(customer: KeptCustomer): void {
    this.customer = customer;
    this.saveEvent({ customer });
    this.writeCookie();
  }

  private changeCart(change: CartChange): CartChange {
    if (change.ok) this.setCart(change.cart);
    return change;
  }

  private setCart(cart: readonly CartLine[]): void {
    this.cart = cart;
    this.saveEvent({ cart });
  }

  private eventData(): EventData {
    return eventData(this.data, this.eventId);
  }

  private saveEvent(patch: Partial<Omit<EventData, 'usedAtMs'>>): void {
    this.data = withEventData(this.data, this.eventId, patch, this.now());
    this.save();
  }

  /** The kept data into the runes; a customer missing from storage comes back from the cookie's copy. */
  private adopt(): void {
    const kept = this.eventData();
    let customer = kept.customer;
    if (customer === null) {
      const copy = readTokenCookie(this.readCookies()).find((c) => c.eventId === this.eventId);
      if (copy !== undefined) {
        customer = { token: copy.token, customerId: copy.customerId, customerProof: copy.customerProof };
        this.data = withEventData(this.data, this.eventId, { customer }, this.now());
        this.save();
      }
    }
    if (this.customer?.token !== customer?.token) {
      this.cardRevision++;
      this.savedCard = null;
      this.otherCard = false;
      this.saveCardTicked = false;
    }
    this.customer = customer;
    this.cart = kept.cart;
    this.checkout = this.data.checkout;
    this.payPick = this.data.payChoice;
    this.cashDraft = NO_CASH;
    this.keptPhone = this.data.bizumPhone;
    this.bankReturns = kept.bankReturns;
  }

  private read(): string | null {
    try {
      return this.storage?.getItem(ORDERING_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(ORDERING_KEY, JSON.stringify(this.data));
    } catch {
      // private mode or full: the phone keeps it for this visit
    }
  }

  private readCookies(): string {
    try {
      return this.cookies?.read() ?? '';
    } catch {
      return '';
    }
  }

  /** The customers' cookie copy, this event's first (`forget`: «Esborrar dades»). */
  private writeCookie(forget = false): void {
    const cookies = this.cookies;
    if (cookies === null) return;
    const others = readTokenCookie(this.readCookies()).filter((c) => c.eventId !== this.eventId);
    const customer = this.customer;
    const list = forget ? [] : customer === null ? others : withCustomer(others, { eventId: this.eventId, ...customer });
    try {
      cookies.write(tokenCookieWrite(list, cookies));
    } catch {
      // no cookies here: localStorage still has it
    }
  }
}

/** Why a pick can't go in, from comandes's check of it (a required choice missing: `invalid`). */
function addReason(problem: PricingProblem): Exclude<CartChange, { ok: true }>['reason'] {
  switch (problem.code) {
    case 'soldOut':
      return problem.variantId === undefined ? 'soldOut' : 'variantSoldOut';
    case 'optionSoldOut':
      return 'optionSoldOut';
    case 'unavailable':
      return 'unavailable';
    case 'invalidSelection':
    case 'priceChanged':
      return 'invalid';
    default:
      return problem satisfies never;
  }
}

/** A seq as a stream's `lastEventId`. */
function numberText(seq: number | null): string | null {
  return seq === null ? null : String(seq);
}

/** The order has a payment Redsys took on the phone. */
function paidOnRedsys(order: Pick<Order, 'payments'>): boolean {
  return order.payments.some((payment) => payment.method === 'customerPhone' && payment.provider === 'redsys' && payment.status === 'succeeded');
}
