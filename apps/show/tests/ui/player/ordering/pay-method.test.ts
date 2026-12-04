// How the player pays now (apps/player/ordering/logic/pay-method.ts; UX.md § 4.5, § 7.1): which of Apple Pay, Google
// Pay and «Targeta» «Com pagues?» lists (a wallet only where its element said it works), the default (Apple Pay, else
// Google Pay, else the card; none while a wallet that could win hasn't answered), the player's pick kept while it's
// offered, and the names as the brands write them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALLET_KINDS,
  WALLETS_UNKNOWN,
  availabilityFrom,
  availabilityFromReady,
  defaultMethod,
  isPayMethod,
  methodLabel,
  offeredMethods,
  shownMethod,
  walletsSettled,
  type WalletAvailability,
} from '../../../../../player/ordering/logic/pay-method.ts';

const av = (applePay: WalletAvailability['applePay'], googlePay: WalletAvailability['googlePay']): WalletAvailability => ({ applePay, googlePay });

test("a wallet's element reports: that wallet works here, or it doesn't (none reported, or another one)", () => {
  assert.equal(availabilityFrom('applePay', { applePay: { available: true } }), 'yes');
  assert.equal(availabilityFrom('applePay', { applePay: { available: false }, googlePay: { available: true } }), 'no');
  assert.equal(availabilityFrom('googlePay', { googlePay: { available: true } }), 'yes');
  assert.equal(availabilityFrom('googlePay', undefined), 'no', 'no wallet at all: Stripe reports nothing');
  assert.equal(availabilityFrom('googlePay', null), 'no');
  assert.equal(availabilityFrom('googlePay', {}), 'no');
});

test("a wallet's element at `ready` (its `availablePaymentMethods`): the wallet could show, or not", () => {
  assert.equal(availabilityFromReady('applePay', { applePay: true, googlePay: false }), 'yes');
  assert.equal(availabilityFromReady('googlePay', { applePay: true, googlePay: false }), 'no');
  assert.equal(availabilityFromReady('googlePay', undefined), 'no', 'nothing can show');
});

test('the options: each wallet that works here, Apple Pay first, then the card, always', () => {
  assert.deepEqual(WALLET_KINDS, ['applePay', 'googlePay']);
  assert.deepEqual(offeredMethods(WALLETS_UNKNOWN), ['card']);
  assert.deepEqual(offeredMethods(av('yes', 'no')), ['applePay', 'card'], 'an iPhone');
  assert.deepEqual(offeredMethods(av('no', 'yes')), ['googlePay', 'card'], 'an Android phone');
  assert.deepEqual(offeredMethods(av('yes', 'yes')), ['applePay', 'googlePay', 'card'], 'both (Chrome on an iPhone)');
  assert.deepEqual(offeredMethods(av('no', 'no')), ['card'], 'no wallet: «Targeta» alone');
});

test('the default: Apple Pay where it works, else Google Pay, else the card; none until a wallet that could win answers', () => {
  assert.equal(defaultMethod(av('yes', 'no')), 'applePay');
  assert.equal(defaultMethod(av('yes', 'yes')), 'applePay', 'Apple Pay first on an Apple device');
  assert.equal(defaultMethod(av('yes', 'unknown')), 'applePay', 'Apple Pay wins whatever Google Pay says');
  assert.equal(defaultMethod(av('no', 'yes')), 'googlePay');
  assert.equal(defaultMethod(av('no', 'no')), 'card');
  assert.equal(defaultMethod(WALLETS_UNKNOWN), null, 'nothing yet');
  assert.equal(defaultMethod(av('unknown', 'yes')), null, 'Apple Pay could still win');
  assert.equal(defaultMethod(av('no', 'unknown')), null);
});

test("the pick shown: the player's while it's offered, else the default", () => {
  assert.equal(shownMethod(null, av('yes', 'no')), 'applePay');
  assert.equal(shownMethod('card', av('yes', 'no')), 'card', 'the card picked over Apple Pay stays');
  assert.equal(shownMethod('card', WALLETS_UNKNOWN), 'card', 'the card never waits for the wallets');
  assert.equal(shownMethod('googlePay', av('yes', 'yes')), 'googlePay');
  assert.equal(shownMethod('googlePay', av('yes', 'no')), 'applePay', 'a wallet that doesn’t work here: the default');
  assert.equal(shownMethod('applePay', av('no', 'no')), 'card');
  assert.equal(shownMethod('applePay', WALLETS_UNKNOWN), null);
});

test('the names: the brands’ own, in English; ours in Catalan', () => {
  assert.equal(methodLabel('applePay'), 'Apple Pay');
  assert.equal(methodLabel('googlePay'), 'Google Pay');
  assert.equal(methodLabel('card'), 'Targeta');
});

test('a remembered pick (D500): a method, and nothing else', () => {
  for (const method of ['applePay', 'googlePay', 'card']) assert.equal(isPayMethod(method), true, method);
  for (const other of ['payNow', 'atHandover', 'link', '', null, undefined, 1]) assert.equal(isPayMethod(other), false, String(other));
  // The phone's last pick on another browser: Google Pay remembered, only the card here → the card.
  assert.equal(shownMethod('googlePay', av('no', 'no')), 'card');
});

test("«Com pagues?» is drawn once every wallet has answered, or when none can (Stripe off or failed)", () => {
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'loading'), false, 'Stripe.js on its way');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'ready'), false, 'the elements still asking');
  assert.equal(walletsSettled(av('no', 'unknown'), 'ready'), false, 'Google Pay could still push in');
  assert.equal(walletsSettled(av('unknown', 'yes'), 'ready'), false, 'Apple Pay could still push in, first');
  assert.equal(walletsSettled(av('yes', 'yes'), 'ready'), true);
  assert.equal(walletsSettled(av('no', 'no'), 'ready'), true, 'no wallet here: the card and «En rebre-ho» at once');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'off'), true, 'no card payments: nothing to wait for');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'failed'), true, 'Stripe.js failed: «Targeta» alone');
});
