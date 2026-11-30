// Stripe's options in the player (apps/player/ordering/pay/stripe-options.ts; UX.md § 7): the deferred-intent Elements with
// the event's capture method (comandes's `automatic_async`, or confirmPayment refuses the intent) and its Payment Method
// Configuration (card, Apple Pay and Google Pay: the intent's own), the wallet button's
// look and the other methods off, the card form without wallets or Link, and the look from the design system's tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_OPTIONS, elementsOptions, stripeAppearance, stripeFonts, walletOptions } from '../../../../../player/ordering/pay/stripe-options.ts';

const STRIPE = { publishableKey: 'pk_test_abc', livemode: false, captureMethod: 'automatic_async' as const, paymentMethodConfiguration: 'pmc_1Test' };

test('the Elements groups: the deferred-intent flow with the amount shown, EUR, comandes’s capture method and payment method configuration', () => {
  const fonts = stripeFonts([{ weight: '700', url: '/assets/nunito-latin-700-normal-Ab12.woff2' }], 'https://quina.barrakudesbegur.org/26/');
  const options = elementsOptions(750, STRIPE, { theme: 'flat' }, fonts);
  assert.deepEqual(options, {
    mode: 'payment',
    amount: 750,
    currency: 'eur',
    captureMethod: 'automatic_async',
    paymentMethodConfiguration: 'pmc_1Test',
    appearance: { theme: 'flat' },
    fonts: [{ family: 'Nunito', src: "url(https://quina.barrakudesbegur.org/assets/nunito-latin-700-normal-Ab12.woff2) format('woff2')", weight: '700', style: 'normal', display: 'swap' }],
  });
  assert.equal('paymentMethodTypes' in options || 'allowedPaymentMethodTypes' in options, false, "an allowlist can't confirm comandes's automatic-methods intents");
});

test("the wallet's button: plain, white, 48 px, every other method off, the seller's name on the sheet", () => {
  assert.deepEqual(walletOptions('Associació Juvenil Barrakudes'), {
    buttonType: { applePay: 'plain', googlePay: 'plain' },
    buttonTheme: { applePay: 'white', googlePay: 'white' },
    buttonHeight: 48,
    paymentMethods: { applePay: 'auto', googlePay: 'auto', link: 'never', paypal: 'never', amazonPay: 'never', klarna: 'never' },
    business: { name: 'Associació Juvenil Barrakudes' },
  });
  assert.equal('business' in walletOptions(null), false);
});

test('the card form: no wallets (they are the button above it) and no Link', () => {
  assert.deepEqual(CARD_OPTIONS, { layout: 'tabs', wallets: { applePay: 'never', googlePay: 'never', link: 'never' } });
});

test("the card form's look comes from the tokens (values, never var()), with its fallbacks", () => {
  const tokens: Record<string, string> = { '--color-paper': '#fff6e5', '--color-ink': '#17132b', '--color-gold': ' #ffc531 ', '--radius-md': '0.875rem' };
  const look = stripeAppearance((name) => tokens[name] ?? '', false);
  assert.equal(look.theme, 'flat');
  assert.equal(look.disableAnimations, false);
  assert.equal(look.variables?.colorBackground, '#fff6e5');
  assert.equal(look.variables?.colorPrimary, '#ffc531');
  assert.equal(look.variables?.borderRadius, '0.875rem');
  assert.equal(look.variables?.colorDanger, '#ff8a80', 'a token missing: its fallback');
  assert.equal(look.rules?.['.Input']?.border, '3px solid #17132b');
  // Stripe refuses the space-separated colour syntax in its rules («the "/" character is not supported»): commas only.
  for (const rule of Object.values(look.rules ?? {})) for (const value of Object.values(rule)) assert.doesNotMatch(String(value), /\//u, String(value));
  assert.equal(stripeAppearance(() => '', true).disableAnimations, true, 'reduced motion');
  assert.ok(!JSON.stringify(look).includes('var('));
});
