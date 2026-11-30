// Paying one order from the phone (UX.md § 3.1, § 3.5, § 3.9, § 7; comandes's api.md › Paying from the customer's
// phone): Stripe.js and its two elements, and the steps from a tap to «Pagada ✓». The Cistella and an order awaiting
// payment (agent H's Order page, through PayOrder.svelte) each make one.
// - **A wallet** (the Express Checkout Element): its `click` opens the sheet at once, with no network call; its
//   `confirm` submits the sheet, gets the client secret (the order placed now, or the placed order's payment asked
//   again), and confirms; a refusal closes the sheet with `paymentFailed`.
// - **The card form** (the Payment Element): the order button does the same steps.
// - **At handover:** the order is placed; nothing to pay now.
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
import type { PublicEvent } from '../../../../packages/comandes/index.ts';
import { haptic } from '../haptics.ts';
import { afterConfirm, confirmOutcome, returnUrl, walletOf, type ConfirmResultLike, type PayFailure, type PayPhase, type StripeState, type Wallet } from '../logic/checkout.ts';
import type { OrderRefusal } from '../logic/place.ts';
import type { OrderingStore, PlaceInput } from '../model.svelte.ts';
import type { OrderingHost } from '../screens/types.ts';
import { NUNITO_FILES } from './stripe-fonts.ts';
import { CARD_OPTIONS, elementsOptions, stripeAppearance, stripeFonts, walletOptions, type StripePublic } from './stripe-options.ts';
import { stripeFor } from './stripe.ts';

/** How long the done face (✓ «Pagada») holds before the order's page (`pay-button`: 500 ms). */
export const DONE_HOLD_MS = 500;
/** A wallet's sheet waits for the order: a lost connection is retried this long, then the sheet fails. */
export const WALLET_RETRY_MS = 10_000;
/** The wallet's buttons that never report themselves count as none after this long (the card form opens). */
export const WALLET_WAIT_MS = 5000;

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
}

type Obtained =
  | { readonly ok: true; readonly orderId: string; readonly clientSecret: string | null; readonly amountCents: number }
  | { readonly ok: false };

export class PayFlow {
  phase = $state.raw<PayPhase>({ kind: 'idle' });
  stripeState = $state<StripeState>('off');
  wallet = $state<Wallet>('unknown');
  /** «Paga amb targeta» opened the card form. */
  cardOpen = $state(false);
  online = $state(true);
  /** Bumped at each refusal or failed payment: the button shakes, the thud, the error buzz (`refused-tap`). */
  refusals = $state(0);

  private readonly options: PayFlowOptions;
  private stripe: Stripe | null = null;
  private keyLoaded: string | null = null;
  private walletGroup: StripeElements | null = null;
  private cardGroup: StripeElements | null = null;
  private walletElement: StripeExpressCheckoutElement | null = null;
  private cardElement: StripePaymentElement | null = null;
  private walletTimer: ReturnType<typeof setTimeout> | null = null;
  private doneTimer: ReturnType<typeof setTimeout> | null = null;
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
    addEventListener('online', on);
    addEventListener('offline', off);
    return () => {
      removeEventListener('online', on);
      removeEventListener('offline', off);
      this.dispose();
    };
  }

  /** Load Stripe.js for the event's key and make the two Elements groups (again after a failure: «Torna-ho a provar»). */
  async load(event: PublicEvent | null): Promise<void> {
    const pub = event?.stripe;
    if (pub === undefined) {
      this.stripeState = 'off';
      return;
    }
    if (this.keyLoaded === pub.publishableKey && this.stripeState !== 'failed') return;
    this.keyLoaded = pub.publishableKey;
    this.stripeState = 'loading';
    const stripe = await stripeFor(pub.publishableKey);
    if (this.disposed) return;
    if (stripe === null) {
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
    const reduced = this.options.host.reducedMotion;
    const appearance = stripeAppearance((name) => root.getPropertyValue(name), reduced);
    const fonts = stripeFonts(NUNITO_FILES, location.href);
    this.amountShown = Math.max(1, this.amountNow());
    this.walletGroup = stripe.elements(elementsOptions(this.amountShown, pub, appearance, fonts));
    this.cardGroup = stripe.elements(elementsOptions(this.amountShown, pub, appearance, fonts));
    const wallet = this.walletGroup.create('expressCheckout', walletOptions(businessName));
    wallet.on('ready', (event) => {
      this.clearWalletTimer();
      this.wallet = walletOf(event.availablePaymentMethods);
    });
    wallet.on('loaderror', () => {
      this.clearWalletTimer();
      this.wallet = 'none';
    });
    wallet.on('click', (event) => {
      this.walletClick(event);
    });
    wallet.on('confirm', (event) => void this.walletConfirm(event));
    this.walletElement = wallet;
    const card = this.cardGroup.create('payment', CARD_OPTIONS);
    card.on('loaderror', () => {
      this.stripeState = 'failed';
    });
    this.cardElement = card;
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
    void this.walletGroup?.update({ amount });
    void this.cardGroup?.update({ amount });
  }

  /**
   * `{@attach}` for the wallet's slot: the Express Checkout Element mounts there once Stripe is ready. Its teardown
   * unmounts it only while it's still this flow's (when the component goes, the flow's own cleanup, `start`'s stop,
   * runs first and destroys the elements), and never throws (takeDown): a throw there stopped Svelte's update half
   * done, and the Order page kept «Cancel·la la comanda» after its order expired.
   */
  readonly attachWallet = (node: HTMLElement): (() => void) | undefined => {
    const element = this.stripeState === 'ready' ? this.walletElement : null;
    if (element === null) return undefined;
    element.mount(node);
    untrack(() => {
      if (this.wallet !== 'unknown') return;
      this.clearWalletTimer();
      this.walletTimer = setTimeout(() => {
        if (this.wallet === 'unknown') this.wallet = 'none';
      }, WALLET_WAIT_MS);
    });
    return () => {
      if (this.walletElement === element) takeDown(() => { element.unmount(); });
    };
  };

  /** `{@attach}` for the card form's slot (its teardown as the wallet's). */
  readonly attachCard = (node: HTMLElement): (() => void) | undefined => {
    const element = this.stripeState === 'ready' ? this.cardElement : null;
    if (element === null) return undefined;
    element.mount(node);
    return () => {
      if (this.cardElement === element) takeDown(() => { element.unmount(); });
    };
  };

  /** «Paga amb targeta»: the card form opens (and the wallet's button gives way to «Demana i paga»). */
  openCard(): void {
    this.cardOpen = true;
  }

  // ---- paying ----------------------------------------------------------------------------------------------------
  /** The order button paying now: the card form's details, then the same steps as a wallet's. */
  payWithCard(): Promise<void> {
    return this.pay('card', null);
  }

  /** «Demana · 2,50 €»: placed to pay at handover. */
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

  private walletConfirm(event: StripeExpressCheckoutElementConfirmEvent): Promise<void> {
    if (!this.idle()) {
      event.paymentFailed({ reason: 'fail' });
      return Promise.resolve();
    }
    return this.pay('wallet', () => {
      event.paymentFailed({ reason: 'fail' });
    });
  }

  /** Submit the element's details, get the client secret, confirm; `fail` closes a wallet's sheet first. */
  private async pay(via: 'wallet' | 'card', fail: (() => void) | null): Promise<void> {
    const stripe = this.stripe;
    const group = via === 'wallet' ? this.walletGroup : this.cardGroup;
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
      this.failed({ ...before, failure: { kind: paid.refusal } });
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
    this.phase = phase;
    this.options.store.setCheckoutBusy(true);
  }

  private settle(phase: PayPhase): void {
    this.phase = phase;
    this.options.store.setCheckoutBusy(false);
  }

  private refused(refusal: OrderRefusal): void {
    this.settle({ kind: 'idle' });
    if (refusal.kind !== 'busy') this.refuse();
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
    if (done.paid) {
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

  private clearWalletTimer(): void {
    if (this.walletTimer !== null) clearTimeout(this.walletTimer);
    this.walletTimer = null;
  }

  /** Once per element: they're forgotten first, so a slot's teardown that comes after leaves them alone. */
  private destroyElements(): void {
    const { walletElement, cardElement } = this;
    this.walletElement = null;
    this.cardElement = null;
    this.walletGroup = null;
    this.cardGroup = null;
    if (walletElement !== null) takeDown(() => { walletElement.destroy(); });
    if (cardElement !== null) takeDown(() => { cardElement.destroy(); });
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearWalletTimer();
    if (this.doneTimer !== null) {
      clearTimeout(this.doneTimer);
      this.doneTimer = null;
      // Leaving during the done face: the order's page is still the place to go, and the store isn't busy any more.
      this.options.store.setCheckoutBusy(false);
    }
    if (this.phase.kind === 'working') this.options.store.setCheckoutBusy(false);
    this.destroyElements();
  }
}
