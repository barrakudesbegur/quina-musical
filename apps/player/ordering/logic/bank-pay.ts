// Paying on Redsys (Banc Sabadell; comandes ADR 0017, docs/plan-bizum-rtp.md; UX.md § 4.5, § 4.7, § 7.5), pure: which way
// paying now takes at an event (Stripe on this page as before, the bank's page, or Bizum from this page first), where the
// bank's page sends the player back, what Bizum's answer means, where an order's payment stands after a Bizum request
// or a return from the bank's page (waiting in the bank's app, not accepted in time, failed, being confirmed, late), the
// countdown's words, whether the live order pill says «Pagant», and the card Redsys keeps for later payments
// (pay-by-reference, comandes 18 Dec: whether it's offered, its words, the browser data for 3-D Secure, what a payment
// with it answered). The store and the screens do the I/O.
import {
  BIZUM_REQUEST_TTL_MS,
  type BizumRequest,
  type BrowserInfo,
  type ComandesError,
  type Order,
  type PublicEvent,
  type SavedCard,
  type SavedCardPayment,
} from '../../../../packages/comandes/index.ts';
import { O } from '../strings.ts';
import { beingCharged, owesPlaced } from './orders.ts';

// ---- which way pays ----------------------------------------------------------------------------------------------

/**
 * Who takes a payment now at this event:
 * - `stripe`: Stripe.js on this page, exactly as before (no `event.redsys`, or this phone fell back after
 *   `paymentProviderChanged`);
 * - `bank`: the order goes to Redsys (`paymentProvider: 'redsys'`); `bizum`: Bizum from this page first
 *   (`redsys.bizumRequest`), the card on the bank's page under it; else the bank's page alone (card or Bizum there);
 * - `none`: nobody takes payments now: only «Efectiu» and «Datàfon».
 */
export type PayWay = { readonly kind: 'stripe' } | { readonly kind: 'bank'; readonly bizum: boolean } | { readonly kind: 'none' };

export const NO_WAY: PayWay = Object.freeze({ kind: 'none' });

/** The way for `event` now (a manager can switch it live: read it at each tap). `fellBack`: comandes said to pay with Stripe. */
export function payWay(event: Pick<PublicEvent, 'stripe' | 'redsys'> | null, fellBack: boolean): PayWay {
  if (event === null) return NO_WAY;
  if (!fellBack && event.redsys !== undefined) return { kind: 'bank', bizum: event.redsys.bizumRequest };
  return event.stripe === undefined ? NO_WAY : { kind: 'stripe' };
}

/** The query parameters a return from the bank's page (and a push's link) adds: never sent back to it. */
export const RETURN_PARAMS = ['payment', 'orderId', 'order'] as const;

/**
 * Where the bank's page sends the player back: this page's address without its hash or an earlier return's (or a
 * push's) parameters. comandes keeps its query and adds `payment=ok|ko` and `orderId`, so a development page keeps its
 * `?demo=…&comandes=…`.
 */
export function bankReturnUrl(href: string): string {
  const url = new URL(href);
  url.hash = '';
  for (const name of RETURN_PARAMS) url.searchParams.delete(name);
  return url.href;
}

// ---- what comandes answered ----------------------------------------------------------------------------------------

/**
 * What the phone does next after asking for Bizum (or a try on the bank's page):
 * - `wait`: the request is in the player's bank app: the order's page waits (`paymentId` and `expiresAtMs`: the
 *   try and Bizum's deadline, null when the answer didn't say);
 * - `leave`: to `url` in this tab (Redsys's page; `bizum`: on Bizum, «Obrint Bizum…»);
 * - `notBizum`, `tooSoon` (another request goes in `waitS` seconds), `tooMany` (a real limit: the card), `badNumber`:
 *   said in the Bizum panel, nothing else changes;
 * - `providerChanged`: nothing was created; pay with Stripe on this page (`switched`: read the event again);
 * - `changed`: the order isn't waiting for a payment any more (paid at the bar, expired), or owes another amount: read it again;
 * - `charging`: a card is being charged for it already, and nobody knows yet: its page waits, never paying again;
 * - `notSent`, `failed`: no answer, or one this phone can't use («Torna-ho a provar»).
 */
export type BankNext =
  | { readonly kind: 'wait'; readonly paymentId: string | null; readonly expiresAtMs: number | null }
  | { readonly kind: 'leave'; readonly url: string; readonly bizum: boolean }
  | { readonly kind: 'notBizum' }
  | { readonly kind: 'tooSoon'; readonly waitS: number }
  | { readonly kind: 'tooMany' }
  | { readonly kind: 'badNumber' }
  | { readonly kind: 'providerChanged'; readonly reason: 'switched' | 'unavailable' }
  | { readonly kind: 'changed' }
  | { readonly kind: 'charging' }
  | { readonly kind: 'notSent' }
  | { readonly kind: 'failed' };

/** Bizum's answer to a request (`POST …/bizum-request`). An outcome this client doesn't know waits like `sent`: the order's page shows what's true. */
export function bizumNext(answer: BizumRequest): BankNext {
  switch (answer.outcome) {
    case 'sent': {
      const at = Date.parse(answer.expiresAt);
      return { kind: 'wait', paymentId: answer.paymentId, expiresAtMs: Number.isFinite(at) ? at : null };
    }
    case 'redirect':
      return { kind: 'leave', url: answer.redirect.url, bizum: true };
    case 'notBizum':
      return { kind: 'notBizum' };
    case 'unknown':
      return { kind: 'wait', paymentId: null, expiresAtMs: null };
    default:
      return answer satisfies never;
  }
}

/**
 * The longest wait a refused request is asked to try again after: Bizum's resend gap, 20 s (comandes `BIZUM_LIMITS`
 * `resendAfterMs`). Its real limits (3 per order, per customer and per number) answer with minutes or hours.
 */
export const RESEND_WAIT_S = 20;

/**
 * A refused request for Bizum or for a try on the bank's page: `rateLimited` (a resend within 20 s of the last, or
 * Bizum's limits: 3 per order, per number and per customer; `retryAfterSeconds` tells them apart) and `validation` (not a mobile) are the panel's; a reason this
 * version doesn't know reads as `switched`, which reads the event again (comandes's own rule).
 */
export function bankRefusal(error: ComandesError): BankNext {
  switch (error.kind) {
    case 'network':
      return { kind: 'notSent' };
    case 'aborted':
    case 'badResponse':
      return { kind: 'failed' };
    case 'problem': {
      const { problem } = error;
      if (problem.code === 'rateLimited') return problem.retryAfterSeconds <= RESEND_WAIT_S ? { kind: 'tooSoon', waitS: problem.retryAfterSeconds } : { kind: 'tooMany' };
      if (problem.code === 'validation') return { kind: 'badNumber' };
      if (problem.code === 'paymentProviderChanged') return { kind: 'providerChanged', reason: problem.reason === 'unavailable' ? 'unavailable' : 'switched' };
      if (problem.code === 'conflict') return { kind: 'charging' };
      return problem.code === 'invalidTransition' || problem.code === 'notFound' || problem.code === 'amountChanged' ? { kind: 'changed' } : { kind: 'failed' };
    }
    default:
      return error satisfies never;
  }
}

/** What the Bizum panel says for an answer that stays on the page (`role="alert"`), or null. */
export function bizumMessage(next: BankNext): string | null {
  switch (next.kind) {
    case 'notBizum':
      return O.bizumNone;
    case 'tooSoon':
      return O.bizumTooSoon;
    case 'tooMany':
      return O.bizumTooMany;
    case 'badNumber':
      return O.bizumBadNumber;
    case 'wait':
    case 'leave':
    case 'providerChanged':
    case 'changed':
    case 'charging':
    case 'notSent':
    case 'failed':
      return null;
    default:
      return next satisfies never;
  }
}

// ---- where an order's payment stands -------------------------------------------------------------------------------

type PhonePayment = Extract<Order['payments'][number], { method: 'customerPhone' }>;

/** The order's latest payment on the player's phone if it's a bank's (Redsys's or PAYCOMET's), else null. */
export function latestBankTry(order: Pick<Order, 'payments'>): PhonePayment | null {
  let latest: PhonePayment | null = null;
  for (const payment of order.payments) {
    if (payment.method !== 'customerPhone') continue;
    if (latest === null || payment.createdAt >= latest.createdAt) latest = payment;
  }
  return latest !== null && (latest.provider === 'redsys' || latest.provider === 'paycomet') ? latest : null;
}

/** The bank's reference of the latest try («Ref. …»: a manager finds it in Redsys's admin), or null. */
export function bankReference(order: Pick<Order, 'payments'>): string | null {
  const latest = latestBankTry(order);
  return latest?.redsysOrder ?? latest?.paycometOrder ?? null;
}

/** A return from the bank's page (`?payment=ok|ko&orderId=…`), kept with the order (logic/persist.ts) so a reload still knows. */
export interface BankReturn {
  readonly outcome: 'ok' | 'ko';
  readonly atMs: number;
  /** It's about a card comandes is charging itself, not a return from the bank's page. */
  readonly charge?: true;
}

/**
 * How long a card's own record (`charge`) counts by itself: enough to read the order again. From then on the order says how
 * the charge stands (`beingCharged`), and once it no longer does, the record has nothing left to say.
 */
export const CHARGE_RECORD_MS = 10_000;

/** How long «Confirmant el pagament…» waits before it says the payment hasn't arrived. */
export const CONFIRM_TIMEOUT_MS = 60_000;
/** A return is kept while its order could still be paid (15 minutes to pay, and some slack). */
export const RETURN_KEEP_MS = 30 * 60_000;

/** The answer to the last Bizum request this phone sent for an order: its payment and deadline («Tens 3:58»). */
export interface BizumSent {
  /** The try's payment id (the answer's `paymentId`), null when the answer didn't say. */
  readonly paymentId: string | null;
  /** Bizum's deadline from the answer, or null (then the request's `createdAt` + 4 min). */
  readonly expiresAtMs: number | null;
}

/**
 * Where the payment of an order awaiting it (or placed and left to pay, paid from the phone meanwhile) stands, as the Order page shows it (null: nothing to say, the usual «Pendent
 * de pagar» and the ways to pay):
 * - `waiting`: a Bizum request in the player's bank app, until `deadlineMs`;
 * - `lapsed`: no answer within Bizum's 4 minutes (comandes fails it shortly; a late approval still pays);
 * - `failed`: rejected in the app, `payment=ko`, or the bank's try failed;
 * - `confirming`: back from the bank's page with `payment=ok`, until comandes says it's paid; or a card is being charged
 *   for it and nobody knows yet (`beingCharged`), however long that takes: comandes settles it;
 * - `late`: still not, 60 s on (`ref`: the bank's reference).
 */
export type BankView =
  | { readonly kind: 'waiting'; readonly deadlineMs: number }
  | { readonly kind: 'lapsed' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'confirming' }
  | { readonly kind: 'late'; readonly ref: string | null };

export function bankView(order: Pick<Order, 'status' | 'payments' | 'placedAt' | 'money'> | null, kept: BankReturn | null, sent: BizumSent | null, nowMs: number): BankView | null {
  const back = order !== null && kept?.charge === true && nowMs - kept.atMs >= CHARGE_RECORD_MS ? null : kept;
  const confirming = (record: BankReturn): BankView =>
    nowMs - record.atMs >= CONFIRM_TIMEOUT_MS ? { kind: 'late', ref: order === null ? null : bankReference(order) } : { kind: 'confirming' };
  if (order === null) return back === null ? null : back.outcome === 'ko' ? { kind: 'failed' } : confirming(back);
  const placed = owesPlaced(order);
  if (order.status !== 'awaitingPayment' && !placed) return null;
  if (beingCharged(order)) return { kind: 'confirming' };
  // On an order placed already («Paga-la ara»), only the tries made since: the ones from before it was switched to pay at
  // the handover are done with.
  const tried = latestBankTry(order);
  const latest = placed && tried !== null && order.placedAt !== undefined && tried.createdAt < order.placedAt ? null : tried;
  // The latest try is a Bizum request: a return from the bank's page is older (the store forgets it when one is sent).
  if (latest !== null && latest.bizumRequest === true) {
    if (latest.status === 'failed') return { kind: 'failed' };
    if (latest.status === 'pending') {
      const deadlineMs = bizumDeadline(latest, sent);
      return nowMs < deadlineMs ? { kind: 'waiting', deadlineMs } : { kind: 'lapsed' };
    }
  }
  if (back !== null) return back.outcome === 'ko' || latest?.status === 'failed' ? { kind: 'failed' } : confirming(back);
  return latest?.status === 'failed' ? { kind: 'failed' } : null;
}

/** Bizum's deadline for a request: the answer's when this phone has it for that very try, else its `createdAt` + 4 min. */
export function bizumDeadline(request: Pick<PhonePayment, 'id' | 'createdAt'>, sent: BizumSent | null): number {
  if (sent !== null && sent.expiresAtMs !== null && sent.paymentId === request.id) return sent.expiresAtMs;
  const made = Date.parse(request.createdAt);
  return (Number.isFinite(made) ? made : 0) + BIZUM_REQUEST_TTL_MS;
}

/** The live order pill says «Pagant» (orange, panning stripes) while a request waits or the bank's payment is confirmed, never «Per pagar». */
export function paysNow(view: BankView | null): boolean {
  return view !== null && (view.kind === 'waiting' || view.kind === 'confirming' || view.kind === 'late');
}

/** The order's payment just came through after a wait this page showed (the usual paid moment: stamp, cue, buzz). */
export function paidAfterWait(before: BankView | null, order: Pick<Order, 'status' | 'money'>): boolean {
  if (before === null || before.kind === 'failed') return false;
  return order.status !== 'awaitingPayment' && order.status !== 'cancelled' && order.status !== 'expired' && order.money.balanceCents === 0;
}

// ---- the countdown ----------------------------------------------------------------------------------------------

/** Whole seconds left until `deadlineMs`, at least 0. */
export function secondsLeft(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

/** «3:58». */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

/** The whole minutes a screen reader is told («Tens 3 minuts»), once each: 4, 3, 2, 1, then nothing. */
export function minutesToSay(seconds: number): number | null {
  return seconds <= 0 ? null : Math.ceil(seconds / 60);
}

// ---- the number kept on the phone ------------------------------------------------------------------------------------

/**
 * The longest the phone keeps the Bizum number once Bizum has seen it (`sent` or `redirect`): the night, so the next
 * round is one tap. It's what the player typed, kept to pay again, so it needs no consent or notice for a few hours
 * (comandes c10bae0, D632: Article 29 Working Party, Opinion 04/2012; the privacy notice says it); a bin on the kept
 * number's row forgets it, and it's never sent anywhere but to pay.
 */
export const PHONE_KEEP_MS = 12 * 60 * 60_000;

export interface KeptPhone {
  /** E.164 (packages/comandes `bizumPhone`). */
  readonly phone: string;
  readonly atMs: number;
  /** Kept until then (`phoneKeptUntil`); absent on a number kept before D632: `atMs` + 12 h. */
  readonly untilMs?: number;
}

/**
 * Until when a number kept now is kept (comandes c10bae0 `rememberUntil`): the event's end (`endsAt`) when that comes
 * sooner than 12 h, else 12 h on.
 */
export function phoneKeptUntil(nowMs: number, endsAt: string | undefined): number {
  const cap = nowMs + PHONE_KEEP_MS;
  const end = endsAt === undefined ? Number.NaN : Date.parse(endsAt);
  return Number.isFinite(end) && end > nowMs && end < cap ? end : cap;
}

/** The number kept, while it's fresh (until its `untilMs`, 12 h at most; a clock set back counts as stale). */
export function freshPhone(kept: KeptPhone | null, nowMs: number): string | null {
  if (kept === null || nowMs < kept.atMs) return null;
  const until = Math.min(kept.untilMs ?? Number.POSITIVE_INFINITY, kept.atMs + PHONE_KEEP_MS);
  return nowMs > until ? null : kept.phone;
}

// ---- the card kept at the bank (pay-by-reference) --------------------------------------------------------------------

/**
 * Whether «Recorda-la per a la propera» and paying with the card kept are offered now: the event pays on Redsys with
 * `savedCards` on, and this phone didn't fall back to Stripe. Comandes controls this for both apps.
 */
export function keepsCards(event: Pick<PublicEvent, 'redsys'> | null, fellBack: boolean): boolean {
  return !fellBack && event?.redsys?.savedCards === true;
}

const BRAND_NAMES: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
};

/** The card's last four digits when comandes sent four digits, else null. */
function lastFour(card: Pick<SavedCard, 'last4'>): string | null {
  return card.last4 !== undefined && /^\d{4}$/u.test(card.last4) ? card.last4 : null;
}

/**
 * The card kept as a screen reader hears it, and after the order button's words (D632, comandes c10bae0: the button
 * shows only «Demanar i pagar 2,50 €»): «la targeta acabada en 1234», else «la Visa», else «la targeta desada».
 */
export function keptCardSpoken(card: Pick<SavedCard, 'brand' | 'last4'>): string {
  const last = lastFour(card);
  return last === null ? keptCardShort(card) : `la targeta acabada en ${last}`;
}

/** The kept card's row (D632): «···1234» beside its brand's picture, else the brand, else «Targeta desada»; spoken «Visa acabada en 1234». */
export function keptCardTitle(card: Pick<SavedCard, 'brand' | 'last4'>): { readonly shown: string; readonly spoken: string } {
  const last = lastFour(card);
  const brand = card.brand === undefined ? undefined : BRAND_NAMES[card.brand];
  const named = brand ?? 'Targeta desada';
  return last === null ? { shown: named, spoken: named } : { shown: `···${last}`, spoken: `${brand ?? 'Targeta'} acabada en ${last}` };
}

/** Its last month as the card shows it: `2029-12` is «12/29» (null when comandes sent something else). */
export function keptCardExpiry(expiry: string): string | null {
  const match = /^(\d{4})-(\d{2})$/u.exec(expiry);
  return match === null ? null : `${match[2] ?? ''}/${(match[1] ?? '').slice(-2)}`;
}

/**
 * The card kept, short, for the button's «amb …» («12,50 € amb ···1234»): its last digits, else its brand («la Visa»),
 * else «la targeta desada» (comandes's words).
 */
export function keptCardShort(card: Pick<SavedCard, 'brand' | 'last4'>): string {
  const last = lastFour(card);
  if (last !== null) return `···${last}`;
  const brand = card.brand === undefined ? undefined : BRAND_NAMES[card.brand];
  return brand === undefined ? 'la targeta desada' : `la ${brand}`;
}

/** What 3-D Secure asks of the player's own browser (comandes's `BrowserInfo`), read where the player pays. */
export function browserInfo(
  nav: Pick<Navigator, 'language'>,
  shown: Pick<Screen, 'colorDepth' | 'width' | 'height'>,
  now: Pick<Date, 'getTimezoneOffset'> = new Date(),
): BrowserInfo {
  // Within comandes's limits (BrowserInfo), else a phone's usual value: a browser's odd one never refuses the payment.
  const whole = (value: number, fallback: number, max: number): number => (Number.isInteger(value) && value >= 1 && value <= max ? value : fallback);
  const offset = now.getTimezoneOffset();
  return {
    language: nav.language === '' ? 'ca' : nav.language.slice(0, 35),
    colorDepth: whole(shown.colorDepth, 24, 64),
    screenWidth: whole(shown.width, 390, 100_000),
    screenHeight: whole(shown.height, 844, 100_000),
    timeZoneOffset: Number.isInteger(offset) && Math.abs(offset) <= 840 ? offset : 0,
    javaEnabled: false,
  };
}

/**
 * What the phone does after paying with the card kept:
 * - `paid`: it went through;
 * - `leave`: the bank's 3-D Secure, at `url` in this tab (it comes back with `payment=ok|ko`);
 * - `pending`: the bank hasn't said: the order's page waits for it («Confirmant el pagament…»), never charging again;
 * - `refused`: the bank refused it (`forgotten`: the card was dropped too): offer the bank's page;
 * - `noCard`: no card kept any more (`notFound`), or cards aren't kept now (`featureDisabled`): hide it, the bank's page;
 * - `providerChanged`, `changed`, `notSent`, `failed`: as for the bank's page (`BankNext`).
 */
export type KeptNext =
  | { readonly kind: 'paid' }
  | { readonly kind: 'leave'; readonly url: string }
  | { readonly kind: 'pending' }
  | { readonly kind: 'refused'; readonly forgotten: boolean }
  | { readonly kind: 'noCard'; readonly off: boolean }
  | { readonly kind: 'providerChanged'; readonly reason: 'switched' | 'unavailable' }
  | { readonly kind: 'changed' }
  | { readonly kind: 'notSent' }
  | { readonly kind: 'failed' };

/** comandes's answer to a payment with the card kept. An outcome this client doesn't know waits like `pending`: the order's page shows what's true. */
export function keptNext(answer: SavedCardPayment): KeptNext {
  switch (answer.outcome) {
    case 'paid':
      return { kind: 'paid' };
    case 'confirm':
      return { kind: 'leave', url: answer.redirect.url };
    case 'pending':
    case 'unknown':
      return { kind: 'pending' };
    case 'refused':
      return { kind: 'refused', forgotten: answer.forgotten };
    default:
      return answer satisfies never;
  }
}

/** A payment with the card kept refused by comandes: no card (`notFound`, `featureDisabled`), else as the bank's page's refusals. */
export function keptRefusal(error: ComandesError): KeptNext {
  if (error.kind === 'problem' && (error.problem.code === 'notFound' || error.problem.code === 'featureDisabled')) {
    return { kind: 'noCard', off: error.problem.code === 'featureDisabled' };
  }
  const next = bankRefusal(error);
  // A card is being charged for it already: as if this one hadn't been answered.
  if (next.kind === 'charging') return { kind: 'pending' };
  return next.kind === 'providerChanged' || next.kind === 'changed' || next.kind === 'notSent' ? next : { kind: 'failed' };
}
