// Stripe's options for paying from the phone (UX.md § 7), pure: the Elements groups in the deferred-intent flow (the
// amount shown, EUR, comandes's `captureMethod` and `paymentMethodConfiguration`), the Express Checkout Element's buttons, the card form, and their look
// from the design system's tokens. stripe.ts loads Stripe.js; flow.svelte.ts uses both.
import type { Appearance, CustomFontSource, StripeElementsOptionsMode, StripeExpressCheckoutElementOptions, StripePaymentElementOptions } from '@stripe/stripe-js';
import type { PublicEvent } from '../../../../packages/comandes/index.ts';

export type StripePublic = NonNullable<PublicEvent['stripe']>;

/**
 * An Elements group in the deferred-intent flow: the amount shown, EUR, comandes's capture method and its Payment
 * Method Configuration (card, Apple Pay and Google Pay only: the PaymentIntent uses the same one, so both groups, the
 * wallet's and the card form's, offer exactly what comandes's intent takes).
 */
export function elementsOptions(amountCents: number, stripe: StripePublic, appearance: Appearance, fonts: readonly CustomFontSource[]): StripeElementsOptionsMode {
  return {
    mode: 'payment',
    amount: amountCents,
    currency: 'eur',
    captureMethod: stripe.captureMethod,
    paymentMethodConfiguration: stripe.paymentMethodConfiguration,
    appearance,
    fonts: [...fonts],
  };
}

/** A font file of the player's (stripe-fonts.ts): its weight, and its URL as the build serves it. */
export interface FontFile {
  readonly weight: string;
  readonly url: string;
}

/**
 * Nunito for Stripe's iframes (§ 7.2): each file as an absolute URL (the iframe is another origin, so a path would be
 * read against js.stripe.com), `swap` so the fields show at once in the fallback face.
 */
export function stripeFonts(files: readonly FontFile[], base: string): CustomFontSource[] {
  return files.map(({ weight, url }) => ({ family: 'Nunito', src: `url(${new URL(url, base).href}) format('woff2')`, weight, style: 'normal', display: 'swap' }));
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
 * Stripe draws inside its own iframe, so it gets values, never `var()`; Nunito comes in through the Elements' `fonts`
 * (stripeFonts), with the system face while it loads.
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
      // Stripe's appearance takes the legacy comma colour syntax only («the "/" character is not supported»).
      '.Input': { border: `${line} solid ${ink}`, boxShadow: 'inset 0 3px 0 rgba(23, 19, 43, 0.1)', padding: '12px' },
      '.Input--invalid': { borderColor: danger, color: ink },
      '.Error': { color: danger, fontWeight: '800' },
      '.Tab': { border: `${line} solid ${ink}`, backgroundColor: paper },
      '.Tab--selected': { borderColor: gold, boxShadow: `0 0 0 2px ${gold}` },
      '.TabLabel': { color: ink, fontWeight: '800' },
      '.Text': { color: muted },
    },
  };
}
