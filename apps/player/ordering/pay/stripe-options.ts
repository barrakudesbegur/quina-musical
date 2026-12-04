// Stripe's options for paying from the phone (UX.md § 7), pure: the Elements groups in the deferred-intent flow (the
// amount shown, EUR, comandes's `captureMethod` and `paymentMethodConfiguration`), each wallet's Express Checkout
// Element and its button, the card form, and their looks from the design system's tokens. stripe.ts loads Stripe.js;
// flow.svelte.ts uses both.
import type { Appearance, CustomFontSource, StripeElementsOptionsMode, StripeExpressCheckoutElementOptions, StripePaymentElementOptions } from '@stripe/stripe-js';
import type { PublicEvent } from '../../../../packages/comandes/index.ts';
import type { WalletKind } from '../logic/pay-method.ts';

export type StripePublic = NonNullable<PublicEvent['stripe']>;

/**
 * An Elements group in the deferred-intent flow: the amount shown, EUR, comandes's capture method and its Payment
 * Method Configuration (card, Apple Pay and Google Pay only: the PaymentIntent uses the same one, so every group, each
 * wallet's and the card form's, offers exactly what comandes's intent takes).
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

/** How tall the wallets' buttons are: Stripe's most (its range is 40–55 px), the nearest to our order button's. */
export const WALLET_BUTTON_HEIGHT = 55;

/**
 * The wallets' worded buttons (D501, the user, 4 Dec: "Spanish as a fallback if fine"): both say «Pagar con …», Apple's
 * `check-out` and Google's `pay` (Apple has no `pay` type). Stripe passes the wallet its Elements' locale, Spanish here
 * (stripe.ts: Stripe.js offers Catalan only as a beta locale), so the phone shows «Pagar con» and the brand's mark:
 * «Pagar con Apple Pay» / «Pagar con Google Pay».
 */
export const WALLET_BUTTON_TYPES = { applePay: 'check-out', googlePay: 'pay' } as const;

/**
 * One wallet's Express Checkout Element (§ 7.1): only that wallet (so its own button is the one shown when the player
 * picks it, and its availability is its own), every other method off; the wallet's worded button (WALLET_BUTTON_TYPES),
 * white on the night ground (Apple: "Use on dark-color backgrounds"; Google: "Use light buttons on dark or colorful
 * backgrounds"), as tall as Stripe allows; the seller's name on the sheet.
 *
 * The wallet is `always`, not `auto` (4 Dec: neither showed in the user's test). Under `auto` Stripe shows a wallet only
 * "when we determine it's advantageous for your conversion", which needs the browser to say a card is ready
 * (`canMakePayment`), and a phone's browser often says no although the player has the wallet (Chrome's «payment methods
 * saved» setting, cards in Google Wallet but not in Chrome); `always` shows it "when the customer is using a supported
 * platform … even when the customer isn't logged in", and the wallet's own sheet picks or adds the card. It "still
 * won't force them to appear on unsupported platforms" (Stripe's Express Checkout Element guide): Apple Pay never on
 * Android, and each element's own answer still decides whether its card shows in «Com pagues?» (pay-method.ts).
 */
export function walletOptions(kind: WalletKind, businessName: string | null): StripeExpressCheckoutElementOptions {
  const only = (wallet: WalletKind): 'always' | 'never' => (wallet === kind ? 'always' : 'never');
  return {
    buttonType: { ...WALLET_BUTTON_TYPES },
    buttonTheme: { applePay: 'white', googlePay: 'white' },
    buttonHeight: WALLET_BUTTON_HEIGHT,
    paymentMethods: { applePay: only('applePay'), googlePay: only('googlePay'), link: 'never', paypal: 'never', amazonPay: 'never', klarna: 'never' },
    ...(businessName === null ? {} : { business: { name: businessName } }),
  };
}

/** A CSS length as Stripe takes it (pixels): «1.25rem» → «20px» (the root's 16 px), «14px» as it is. */
export function pixels(length: string, fallback: string): string {
  const value = length.trim();
  const rem = /^(\d+(?:\.\d+)?)rem$/u.exec(value);
  if (rem?.[1] !== undefined) return `${String(Number(rem[1]) * 16)}px`;
  return /^\d+(?:\.\d+)?px$/u.test(value) ? value : fallback;
}

/**
 * The wallets' buttons' look (§ 7.1): only the corner radius is ours to set (through the Appearance API's
 * `borderRadius`), and it's our order button's (`--radius-lg`), as Apple asks ("Adjust the corner radius to match the
 * appearance of other buttons") and Google allows ("Fine-tune the button's corner roundness").
 */
export function walletAppearance(token: (name: string) => string): Appearance {
  return { variables: { borderRadius: pixels(token('--radius-lg'), '20px') } };
}

/** The card form (§ 7.2): the wallets have their own elements, so none here, and no Link. */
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
