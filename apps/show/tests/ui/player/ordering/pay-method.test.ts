// How the player pays (apps/player/ordering/logic/pay-method.ts; UX.md § 4.5, § 7.1): «Com pagues?»'s picture cards
// (18 Dec, comandes's final design): on Stripe the first wallet that works here, on Redsys Bizum and the bank's page, then
// «Efectiu» and «Datàfon»; Bizum always picked first where it's offered, else the first card (on Stripe none while a wallet
// that could come first hasn't answered); the player's pick on this visit while it can be picked; the names and the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALLET_KINDS,
  WALLETS_UNKNOWN,
  availabilityFrom,
  availabilityFromReady,
  cardOf,
  choiceLabel,
  choiceLine,
  defaultChoice,
  isLater,
  isPayChoice,
  offeredCards,
  offeredChoices,
  offeredMethods,
  shownChoice,
  cartChoice,
  whenLabel,
  walletsSettled,
  type ChoiceRules,
  type WalletAvailability,
} from '../../../../../player/ordering/logic/pay-method.ts';

const STRIPE = { kind: 'stripe' } as const;
const BIZUM = { kind: 'bank', bizum: true } as const;
const BANK = { kind: 'bank', bizum: false } as const;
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

test('the ways to pay now: each wallet that works here (Apple Pay first), then the card; on Redsys Bizum, then the bank’s page', () => {
  assert.deepEqual(WALLET_KINDS, ['applePay', 'googlePay']);
  assert.deepEqual(offeredMethods(STRIPE, WALLETS_UNKNOWN), ['card']);
  assert.deepEqual(offeredMethods(STRIPE, av('yes', 'no')), ['applePay', 'card'], 'an iPhone');
  assert.deepEqual(offeredMethods(STRIPE, av('yes', 'yes')), ['applePay', 'googlePay', 'card']);
  assert.deepEqual(offeredMethods(BIZUM, WALLETS_UNKNOWN), ['bizum', 'card']);
  assert.deepEqual(offeredMethods(BANK, av('yes', 'yes')), ['card'], 'no wallet off Stripe');
  assert.deepEqual(offeredMethods({ kind: 'none' }, av('yes', 'yes')), []);
});

const rules = (way: ChoiceRules['way'], wallets: WalletAvailability = WALLETS_UNKNOWN, more: Partial<ChoiceRules> = {}): ChoiceRules => ({ way, wallets, nowBlocked: false, later: true, ...more });

test('the cards (comandes 142fbdc): «Ara, amb el mòbil» Bizum and «Targeta» (one «Targeta» elsewhere, the wallets in its panel), then «Efectiu» and «Datàfon»', () => {
  assert.deepEqual(offeredCards(rules(BIZUM)), ['bizum', 'card', 'cash', 'terminal']);
  assert.deepEqual(offeredCards(rules(BANK)), ['card', 'cash', 'terminal']);
  assert.deepEqual(offeredCards(rules(STRIPE, av('yes', 'yes'))), ['card', 'cash', 'terminal']);
  assert.deepEqual(offeredCards(rules(BIZUM, WALLETS_UNKNOWN, { later: false })), ['bizum', 'card']);
  assert.deepEqual(offeredCards(rules({ kind: 'none' })), ['cash', 'terminal'], 'nobody takes payments now');
  assert.deepEqual(offeredChoices(rules(STRIPE, av('no', 'yes'))), ['googlePay', 'card', 'cash', 'terminal']);
  assert.deepEqual([cardOf('applePay'), cardOf('googlePay'), cardOf('card'), cardOf('cash')], ['card', 'card', 'card', 'cash']);
  assert.deepEqual([isLater('cash'), isLater('terminal'), isLater('card'), isLater('bizum')], [true, true, false, false]);
});

test('picked first: the way this phone used last while it’s offered (comandes d857012), else Bizum (the first order), else the first', () => {
  assert.equal(shownChoice(null, rules(BIZUM)), 'bizum');
  assert.equal(shownChoice('card', rules(BIZUM)), 'card', 'the last way used');
  assert.equal(shownChoice('terminal', rules(BIZUM)), 'terminal');
  assert.equal(shownChoice('cash', rules(BIZUM, WALLETS_UNKNOWN, { later: false })), 'bizum', 'not offered here: the default');
  assert.equal(shownChoice('card', rules(BIZUM, WALLETS_UNKNOWN, { nowBlocked: true })), 'cash', 'under the minimum');
  assert.equal(shownChoice('bizum', rules(BANK)), 'card');
  assert.equal(shownChoice('googlePay', rules(STRIPE, av('yes', 'no'))), 'applePay', 'a wallet that doesn’t work here: the default');
  assert.equal(shownChoice('card', rules(STRIPE, WALLETS_UNKNOWN)), 'card', 'the card never waits for the wallets');
  assert.equal(shownChoice('applePay', rules(BIZUM)), 'card', 'the card online is the same «Targeta» on either provider');
  // D632: the Cistella on a phone's first order has none picked (the first step); a pick or a way used goes as above.
  assert.equal(cartChoice(null, rules(BIZUM)), null, 'a first order: nothing picked');
  assert.equal(cartChoice(null, rules(STRIPE, av('yes', 'no'))), null);
  assert.equal(cartChoice('terminal', rules(BIZUM)), 'terminal', 'a later order: the way used last');
  assert.equal(cartChoice('bizum', rules(BANK)), 'card', 'not offered here: the default, still the second step');
  assert.equal(cartChoice('card', rules(BIZUM, WALLETS_UNKNOWN, { nowBlocked: true })), 'cash', 'under the minimum');
  assert.equal(defaultChoice(rules(STRIPE, av('yes', 'no'))), 'applePay');
  assert.equal(defaultChoice(rules(STRIPE, av('no', 'no'))), 'card');
  assert.equal(defaultChoice(rules(STRIPE, WALLETS_UNKNOWN)), null, 'nothing yet');
  assert.equal(defaultChoice(rules({ kind: 'none' })), 'cash');
  for (const way of ['applePay', 'googlePay', 'bizum', 'card', 'cash', 'terminal']) assert.equal(isPayChoice(way), true, way);
  for (const other of ['payNow', 'atHandover', 'later', '', null, 1]) assert.equal(isPayChoice(other), false, String(other));
});

test('the names, the groups and the panel’s line, as comandes’s customer app says them', () => {
  assert.deepEqual(['applePay', 'googlePay', 'bizum', 'card', 'cash', 'terminal'].map((c) => choiceLabel(c as 'card')), ['Apple Pay', 'Google Pay', 'Bizum', 'Targeta', 'Efectiu', 'Datàfon']);
  assert.deepEqual([whenLabel(false, true), whenLabel(true, true), whenLabel(true, false)], ['Ara, amb el mòbil', 'Quan te la portem', 'Quan la recullis']);
  assert.equal(choiceLine('card', BIZUM, true), 'A la pàgina segura del banc.');
  assert.equal(choiceLine('card', BANK, true), 'Targeta o Bizum, a la pàgina segura del banc.');
  assert.equal(choiceLine('card', STRIPE, true), 'Apple Pay, Google Pay o targeta, aquí mateix.');
  assert.equal(choiceLine('terminal', BIZUM, true), 'Et portem el datàfon.');
  assert.equal(choiceLine('terminal', BIZUM, false), 'Amb targeta, a la barra.');
  assert.equal(choiceLine('bizum', BIZUM, true), null, 'its field');
  assert.equal(choiceLine('cash', BIZUM, true), null, 'the notes and coins');
});

test("«Com pagues?» is drawn once every wallet has answered, or when none can (Stripe off or failed)", () => {
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'loading'), false, 'Stripe.js on its way');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'ready'), false, 'the elements still asking');
  assert.equal(walletsSettled(av('no', 'unknown'), 'ready'), false, 'Google Pay could still push in');
  assert.equal(walletsSettled(av('unknown', 'yes'), 'ready'), false, 'Apple Pay could still push in, first');
  assert.equal(walletsSettled(av('yes', 'yes'), 'ready'), true);
  assert.equal(walletsSettled(av('no', 'no'), 'ready'), true, 'no wallet here: the cards at once');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'off'), true, 'no card payments: nothing to wait for');
  assert.equal(walletsSettled(WALLETS_UNKNOWN, 'failed'), true, 'Stripe.js failed');
});
