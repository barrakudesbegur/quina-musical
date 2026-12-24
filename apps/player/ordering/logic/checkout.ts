// The Cistella's choices and its pay area (UX.md § 3.4–§ 3.6, § 3.9, § 4.5, § 7, § 8), pure: which handover and which
// way to pay show chosen, what `POST /orders` sends for them, what the order button says (or why it can't be tapped),
// what a refusal from comandes shows, what Stripe's answer means, a cart line's problem and its one-tap fix, and the
// order this cart already placed and still has to pay (paying it again, never placing a second one).
import {
  countedLineName,
  showsVariants,
  startsOnHold,
  type HandoverInput,
  type MenuEntry,
  type Order,
  type OrderingBlock,
  type PaymentChoice,
  type PublicEvent,
} from '../../../../packages/comandes/index.ts';
import { O } from '../strings.ts';
import { payWay, type PayWay } from './bank-pay.ts';
import { sameLine, type CartLine, type CartLineView } from './cart.ts';
import { euro } from './money.ts';
import type { CheckoutChoices } from './persist.ts';
import type { OrderRefusal } from './place.ts';
import { CARD_MINIMUM_CENTS, type PayMethod, type WalletKind } from './pay-method.ts';
import type { Destination } from './table.ts';

export type HandoverChoice = CheckoutChoices['handover'];

/** A text field's value as sent: spaces collapsed, trimmed, at most `max` characters. */
export function cleanText(text: string, max: number): string {
  return text.replace(/\s+/gu, ' ').trim().slice(0, max);
}

/**
 * What `POST /orders` sends for the handover: where the player is, on every order (D499, the user's "Always ask"): a
 * delivery goes there, and a pickup carries it so a member can bring it if they don't come (D497, comandes ADR 0014).
 * Null while the phone has nowhere saved (the order button reads «Digues on ets»).
 */
export function handoverInput(choice: HandoverChoice, destination: Destination | null): HandoverInput | null {
  if (destination === null) return null;
  return choice === 'pickup' ? { kind: 'pickup', destination } : { kind: 'delivery', destination };
}

/** «Com pagues?»: the options shown, and why one can't be picked now. */
export interface PayOptions {
  /** Paying now: someone takes payments (Stripe: Apple Pay, Google Pay, «Targeta»; Redsys: Bizum and the bank's page). */
  readonly now: boolean;
  /** Paying now is disabled: the total is under the card minimum («Amb targeta, mínim 0,50 €»). */
  readonly nowMinimumCents: number | null;
  /** «Efectiu» and «Datàfon»: the event takes orders to pay at the handover (any order: its ceiling is comandes's to say). */
  readonly later: boolean;
}

/** What comandes said that this phone's own lists may not know yet. */
export interface PayRefusals {
  /** `amountTooLow`'s minimum. */
  readonly minimumCents: number | null;
}

export const NO_REFUSALS: PayRefusals = Object.freeze({ minimumCents: null });

/** The payment options for an order of `totalCents` (`way`: who takes paying now, logic/bank-pay.ts). */
export function payOptions(event: PublicEvent | null, totalCents: number, refusals: PayRefusals = NO_REFUSALS, way: PayWay = payWay(event, false)): PayOptions {
  const now = way.kind !== 'none';
  const minimum = Math.max(CARD_MINIMUM_CENTS, refusals.minimumCents ?? 0);
  const nowMinimumCents = now && totalCents > 0 && totalCents < minimum ? minimum : null;
  return { now, nowMinimumCents, later: (event?.unpaidOrderLimits.maxOpenOrders ?? 0) > 0 };
}

/**
 * Said under the cards, «Efectiu» or «Datàfon» picked, before ordering when the order will be collected before it's prepared (comandes's
 * `payFirst`, packages/comandes `startsOnHold`: with what this phone's other orders still owe), or null. Never for only
 * bingo cards: comandes holds no order with nothing to prepare. `collectedThere`: the order says where the player is
 * (packages/comandes `collectedWhereTheyAre`; a new one always does). «És una comanda gran: …» when it's big by itself,
 * «Ja en tens per pagar: …» when it's what's owed already, and only what happens next on a night every one waits.
 */
export function payFirstNote(
  event: Pick<PublicEvent, 'payFirst'> | null,
  order: { readonly totalCents: number; readonly openUnpaidBalances: readonly number[]; readonly onlyCards: boolean },
  collectedThere: boolean,
): string | null {
  const policy = event?.payFirst;
  if (order.onlyCards || !startsOnHold(policy, order)) return null;
  const next = collectedThere ? O.firstWeCollect : O.firstPayAtBar;
  if (policy?.mode === 'always') return O.firstAlways(next);
  return startsOnHold(policy, { totalCents: order.totalCents, openUnpaidBalances: [] }) ? O.firstBig(next) : O.firstOwed(next);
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
  /** The bank's page never opened: the veil went by itself. */
  | { readonly kind: 'bankNotOpened' }
  /** The bank refused the card kept (pay-by-reference): pay on the bank's page. */
  | { readonly kind: 'keptRefused' }
  /** The same, where another card is typed on this page. */
  | { readonly kind: 'keptRefusedHere' }
  /** Switching to pay at the handover (logic/pay-later.ts): the bar is closed, this phone can't order, too many unpaid. */
  | { readonly kind: 'closed' }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'unpaidLimit' }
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
    case 'bankNotOpened':
      return O.bankNotOpened;
    case 'keptRefused':
      return O.keptRefused;
    case 'keptRefusedHere':
      return O.keptRefusedHere;
    case 'closed':
      return O.closed;
    case 'blocked':
      return O.blocked;
    case 'unpaidLimit':
      return O.unpaidLimit;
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

/**
 * How the player is paying: a wallet's sheet, the card form, at the handover (no payment now), or on Redsys (P6):
 * Bizum from this page (`bizum`), the card kept (`kept`), the card typed on this page (`typed`) or the bank's page (`bank`).
 */
export type Via = 'wallet' | 'card' | 'later' | 'bizum' | 'bank' | 'kept' | 'typed';

/** The pay area's moment. */
export type PayPhase =
  | { readonly kind: 'idle' }
  /**
   * Placing the order (`sending`), confirming its payment (`paying`), or on the way to the bank's page (`leaving`: the
   * veil, until the page goes or the browser's Back brings it back from its cache).
   */
  | { readonly kind: 'working'; readonly via: Via; readonly step: 'sending' | 'paying' | 'leaving' }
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

/**
 * The payment's trouble, as the red Notice in «Com pagues?» says it (in the page's flow, never over it): Stripe.js
 * didn't load while paying now («No s'ha pogut carregar el pagament.»), or the last payment failed (why); else null.
 */
export function payTroubleText(stripe: StripeState, failure: PayFailure | null): string | null {
  if (stripe === 'failed') return O.payLoadFailed;
  return failure === null ? null : failureText(failure);
}

/**
 * What a tap on the blocked order button shows on the Cistella: the place («On et trobem?», nowhere saved), or the
 * first line that can't be ordered as it is (its reason and its one-tap fix).
 */
export type Missing = 'place' | 'line';

/**
 * The order button, or what takes its place. It always says the amount (4 Dec, the user: "make sure it always shows
 * the amount"), in its label, or beside the wallet's own button (`amount`: Stripe's button can't carry our words);
 * only once the order is on its way (busy after the tap, done) does it say «Pagant», «Enviant», «Pagada».
 */
export type PayAction =
  /**
   * Can't order now: why, or what to do first («Digues on ets», «Sense connexió»), and the action with its amount as
   * `sub` («7,50 € amb targeta»). Still tappable (`aria-disabled`, never `disabled`: 4 Dec, the user: "when i click
   * paga, if there's a mistake it should scroll to the wrong inputs"): a tap shakes it, and with `missing` it shows
   * what's wrong above (scrolls to it, focuses it, rings it).
   */
  | { readonly kind: 'blocked'; readonly label: string; readonly sub: string | null; readonly missing: Missing | null }
  /** The picked wallet's own button is the action (Stripe's Express Checkout Element), with the amount beside it. */
  | { readonly kind: 'wallet'; readonly wallet: WalletKind; readonly amount: string }
  /** `spoken`: the whole name when screen readers hear more than it shows (the card kept: «… amb la targeta acabada en 1234»). */
  | { readonly kind: 'go'; readonly label: string; readonly sub: string | null; readonly spoken?: string }
  /** Stripe.js didn't load: «Torna-ho a provar · 7,50 €» loads it again. */
  | { readonly kind: 'reload'; readonly label: string }
  /**
   * Waiting: Stripe loading or the wallets answering (its words and their amount, `sub`), or the order on its way
   * («Pagant»).
   */
  | { readonly kind: 'busy'; readonly label: string; readonly sub?: string | null }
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
  /** Paying now or at the handover (for an order left unpaid, `atHandover` sends it to the bar now); null: neither can. */
  readonly payment: PaymentChoice | null;
  /** The handover can be sent: somewhere saved, for «Te la portem» and «A la barra» alike (D499). */
  readonly handoverReady: boolean;
  /** Seconds the button still waits after `rateLimited`. */
  readonly waitS: number;
  /** Who takes a payment now (logic/bank-pay.ts `payWay`). */
  readonly way: PayWay;
  /** Stripe.js, where Stripe takes it. */
  readonly stripe: StripeState;
  /** How the player pays now (logic/pay-method.ts `shownMethod`); null while the wallets haven't answered. */
  readonly method: PayMethod | null;
  /** What the button names: the cart's total, or what the placed order owes. */
  readonly totalCents: number;
  /** The Cistella orders («Demanar i pagar»); an order's page pays what's placed («Pagar»). */
  readonly page: 'cart' | 'order';
  /** Paid when it's handed over: «en rebre-la» (a delivery) or «en recollir-la» (a pickup). */
  readonly handover: 'delivery' | 'pickup';
  /**
   * Bizum again on an order's page: `retry` after a failed or lapsed request («Tornar-ho a provar»), `resend` while one
   * waits («Tornar a enviar»); null: the first time.
   */
  readonly again?: 'retry' | 'resend' | null;
  /**
   * «Targeta» pays with the card the bank keeps: its name as spoken («la targeta acabada en 1234», «la Visa», «la
   * targeta desada»; logic/bank-pay.ts `keptCardSpoken`): the button shows only the amount (D632, comandes c10bae0), a
   * screen reader hears «amb …» after it; null: the bank's page.
   */
  readonly kept?: string | null;
}

/** What can keep the order button from ordering, whatever takes the payment. */
type BlockInput = Pick<ActionInput, 'online' | 'block' | 'menuReady' | 'cardIssue' | 'orderable' | 'payment' | 'handoverReady' | 'waitS'>;

/**
 * Why the button can't order now (`label`, what a tap would do, as its sub), or null. An order placed (`unpaid`) has its
 * choices made, and a paused bar still takes its payment, or takes it to pay at the handover.
 */
function blockOf(input: BlockInput, unpaid: boolean, label: string | null): PayAction | null {
  const blocked = (why: string, missing: Missing | null = null): PayAction => ({ kind: 'blocked', label: why, sub: label, missing });
  if (!input.online) return blocked(O.noConnection);
  if (input.block !== null && !(unpaid && input.block.kind === 'orderingPaused')) return blocked(O.cantOrderNow);
  if (!unpaid) {
    if (!input.menuReady) return blocked(O.menuLoading);
    if (input.cardIssue) return blocked(O.removeCard, 'line');
    if (!input.orderable) return blocked(O.fixCart, 'line');
    if (input.payment === null) return blocked(O.cantOrderNow);
    if (!input.handoverReady) return blocked(O.placeNeeded, 'place');
  }
  if (input.waitS > 0) return blocked(O.waitSeconds(input.waitS));
  return null;
}

/** The button's words: what a tap does, with the amount (on its first line, or its second), and how. */
interface Words {
  readonly label: string;
  readonly sub: string | null;
  /** Its second line when it can't be tapped now: the words with the amount (it always says it). */
  readonly blocked: string;
  /** What a screen reader hears past what it shows (the card kept's «amb …»), or nothing more. */
  readonly spoken?: string;
}

const words = (label: string, sub: string | null, amountInLabel: boolean, heard: string | null = null): Words => ({
  label,
  sub,
  blocked: amountInLabel ? [label, sub].filter((part) => part !== null).join(' ') : (sub ?? label),
  ...(heard === null ? {} : { spoken: [label, sub, heard].filter((part) => part !== null).join(' ') }),
});

/**
 * One button whose words follow «Com pagues?»'s choice (18 Dec, as comandes's customer app): the Cistella's «Demanar i
 * pagar» with how much and how under it («12,50 € amb Bizum», «12,50 € en rebre-la», a pickup «… en recollir-la», for
 * «Efectiu» and «Datàfon» alike; the amount there, so the words fit a 320 px phone); an order's page «Pagar 12,50 €»
 * with how under it («amb targeta»), or for one left unpaid sent to the bar «Pagar quan me la portin» («Pagar en
 * recollir-la»); after a failure «Tornar-ho a provar»
 * («12,50 € amb targeta»), and «Tornar a enviar» while a Bizum request waits.
 */
function buttonWords(input: ActionInput, amount: string, failed: boolean): Words {
  if (input.payment === 'atHandover') {
    // The amount under it, as on every face of the button (the user, 4 Dec: "make sure it always shows the amount").
    if (input.page === 'order') return words(input.handover === 'pickup' ? O.payLaterPickup : O.payLaterDelivery, amount, false);
    return words(O.orderPay, `${amount} ${input.handover === 'pickup' ? O.onPickup : O.onDelivery}`, false);
  }
  const { method, way } = input;
  const kept = method === 'card' && way.kind === 'bank' ? (input.kept ?? null) : null;
  // The card kept: only the amount shows, the card is heard after it (D632).
  const heard = kept === null ? null : O.withKept(kept);
  const how = method === 'bizum' ? O.withBizum : kept !== null ? null : method === 'card' && !(way.kind === 'bank' && !way.bizum) ? O.withCard : null;
  const howMuch = [amount, how].filter((part) => part !== null).join(' ');
  if (method === 'bizum' && input.again === 'resend') return words(O.bizumResend, howMuch, false);
  if (failed || (method === 'bizum' && input.again === 'retry')) return words(O.bizumRetry, howMuch, false, heard);
  return input.page === 'order' ? words(O.payIt(amount), how, true, heard) : words(O.orderPay, howMuch, false, heard);
}

/** What the pay area's action is now (§ 4.5's states, § 3.4's prevention, § 3.9). */
export function payAction(input: ActionInput): PayAction {
  const { phase, way } = input;
  const amount = euro(input.totalCents);
  switch (phase.kind) {
    case 'done':
      return { kind: 'done', label: phase.paid ? O.paid : O.sent };
    case 'working':
      if (input.placing === 'reconnecting') return { kind: 'busy', label: O.reconnecting };
      if (phase.via === 'later' || (phase.via === 'bizum' && phase.step !== 'leaving')) return { kind: 'busy', label: O.sending };
      // The card kept, or typed here: «Pagant» while it's charged; the bank's 3-D Secure opens as the bank's page does.
      if (phase.via === 'kept' || phase.via === 'typed') return { kind: 'busy', label: phase.step === 'leaving' ? O.bankOpening : O.paying };
      return { kind: 'busy', label: phase.via === 'bizum' || phase.via === 'bank' ? O.bankOpening : O.paying };
    case 'idle':
    case 'unpaid':
      break;
    default:
      return phase satisfies never;
  }
  const unpaid = phase.kind === 'unpaid';
  const said = buttonWords(input, amount, unpaid && phase.failure !== null);
  const blocked = blockOf(input, unpaid, said.blocked);
  if (blocked !== null) return blocked;
  const go: PayAction = { kind: 'go', label: said.label, sub: said.sub, ...(said.spoken === undefined ? {} : { spoken: said.spoken }) };
  if (input.payment === 'atHandover' || way.kind === 'bank') return go;
  if (way.kind === 'none') return { kind: 'blocked', label: O.cantOrderNow, sub: said.blocked, missing: null };
  switch (input.stripe) {
    case 'off':
      return { kind: 'blocked', label: O.cantOrderNow, sub: said.blocked, missing: null };
    case 'loading':
      return { kind: 'busy', label: said.label, sub: said.sub };
    case 'failed':
      return { kind: 'reload', label: O.retryPay(amount) };
    case 'ready':
      break;
    default:
      return input.stripe satisfies never;
  }
  // Until the wallets have answered (a fraction of a second, Stripe preloaded), the button waits as it does for Stripe.
  const { method } = input;
  if (method === null) return { kind: 'busy', label: said.label, sub: said.sub };
  return method === 'applePay' || method === 'googlePay' ? { kind: 'wallet', wallet: method, amount } : go;
}

/** The lock on the button: the bank's page or Bizum takes the payment. */
export const bankLock = (way: PayWay, payment: PaymentChoice | null): boolean => way.kind === 'bank' && payment === 'payNow';

/**
 * Whether the card form needs the player's eyes after a tap on the order button (4 Dec, the user: "when i click paga,
 * if there's a mistake it should scroll to the wrong inputs (for example wrong card)"): its details were incomplete or
 * invalid (`validation`), or the card itself was refused (declined, no funds, expired, a wrong CVC, or Stripe's own
 * words about it). A lost connection, 3-D Secure left unfinished or comandes not answering are no field's fault.
 */
export function cardNeedsFix(outcome: { readonly kind: 'validation' } | PayFailure): boolean {
  switch (outcome.kind) {
    case 'validation':
    case 'declined':
    case 'funds':
    case 'expired':
    case 'cvc':
    case 'stripe':
      return true;
    case 'notDone':
    case 'notSent':
    case 'bankNotOpened':
    case 'keptRefused':
    case 'keptRefusedHere':
    case 'closed':
    case 'blocked':
    case 'unpaidLimit':
    case 'failed':
      return false;
    default:
      return outcome satisfies never;
  }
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
  /** Paying now is chosen: `unpaidLimitReached`, comandes's ceiling on what a customer may leave to pay. */
  readonly payNow: boolean;
  /** Paying now is disabled under this amount and «Efectiu» chosen: `amountTooLow`. */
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
  payNow: false,
  minimumCents: null,
  waitS: 0,
  shake: true,
  ...extra,
});

export function refusalView(refused: OrderRefusal, names: Names): RefusalView {
  switch (refused.kind) {
    case 'priceChanged': {
      // A line whose label changed (a card carried on past a Quina) names its new label; anything else, the prices.
      const relabelled = refused.lines.find((line) => line.priceLabel !== undefined);
      return refusal(error(relabelled?.priceLabel === undefined ? O.priceChanged : O.relabelledRefusal(names.entry(relabelled.menuEntryId), relabelled.priceLabel)));
    }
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
      return refusal(error(O.unpaidLimit), { payNow: true });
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
    case 'providerChanged':
      // Not a refusal to show: Stripe takes the payment on this page, «Com pagues?» says so (P6 mockup e3).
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
      return { text: block.message ?? O.paused, look: 'paused' };
    case 'eventNotOpen':
      return { text: closedText(status === 'draft' ? 'before' : status === 'closed' ? 'after' : 'unknown'), look: 'closed' };
    default:
      return block satisfies never;
  }
}

/**
 * A changed price shown on the lines: «El preu del cartró ha canviat.» for a card, else «Han canviat els preus.». A
 * line whose label changed with it says so itself (`carriedOnNote`), so it needs no notice.
 */
export function priceNotice(lines: readonly CartLineView[]): NoticeView | null {
  const changed = lines.filter((line) => line.previousUnitCents !== null && line.relabel === null);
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

/**
 * A line's name (comandes ADR 0011: its pick's line name, «Estrella», «Gintònic»), or its entry's while it can't be
 * priced (a line whose entry left the menu has none).
 */
export function lineName(view: Pick<CartLineView, 'entry' | 'lineName'>): string {
  return view.lineName?.one ?? view.entry?.name ?? O.unavailable;
}

/**
 * The generic name under a line's own (4 Dec, the user: "Estrella, shows Birra under it with a faded color"): the
 * product's name when the line goes by another («Estrella», «Gintònic»), else nothing (a «Clara» is a Clara).
 */
export function lineGeneric(view: Pick<CartLineView, 'entry' | 'lineName'>): string | null {
  const generic = view.entry?.name ?? null;
  if (generic === null) return null;
  return lineName(view).toLocaleLowerCase('ca') === generic.toLocaleLowerCase('ca') ? null : generic;
}

/** The line's faded second line: the generic name, then what follows it quietly («Birra», «Combinat · Vodka · Nestea»). */
export function lineSub(view: Pick<CartLineView, 'entry' | 'line' | 'lineName' | 'otherPicks' | 'priceLabel'>): string {
  return [lineGeneric(view), lineQuiet(view)].filter((part) => part !== null && part !== '').join(' · ');
}

/**
 * What follows a line's name, quiet, on the same line: its price label («Des de la Quina 3») and the picks its name
 * doesn't say («Fanta Taronja»); a line that can't be priced lists its variant and options, as before line names.
 */
export function lineQuiet(view: Pick<CartLineView, 'entry' | 'line' | 'lineName' | 'otherPicks' | 'priceLabel'>): string {
  const { entry, line } = view;
  if (entry === null) return '';
  const picks: string[] = [];
  if (view.lineName !== null) picks.push(...view.otherPicks);
  else {
    if (showsVariants(entry)) {
      const variant = entry.variants.find((candidate) => candidate.id === line.variantId);
      if (variant !== undefined) picks.push(variant.name);
    }
    for (const group of entry.optionGroups) {
      for (const option of group.options) if (line.optionIds.includes(option.id)) picks.push(option.name);
    }
  }
  return [...(view.priceLabel === null ? [] : [view.priceLabel]), ...picks].join(' · ');
}

/** A line's note for the bar, in «», on its second line; '' without one. */
export function lineDetails(view: Pick<CartLineView, 'line'>): string {
  return view.line.note === null ? '' : `«${view.line.note}»`;
}

/**
 * The note on a line whose price label changed since the player saw it (comandes ADR 0013): a card left in the cart
 * while a Quina was played, now «El teu cartró ara és des de la Quina 4, i costa menys.»; null for any other line.
 */
export function carriedOnNote(view: Pick<CartLineView, 'relabel' | 'card'>): string | null {
  const { relabel } = view;
  if (relabel === null) return null;
  if (view.card && relabel.to !== null) return O.cardCarriedOn(relabel.to, relabel.price);
  return O.labelChanged(relabel.to);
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
    case 'providerChanged':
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
    .map((view) => ({
      name: countedLineName(view.line.quantity, view.lineName ?? { one: lineName(view), other: lineName(view) }),
      amount: view.totalCents,
    }));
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
 * refusal points to (comandes lets a customer keep only a couple waiting), «Pagar 2,50 €» on its own page.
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
