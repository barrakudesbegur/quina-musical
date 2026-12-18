// How the player pays (UX.md § 4.5, § 7.1), pure: «Com pagues?» is picture cards in two groups (18 Dec, comandes
// 142fbdc): «Ara, amb el mòbil» (on Redsys «Bizum» and «Targeta», the bank's page; on Stripe one «Targeta», the wallets
// that work on this phone and the card form in its panel) and «Quan te la portem» («Efectiu», «Datàfon»). The way last
// used on this phone is picked first where it's still offered (the user, 18 Dec: "last method used has preference to be
// preselected, of course"; D500). In the Cistella a phone that never paid has none picked (D632, comandes db291d9: «Com
// pagues?» in two steps, the big cards first); an order's page falls back to Bizum, else the first.
import { O } from '../strings.ts';
import type { PayWay } from './bank-pay.ts';
import type { StripeState } from './checkout.ts';

/** The smallest payment from the phone in EUR, as comandes refuses below it (`amountTooLow`, comandes 1c59a49: Stripe's). */
export const CARD_MINIMUM_CENTS = 50;

/** A wallet Stripe's Express Checkout Element can offer here, in the default's order (Apple Pay first). */
export type WalletKind = 'applePay' | 'googlePay';
export const WALLET_KINDS: readonly WalletKind[] = ['applePay', 'googlePay'];

/**
 * How the player pays now: a wallet's sheet or the card form (Stripe), Bizum from this page or the bank's page (Redsys,
 * P6: `card`, with Bizum on it too when Bizum isn't asked from here).
 */
export type PayMethod = WalletKind | 'bizum' | 'card';
/** Paying when it's handed over: in cash (`handoverPayment` `cash`), or with a card on the terminal (`card`). */
export type LaterChoice = 'cash' | 'terminal';
/** A card of «Com pagues?»: a way to pay now, or one when it's handed over. */
export type PayChoice = PayMethod | LaterChoice;
export const PAY_METHODS: readonly PayMethod[] = [...WALLET_KINDS, 'bizum', 'card'];
export const LATER_CHOICES: readonly LaterChoice[] = ['cash', 'terminal'];

/** «Efectiu» or «Datàfon»: placed to pay when it's handed over. */
export const isLater = (choice: PayChoice): choice is LaterChoice => choice === 'cash' || choice === 'terminal';

/** What a wallet's element said: not yet, it works here, or it doesn't (or it never answered). */
export type Availability = 'unknown' | 'yes' | 'no';
export type WalletAvailability = Readonly<Record<WalletKind, Availability>>;

export const WALLETS_UNKNOWN: WalletAvailability = Object.freeze({ applePay: 'unknown', googlePay: 'unknown' });

/** The methods a wallet's element reports (`availablepaymentmethodschange`'s `paymentMethods`; undefined: none). */
export type ReportedMethods = Readonly<Partial<Record<string, { readonly available: boolean } | undefined>>> | null | undefined;

/** One wallet's element reported: that wallet works here, or it doesn't. */
export function availabilityFrom(kind: WalletKind, methods: ReportedMethods): Availability {
  return methods?.[kind]?.available === true ? 'yes' : 'no';
}

/** The methods an element's `ready` event says could show (`availablePaymentMethods`; undefined: none). */
export type ReadyMethods = Readonly<Partial<Record<string, boolean>>> | undefined;

/** One wallet's element said it at `ready`: that wallet could show here, or not. */
export function availabilityFromReady(kind: WalletKind, methods: ReadyMethods): Availability {
  return methods?.[kind] === true ? 'yes' : 'no';
}

/**
 * «Com pagues?» can be drawn: every wallet has said whether it works here, or no wallet can (Stripe off or failed). Until
 * then the row holds its place, drawn once with every method that works instead of reflowing as each wallet joins
 * (4 Dec: in the realistic test the row showed «Targeta» and paying later, then Google Pay pushed in, then Apple Pay,
 * and the row grew).
 */
export function walletsSettled(wallets: WalletAvailability, stripe: StripeState): boolean {
  if (stripe === 'off' || stripe === 'failed') return true;
  return WALLET_KINDS.every((kind) => wallets[kind] !== 'unknown');
}

/**
 * The ways to pay now: on Stripe each wallet that works here (Apple Pay first), then the card (always); on Redsys Bizum
 * (when it's asked from this page), then the card on the bank's page; none otherwise. On Stripe they share one card,
 * «Targeta», and are picked in its panel.
 */
export function offeredMethods(way: PayWay, wallets: WalletAvailability): PayMethod[] {
  switch (way.kind) {
    case 'stripe':
      return [...WALLET_KINDS.filter((kind) => wallets[kind] === 'yes'), 'card'];
    case 'bank':
      return way.bizum ? ['bizum', 'card'] : ['card'];
    case 'none':
      return [];
    default:
      return way satisfies never;
  }
}

/** What can be picked now: the ways to pay now (none under the minimum: they show disabled), then the handover ones. */
export interface ChoiceRules {
  readonly way: PayWay;
  readonly wallets: WalletAvailability;
  /** Paying now is under the minimum: its cards can't be picked. */
  readonly nowBlocked: boolean;
  /** The handover cards are offered (the event takes orders to pay at the handover). */
  readonly later: boolean;
}

/** A way to pay, on its card: a wallet is on Stripe's «Targeta». */
export type PayCard = 'bizum' | 'card' | LaterChoice;
export const cardOf = (choice: PayChoice): PayCard => (choice === 'applePay' || choice === 'googlePay' ? 'card' : choice);

/** «Com pagues?»'s cards, in order: «Ara, amb el mòbil» (Bizum, «Targeta»), then «Efectiu» and «Datàfon». */
export function offeredCards(rules: ChoiceRules): PayCard[] {
  const now: PayCard[] = rules.way.kind === 'none' ? [] : rules.way.kind === 'bank' && rules.way.bizum ? ['bizum', 'card'] : ['card'];
  return [...now, ...(rules.later ? LATER_CHOICES : [])];
}

/** Every way that can be picked: the ways to pay now (each wallet too), then the handover ones. */
export function offeredChoices(rules: ChoiceRules): PayChoice[] {
  return [...offeredMethods(rules.way, rules.wallets), ...(rules.later ? LATER_CHOICES : [])];
}

/**
 * Picked when nothing else is: Bizum where it's offered, else the first that can be picked (on Stripe, the first wallet
 * that works here; null while one that could come first hasn't answered).
 */
export function defaultChoice(rules: ChoiceRules): PayChoice | null {
  const usable = offeredChoices(rules).filter((choice) => isLater(choice) || !rules.nowBlocked);
  if (!rules.nowBlocked && rules.way.kind === 'stripe' && WALLET_KINDS.some((kind) => rules.wallets[kind] === 'unknown')) return null;
  return usable[0] ?? null;
}

/** The way shown picked: the one picked on this page, else the one this phone used last, while it can be picked; else the default. */
export function shownChoice(pick: PayChoice | null, rules: ChoiceRules): PayChoice | null {
  // The card online is the same «Targeta» on either provider: a wallet used on Stripe reads as the bank's card, and on
  // Stripe as «Targeta» with its first way (a wallet that works here, else the card form).
  const lost = pick !== null && cardOf(pick) === 'card' && !offeredChoices(rules).includes(pick);
  const wanted = lost ? (rules.way.kind === 'stripe' ? defaultChoice(rules) : 'card') : pick;
  if (wanted !== null && offeredChoices(rules).includes(wanted) && (isLater(wanted) || !rules.nowBlocked)) return wanted;
  return defaultChoice(rules);
}

/**
 * The Cistella's way shown picked (D632, comandes db291d9: «Com pagues?» in two steps): none while this phone has never
 * picked or used one (`pick` null: the first step, the big cards, «Tria com pagues»), else `shownChoice`'s, so a later
 * order opens on the second step with the way used last (or, when that one isn't offered here, the default).
 */
export function cartChoice(pick: PayChoice | null, rules: ChoiceRules): PayChoice | null {
  return pick === null ? null : shownChoice(pick, rules);
}

/** A kept value that is a way to pay (the phone remembers the last one used, D500). */
export function isPayChoice(value: unknown): value is PayChoice {
  return [...PAY_METHODS, ...LATER_CHOICES].some((choice) => choice === value);
}

/** A card's name, or a wallet's: the brands' own, in English as both require ("Always write "Google Pay" in English"). */
export function choiceLabel(choice: PayChoice): string {
  switch (choice) {
    case 'applePay':
      return 'Apple Pay';
    case 'googlePay':
      return 'Google Pay';
    case 'bizum':
      return O.payBizum;
    case 'card':
      return O.payCard;
    case 'cash':
      return O.payCash;
    case 'terminal':
      return O.payTerminal;
    default:
      return choice satisfies never;
  }
}

/** A group's label: paid now on the phone, or when they get it (`comesToThem`: a member brings it). */
export const whenLabel = (later: boolean, comesToThem: boolean): string => (!later ? O.whenNow : comesToThem ? O.whenBrought : O.whenCollected);

/**
 * The line in the picked card's panel: where the card is paid, or who has the terminal; null for Bizum (its field) and
 * cash (the notes and coins). `comesToThem`: a member brings it (a delivery, or a pickup that says where).
 */
export function choiceLine(card: PayCard, way: PayWay, comesToThem: boolean): string | null {
  switch (card) {
    case 'card':
      if (way.kind === 'stripe') return O.payStripeLine;
      return way.kind === 'bank' && !way.bizum ? O.payBankBothLine : O.payBankLine;
    case 'terminal':
      return comesToThem ? O.payTerminalThere : O.payTerminalAtBar;
    case 'bizum':
    case 'cash':
      return null;
    default:
      return card satisfies never;
  }
}
