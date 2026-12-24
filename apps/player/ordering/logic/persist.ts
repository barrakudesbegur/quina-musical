// What ordering keeps on the phone (UX.md § 1.3 "Remember everything", § 6), in localStorage under its own key: per
// comandes event, the customer (token, id and proof), the cart, the order attempt's idempotency key and the order paid now
// whose payment the cart waits for; and, for every event, the player's last checkout choices (the handover, the name),
// the way they last paid (a wallet, Bizum, «Targeta», «Efectiu» or «Datàfon», D500) and the Bizum number (P6: per phone, kept 12 h once Bizum has seen it); per event, a return from the bank's page per order. A cart from the
// «Assaig» rehearsal never shows on the night: each event has its own (D404). The token also has a cookie copy
// (token-cookie.ts); where to bring an order (a table or a place) is the player's data (logic/storage.ts, logic/table.ts).
// Pure: the JSON in and out; the store does the I/O.
import { CUSTOMER_PROOF_PATTERN } from '../../../../packages/comandes/customer-proof.ts';
import { isCustomerToken, type CustomerToken } from '../../../../packages/comandes/index.ts';
import { isCartLine, type CartLine } from './cart.ts';
import { RETURN_KEEP_MS, type BankReturn, type KeptPhone } from './bank-pay.ts';
import { isPayChoice, type PayChoice } from './pay-method.ts';
import type { Attempt } from './place.ts';

export const ORDERING_KEY = 'quina.ordering.v1';
const VERSION = 1;
/** Events kept at once (the oldest used goes first). */
export const MAX_EVENTS = 3;

/** How the player last wanted it: the Cistella starts from these. */
export interface CheckoutChoices {
  /** «Te la portem» (to the saved table or place) or «A la barra» (UX.md Q12's (a)). */
  readonly handover: 'delivery' | 'pickup';
  /** The last name given («Com et cridem?»). */
  readonly name: string;
}

/** UX.md Q4's (a): «Te la portem» first. How they pay is `payChoice`, beside it (a phone's old `payment` is ignored). */
export const DEFAULT_CHECKOUT: CheckoutChoices = Object.freeze({ handover: 'delivery', name: '' });

export interface KeptCustomer {
  readonly token: CustomerToken;
  readonly customerId: string | null;
  /**
   * comandes's proof of `customerId` for quina's cloud (push subscriptions send it, never the token). Null on a phone
   * from before proofs, or with no id yet: the store asks comandes for it (`GET …/customers/me`).
   */
  readonly customerProof: string | null;
}

/** A kept proof, if it has a proof's shape and an id to go with. */
export function keptProof(customerId: string | null, proof: unknown): string | null {
  return customerId !== null && typeof proof === 'string' && CUSTOMER_PROOF_PATTERN.test(proof) ? proof : null;
}

/** An order paid now whose payment is pending: the cart it was made from stays until it's placed. */
export interface AwaitingPayment {
  readonly orderId: string;
  /** The cart's fingerprint when it was placed (a cart changed since is kept). */
  readonly fingerprint: string;
}

export interface EventData {
  readonly customer: KeptCustomer | null;
  readonly cart: readonly CartLine[];
  readonly attempt: Attempt | null;
  readonly awaiting: AwaitingPayment | null;
  /**
   * Returns from the bank's page by order (`?payment=ok|ko`), so «Confirmant el pagament…» and its 60 s survive a reload
   * of the cleaned address; forgotten once the order is paid or closed, or after RETURN_KEEP_MS.
   */
  readonly bankReturns: Readonly<Record<string, BankReturn>>;
  /** When it was last changed: the oldest event goes first past MAX_EVENTS. */
  readonly usedAtMs: number;
}

export interface OrderingData {
  readonly v: typeof VERSION;
  readonly checkout: CheckoutChoices;
  /**
   * «Com pagues?»'s way last used on this phone, for every event (D500; the user, 18 Dec: "last method used has
   * preference to be preselected, of course"); null: none yet, so Bizum, else the first (logic/pay-method.ts
   * `shownChoice`, which also skips one not offered here). Read from a phone's older `payMethod` too.
   */
  readonly payChoice: PayChoice | null;
  /**
   * The Bizum number (P6), on this phone for every event, from when Bizum saw it (`sent` or `redirect`): kept 12 h
   * (logic/bank-pay.ts `freshPhone`), dropped by «Oblida'l» and «Esborrar dades».
   */
  readonly bizumPhone: KeptPhone | null;
  readonly events: Readonly<Record<string, EventData>>;
}

export const EMPTY_EVENT: EventData = Object.freeze({ customer: null, cart: [], attempt: null, awaiting: null, bankReturns: {}, usedAtMs: 0 });
export const emptyOrderingData = (): OrderingData => ({ v: VERSION, checkout: DEFAULT_CHECKOUT, payChoice: null, bizumPhone: null, events: {} });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.slice(0, max) : '');

function readCheckout(value: unknown): CheckoutChoices {
  if (!isRecord(value)) return DEFAULT_CHECKOUT;
  const { handover, name } = value;
  return {
    // Before the table map a delivery was `table` or `place` (where to is now the player's data): both read as delivery.
    handover: handover === 'pickup' ? 'pickup' : 'delivery',
    name: text(name, 40),
  };
}

function readCustomer(value: unknown): KeptCustomer | null {
  if (!isRecord(value)) return null;
  const { token, customerId, customerProof } = value;
  if (typeof token !== 'string' || !isCustomerToken(token)) return null;
  const id = typeof customerId === 'string' && customerId !== '' ? customerId : null;
  return { token, customerId: id, customerProof: keptProof(id, customerProof) };
}

function readAttempt(value: unknown): Attempt | null {
  if (!isRecord(value)) return null;
  const { key, fingerprint } = value;
  return typeof key === 'string' && key !== '' && typeof fingerprint === 'string' ? { key, fingerprint } : null;
}

function readAwaiting(value: unknown): AwaitingPayment | null {
  if (!isRecord(value)) return null;
  const { orderId, fingerprint } = value;
  return typeof orderId === 'string' && orderId !== '' && typeof fingerprint === 'string' ? { orderId, fingerprint } : null;
}

function readReturns(value: unknown): Record<string, BankReturn> {
  const returns: Record<string, BankReturn> = {};
  if (!isRecord(value)) return returns;
  for (const [orderId, record] of Object.entries(value)) {
    if (!isRecord(record)) continue;
    const { outcome, atMs, charge } = record;
    if ((outcome === 'ok' || outcome === 'ko') && typeof atMs === 'number' && Number.isFinite(atMs)) {
      returns[orderId] = charge === true ? { outcome, atMs, charge } : { outcome, atMs };
    }
  }
  return returns;
}

function readPhone(value: unknown): KeptPhone | null {
  if (!isRecord(value)) return null;
  const { phone, atMs, untilMs } = value;
  if (typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/u.test(phone) || typeof atMs !== 'number' || !Number.isFinite(atMs)) return null;
  return typeof untilMs === 'number' && Number.isFinite(untilMs) ? { phone, atMs, untilMs } : { phone, atMs };
}

function readEvent(value: unknown): EventData | null {
  if (!isRecord(value)) return null;
  const cart = Array.isArray(value['cart']) ? value['cart'].filter(isCartLine) : [];
  const usedAtMs = value['usedAtMs'];
  return {
    customer: readCustomer(value['customer']),
    cart,
    attempt: readAttempt(value['attempt']),
    awaiting: readAwaiting(value['awaiting']),
    bankReturns: readReturns(value['bankReturns']),
    usedAtMs: typeof usedAtMs === 'number' && Number.isFinite(usedAtMs) ? usedAtMs : 0,
  };
}

/** Kept data read back; anything unreadable starts empty (a bad event or line is dropped on its own). */
export function readOrderingData(raw: string | null): OrderingData {
  if (raw === null) return emptyOrderingData();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return emptyOrderingData();
  }
  if (!isRecord(json) || json['v'] !== VERSION) return emptyOrderingData();
  const events: Record<string, EventData> = {};
  const kept = json['events'];
  if (isRecord(kept)) {
    for (const [eventId, value] of Object.entries(kept)) {
      const event = readEvent(value);
      if (event !== null) events[eventId] = event;
    }
  }
  const choice = json['payChoice'] ?? json['payMethod'];
  return { v: VERSION, checkout: readCheckout(json['checkout']), payChoice: isPayChoice(choice) ? choice : null, bizumPhone: readPhone(json['bizumPhone']), events };
}

/** One event's data. */
export function eventData(data: OrderingData, eventId: string): EventData {
  return data.events[eventId] ?? EMPTY_EVENT;
}

/** `patch` into one event (now its latest use), the oldest events going first past MAX_EVENTS. */
export function withEventData(data: OrderingData, eventId: string, patch: Partial<Omit<EventData, 'usedAtMs'>>, nowMs: number): OrderingData {
  const next: EventData = { ...eventData(data, eventId), ...patch, usedAtMs: nowMs };
  const entries = Object.entries({ ...data.events, [eventId]: next })
    .toSorted(([, a], [, b]) => b.usedAtMs - a.usedAtMs)
    .slice(0, MAX_EVENTS);
  return { ...data, events: Object.fromEntries(entries) };
}

export function withCheckout(data: OrderingData, patch: Partial<CheckoutChoices>): OrderingData {
  return { ...data, checkout: { ...data.checkout, ...patch } };
}

export function withPayChoice(data: OrderingData, payChoice: PayChoice | null): OrderingData {
  return { ...data, payChoice };
}

/** The Bizum number kept (or dropped: null), for every event. */
export function withBizumPhone(data: OrderingData, bizumPhone: KeptPhone | null): OrderingData {
  return { ...data, bizumPhone };
}

/** An order's return from the bank's page kept (or forgotten: null), the ones older than RETURN_KEEP_MS dropped. */
export function withBankReturn(returns: Readonly<Record<string, BankReturn>>, orderId: string, record: BankReturn | null, nowMs: number): Record<string, BankReturn> {
  const next: Record<string, BankReturn> = {};
  for (const [id, kept] of Object.entries(returns)) if (id !== orderId && nowMs - kept.atMs <= RETURN_KEEP_MS) next[id] = kept;
  if (record !== null) next[orderId] = record;
  return next;
}
