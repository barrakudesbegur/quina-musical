// Paying one order from the phone (UX.md § 3.1, § 3.5, § 3.9, § 7; comandes's api.md › Paying from the customer's
// phone): Stripe.js and its elements, and the steps from a tap to «Pagada ✓». The Cistella and an order awaiting
// payment (agent H's Order page, through PayOrder.svelte) each make one.
// - **A wallet** (Apple Pay, Google Pay: one Express Checkout Element each, in its own Elements group, so each says
//   by itself whether it works here and the player's pick shows that wallet's own button): its `click` opens the sheet
//   at once, with no network call; its `confirm` submits the sheet, gets the client secret (the order placed now, or
//   the placed order's payment asked again), and confirms; a refusal closes the sheet with `paymentFailed`.
// - **The card form** (the Payment Element): the order button does the same steps.
// - **At handover:** the order is placed; nothing to pay now. An order left unpaid can go so too («Efectiu» or «Datàfon», `sendToBar`):
//   it's placed as it is, with its number, to pay when it's handed over.
// - **On Redsys (P6, logic/bank-pay.ts):** the order is placed for the bank (`paymentProvider: 'redsys'`, the return
//   address) and the player goes to the bank's page in this tab (the veil, `leaving`), or Bizum's request is sent from
//   this page (`sent`: the order's page waits; `redirect`: Redsys's page on Bizum). The browser's Back, restoring the
//   page from its cache (`pageshow` persisted), wakes it up with the order kept unpaid; so does the page coming back to
//   the front with the veil still up (the bank opened over an installed app), or the bank's page not opening at all.
//   With the card Redsys keeps (pay-by-reference, comandes 18 Dec): the order placed for Redsys as for Bizum (its redirect
//   not followed), then paid with the card kept from this browser: paid at once, the bank's 3-D Secure (the veil, as the
//   bank's page), pending (the order's page waits), or refused (the bank's page offered); «Recorda-la per a la propera»
//   sends `saveCard` with the order or the try on the bank's page.
//   With a card typed on this page (Redsys's frame, comandes ADR 0021, 23 Dec): the frame gives the card first, then as
//   with the card kept; one refused is typed again, in another form.
// A payment that fails leaves the order placed and awaiting its payment: every next attempt (another card, the wallet
// again, «Torna-ho a provar») pays that same order through `createOnlinePayment`, never a second one. While anything is
// on its way the store is busy (`setCheckoutBusy`), so the app never reloads into an update mid-payment.
import type {
  Stripe,
  StripeElements,
  StripeExpressCheckoutElement,
  StripeExpressCheckoutElementClickEvent,
  StripeExpressCheckoutElementConfirmEvent,
  StripePaymentElement,
} from '@stripe/stripe-js';
import { untrack } from 'svelte';
import type { PublicEvent, SentHandoverPayment } from '../../../../packages/comandes/index.ts';
import { haptic } from '../haptics.ts';
import { bankReturnUrl, browserInfo, payWay, type BankNext, type KeptNext } from '../logic/bank-pay.ts';
import { typesCards, type TypedNext } from '../logic/card-frame.ts';
import { afterConfirm, cardNeedsFix, confirmOutcome, returnUrl, type ConfirmResultLike, type PayFailure, type PayPhase, type StripeState } from '../logic/checkout.ts';
import { WALLET_KINDS, WALLETS_UNKNOWN, availabilityFrom, availabilityFromReady, offeredMethods, type WalletAvailability, type WalletKind } from '../logic/pay-method.ts';
import type { OrderRefusal } from '../logic/place.ts';
import type { OrderingStore, PlaceInput } from '../model.svelte.ts';
import type { OrderingHost } from '../screens/types.ts';
import { O } from '../strings.ts';
import { NUNITO_FILES } from './stripe-fonts.ts';
import { CARD_OPTIONS, elementsOptions, stripeAppearance, stripeFonts, walletAppearance, walletOptions, type StripePublic } from './stripe-options.ts';
import { stripeFor } from './stripe.ts';
import type { TypedCardForm } from './typed-card.svelte.ts';

/** How long the done face (✓ «Pagada») holds before the order's page (`pay-button`: 500 ms). */
export const DONE_HOLD_MS = 500;
/** A wallet's sheet waits for the order: a lost connection is retried this long, then the sheet fails. */
export const WALLET_RETRY_MS = 10_000;
/** A wallet's element that never reports counts as that wallet not working here after this long. */
export const WALLET_WAIT_MS = 5000;
/** The bank's page has this long to take this one's place; then the veil goes, so it's never a dead end. */
export const BANK_OPEN_MS = 15_000;

/**
 * Stripe's own teardown of an element, never throwing. Stripe.js also destroys an element by itself (one that can't
 * load: `loaderror`, a bad key or no network), and any later use of it, an unmount included, throws `IntegrationError:
 * This Element has already been destroyed`, which would stop Svelte's update half done.
 */
function takeDown(run: () => void): void {
  try {
    run();
  } catch {
    // Already gone: nothing left to take down.
  }
}

export interface WalletLine {
  readonly name: string;
  readonly amount: number;
}

export interface PayFlowOptions {
  readonly store: OrderingStore;
  readonly host: OrderingHost;
  /** The Cistella: what to place now (null: not yet: a place to type). An order awaiting payment: null (nothing to place). */
  readonly place: (() => PlaceInput | null) | null;
  /** What's paid now, in cents: the cart's total, or what the order owes. */
  readonly amount: () => number;
  /** The wallet sheet's lines (they must sum to the amount; empty: the total alone). */
  readonly walletLines: () => readonly WalletLine[];
  /** Where it starts: idle (the Cistella) or the order to pay (`unpaid`). */
  readonly initial: PayPhase;
  /** Paid (or placed, at handover), after the done face: the order's page. */
  readonly onDone: (orderId: string, paid: boolean) => void;
  /** comandes refused the order (the Cistella shows it). */
  readonly onRefused: (refusal: OrderRefusal) => void;
  /** The address Stripe comes back to after a payment that leaves the page: the order's own page. */
  readonly pageHref: () => string;
  /** Goes to the bank's page in this tab (`location.assign`; a test's fake). */
  readonly leave?: (url: string) => void;
}

/** On the way to the bank's page: what the veil says, and the order to wake up with after the browser's Back. */
export interface Leaving {
  /** Redsys's page on Bizum («Obrint Bizum…», the phone), else the bank's («Obrint la pàgina del banc…», the lock). */
  readonly bizum: boolean;
  readonly orderId: string;
  readonly amountCents: number;
}

/** The box the card is typed in, as paying with it needs it (pay/typed-card.svelte.ts). */
export type CardTyper = Pick<TypedCardForm, 'typed' | 'renew' | 'fail'>;

type Obtained =
  | { readonly ok: true; readonly orderId: string; readonly clientSecret: string | null; readonly amountCents: number }
  | { readonly ok: false };

export class PayFlow {
  phase = $state.raw<PayPhase>({ kind: 'idle' });
  stripeState = $state<StripeState>('off');
  /** Which wallets work here, as each one's element reported (logic/pay-method.ts). */
  wallets = $state.raw<WalletAvailability>(WALLETS_UNKNOWN);
  online = $state(true);
  /** Bumped at each refusal or failed payment: the button shakes, the thud, the error buzz (`refused-tap`). */
  refusals = $state(0);
  /**
   * Bumped when the card form needs the player (4 Dec, the user: "when i click paga, if there's a mistake it should
   * scroll to the wrong inputs (for example wrong card)"): its details incomplete or wrong, or the card refused. The
   * card form scrolls itself into view and takes the focus (`card-fix`).
   */
  cardAttention = $state(0);
  /** What's under way (`working`, `done`) is about an order placed before this tap, not one being placed. */
  onPlaced = $state(false);
  /** On the way to the bank's page (the veil over everything), until the page goes or the browser's Back brings it back. */
  leaving = $state.raw<Leaving | null>(null);

  private readonly options: PayFlowOptions;
  private stripe: Stripe | null = null;
  private keyLoaded: string | null = null;
  private walletGroups: Record<WalletKind, StripeElements | null> = { applePay: null, googlePay: null };
  private cardGroup: StripeElements | null = null;
  private walletElements: Record<WalletKind, StripeExpressCheckoutElement | null> = { applePay: null, googlePay: null };
  private cardElement: StripePaymentElement | null = null;
  private walletTimers: Record<WalletKind, ReturnType<typeof setTimeout> | null> = { applePay: null, googlePay: null };
  private doneTimer: ReturnType<typeof setTimeout> | null = null;
  private bankTimer: ReturnType<typeof setTimeout> | null = null;
  private amountShown = 0;
  private disposed = false;

  constructor(options: PayFlowOptions) {
    this.options = options;
    this.phase = options.initial;
  }

  /** Follow the connection; returns the stop (the component's cleanup). */
  start(): () => void {
    this.online = navigator.onLine;
    const on = (): void => {
      this.online = true;
    };
    const off = (): void => {
      this.online = false;
    };
    // Back from the bank's page, restored from the back/forward cache: the page is as it was left, the veil up.
    const shown = (event: PageTransitionEvent): void => {
      if (event.persisted) this.wake();
    };
    // The bank opened over this page (an installed app's own browser) and closed, with no `pageshow`.
    const visible = (): void => {
      if (document.visibilityState === 'visible') this.wake();
    };
    addEventListener('online', on);
    addEventListener('offline', off);
    addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', visible);
    return () => {
      removeEventListener('online', on);
      removeEventListener('offline', off);
      removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', visible);
      this.dispose();
    };
  }

  /** Load Stripe.js for the event's key and make the Elements groups (again after a failure: «Torna-ho a provar»). */
  async load(event: PublicEvent | null): Promise<void> {
    const pub = event?.stripe;
    if (pub === undefined) {
      // Made again when Stripe is the way once more (a manager switching, the bank's fall back).
      this.keyLoaded = null;
      this.stripeState = 'off';
      return;
    }
    if (this.keyLoaded === pub.publishableKey && this.stripeState !== 'failed') return;
    this.keyLoaded = pub.publishableKey;
    this.stripeState = 'loading';
    const stripe = await stripeFor(pub.publishableKey);
    // Gone, or the payments switched to the bank meanwhile.
    if (this.disposed || this.keyLoaded !== pub.publishableKey) return;
    if (stripe === null) {
      // No wallet can answer without Stripe.js: the list shows «Targeta» alone, and the button «Torna-ho a provar».
      this.wallets = { applePay: 'no', googlePay: 'no' };
      this.stripeState = 'failed';
      return;
    }
    this.stripe = stripe;
    this.makeGroups(stripe, pub, event?.seller?.name ?? null);
    this.stripeState = 'ready';
  }

  private makeGroups(stripe: Stripe, pub: StripePublic, businessName: string | null): void {
    this.destroyElements();
    const root = getComputedStyle(document.documentElement);
    const token = (name: string): string => root.getPropertyValue(name);
    const reduced = this.options.host.reducedMotion;
    const fonts = stripeFonts(NUNITO_FILES, location.href);
    this.amountShown = Math.max(1, this.amountNow());
    this.wallets = WALLETS_UNKNOWN;
    for (const kind of WALLET_KINDS) {
      const group = stripe.elements(elementsOptions(this.amountShown, pub, walletAppearance(token), []));
      const wallet = group.create('expressCheckout', walletOptions(kind, businessName));
      // Stripe says it with `availablepaymentmethodschange` ("also fires on initial render", and on every change); `ready`
      // carries `availablePaymentMethods` too, and answers only if that hasn't come first.
      wallet.on('availablepaymentmethodschange', (event) => {
        this.walletAnswered(kind, availabilityFrom(kind, event.paymentMethods) === 'yes');
      });
      wallet.on('ready', (event) => {
        if (this.wallets[kind] !== 'unknown') return;
        this.walletAnswered(kind, availabilityFromReady(kind, event.availablePaymentMethods) === 'yes');
      });
      wallet.on('loaderror', () => {
        this.walletAnswered(kind, false);
      });
      wallet.on('click', (event) => {
        this.walletClick(event);
      });
      wallet.on('confirm', (event) => void this.walletConfirm(group, event));
      this.walletGroups[kind] = group;
      this.walletElements[kind] = wallet;
    }
    this.cardGroup = stripe.elements(elementsOptions(this.amountShown, pub, stripeAppearance(token, reduced), fonts));
    const card = this.cardGroup.create('payment', CARD_OPTIONS);
    card.on('loaderror', () => {
      this.stripeState = 'failed';
    });
    this.cardElement = card;
  }

  /**
   * A wallet's element said whether its wallet works here, or the wait ran out (it counts as not working; a later
   * answer, after a remount, can still change it).
   */
  private walletAnswered(kind: WalletKind, works: boolean): void {
    this.clearWalletTimer(kind);
    const availability = works ? 'yes' : 'no';
    if (this.wallets[kind] !== availability) this.wallets = { ...this.wallets, [kind]: availability };
  }

  /** What's paid now: the placed order's balance, else the caller's amount. */
  private amountNow(): number {
    return this.phase.kind === 'unpaid' ? this.phase.amountCents : this.options.amount();
  }

  /** Keep the elements' amount the one shown (§ 7.1: the wallet's sheet shows the page's total). */
  syncAmount(): void {
    const amount = this.amountNow();
    if (amount <= 0 || amount === this.amountShown || this.phase.kind === 'working') return;
    this.amountShown = amount;
    for (const kind of WALLET_KINDS) void this.walletGroups[kind]?.update({ amount });
    void this.cardGroup?.update({ amount });
  }

  /**
   * `{@attach}` for each wallet's slot (PayArea keeps both mounted, one over the other, and shows the picked one): its
   * Express Checkout Element mounts there once Stripe is ready, and says whether its wallet works here. The teardown
   * unmounts it only while it's still this flow's (when the component goes, the flow's own cleanup, `start`'s stop,
   * runs first and destroys the elements), and never throws (takeDown): a throw there stopped Svelte's update half
   * done, and the Order page kept «Cancel·la la comanda» after its order expired.
   */
  readonly walletSlots: Readonly<Record<WalletKind, (node: HTMLElement) => (() => void) | undefined>> = {
    applePay: (node) => this.attachWallet('applePay', node),
    googlePay: (node) => this.attachWallet('googlePay', node),
  };

  private attachWallet(kind: WalletKind, node: HTMLElement): (() => void) | undefined {
    const element = this.stripeState === 'ready' ? this.walletElements[kind] : null;
    if (element === null) return undefined;
    element.mount(node);
    untrack(() => {
      if (this.wallets[kind] !== 'unknown') return;
      this.clearWalletTimer(kind);
      this.walletTimers[kind] = setTimeout(() => {
        if (this.wallets[kind] === 'unknown') this.walletAnswered(kind, false);
      }, WALLET_WAIT_MS);
    });
    return () => {
      if (this.walletElements[kind] === element) takeDown(() => { element.unmount(); });
    };
  }

  /** The card form takes the focus (its first field, or the one Stripe says is wrong): after `cardAttention`. */
  focusCard(): void {
    takeDown(() => {
      this.cardElement?.focus();
    });
  }

  /** `{@attach}` for the card form's slot (its teardown as the wallet's). */
  readonly attachCard = (node: HTMLElement): (() => void) | undefined => {
    const element = this.stripeState === 'ready' ? this.cardElement : null;
    if (element === null) return undefined;
    element.mount(node);
    return () => {
      if (this.cardElement === element) takeDown(() => { element.unmount(); });
    };
  };

  // ---- paying ----------------------------------------------------------------------------------------------------
  /** The order button paying now: the card form's details, then the same steps as a wallet's. */
  payWithCard(): Promise<void> {
    return this.pay('card', this.cardGroup, null);
  }

  /** «Demanar i pagar» · «2,50 € després»: placed to pay at handover. */
  async placeLater(input: PlaceInput): Promise<void> {
    if (!this.idle()) return;
    this.begin({ kind: 'working', via: 'later', step: 'sending' });
    const placed = await this.options.store.placeOrder(input);
    if (placed.ok) {
      this.finish({ kind: 'done', orderId: placed.order.id, paid: false });
      return;
    }
    this.refused(placed.refusal);
  }

  /** Another card picked in «Com pagues?» for an order left unpaid: the last failure was the other way's. */
  pickedAnother(): void {
    if (this.phase.kind === 'unpaid' && this.phase.failure !== null) this.phase = { ...this.phase, failure: null };
  }

  /**
   * «Pagar quan me la portin»: the order left unpaid goes to the bar now, to pay when it's handed over (the store's
   * `payAtHandover`). Placed: «Enviada ✓», then its page's arrival, as any order to pay at the handover. Paid meanwhile:
   * «Pagada» and the paid moment. Expired or cancelled meanwhile: its page says it.
   */
  async sendToBar(handoverPayment: SentHandoverPayment): Promise<void> {
    const before = this.phase;
    if (before.kind !== 'unpaid') return;
    this.begin({ kind: 'working', via: 'later', step: 'sending' });
    const next = await this.options.store.payAtHandover(before.orderId, handoverPayment);
    switch (next.kind) {
      case 'placed':
      case 'paid':
        this.finish({ kind: 'done', orderId: before.orderId, paid: next.kind === 'paid' });
        return;
      case 'changed':
        this.settle({ ...before, failure: null });
        return;
      case 'refused':
        // Too many unpaid already: this one has to be paid now.
        if (next.failure.kind === 'unpaidLimit') {
          const { store } = this.options;
          store.setPayPick(offeredMethods(payWay(store.event, store.bankFallback), this.wallets)[0] ?? null);
        }
        this.failed({ ...before, failure: next.failure });
        return;
      default:
        next satisfies never;
    }
  }

  /** The wallet button's tap: the sheet opens at once (§ 7.1: within a second, no network). */
  private walletClick(event: StripeExpressCheckoutElementClickEvent): void {
    if (!this.idle() || !this.online) {
      event.reject();
      return;
    }
    const lines = this.options.walletLines();
    const sum = lines.reduce((total, line) => total + line.amount, 0);
    event.resolve(lines.length > 0 && sum === this.amountShown ? { lineItems: [...lines] } : {});
  }

  private walletConfirm(group: StripeElements, event: StripeExpressCheckoutElementConfirmEvent): Promise<void> {
    if (!this.idle()) {
      event.paymentFailed({ reason: 'fail' });
      return Promise.resolve();
    }
    return this.pay('wallet', group, () => {
      event.paymentFailed({ reason: 'fail' });
    });
  }

  /** Submit the element's details, get the client secret, confirm; `fail` closes a wallet's sheet first. */
  private async pay(via: 'wallet' | 'card', group: StripeElements | null, fail: (() => void) | null): Promise<void> {
    const stripe = this.stripe;
    if (stripe === null || group === null || !this.idle()) {
      fail?.();
      return;
    }
    const before = this.phase;
    this.begin({ kind: 'working', via, step: 'sending' });
    const submitted = await group.submit().catch(() => ({ error: { type: 'validation_error' } }));
    if (submitted.error !== undefined) {
      fail?.();
      this.settle(before);
      if (via === 'card' && cardNeedsFix({ kind: 'validation' })) this.cardAttention += 1;
      return;
    }
    const got = await this.obtain(before, via);
    if (!got.ok) {
      fail?.();
      return;
    }
    if (got.clientSecret === null) {
      this.finish({ kind: 'done', orderId: got.orderId, paid: false });
      return;
    }
    // Closed meanwhile (✕ doesn't cancel the order): it waits to be paid from its own page.
    if (this.disposed) {
      fail?.();
      return;
    }
    this.phase = { kind: 'working', via, step: 'paying' };
    const result: ConfirmResultLike = await stripe
      .confirmPayment({
        elements: group,
        clientSecret: got.clientSecret,
        confirmParams: { return_url: returnUrl(this.options.pageHref(), got.orderId) },
        redirect: 'if_required',
      })
      .catch(() => ({}));
    const next = afterConfirm(confirmOutcome(result), got.orderId, got.amountCents);
    switch (next.kind) {
      case 'unpaid':
        this.failed(next);
        if (via === 'card' && next.failure !== null && cardNeedsFix(next.failure)) this.cardAttention += 1;
        return;
      case 'done':
        this.finish(next);
        return;
      case 'idle':
      case 'working':
        this.settle(next);
        return;
      default:
        next satisfies never;
    }
  }

  /** The client secret: the order placed now, or (an order already placed and unpaid) its payment asked again. */
  private async obtain(before: PayPhase, via: 'wallet' | 'card'): Promise<Obtained> {
    const { store } = this.options;
    if (before.kind === 'unpaid') {
      const paid = await store.payOrder(before.orderId);
      if (paid.ok) return { ok: true, orderId: before.orderId, clientSecret: paid.payment.clientSecret, amountCents: paid.payment.amountCents };
      // A card is being charged for it already: the order's page waits for that one.
      if (paid.refusal === 'charging') this.finish({ kind: 'done', orderId: before.orderId, paid: false });
      else this.failed({ ...before, failure: { kind: paid.refusal } });
      return { ok: false };
    }
    const input = this.options.place?.() ?? null;
    if (input === null) {
      this.settle(before);
      return { ok: false };
    }
    const placed = await store.placeOrder({ ...input, paymentChoice: 'payNow' }, via === 'wallet' ? { retryWindowMs: WALLET_RETRY_MS } : {});
    if (!placed.ok) {
      this.refused(placed.refusal);
      return { ok: false };
    }
    const { order, payment } = placed;
    return { ok: true, orderId: order.id, clientSecret: payment?.clientSecret ?? null, amountCents: payment?.amountCents ?? order.money.balanceCents };
  }

  // ---- paying on Redsys (P6) --------------------------------------------------------------------------------------
  /**
   * «Targeta» on the bank's page («Demanar i pagar» · «12,50 € amb targeta», or «Pagar 12,50 €» for an order left unpaid): the
   * order placed for Redsys (or, placed already, another try on it), then the bank's page in this tab. Returns what
   * happened when the page stays (Stripe instead, the order changed, no answer), else null.
   */
  async payOnBank(saveCard = false): Promise<BankNext | null> {
    if (!this.idle()) return null;
    const before = this.phase;
    this.begin({ kind: 'working', via: 'bank', step: 'sending' });
    const order = await this.bankOrder(before, saveCard);
    if (order === null) return null;
    // A retry after a lost order response must keep the same body and idempotency key.
    this.options.store.setSaveCard(false);
    if (order.redirect !== null) {
      this.leave(order.redirect, false, order);
      return null;
    }
    const tried = await this.options.store.bankRedirect(order.orderId, this.returnUrl(), saveCard);
    if (tried.ok) {
      this.leave(tried.url, false, order);
      return null;
    }
    this.bankStayed(tried.next, order);
    return tried.next;
  }

  /**
   * «Bizum» («Demanar i pagar» · «12,50 € amb Bizum»; `phone` in E.164, checked by the panel): the order placed for Redsys (or the one placed
   * already), then Bizum's request to that number. `wait`: the order's page takes over (✓ «Enviada» first, as any order
   * placed); `leave`: Redsys's page on Bizum; anything else is said where it was asked (the panel, or the page), and the
   * order, placed now, waits to be paid. Returns the answer, or null when nothing was sent (a refusal the Cistella shows).
   */
  async payWithBizum(phone: string): Promise<BankNext | null> {
    if (!this.idle()) return null;
    const before = this.phase;
    this.begin({ kind: 'working', via: 'bizum', step: 'sending' });
    const order = await this.bankOrder(before);
    if (order === null) return null;
    const next = await this.options.store.requestBizum(order.orderId, phone, this.returnUrl());
    if (next.kind === 'wait') this.finish({ kind: 'done', orderId: order.orderId, paid: false });
    else if (next.kind === 'leave') this.leave(next.url, true, order);
    else this.bankStayed(next, order);
    return next;
  }

  /**
   * «Pagar 12,50 €» · «amb ···1234» (or «Demanar i pagar» · «12,50 € amb ···1234»): the order placed for Redsys (its
   * redirect not followed) or the one placed already, then paid with the card kept, from this browser. Paid: «Pagada ✓»;
   * the bank's 3-D Secure: its page behind the veil; pending: ✓ «Enviada», then the order's page waits for the bank;
   * refused: the order waits with why, and «Targeta» is the bank's page now. Returns the answer, or null when nothing
   * was sent (a refusal the Cistella shows).
   */
  async payWithKeptCard(): Promise<KeptNext | null> {
    if (!this.idle()) return null;
    const before = this.phase;
    this.begin({ kind: 'working', via: 'kept', step: 'sending' });
    const order = await this.bankOrder(before);
    if (order === null) return null;
    this.phase = { kind: 'working', via: 'kept', step: 'paying' };
    const next = await this.options.store.payKeptCard(order.orderId, browserInfo(navigator, screen), this.returnUrl());
    const unpaid = { kind: 'unpaid', orderId: order.orderId, amountCents: order.amountCents } as const;
    switch (next.kind) {
      case 'paid':
      case 'pending':
        this.finish({ kind: 'done', orderId: order.orderId, paid: next.kind === 'paid' });
        break;
      case 'leave':
        this.leave(next.url, false, order);
        break;
      case 'refused':
        this.failed({ ...unpaid, failure: { kind: this.typesHere() ? 'keptRefusedHere' : 'keptRefused' } });
        break;
      case 'notSent':
      case 'failed':
        this.failed({ ...unpaid, failure: { kind: next.kind } });
        break;
      case 'noCard':
      case 'providerChanged':
      case 'changed':
        // The card gone (the button is the bank's page now), Stripe instead, or the order read again: nothing failed.
        this.settle({ ...unpaid, failure: null });
        break;
      default:
        next satisfies never;
    }
    return next;
  }

  /**
   * «Demanar i pagar» · «12,50 € amb targeta» with the card typed on this page (comandes ADR 0021; pay/typed-card.svelte.ts):
   * the frame gives the card first, so one with something wrong places nothing (the box says what); then the order placed
   * for Redsys (its redirect not followed) or the one placed already, and the card charged. Paid, the bank's check and
   * pending: as with the card kept. Refused: the order waits with why, for another card. A frame that can't give it, or
   * cards no longer typed here: the bank's page. Returns the answer, or null when nothing was paid here.
   */
  async payWithTypedCard(form: CardTyper, saveCard = false): Promise<TypedNext | BankNext | null> {
    if (!this.idle()) return null;
    const before = this.phase;
    this.begin({ kind: 'working', via: 'typed', step: 'sending' });
    const card = await form.typed();
    if (this.disposed) return null;
    if (card === null) {
      this.settle(before);
      this.refusals += 1;
      return null;
    }
    if (card === 'bank') {
      this.settle(before);
      return this.payOnBank(saveCard);
    }
    const order = await this.bankOrder(before, saveCard);
    if (order === null) return null;
    this.phase = { kind: 'working', via: 'typed', step: 'paying' };
    const next = await this.options.store.payTypedCard(order.orderId, card, saveCard, browserInfo(navigator, screen), this.returnUrl());
    const unpaid = { kind: 'unpaid', orderId: order.orderId, amountCents: order.amountCents } as const;
    switch (next.kind) {
      case 'paid':
      case 'pending':
        this.options.store.setSaveCard(false);
        this.finish({ kind: 'done', orderId: order.orderId, paid: next.kind === 'paid' });
        break;
      case 'leave':
        this.options.store.setSaveCard(false);
        this.leave(next.url, false, order);
        break;
      case 'refused':
        form.renew();
        this.failed({ ...unpaid, failure: { kind: 'declined' } });
        break;
      case 'again':
        form.renew(O.typedAgain);
        this.failed({ ...unpaid, failure: null });
        break;
      case 'off':
        form.fail();
        this.settle({ ...unpaid, failure: null });
        return this.payOnBank(saveCard);
      case 'notSent':
      case 'failed':
        this.failed({ ...unpaid, failure: { kind: next.kind } });
        break;
      case 'providerChanged':
      case 'changed':
        // Stripe instead, or the order read again: nothing failed. The form was used up, though nothing was charged.
        form.renew();
        this.settle({ ...unpaid, failure: null });
        break;
      default:
        next satisfies never;
    }
    return next;
  }

  /** The order to pay on Redsys: the one placed and unpaid, or placed now (its redirect with it); null when refused. */
  private async bankOrder(before: PayPhase, saveCard = false): Promise<{ readonly orderId: string; readonly amountCents: number; readonly redirect: string | null } | null> {
    if (before.kind === 'unpaid') return { orderId: before.orderId, amountCents: before.amountCents, redirect: null };
    const input = this.options.place?.() ?? null;
    if (input === null) {
      this.settle(before);
      return null;
    }
    const placed = await this.options.store.placeOrder({ ...input, paymentChoice: 'payNow' }, { bank: { returnUrl: this.returnUrl(), ...(saveCard ? { saveCard: true } : {}) } });
    if (!placed.ok) {
      this.refused(placed.refusal);
      return null;
    }
    return { orderId: placed.order.id, amountCents: placed.redirect?.amountCents ?? placed.order.money.balanceCents, redirect: placed.redirect?.url ?? null };
  }

  /** Another card is typed on this page now, not on the bank's. */
  private typesHere(): boolean {
    const { store } = this.options;
    return typesCards(store.event, store.bankFallback) && !store.cardFrameRefused;
  }

  /** The bank's page or Bizum didn't take it from here: the order (placed now) waits to be paid, and what to say. */
  private bankStayed(next: BankNext, order: { readonly orderId: string; readonly amountCents: number }): void {
    const unpaid = { kind: 'unpaid', orderId: order.orderId, amountCents: order.amountCents } as const;
    if (next.kind === 'notSent' || next.kind === 'failed') {
      this.failed({ ...unpaid, failure: { kind: next.kind } });
      return;
    }
    // A card is being charged for it already: ✓ «Enviada», then the order's page waits for that one.
    if (next.kind === 'charging') {
      this.finish({ kind: 'done', orderId: order.orderId, paid: false });
      return;
    }
    // Said in the Bizum panel (no Bizum on that number, too many tries, a bad number), Stripe instead (the store's fall
    // back: the page swaps to Stripe's ways), or the order read again (paid at the bar, expired).
    this.settle({ ...unpaid, failure: null });
  }

  /** To the bank's page in this tab: the veil over everything first, then the address (never a frame). */
  private leave(url: string, bizum: boolean, order: { readonly orderId: string; readonly amountCents: number }): void {
    this.phase = { kind: 'working', via: bizum ? 'bizum' : 'bank', step: 'leaving' };
    this.leaving = { bizum, orderId: order.orderId, amountCents: order.amountCents };
    this.clearBankTimer();
    this.bankTimer = setTimeout(() => {
      if (this.leaving !== null) this.wake({ kind: 'bankNotOpened' });
    }, BANK_OPEN_MS);
    const go = this.options.leave ?? ((to: string) => {
      location.assign(to);
    });
    // A frame for the veil and the button's words to show, then the bank's page loads behind them.
    requestAnimationFrame(() => {
      go(url);
    });
  }

  /**
   * Back from the bank's page by the browser's Back, or it never opened (`failure`): the veil goes, and the order waits
   * to be paid (read again).
   */
  wake(failure: PayFailure | null = null): void {
    const leaving = this.leaving;
    if (leaving === null) return;
    this.clearBankTimer();
    this.leaving = null;
    const unpaid = { kind: 'unpaid', orderId: leaving.orderId, amountCents: leaving.amountCents, failure } as const;
    if (failure === null) this.settle(unpaid);
    else this.failed(unpaid);
    void this.options.store.refreshOrder(leaving.orderId);
  }

  private clearBankTimer(): void {
    if (this.bankTimer !== null) clearTimeout(this.bankTimer);
    this.bankTimer = null;
  }

  /** Where the bank's page sends the player back: this page, without its hash or an earlier return's parameters. */
  private returnUrl(): string {
    return bankReturnUrl(this.options.pageHref());
  }

  /** «Deixa-ho estar»: the unpaid order is cancelled (its stock goes back); the cart stays. */
  async letGo(): Promise<boolean> {
    const phase = this.phase;
    if (phase.kind !== 'unpaid') return false;
    this.begin({ kind: 'working', via: 'card', step: 'sending' });
    const cancelled = await this.options.store.cancelOrder(phase.orderId);
    if (cancelled.ok) {
      this.settle({ kind: 'idle' });
      return true;
    }
    this.failed({ ...phase, failure: { kind: cancelled.refusal === 'notSent' ? 'notSent' : 'failed' } });
    return false;
  }

  /** The Cistella found its cart's order still to pay (or it was paid, or went, elsewhere). */
  adopt(phase: PayPhase): void {
    if (this.phase.kind === 'working' || this.phase.kind === 'done') return;
    this.phase = phase;
    this.syncAmount();
  }

  // ---- the phases ------------------------------------------------------------------------------------------------
  private idle(): boolean {
    return this.phase.kind === 'idle' || this.phase.kind === 'unpaid';
  }

  private begin(phase: PayPhase): void {
    this.onPlaced = this.phase.kind === 'unpaid';
    this.phase = phase;
    this.options.store.setCheckoutBusy(true);
  }

  private settle(phase: PayPhase): void {
    this.phase = phase;
    this.options.store.setCheckoutBusy(false);
  }

  private refused(refusal: OrderRefusal): void {
    this.settle({ kind: 'idle' });
    // The bank can't take it (P6): not a failure, Stripe takes it on this page (the Cistella says so, with a warning).
    if (refusal.kind !== 'busy' && refusal.kind !== 'providerChanged') this.refuse();
    this.options.onRefused(refusal);
  }

  private failed(phase: PayPhase & { kind: 'unpaid' }): void {
    this.settle(phase);
    this.refuse();
  }

  /** The refused moment: the button's shake and ring (the component), the thud is the button's, and the error buzz. */
  private refuse(): void {
    this.refusals += 1;
    haptic('refused');
  }

  private finish(done: PayPhase & { kind: 'done' }): void {
    const { store, host } = this.options;
    this.phase = done;
    // Once: an order read paid meanwhile may have played it on its own page already.
    if (done.paid && !store.paidHere.has(done.orderId)) {
      store.paymentSucceeded(done.orderId);
      host.cue('paid');
      haptic('paid');
    }
    this.doneTimer = setTimeout(() => {
      this.doneTimer = null;
      store.setCheckoutBusy(false);
      if (this.disposed) return;
      this.options.onDone(done.orderId, done.paid);
      // On an order's own page, a payment Stripe is still finishing leaves it payable until comandes says otherwise.
      if (!done.paid && this.options.place === null) this.phase = { kind: 'unpaid', orderId: done.orderId, amountCents: this.options.amount(), failure: null };
    }, DONE_HOLD_MS);
  }

  /** The failure shown under the pay area, if any. */
  get failure(): PayFailure | null {
    return this.phase.kind === 'unpaid' ? this.phase.failure : null;
  }

  private clearWalletTimer(kind: WalletKind): void {
    const timer = this.walletTimers[kind];
    if (timer !== null) clearTimeout(timer);
    this.walletTimers[kind] = null;
  }

  /** Once per element: they're forgotten first, so a slot's teardown that comes after leaves them alone. */
  private destroyElements(): void {
    const elements = [...WALLET_KINDS.map((kind) => this.walletElements[kind]), this.cardElement];
    this.walletElements = { applePay: null, googlePay: null };
    this.walletGroups = { applePay: null, googlePay: null };
    this.cardElement = null;
    this.cardGroup = null;
    for (const element of elements) if (element !== null) takeDown(() => { element.destroy(); });
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const kind of WALLET_KINDS) this.clearWalletTimer(kind);
    if (this.doneTimer !== null) {
      clearTimeout(this.doneTimer);
      this.doneTimer = null;
      // Leaving during the done face: the order's page is still the place to go, and the store isn't busy any more.
      this.options.store.setCheckoutBusy(false);
    }
    this.clearBankTimer();
    if (this.phase.kind === 'working') this.options.store.setCheckoutBusy(false);
    this.destroyElements();
  }
}
