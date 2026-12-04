// How the player pays now (UX.md § 4.5, § 7.1), pure: «Com pagues?» lists Apple Pay, Google Pay and «Targeta», each
// wallet only where Stripe says it works on this phone (each wallet has its own Express Checkout Element, which reports
// it), and the bottom button follows the pick: the wallet's own button, or ours for the card. The default is Apple Pay
// where it works, else Google Pay, else the card (Apple's HIG: "Make Apple Pay the primary payment option when
// credentials are available"; Google: "Make Google Pay the primary payment option").
import { O } from '../strings.ts';
import type { StripeState } from './checkout.ts';

/** A wallet Stripe's Express Checkout Element can offer here, in the default's order (Apple Pay first). */
export type WalletKind = 'applePay' | 'googlePay';
export const WALLET_KINDS: readonly WalletKind[] = ['applePay', 'googlePay'];

/** How the player pays now: a wallet's sheet, or the card form. */
export type PayMethod = WalletKind | 'card';
/** A card of «Com pagues?»'s row: a way to pay now, or «En rebre-ho» (paying at the handover). */
export type PayChoice = PayMethod | 'later';
export const PAY_METHODS: readonly PayMethod[] = [...WALLET_KINDS, 'card'];

/** A kept value that is a method (the phone remembers the pick, D500). */
export function isPayMethod(value: unknown): value is PayMethod {
  return PAY_METHODS.some((method) => method === value);
}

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
 * (4 Dec: in the realistic test the row showed «Targeta» and «En rebre-ho», then Google Pay pushed in, then Apple Pay,
 * and the row grew).
 */
export function walletsSettled(wallets: WalletAvailability, stripe: StripeState): boolean {
  if (stripe === 'off' || stripe === 'failed') return true;
  return WALLET_KINDS.every((kind) => wallets[kind] !== 'unknown');
}

/** «Com pagues?»'s pay-now options: each wallet that works here, in the default's order, then the card (always). */
export function offeredMethods(wallets: WalletAvailability): PayMethod[] {
  return [...WALLET_KINDS.filter((kind) => wallets[kind] === 'yes'), 'card'];
}

/** The default: the first wallet that works here, else the card; null while a wallet that could win hasn't answered. */
export function defaultMethod(wallets: WalletAvailability): PayMethod | null {
  for (const kind of WALLET_KINDS) {
    if (wallets[kind] === 'unknown') return null;
    if (wallets[kind] === 'yes') return kind;
  }
  return 'card';
}

/**
 * The method shown picked: the player's pick (this phone's last one, D500) while it's offered here, else the default
 * (null: still waiting). A wallet remembered from another browser on the phone, or one gone since, falls back to it.
 */
export function shownMethod(pick: PayMethod | null, wallets: WalletAvailability): PayMethod | null {
  if (pick === 'card' || (pick !== null && wallets[pick] === 'yes')) return pick;
  return defaultMethod(wallets);
}

/** The method's name in the list: the brands' own names, in English as both require ("Always write "Google Pay" in English"). */
export function methodLabel(method: PayMethod): string {
  switch (method) {
    case 'applePay':
      return 'Apple Pay';
    case 'googlePay':
      return 'Google Pay';
    case 'card':
      return O.payCard;
    default:
      return method satisfies never;
  }
}
