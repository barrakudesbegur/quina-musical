// The Cistella's choices and its pay area (UX.md § 3.4–§ 3.6, § 3.9, § 4.5, § 7, § 8), pure: which handover and which
// way to pay show chosen, what `POST /orders` sends for them, what the order button says (or why it can't be tapped),
// what a refusal from comandes shows, what Stripe's answer means, a cart line's problem and its one-tap fix, and the
// order this cart already placed and still has to pay (paying it again, never placing a second one).
import {
  LIMITS,
  canPayAtHandover,
  openUnpaidBalances,
  showsVariants,
  type HandoverInput,
  type MenuEntry,
  type Order,
  type OrderingBlock,
  type PaymentChoice,
  type PublicEvent,
} from '../../../../packages/comandes/index.ts';
import { O } from '../strings.ts';
import { sameLine, type CartLine, type CartLineView } from './cart.ts';
import { euro } from './money.ts';
import type { CheckoutChoices } from './persist.ts';
import type { OrderRefusal } from './place.ts';

export type HandoverChoice = CheckoutChoices['handover'];

/** A text field's value as sent: spaces collapsed, trimmed, at most `max` characters. */
export function cleanText(text: string, max: number): string {
  return text.replace(/\s+/gu, ' ').trim().slice(0, max);
}

/** The handover shown chosen: «A la taula» needs a saved table; without one «A la barra» is chosen (§ 3.2). */
export function shownHandover(choice: HandoverChoice, tableId: string | null): HandoverChoice {
  return choice === 'table' && tableId === null ? 'pickup' : choice;
}

/** What `POST /orders` sends for the handover; null while «En un altre lloc» has no place typed. */
export function handoverInput(choice: HandoverChoice, tableId: string | null, place: string): HandoverInput | null {
  const shown = shownHandover(choice, tableId);
  switch (shown) {
    case 'pickup':
      return { kind: 'pickup' };
    case 'table':
      return tableId === null ? null : { kind: 'delivery', destination: { kind: 'table', tableId } };
    case 'place': {
      const where = cleanText(place, LIMITS.place);
      return where === '' ? null : { kind: 'delivery', destination: { kind: 'place', place: where } };
    }
    default:
      return shown satisfies never;
  }
}

/** Why «En rebre-ho» can't be picked now: an unpaid order is already open, or the total is over the limit. */
export type LaterBlock = { readonly kind: 'openUnpaid' } | { readonly kind: 'over'; readonly maxCents: number };

/** Stripe's smallest card payment in EUR, as comandes refuses below it (`amountTooLow`, comandes 1c59a49). */
export const CARD_MINIMUM_CENTS = 50;

/** «Com pagues?»: the options shown, and why one can't be picked now. */
export interface PayOptions {
  /** «Ara»: card payments are on (`PublicEvent.stripe`). */
  readonly now: boolean;
  /** «Ara» is disabled: the total is under the card minimum («Amb targeta, mínim 0,50 €»). */
  readonly nowMinimumCents: number | null;
  /** «En rebre-ho»: the event allows unpaid orders. */
  readonly later: boolean;
  readonly laterBlock: LaterBlock | null;
}

/** What comandes said that this phone's own lists may not know yet. */
export interface PayRefusals {
  /** `unpaidLimitReached`. */
  readonly laterRefused: boolean;
  /** `amountTooLow`'s minimum. */
  readonly minimumCents: number | null;
}

export const NO_REFUSALS: PayRefusals = Object.freeze({ laterRefused: false, minimumCents: null });

/** The payment options for an order of `totalCents`. */
export function payOptions(event: PublicEvent | null, orders: readonly Order[], totalCents: number, refusals: PayRefusals = NO_REFUSALS): PayOptions {
  const now = event?.stripe !== undefined;
  const minimum = Math.max(CARD_MINIMUM_CENTS, refusals.minimumCents ?? 0);
  const nowMinimumCents = now && totalCents > 0 && totalCents < minimum ? minimum : null;
  const limits = event?.unpaidOrderLimits;
  if (limits === undefined || limits.maxOpenOrders === 0) return { now, nowMinimumCents, later: false, laterBlock: null };
  const balances = openUnpaidBalances(orders);
  if (refusals.laterRefused || balances.length >= limits.maxOpenOrders) return { now, nowMinimumCents, later: true, laterBlock: { kind: 'openUnpaid' } };
  if (!canPayAtHandover(limits, balances, totalCents)) return { now, nowMinimumCents, later: true, laterBlock: { kind: 'over', maxCents: limits.maxTotalCents } };
  return { now, nowMinimumCents, later: true, laterBlock: null };
}

/** The reason under a disabled «En rebre-ho». */
export function laterBlockText(block: LaterBlock): string {
  switch (block.kind) {
    case 'openUnpaid':
      return O.payLaterBusy;
    case 'over':
      return O.payLaterOver(euro(block.maxCents));
    default:
      return block satisfies never;
  }
}

/** The way to pay shown chosen: the player's last choice while it's allowed, else the other; null: neither is. */
export function shownPayment(choice: PaymentChoice, options: PayOptions): PaymentChoice | null {
  const laterOk = options.later && options.laterBlock === null;
  const nowOk = options.now && options.nowMinimumCents === null;
  if (choice === 'atHandover' && laterOk) return 'atHandover';
  if (nowOk) return 'payNow';
  return laterOk ? 'atHandover' : null;
}

/** The wallet the Express Checkout Element offers here: not reported yet, none, or the phone's own. */
export type Wallet = 'unknown' | 'none' | 'applePay' | 'googlePay';

/** From the element's `ready` (or `availablepaymentmethodschange`): Apple Pay first, as Stripe draws it. */
export function walletOf(methods: { readonly applePay: boolean; readonly googlePay: boolean } | null | undefined): Wallet {
  if (methods === null || methods === undefined) return 'none';
  if (methods.applePay) return 'applePay';
  return methods.googlePay ? 'googlePay' : 'none';
}

/** «Ara»'s sub: «Apple Pay o targeta», «Google Pay o targeta», or «Amb targeta». */
export function payNowSub(wallet: Wallet): string {
  switch (wallet) {
    case 'applePay':
      return O.payNowSub('Apple Pay');
    case 'googlePay':
      return O.payNowSub('Google Pay');
    case 'unknown':
    case 'none':
      return O.payNowCardOnly;
    default:
      return wallet satisfies never;
  }
}

// ---- paying ------------------------------------------------------------------------------------------------------

/** Why a payment didn't go through (§ 3.5): our Catalan line for the common ones, Stripe's own message otherwise. */
export type PayFailure =
  | { readonly kind: 'declined' }
  | { readonly kind: 'funds' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'cvc' }
  /** 3-D Secure abandoned or failed, a processing error, a payment left unfinished. */
  | { readonly kind: 'notDone' }
  /** Anything else Stripe said (in Spanish: Stripe.js has no Catalan). */
  | { readonly kind: 'stripe'; readonly message: string }
  /** No answer from comandes for the payment («Torna-ho a provar»). */
  | { readonly kind: 'notSent' }
  | { readonly kind: 'failed' };

export function failureText(failure: PayFailure): string {
  switch (failure.kind) {
    case 'declined':
      return O.cardDeclined;
    case 'funds':
      return O.cardFunds;
    case 'expired':
      return O.cardExpired;
    case 'cvc':
      return O.cardCvc;
    case 'notDone':
      return O.payNotDone;
    case 'stripe':
      return failure.message;
    case 'notSent':
      return O.notSent;
    case 'failed':
      return O.failed;
    default:
      return failure satisfies never;
  }
}

/** The parts of a Stripe.js error the pay area reads. */
export interface StripeErrorLike {
  readonly type: string;
  readonly code?: string | undefined;
  readonly decline_code?: string | undefined;
  readonly message?: string | undefined;
}

/** A Stripe error as the player reads it. */
export function failureOf(error: StripeErrorLike): PayFailure {
  const code = error.code ?? '';
  if (code === 'card_declined' && error.decline_code === 'insufficient_funds') return { kind: 'funds' };
  if (code === 'card_declined' && error.decline_code === 'expired_card') return { kind: 'expired' };
  if (code === 'card_declined' && error.decline_code === 'incorrect_cvc') return { kind: 'cvc' };
  switch (code) {
    case 'card_declined':
      return { kind: 'declined' };
    case 'insufficient_funds':
      return { kind: 'funds' };
    case 'expired_card':
      return { kind: 'expired' };
    case 'incorrect_cvc':
      return { kind: 'cvc' };
    case 'payment_intent_authentication_failure':
    case 'processing_error':
    case 'payment_intent_payment_attempt_failed':
      return { kind: 'notDone' };
    default: {
      const message = error.message?.trim() ?? '';
      return message === '' ? { kind: 'failed' } : { kind: 'stripe', message };
    }
  }
}

/** What `stripe.confirmPayment` came back with, as the pay area takes it (§ 3.5, § 3.9, § 7.4). */
export type ConfirmOutcome =
  /** Paid: «Pagada ✓» at once; the number follows from comandes. */
  | { readonly kind: 'paid' }
  /** Stripe is still working on it: the order's page shows what comandes says next. */
  | { readonly kind: 'processing' }
  | { readonly kind: 'failed'; readonly failure: PayFailure }
  /** The card form isn't filled in yet: Stripe shows what's missing in its own fields. */
  | { readonly kind: 'incomplete' }
  /** The confirm call itself was lost: only the order, read again, can say what happened. */
  | { readonly kind: 'unknown' };

export interface ConfirmResultLike {
  readonly error?: StripeErrorLike | undefined;
  readonly paymentIntent?: { readonly status: string } | undefined;
}

export function confirmOutcome(result: ConfirmResultLike): ConfirmOutcome {
  const { error, paymentIntent } = result;
  if (error !== undefined) {
    if (error.type === 'api_connection_error') return { kind: 'unknown' };
    if (error.type === 'validation_error') return { kind: 'incomplete' };
    return { kind: 'failed', failure: failureOf(error) };
  }
  switch (paymentIntent?.status) {
    case 'succeeded':
    case 'requires_capture':
      return { kind: 'paid' };
    case 'processing':
      return { kind: 'processing' };
    case undefined:
      return { kind: 'unknown' };
    default:
      return { kind: 'failed', failure: { kind: 'notDone' } };
  }
}

/** How the player is paying: a wallet's sheet, the card form, or at the handover (no payment now). */
export type Via = 'wallet' | 'card' | 'later';

/** The pay area's moment. */
export type PayPhase =
  | { readonly kind: 'idle' }
  /** Placing the order (`sending`) or confirming its payment (`paying`). */
  | { readonly kind: 'working'; readonly via: Via; readonly step: 'sending' | 'paying' }
  /**
   * The order is placed and still to pay: its payment failed (`failure`), or the player left it unfinished (null).
   * Every next attempt pays this order (a fresh client secret for what it owes), never a new one.
   */
  | { readonly kind: 'unpaid'; readonly orderId: string; readonly amountCents: number; readonly failure: PayFailure | null }
  /** Done: ✓ on the button for a moment, then the order's page. */
  | { readonly kind: 'done'; readonly orderId: string; readonly paid: boolean };

/** The phase after confirming the payment of `orderId` (of `amountCents`). */
export function afterConfirm(outcome: ConfirmOutcome, orderId: string, amountCents: number): PayPhase {
  switch (outcome.kind) {
    case 'paid':
      return { kind: 'done', orderId, paid: true };
    case 'processing':
    case 'unknown':
      return { kind: 'done', orderId, paid: false };
    case 'incomplete':
      return { kind: 'unpaid', orderId, amountCents, failure: null };
    case 'failed':
      return { kind: 'unpaid', orderId, amountCents, failure: outcome.failure };
    default:
      return outcome satisfies never;
  }
}

/** Stripe.js for this event: not wanted (no card payments, or paying at handover), loading, ready, or it failed. */
export type StripeState = 'off' | 'loading' | 'ready' | 'failed';

/** The order button, or what takes its place. */
export type PayAction =
  /** Disabled, saying why or what to do instead («Treu el cartró per demanar», «Sense connexió»). */
  | { readonly kind: 'blocked'; readonly label: string }
  /** The wallet's button is the action (paying now, the card form closed): no green button, «Paga amb targeta» under it. */
  | { readonly kind: 'wallet' }
  | { readonly kind: 'go'; readonly label: string; readonly sub: string | null }
  /** Stripe.js didn't load: «Torna-ho a provar» loads it again. */
  | { readonly kind: 'reload'; readonly label: string }
  | { readonly kind: 'busy'; readonly label: string }
  | { readonly kind: 'done'; readonly label: string };

export interface ActionInput {
  readonly phase: PayPhase;
  /** The store's order being placed: `reconnecting` while a lost request is sent again. */
  readonly placing: 'sending' | 'reconnecting' | null;
  readonly online: boolean;
  readonly block: OrderingBlock | null;
  /** The menu has come (the lines can be priced). */
  readonly menuReady: boolean;
  readonly orderable: boolean;
  /** A card line can't be ordered now («Treu el cartró per demanar»). */
  readonly cardIssue: boolean;
  readonly payment: PaymentChoice | null;
  /** The handover can be sent (a place typed for «En un altre lloc»). */
  readonly handoverReady: boolean;
  /** Seconds the button still waits after `rateLimited`. */
  readonly waitS: number;
  readonly stripe: StripeState;
  readonly wallet: Wallet;
  readonly cardOpen: boolean;
  /** What the button names: the cart's total, or what the placed order owes. */
  readonly totalCents: number;
}

/** What the pay area's action is now (§ 4.5's states, § 3.4's prevention, § 3.9). */
export function payAction(input: ActionInput): PayAction {
  const { phase } = input;
  const amount = euro(input.totalCents);
  switch (phase.kind) {
    case 'done':
      return { kind: 'done', label: phase.paid ? O.paid : O.sent };
    case 'working':
      if (input.placing === 'reconnecting') return { kind: 'busy', label: O.reconnecting };
      return { kind: 'busy', label: phase.via === 'later' ? O.sending : O.paying };
    case 'idle':
    case 'unpaid':
      break;
    default:
      return phase satisfies never;
  }
  if (!input.online) return { kind: 'blocked', label: O.noConnection };
  if (input.block !== null) return { kind: 'blocked', label: O.cantOrderNow };
  const unpaid = phase.kind === 'unpaid';
  if (!unpaid) {
    if (!input.menuReady) return { kind: 'blocked', label: O.menuLoading };
    if (input.cardIssue) return { kind: 'blocked', label: O.removeCard };
    if (!input.orderable) return { kind: 'blocked', label: O.fixCart };
    if (input.payment === null) return { kind: 'blocked', label: O.cantOrderNow };
    if (!input.handoverReady) return { kind: 'blocked', label: O.placeNeeded };
  }
  if (input.waitS > 0) return { kind: 'blocked', label: O.waitSeconds(input.waitS) };
  if (!unpaid && input.payment === 'atHandover') return { kind: 'go', label: O.orderLater(amount), sub: O.orderLaterSub };
  const label = unpaid ? (phase.failure === null ? O.payIt(amount) : O.retryPay(amount)) : O.orderPay(amount);
  switch (input.stripe) {
    case 'off':
      return { kind: 'blocked', label: O.cantOrderNow };
    case 'loading':
      return { kind: 'busy', label };
    case 'failed':
      return { kind: 'reload', label: O.retry };
    case 'ready':
      break;
    default:
      return input.stripe satisfies never;
  }
  const walletFirst = !input.cardOpen && (input.wallet === 'applePay' || input.wallet === 'googlePay' || input.wallet === 'unknown');
  return walletFirst ? { kind: 'wallet' } : { kind: 'go', label, sub: null };
}

/** Whether the card form shows: paying now, and the player chose it, or there's no wallet here. */
export function cardShown(payment: PaymentChoice | null, wallet: Wallet, cardOpen: boolean): boolean {
  return payment === 'payNow' && (cardOpen || wallet === 'none');
}

// ---- refusals and notices ----------------------------------------------------------------------------------------

/** A Notice at the top of the Cistella: its words and its look. */
export interface NoticeView {
  readonly text: string;
  /** `error`: a red box (a refusal, `role="alert"`); `paused` and `closed`: slate strips; `resumed`: the green strip. */
  readonly look: 'error' | 'paused' | 'closed' | 'resumed';
}

/** What a refusal changes on the Cistella (§ 3.4's table). */
export interface RefusalView {
  readonly notice: NoticeView | null;
  /** «En rebre-ho» is disabled («Ja en tens una per pagar») and «Ara» chosen: `unpaidLimitReached`. */
  readonly laterRefused: boolean;
  /** «Ara» is disabled under this amount and «En rebre-ho» chosen: `amountTooLow`. */
  readonly minimumCents: number | null;
  /** Seconds the button waits, counting down (`rateLimited`). */
  readonly waitS: number;
  /** The button shakes, the refused thud and the error buzz (`refused-tap`, `notice-drop`). */
  readonly shake: boolean;
}

/** Names for a refusal's words: an entry's, and a variant's or an option's within it. */
export interface Names {
  readonly entry: (menuEntryId: string) => string;
  readonly variant: (menuEntryId: string, variantId: string) => string;
  readonly option: (menuEntryId: string, optionId: string) => string;
}

/** «Nestea: en queden 2», or «Nestea: s'ha esgotat» with none. */
const leftText = (name: string, remaining: number): string => (remaining > 0 ? O.soldOutLeft(name, remaining) : O.soldOutNone(name));

const error = (text: string): NoticeView => ({ text, look: 'error' });
const refusal = (notice: NoticeView | null, extra: Partial<Omit<RefusalView, 'notice'>> = {}): RefusalView => ({
  notice,
  laterRefused: false,
  minimumCents: null,
  waitS: 0,
  shake: true,
  ...extra,
});

export function refusalView(refused: OrderRefusal, names: Names): RefusalView {
  switch (refused.kind) {
    case 'priceChanged':
      return refusal(error(O.priceChanged));
    case 'soldOut': {
      const name = refused.variantId === null ? names.entry(refused.menuEntryId) : names.variant(refused.menuEntryId, refused.variantId);
      return refusal(error(leftText(name, refused.remaining)));
    }
    case 'optionSoldOut':
      return refusal(error(leftText(names.option(refused.menuEntryId, refused.optionId), refused.remaining ?? 0)));
    case 'unavailable':
      return refusal(error(O.notOnSale(names.entry(refused.menuEntryId))));
    case 'orderingPaused':
      return refusal({ text: O.paused, look: 'paused' });
    case 'eventNotOpen':
      return refusal({ text: closedText(refused.when), look: 'closed' });
    case 'unpaidLimitReached':
      return refusal(error(O.unpaidLimit), { laterRefused: true });
    case 'amountTooLow':
      return refusal(error(O.amountTooLow(euro(refused.minimumCents))), { minimumCents: refused.minimumCents });
    case 'rateLimited':
      return refusal(error(O.slowDown), { waitS: Math.max(1, Math.ceil(refused.retryAfterS)) });
    case 'invalid':
      return refusal(error(O.checkCart));
    case 'unknownTable':
      return refusal(error(O.tableUnknown));
    case 'blocked':
      return refusal(error(O.blocked));
    case 'cart':
      return refusal(error(O.checkCart));
    case 'notSent':
      return refusal(error(O.notSent));
    case 'failed':
      return refusal(error(O.failed));
    case 'busy':
      return refusal(null, { shake: false });
    default:
      return refused satisfies never;
  }
}

function closedText(when: 'before' | 'after' | 'unknown'): string {
  switch (when) {
    case 'before':
      return O.notOpenYet;
    case 'after':
      return O.closedNow;
    case 'unknown':
      return O.closed;
    default:
      return when satisfies never;
  }
}

/** What's in the way before any tap (§ 3.4's prevention, § 3.10): the bar paused or not open. */
export function blockNotice(block: OrderingBlock | null, status: PublicEvent['status'] | null): NoticeView | null {
  if (block === null) return null;
  switch (block.kind) {
    case 'orderingPaused':
      return { text: O.paused, look: 'paused' };
    case 'eventNotOpen':
      return { text: closedText(status === 'draft' ? 'before' : status === 'closed' ? 'after' : 'unknown'), look: 'closed' };
    default:
      return block satisfies never;
  }
}

/** A changed price shown on the lines: «El preu del cartró ha canviat.» for a card, else «Han canviat els preus.». */
export function priceNotice(lines: readonly CartLineView[]): NoticeView | null {
  const changed = lines.filter((line) => line.previousUnitCents !== null);
  if (changed.length === 0) return null;
  return error(changed.every((line) => line.card) ? O.cardPriceChanged : O.priceChanged);
}

// ---- the lines ---------------------------------------------------------------------------------------------------

/** A line's one-tap fix. */
export type LineFix =
  | { readonly kind: 'remove' }
  /** «Deixa'n 2»: this line down to `quantity`. */
  | { readonly kind: 'keep'; readonly quantity: number }
  /** «Canvia»: the product page on this line. */
  | { readonly kind: 'edit' };

export interface LineProblem {
  /** Empty: the line's name already says it (a line gone from the menu). */
  readonly text: string;
  readonly fix: LineFix;
}

/** An entry's name for a line (a line whose entry left the menu has none). */
export function lineName(view: Pick<CartLineView, 'entry'>): string {
  return view.entry?.name ?? O.unavailable;
}

/** A line's picks on its second line: the variant (when there's a choice), the options, and the note in «». */
export function lineDetails(view: Pick<CartLineView, 'entry' | 'line'>): string {
  const { entry, line } = view;
  if (entry === null) return '';
  const parts: string[] = [];
  if (showsVariants(entry)) {
    const variant = entry.variants.find((candidate) => candidate.id === line.variantId);
    if (variant !== undefined) parts.push(variant.name);
  }
  for (const group of entry.optionGroups) {
    for (const option of group.options) if (line.optionIds.includes(option.id)) parts.push(option.name);
  }
  if (line.note !== null) parts.push(`«${line.note}»`);
  return parts.join(' · ');
}

/** Whether a line has choices to change («Canvia»): a variant to pick, options, or a note. */
export function editable(entry: MenuEntry | null): boolean {
  return entry !== null && (showsVariants(entry) || entry.optionGroups.length > 0 || entry.allowNotes);
}

/** A variant's name within an entry («Nestea»), or the entry's own when it isn't there any more. */
export function variantName(entry: MenuEntry | null, variantId: string): string {
  return entry?.variants.find((candidate) => candidate.id === variantId)?.name ?? entry?.name ?? O.unavailable;
}

/** An option's name within an entry («Gin»), or the entry's own when it isn't there any more. */
export function optionName(entry: MenuEntry | null, optionId: string): string {
  for (const group of entry?.optionGroups ?? []) {
    const option = group.options.find((candidate) => candidate.id === optionId);
    if (option !== undefined) return option.name;
  }
  return entry?.name ?? O.unavailable;
}

/** A line's fix when its pick has to change: «Canvia» on a line with choices, else «Treu-ho». */
const changeOrRemove = (entry: MenuEntry | null): LineFix => (editable(entry) ? { kind: 'edit' } : { kind: 'remove' });

/** «Deixa'n N» while some still fit, else the line's pick has to change. */
const keepOrChange = (entry: MenuEntry | null, keep: number): LineFix => (keep > 0 ? { kind: 'keep', quantity: keep } : changeOrRemove(entry));

/**
 * A line that can't be ordered as it is, with its fix (§ 4.5's prevention, § 3.11). `cart`: every line (the stock of a
 * limited entry is shared by its lines). `refused`: what a refusal said of this line (`refusedLine`), shown while the
 * menu doesn't say it itself.
 */
export function lineProblem(view: CartLineView, cart: readonly CartLine[], refused: LineProblem | null = null): LineProblem | null {
  const { issue, line } = view;
  const name = lineName(view);
  if (issue === null) return refused;
  switch (issue.kind) {
    case 'gone':
      // Gone from the menu: its name is gone too («Ara no es ven» stands in for it), so only the fix shows.
      return { text: '', fix: { kind: 'remove' } };
    case 'soldOut':
      return { text: O.soldOutNone(name), fix: { kind: 'remove' } };
    case 'unavailable':
      return { text: O.notOnSale(name), fix: { kind: 'remove' } };
    case 'tooMany': {
      const others = cart.reduce((sum, other) => (other.menuEntryId === line.menuEntryId && other.id !== line.id ? sum + other.quantity : sum), 0);
      const keep = issue.remaining - others;
      return { text: O.soldOutLeft(name, issue.remaining), fix: keep > 0 ? { kind: 'keep', quantity: keep } : { kind: 'remove' } };
    }
    case 'variantSoldOut':
      return { text: O.soldOutNone(variantName(view.entry, issue.variantId)), fix: changeOrRemove(view.entry) };
    case 'optionSoldOut':
      return { text: O.soldOutNone(optionName(view.entry, issue.optionId)), fix: { kind: 'edit' } };
    case 'stockShort': {
      const { source } = issue;
      const what = source.code === 'soldOut' ? variantName(view.entry, source.variantId) : optionName(view.entry, source.optionId);
      return { text: leftText(what, source.remaining), fix: keepOrChange(view.entry, source.remaining) };
    }
    case 'invalid':
      return { text: O.checkCart, fix: changeOrRemove(view.entry) };
    default:
      return issue satisfies never;
  }
}

/**
 * The line a refusal points at, and its fix, for the Cistella to show at once (the menu read again may not say it: a
 * stock item's count shows only at 5 or fewer). A sold-out variant or option: the first line with it, «Deixa'n N»
 * while some still fit (comandes counted the lines before it), else «Canvia»; the entry's own stock: «Deixa'n N»
 * less the entry's other lines, else «Treu-ho»; a line comandes named: «Alguna cosa no quadra». Null for anything else.
 */
export function refusedLine(refused: OrderRefusal, views: readonly CartLineView[]): { readonly lineId: string; readonly problem: LineProblem } | null {
  const at = (find: (view: CartLineView) => boolean, problem: (view: CartLineView) => LineProblem) => {
    const view = views.find(find);
    return view === undefined ? null : { lineId: view.line.id, problem: problem(view) };
  };
  switch (refused.kind) {
    case 'soldOut': {
      const { menuEntryId, variantId, remaining } = refused;
      if (variantId !== null) {
        return at(
          (view) => view.line.menuEntryId === menuEntryId && view.line.variantId === variantId,
          (view) => ({ text: leftText(variantName(view.entry, variantId), remaining), fix: keepOrChange(view.entry, remaining) }),
        );
      }
      return at(
        (view) => view.line.menuEntryId === menuEntryId,
        (view) => {
          const others = views.reduce((sum, other) => (other.line.menuEntryId === menuEntryId && other !== view ? sum + other.line.quantity : sum), 0);
          const keep = remaining - others;
          return { text: leftText(lineName(view), remaining), fix: keep > 0 ? { kind: 'keep', quantity: keep } : { kind: 'remove' } };
        },
      );
    }
    case 'optionSoldOut': {
      const { menuEntryId, optionId, remaining } = refused;
      return at(
        (view) => view.line.menuEntryId === menuEntryId && view.line.optionIds.includes(optionId),
        (view) => ({ text: leftText(optionName(view.entry, optionId), remaining ?? 0), fix: remaining === null ? { kind: 'edit' } : keepOrChange(view.entry, remaining) }),
      );
    }
    case 'invalid': {
      const view = refused.lineIndex === null ? undefined : views[refused.lineIndex];
      return view === undefined ? null : { lineId: view.line.id, problem: { text: O.checkCart, fix: changeOrRemove(view.entry) } };
    }
    case 'priceChanged':
    case 'unavailable':
    case 'orderingPaused':
    case 'eventNotOpen':
    case 'unpaidLimitReached':
    case 'amountTooLow':
    case 'rateLimited':
    case 'unknownTable':
    case 'blocked':
    case 'cart':
    case 'busy':
    case 'notSent':
    case 'failed':
      return null;
    default:
      return refused satisfies never;
  }
}

/** A fix's words. */
export function fixLabel(fix: LineFix): string {
  switch (fix.kind) {
    case 'remove':
      return O.removeIt;
    case 'keep':
      return O.keepOnly(fix.quantity);
    case 'edit':
      return O.edit;
    default:
      return fix satisfies never;
  }
}

/** The wallet sheet's lines (Apple Pay's and Google Pay's summary): each orderable line, summing to the total. */
export function walletLines(lines: readonly CartLineView[]): { name: string; amount: number }[] {
  return lines
    .filter((view) => view.issue === null && view.entry !== null && view.totalCents > 0)
    .map((view) => ({ name: view.line.quantity > 1 ? `${String(view.line.quantity)} × ${lineName(view)}` : lineName(view), amount: view.totalCents }));
}

// ---- the order this cart already placed --------------------------------------------------------------------------

/**
 * The order this cart was placed as and still has to pay: open, paid now, awaiting its payment, with the cart's very
 * lines (the newest such). The Cistella pays it again (§ 3.5) instead of placing a second one.
 */
export function unpaidOrderFor(cart: readonly CartLine[], orders: readonly Order[]): Order | null {
  if (cart.length === 0) return null;
  for (const order of orders) {
    if (order.status !== 'awaitingPayment' || order.paymentChoice !== 'payNow') continue;
    const lines = order.lines.filter((line) => line.kind !== 'menuEntry' || line.removed === undefined);
    if (lines.length !== cart.length) continue;
    const matches = lines.every((line, i) => {
      const mine = cart[i];
      return (
        mine !== undefined &&
        line.kind === 'menuEntry' &&
        line.quantity === mine.quantity &&
        sameLine(mine, { menuEntryId: line.menuEntryId, variantId: line.variantId, optionIds: line.options.map((option) => option.optionId), note: line.note ?? null })
      );
    });
    if (matches) return order;
  }
  return null;
}

/**
 * The order of this phone still waiting for its payment (paying now, newest first), if any: what a `rateLimited`
 * refusal points to (comandes lets a customer keep only a couple waiting), «Paga · 2,50 €» on its own page.
 */
export function waitingOrder(orders: readonly Order[]): Order | null {
  return orders.find((order) => order.status === 'awaitingPayment' && order.paymentChoice === 'payNow') ?? null;
}

/** Whole minutes left before an order awaiting payment expires («Caduca d'aquí a 12 min»), at least 1; null without one. */
export function minutesLeft(expiresAt: string | undefined, nowMs: number): number | null {
  if (expiresAt === undefined) return null;
  const left = Date.parse(expiresAt) - nowMs;
  return Number.isNaN(left) ? null : Math.max(1, Math.ceil(left / 60_000));
}

/**
 * Where Stripe brings the player back after a payment that leaves the page (a bank's page): this page with `?order=`,
 * the link a push uses, which opens that order's page (the router's `order` route).
 */
export function returnUrl(pageHref: string, orderId: string): string {
  const url = new URL(pageHref);
  url.hash = '';
  url.searchParams.set('order', orderId);
  return url.href;
}
