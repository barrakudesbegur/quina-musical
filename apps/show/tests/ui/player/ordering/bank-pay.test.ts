// Paying on Redsys (P6; apps/player/ordering/logic/bank-pay.ts; UX.md § 4.5, § 4.7, § 7.5), pure: who takes «Paga ara» at
// an event, the address the bank sends the player back to, what Bizum's answers and comandes's refusals mean here, where
// an order's payment stands (waiting in the bank's app, lapsed, failed, confirmed, late), the countdown's words, the
// number kept 12 h, and what the phone keeps of it (logic/persist.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIZUM_REQUEST_TTL_MS, type ComandesError } from '../../../../../../packages/comandes/index.ts';
import {
  CONFIRM_TIMEOUT_MS,
  PHONE_KEEP_MS,
  RETURN_KEEP_MS,
  bankRefusal,
  bankReference,
  bankReturnUrl,
  bankView,
  bizumMessage,
  bizumNext,
  browserInfo,
  clockText,
  keepsCards,
  keptCardExpiry,
  keptCardShort,
  keptCardSpoken,
  keptCardTitle,
  phoneKeptUntil,
  keptNext,
  keptRefusal,
  freshPhone,
  latestBankTry,
  minutesToSay,
  paidAfterWait,
  payWay,
  paysNow,
  secondsLeft,
} from '../../../../../player/ordering/logic/bank-pay.ts';
import { emptyOrderingData, eventData, readOrderingData, withBankReturn, withBizumPhone, withEventData } from '../../../../../player/ordering/logic/persist.ts';
import { O } from '../../../../../player/ordering/strings.ts';
import { AT, EVENT, awaitingWith, bankTry, order, problem } from './fixtures.ts';

const T0 = Date.parse(AT);
const PAID = { itemsCents: 1000, giveAwayCents: 0, dueCents: 1000, paidCents: 1000, balanceCents: 0, refundedCents: 0, pendingCents: 0, vat: [] };
const STRIPE = { publishableKey: 'pk_test_abc', livemode: false, captureMethod: 'automatic_async' as const };
const REDSYS = { livemode: false, bizumRequest: true };

test('who takes «Paga ara»: the bank where the event says so, Bizum first when it can, Stripe otherwise or after a fall back', () => {
  assert.deepEqual(payWay(null, false), { kind: 'none' });
  assert.deepEqual(payWay(EVENT, false), { kind: 'none' }, 'nobody takes payments: only «En rebre-ho»');
  assert.deepEqual(payWay({ ...EVENT, stripe: STRIPE }, false), { kind: 'stripe' });
  assert.deepEqual(payWay({ ...EVENT, stripe: STRIPE, redsys: REDSYS }, false), { kind: 'bank', bizum: true });
  assert.deepEqual(payWay({ ...EVENT, stripe: STRIPE, redsys: { livemode: true, bizumRequest: false } }, false), { kind: 'bank', bizum: false });
  assert.deepEqual(payWay({ ...EVENT, stripe: STRIPE, redsys: REDSYS }, true), { kind: 'stripe' }, '`paymentProviderChanged`');
  assert.deepEqual(payWay({ ...EVENT, redsys: REDSYS }, true), { kind: 'none' });
});

test('the return address: this page, its query kept, without its hash, a push’s order or an earlier return', () => {
  assert.equal(bankReturnUrl('https://quina.barrakudesbegur.org/26/#x'), 'https://quina.barrakudesbegur.org/26/');
  assert.equal(
    bankReturnUrl('http://localhost:5173/player/?demo=play&order=ord_1&payment=ko&orderId=ord_2&comandes=http%3A%2F%2Flocalhost%3A8710%2Fv1'),
    'http://localhost:5173/player/?demo=play&comandes=http%3A%2F%2Flocalhost%3A8710%2Fv1',
  );
});

test("Bizum's answers: wait for the app, go to Redsys's page, no Bizum there; one this version doesn't know waits", () => {
  const expiresAt = new Date(T0 + 240_000).toISOString();
  assert.deepEqual(bizumNext({ outcome: 'sent', paymentId: 'pay_1', amountCents: 500, currency: 'eur', expiresAt }), { kind: 'wait', paymentId: 'pay_1', expiresAtMs: T0 + 240_000 });
  assert.deepEqual(bizumNext({ outcome: 'redirect', reason: 'backup', redirect: { provider: 'redsys', paymentId: 'pay_1', url: 'https://bank.test/1', amountCents: 500, currency: 'eur' } }), {
    kind: 'leave',
    url: 'https://bank.test/1',
    bizum: true,
  });
  assert.deepEqual(bizumNext({ outcome: 'notBizum' }), { kind: 'notBizum' });
  assert.deepEqual(bizumNext({ outcome: 'unknown' }), { kind: 'wait', paymentId: null, expiresAtMs: null });
});

test('the refusals: too soon, too many tries, a bad number, Stripe instead, an order that moved on, no answer', () => {
  const of = (code: string, extra = {}) => bankRefusal((problem(code, extra) as unknown as { error: ComandesError }).error);
  assert.deepEqual(of('rateLimited', { retryAfterSeconds: 20 }), { kind: 'tooSoon', waitS: 20 }, 'a resend just after the last');
  assert.deepEqual(of('rateLimited', { retryAfterSeconds: 86_400 }), { kind: 'tooMany' }, 'three for this order');
  assert.deepEqual(of('rateLimited', { retryAfterSeconds: 21 }), { kind: 'tooMany' }, 'a limit per number or customer');
  assert.deepEqual(of('validation'), { kind: 'badNumber' });
  assert.deepEqual(of('paymentProviderChanged', { provider: 'stripe', reason: 'unavailable' }), { kind: 'providerChanged', reason: 'unavailable' });
  assert.deepEqual(of('paymentProviderChanged', { provider: 'stripe', reason: 'somethingNew' }), { kind: 'providerChanged', reason: 'switched' });
  assert.deepEqual(of('invalidTransition'), { kind: 'changed' });
  assert.deepEqual(of('notFound'), { kind: 'changed' });
  assert.deepEqual(of('internal'), { kind: 'failed' });
  assert.deepEqual(bankRefusal({ kind: 'network', reason: 'offline' }), { kind: 'notSent' });
  assert.equal(bizumMessage({ kind: 'notBizum' }), O.bizumNone);
  assert.equal(bizumMessage({ kind: 'tooSoon', waitS: 12 }), O.bizumTooSoon);
  assert.equal(bizumMessage({ kind: 'tooMany' }), O.bizumTooMany);
  assert.equal(bizumMessage({ kind: 'badNumber' }), O.bizumBadNumber);
  assert.equal(bizumMessage({ kind: 'failed' }), null, 'said as any payment that failed');
});

test('the latest try of the bank’s, and its reference; Stripe’s and the bar’s aren’t', () => {
  const bizum = bankTry('pay_1', 'failed', { redsysOrder: '000100000001', bizumRequest: true });
  const card = bankTry('pay_2', 'pending', { redsysOrder: '000100000002', createdAt: new Date(T0 + 1000).toISOString() });
  assert.equal(latestBankTry(awaitingWith(bizum, card))?.id, 'pay_2');
  assert.equal(bankReference(awaitingWith(bizum, card)), '000100000002');
  assert.equal(latestBankTry(awaitingWith(bankTry('pay_3', 'pending', { provider: undefined }))), null, 'absent: Stripe');
  assert.equal(latestBankTry(awaitingWith()), null);
});

test('a Bizum request waits until its deadline (the answer’s, else 4 minutes from the try), then lapses; rejected, it failed', () => {
  const asked = awaitingWith(bankTry('pay_1', 'pending', { bizumRequest: true }));
  const sent = { paymentId: 'pay_1', expiresAtMs: T0 + 200_000 };
  assert.deepEqual(bankView(asked, null, sent, T0), { kind: 'waiting', deadlineMs: T0 + 200_000 });
  assert.deepEqual(bankView(asked, null, null, T0), { kind: 'waiting', deadlineMs: T0 + BIZUM_REQUEST_TTL_MS }, 'after a reload');
  assert.deepEqual(bankView(asked, null, { paymentId: 'pay_0', expiresAtMs: T0 }, T0), { kind: 'waiting', deadlineMs: T0 + BIZUM_REQUEST_TTL_MS }, "another try's deadline");
  assert.deepEqual(bankView(asked, null, sent, T0 + 200_000), { kind: 'lapsed' });
  assert.deepEqual(bankView(awaitingWith(bankTry('pay_1', 'failed', { bizumRequest: true })), null, sent, T0), { kind: 'failed' });
});

test('back from the bank’s page: confirming for a minute, then late with its reference; `ko` or a failed try failed', () => {
  const tried = awaitingWith(bankTry('pay_1', 'pending', { redsysOrder: '000100000001' }));
  const back = { outcome: 'ok', atMs: T0 } as const;
  assert.equal(bankView(tried, null, null, T0), null, 'Back from the bank by the browser: nothing to say, the ways to pay');
  assert.deepEqual(bankView(tried, back, null, T0 + 1), { kind: 'confirming' });
  assert.deepEqual(bankView(tried, back, null, T0 + CONFIRM_TIMEOUT_MS), { kind: 'late', ref: '000100000001' });
  assert.deepEqual(bankView(tried, { outcome: 'ko', atMs: T0 }, null, T0), { kind: 'failed' });
  assert.deepEqual(bankView(awaitingWith(bankTry('pay_1', 'failed')), back, null, T0), { kind: 'failed' });
  assert.equal(bankView(order({ id: 'ord_7', status: 'placed', money: PAID }), back, null, T0), null, 'paid');
});

test('the pill says «Pagant» while the bank can still answer; paid after a wait plays the paid moment, never after a failure', () => {
  assert.equal(paysNow(null), false);
  assert.equal(paysNow({ kind: 'waiting', deadlineMs: T0 }), true);
  assert.equal(paysNow({ kind: 'confirming' }), true);
  assert.equal(paysNow({ kind: 'late', ref: null }), true);
  assert.equal(paysNow({ kind: 'lapsed' }), false);
  assert.equal(paysNow({ kind: 'failed' }), false);
  const paid = { status: 'placed', money: { balanceCents: 0 } } as Parameters<typeof paidAfterWait>[1];
  assert.equal(paidAfterWait({ kind: 'waiting', deadlineMs: T0 }, paid), true);
  assert.equal(paidAfterWait({ kind: 'lapsed' }, paid), true, 'approved late');
  assert.equal(paidAfterWait({ kind: 'failed' }, paid), false);
  assert.equal(paidAfterWait(null, paid), false);
  assert.equal(paidAfterWait({ kind: 'confirming' }, { ...paid, status: 'expired' }), false);
});

test('the countdown: «3:58», the minutes a screen reader hears', () => {
  assert.equal(secondsLeft(T0 + 238_000, T0), 238);
  assert.equal(secondsLeft(T0, T0 + 5000), 0);
  assert.equal(clockText(238), '3:58');
  assert.equal(clockText(9), '0:09');
  assert.deepEqual([240, 181, 180, 60, 1, 0].map(minutesToSay), [4, 4, 3, 1, 1, null]);
});

test('the number is kept 12 h, for every event; the returns half an hour; bad data is dropped', () => {
  const kept = { phone: '+34600000001', atMs: T0 };
  assert.equal(freshPhone(kept, T0 + PHONE_KEEP_MS), '+34600000001');
  assert.equal(freshPhone(kept, T0 + PHONE_KEEP_MS + 1), null);
  assert.equal(freshPhone(kept, T0 - 1), null, 'a clock set back');
  assert.equal(freshPhone(null, T0), null);
  // D632: until the event ends when that's sooner than 12 h.
  const ends = new Date(T0 + 3 * 3_600_000).toISOString();
  assert.equal(phoneKeptUntil(T0, ends), T0 + 3 * 3_600_000);
  assert.equal(phoneKeptUntil(T0, new Date(T0 + 20 * 3_600_000).toISOString()), T0 + PHONE_KEEP_MS, 'later than 12 h: 12 h');
  assert.equal(phoneKeptUntil(T0, new Date(T0 - 1000).toISOString()), T0 + PHONE_KEEP_MS, 'ended already: 12 h');
  assert.equal(phoneKeptUntil(T0, undefined), T0 + PHONE_KEEP_MS);
  const untilEnd = { phone: '+34600000001', atMs: T0, untilMs: T0 + 3 * 3_600_000 };
  assert.equal(freshPhone(untilEnd, T0 + 3 * 3_600_000), '+34600000001');
  assert.equal(freshPhone(untilEnd, T0 + 3 * 3_600_000 + 1), null, 'the event is over');
  assert.deepEqual(readOrderingData(JSON.stringify(withBizumPhone(emptyOrderingData(), untilEnd))).bizumPhone, untilEnd);
  let data = withBizumPhone(emptyOrderingData(), kept);
  data = withEventData(data, 'evt_1', { bankReturns: withBankReturn({}, 'ord_1', { outcome: 'ok', atMs: T0 }, T0) }, 1);
  const back = readOrderingData(JSON.stringify(data));
  assert.deepEqual(back.bizumPhone, kept);
  assert.deepEqual(eventData(back, 'evt_1').bankReturns, { ord_1: { outcome: 'ok', atMs: T0 } });
  // One about a card comandes was charging says so after a reload too: it's not a return from the bank's page.
  const charge = { ord_1: { outcome: 'ok', atMs: T0, charge: true } } as const;
  const charged = readOrderingData(JSON.stringify(withEventData(data, 'evt_1', { bankReturns: charge }, 1)));
  assert.deepEqual(eventData(charged, 'evt_1').bankReturns, charge);
  assert.deepEqual(withBankReturn({ ord_1: { outcome: 'ok', atMs: T0 } }, 'ord_2', { outcome: 'ko', atMs: T0 + RETURN_KEEP_MS + 1 }, T0 + RETURN_KEEP_MS + 1), {
    ord_2: { outcome: 'ko', atMs: T0 + RETURN_KEEP_MS + 1 },
  });
  assert.deepEqual(withBankReturn({ ord_1: { outcome: 'ok', atMs: T0 } }, 'ord_1', null, T0), {});
  const bad = readOrderingData('{"v":1,"bizumPhone":{"phone":"600","atMs":1},"events":{"e":{"bankReturns":{"a":{"outcome":"maybe","atMs":1},"b":{"outcome":"ok"}}}}}');
  assert.equal(bad.bizumPhone, null);
  assert.deepEqual(eventData(bad, 'e').bankReturns, {});
});

test('an order placed and left to pay («Paga-la ara»): its own tries say where it stands, never the ones from before it was switched', () => {
  const later = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
  const placed = (...payments: Record<string, unknown>[]) => order({ id: 'ord_7', status: 'placed', placedAt: later(5), payments });
  const before = bankTry('pay_1', 'failed', { bizumRequest: true });
  assert.equal(bankView(placed(before), null, null, T0), null, 'rejected before the switch: done with');
  assert.equal(bankView(placed(bankTry('pay_1', 'cancelled')), null, null, T0), null);
  const asked = placed(before, bankTry('pay_2', 'pending', { bizumRequest: true, createdAt: later(6) }));
  assert.deepEqual(bankView(asked, null, null, T0 + 6 * 60_000), { kind: 'waiting', deadlineMs: T0 + 6 * 60_000 + BIZUM_REQUEST_TTL_MS });
  assert.deepEqual(bankView(placed(bankTry('pay_2', 'pending', { createdAt: later(6) })), { outcome: 'ok', atMs: T0 + 7 * 60_000 }, null, T0 + 7 * 60_000), { kind: 'confirming' });
  assert.equal(bankView(order({ id: 'ord_7', status: 'handedOver', payments: [bankTry('pay_2', 'failed')] }), null, null, T0), null, 'over: nothing to say');
});

// ---- the card the bank keeps (Redsys pay-by-reference, comandes 18 Dec) ------------------------------------------------
test('cards kept only on a Redsys event with savedCards, never after a fall back to Stripe', () => {
  assert.equal(keepsCards({ redsys: { ...REDSYS, savedCards: true } }, false), true);
  assert.equal(keepsCards({ redsys: { ...REDSYS, savedCards: true } }, true), false);
  assert.equal(keepsCards({ redsys: { ...REDSYS, savedCards: false } }, false), false);
  assert.equal(keepsCards({ ...EVENT, stripe: STRIPE }, false), false);
  assert.equal(keepsCards(null, false), false);
});

test('the card’s words: its last digits, else its brand, else «la targeta desada»', () => {
  assert.equal(keptCardShort({ brand: 'visa', last4: '1234' }), '···1234');
  assert.equal(keptCardShort({ brand: 'visa' }), 'la Visa');
  assert.equal(keptCardShort({ brand: 'unknown' }), 'la targeta desada');
  // D632: heard after the button, which shows only the amount; the row's words; its expiry.
  assert.equal(O.withKept(keptCardSpoken({ brand: 'visa', last4: '4242' })), 'amb la targeta acabada en 4242');
  assert.equal(keptCardSpoken({ brand: 'mastercard', last4: '12' }), 'la Mastercard', 'not four digits: the brand');
  assert.equal(keptCardSpoken({}), 'la targeta desada');
  assert.deepEqual(keptCardTitle({ brand: 'visa', last4: '4242' }), { shown: '···4242', spoken: 'Visa acabada en 4242' });
  assert.equal(O.keptForgetLabel(keptCardTitle({ brand: 'visa', last4: '4242' }).spoken), 'Oblida la targeta: Visa acabada en 4242');
  assert.deepEqual(keptCardTitle({ brand: 'amex' }), { shown: 'American Express', spoken: 'American Express' });
  assert.deepEqual(keptCardTitle({ last4: '1234' }), { shown: '···1234', spoken: 'Targeta acabada en 1234' });
  assert.equal(keptCardExpiry('2029-12'), '12/29');
  assert.equal(keptCardExpiry('soon'), null);
});

test('3-D Secure’s browser data, from the player’s own browser', () => {
  assert.deepEqual(browserInfo({ language: 'ca-ES' }, { colorDepth: 30, width: 390, height: 844 }, { getTimezoneOffset: () => -60 }), {
    language: 'ca-ES',
    colorDepth: 30,
    screenWidth: 390,
    screenHeight: 844,
    timeZoneOffset: -60,
    javaEnabled: false,
  });
  const odd = browserInfo({ language: '' }, { colorDepth: 0, width: 0, height: 812.5 }, { getTimezoneOffset: () => 0 });
  const big = browserInfo({ language: 'ca' }, { colorDepth: 96, width: 200_000, height: 844 }, { getTimezoneOffset: () => 900 });
  assert.deepEqual([big.colorDepth, big.screenWidth, big.timeZoneOffset], [24, 390, 0], 'past comandes’s limits: the usual values');
  assert.deepEqual([odd.language, odd.colorDepth, odd.screenWidth, odd.screenHeight], ['ca', 24, 390, 844], 'never a value comandes would refuse');
});

test('a payment with the card kept: paid, the bank’s page, pending, refused; one it doesn’t know waits; its refusals', () => {
  const redirect = { provider: 'redsys' as const, paymentId: 'pay_1', url: 'https://bank.test/3ds', amountCents: 500, currency: 'eur' as const, expiresAt: AT };
  assert.deepEqual(keptNext({ outcome: 'paid', paymentId: 'pay_1', amountCents: 500, currency: 'eur' }), { kind: 'paid' });
  assert.deepEqual(keptNext({ outcome: 'confirm', redirect }), { kind: 'leave', url: 'https://bank.test/3ds' });
  assert.deepEqual(keptNext({ outcome: 'pending', paymentId: 'pay_1', amountCents: 500, currency: 'eur' }), { kind: 'pending' });
  assert.deepEqual(keptNext({ outcome: 'refused', forgotten: true }), { kind: 'refused', forgotten: true });
  assert.deepEqual(keptNext({ outcome: 'unknown' }), { kind: 'pending' });
  const refusal = (code: string, extra: Record<string, unknown> = {}): ComandesError => problem(code, extra).error as ComandesError;
  assert.deepEqual(keptRefusal(refusal('notFound')), { kind: 'noCard', off: false });
  assert.deepEqual(keptRefusal(refusal('featureDisabled', { feature: 'savedCards' })), { kind: 'noCard', off: true });
  assert.deepEqual(keptRefusal(refusal('paymentProviderChanged', { provider: 'stripe', reason: 'switched' })), { kind: 'providerChanged', reason: 'switched' });
  assert.deepEqual(keptRefusal(refusal('invalidTransition')), { kind: 'changed' });
  for (const code of ['amountTooLow', 'eventNotOpen', 'validation', 'idempotencyKeyReused', 'rateLimited']) assert.deepEqual(keptRefusal(refusal(code, { retryAfterSeconds: 5 })), { kind: 'failed' }, code);
  assert.deepEqual(keptRefusal({ kind: 'network', reason: 'offline' }), { kind: 'notSent' });
  assert.deepEqual(keptRefusal({ kind: 'badResponse', status: 200, message: 'x' }), { kind: 'failed' });
});
