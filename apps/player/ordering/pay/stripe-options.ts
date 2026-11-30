// Stripe's options for paying from the phone (UX.md § 7), pure: the Elements groups in the deferred-intent flow (the
// amount shown, EUR, comandes's `captureMethod` and `paymentMethodConfiguration`), the Express Checkout Element's buttons, the card form, and their look
// from the design system's tokens. stripe.ts loads Stripe.js; flow.svelte.ts uses both.
import type { Appearance, StripeElementsOptionsMode, StripeExpressCheckoutElementOptions, StripePaymentElementOptions } from '@stripe/stripe-js';
import type { PublicEvent } from '../../../../packages/comandes/index.ts';

export type StripePublic = NonNullable<PublicEvent['stripe']>;

/**
 * An Elements group in the deferred-intent flow: the amount shown, EUR, comandes's capture method and its Payment
 * Method Configuration (card, Apple Pay and Google Pay only: the PaymentIntent uses the same one, so both groups, the
 * wallet's and the card form's, offer exactly what comandes's intent takes).
 */
export function elementsOptions(amountCents: number, stripe: StripePublic, appearance: Appearance): StripeElementsOptionsMode {
  return {
    mode: 'payment',
    amount: amountCents,
    currency: 'eur',
    captureMethod: stripe.captureMethod,
    paymentMethodConfiguration: stripe.paymentMethodConfiguration,
    appearance,
  };
}

/**
 * The Express Checkout Element (§ 7.1): the wallets' plain buttons (the logo alone, so no Spanish beside our Catalan),
 * white on the dark sheet, 48 px, every other method off; the seller's name on the sheet.
 */
export function walletOptions(businessName: string | null): StripeExpressCheckoutElementOptions {
  return {
    buttonType: { applePay: 'plain', googlePay: 'plain' },
    buttonTheme: { applePay: 'white', googlePay: 'white' },
    buttonHeight: 48,
    paymentMethods: { applePay: 'auto', googlePay: 'auto', link: 'never', paypal: 'never', amazonPay: 'never', klarna: 'never' },
    ...(businessName === null ? {} : { business: { name: businessName } }),
  };
}

/** The card form (§ 7.2): the wallets are the button above it, so none here, and no Link. */
export const CARD_OPTIONS: StripePaymentElementOptions = {
  layout: 'tabs',
  wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
};

/**
 * The card form's look from the design system's tokens (§ 7.2), as `token(name)` reads them on the page: fields like
 * TextField's (the paper fill, the ink border, the DS radius), labels in the sheet's text colour, gold for focus.
 * Stripe draws inside its own iframe, so it gets values, never `var()`; Nunito can't load there (the fonts aren't
 * served cross-origin), so the system face stands in.
 */
export function stripeAppearance(token: (name: string) => string, reducedMotion: boolean): Appearance {
  const read = (name: string, fallback: string): string => {
    const value = token(name).trim();
    return value === '' ? fallback : value;
  };
  const paper = read('--color-paper', '#fff6e5');
  const ink = read('--color-ink', '#17132b');
  const text = read('--color-text', '#fff6e5');
  const muted = read('--color-text-muted', '#afc0ff');
  const gold = read('--color-gold', '#ffc531');
  const danger = read('--color-danger-on-night', '#ff8a80');
  const line = read('--line-width', '3px');
  return {
    theme: 'flat',
    disableAnimations: reducedMotion,
    variables: {
      fontFamily: 'Nunito, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      fontSizeBase: '17px',
      fontWeightNormal: '700',
      colorPrimary: gold,
      colorBackground: paper,
      colorText: ink,
      colorTextSecondary: ink,
      colorTextPlaceholder: '#8a8478',
      colorDanger: danger,
      borderRadius: read('--radius-md', '14px'),
      spacingUnit: '4px',
      focusBoxShadow: `0 0 0 3px ${gold}`,
      focusOutline: 'none',
    },
    rules: {
      '.Label': { color: text, fontWeight: '900', fontSize: '15px' },
      '.Input': { border: `${line} solid ${ink}`, boxShadow: 'inset 0 3px 0 rgb(23 19 43 / 0.1)', padding: '12px' },
      '.Input--invalid': { borderColor: danger, color: ink },
      '.Error': { color: danger, fontWeight: '800' },
      '.Tab': { border: `${line} solid ${ink}`, backgroundColor: paper },
      '.Tab--selected': { borderColor: gold, boxShadow: `0 0 0 2px ${gold}` },
      '.TabLabel': { color: ink, fontWeight: '800' },
      '.Text': { color: muted },
    },
  };
}
