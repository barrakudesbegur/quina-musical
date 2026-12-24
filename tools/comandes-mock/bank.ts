// The mock's Redsys (Banc Sabadell): which provider the event pays with, the fake's Bizum answers by the number's last
// digit (comandes's own fake, apps/api/.dev.vars.example), the timings (comandes's by default, short for the e2e), where
// the bank sends the customer back, the fake bank page itself («Banc Sabadell (fals)»), and the cards it keeps for later
// payments (pay-by-reference, comandes 18 Dec: what a payment with the card kept answers, set by a switch). Pure: event.ts
// keeps the tries and the cards, server.ts serves the page.
import { BIZUM_REQUEST_TTL_MS } from '../../packages/comandes/bizum.ts';
import type { SavedCard } from '../../packages/comandes/schemas.ts';

/**
 * Who takes «Pagar ara» on the event: Stripe (as before Redsys), Redsys (its page; with `bizumRequest`, Bizum from the
 * app's own page too, comandes's default where Redsys is set up; with `savedCards`, cards kept for later payments), or
 * nobody (no online payment: paying at handover only). Stripe stays in the public event beside Redsys, as comandes's
 * fallback after `paymentProviderChanged`.
 */
export type ProviderSetting =
  | { readonly kind: 'stripe' }
  | {
      readonly kind: 'redsys';
      readonly bizumRequest: boolean;
      readonly savedCards: boolean;
      /** Cards typed on the app's own page (card-frame.ts); `notListed`: offered, but the bank lists no site, so the frame is refused. */
      readonly cardForm?: boolean | 'notListed';
    }
  | { readonly kind: 'none' };

/** The command line's names for the settings (`--payment-provider`; `--saved-cards` turns `savedCards` on). */
export const PROVIDER_FLAGS = {
  stripe: { kind: 'stripe' },
  redsys: { kind: 'redsys', bizumRequest: false, savedCards: false },
  'redsys-bizum': { kind: 'redsys', bizumRequest: true, savedCards: false },
  none: { kind: 'none' },
} as const satisfies Readonly<Record<string, ProviderSetting>>;
export type ProviderFlag = keyof typeof PROVIDER_FLAGS;

export function isProviderFlag(value: string): value is ProviderFlag {
  return Object.hasOwn(PROVIDER_FLAGS, value);
}

/** How long the fake bank takes, in milliseconds. Defaults: comandes's (its fake and Bizum's own). */
export interface BankTiming {
  /** A Bizum request approved or rejected in the bank's app (comandes's fake: 5 s). */
  readonly bizumAnswerMs: number;
  /** How long Bizum waits for the approval: `sent.expiresAt` (Bizum: 4 minutes). */
  readonly bizumTtlMs: number;
  /** When an unanswered request fails («no s'ha acceptat a temps»; comandes: at 4½ minutes). */
  readonly bizumLapseMs: number;
  /** «Paga més tard» on the fake page: back with `payment=ok`, the payment confirmed this much later. */
  readonly payLaterMs: number;
}

export const DEFAULT_BANK_TIMING: BankTiming = {
  bizumAnswerMs: 5_000,
  bizumTtlMs: BIZUM_REQUEST_TTL_MS,
  bizumLapseMs: (BIZUM_REQUEST_TTL_MS * 9) / 8,
  payLaterMs: 90_000,
};

/** The timings given, the rest the defaults; a TTL given without a lapse lapses an eighth later, as 4 → 4½ minutes. */
export function bankTiming(given: Partial<BankTiming> = {}): BankTiming {
  const bizumTtlMs = given.bizumTtlMs ?? DEFAULT_BANK_TIMING.bizumTtlMs;
  return {
    bizumAnswerMs: given.bizumAnswerMs ?? DEFAULT_BANK_TIMING.bizumAnswerMs,
    bizumTtlMs,
    bizumLapseMs: given.bizumLapseMs ?? (bizumTtlMs * 9) / 8,
    payLaterMs: given.payLaterMs ?? DEFAULT_BANK_TIMING.payLaterMs,
  };
}

/** What the fake Bizum does with a request, by the number's last digit (comandes's fake). */
export type BizumFakeOutcome = 'approved' | 'rejected' | 'unanswered' | 'noRequestToPay' | 'backup' | 'notBizum';

export function bizumFakeOutcome(e164: string): BizumFakeOutcome {
  switch (e164.slice(-1)) {
    case '1':
      return 'rejected';
    case '2':
      return 'unanswered';
    case '3':
      return 'noRequestToPay';
    case '4':
      return 'backup';
    case '9':
      return 'notBizum';
    default:
      return 'approved';
  }
}

/**
 * What a payment with the card kept answers (`POST …/saved-card-payment`), as the switch says (`--saved-card-outcome`,
 * `POST /_mock/saved-card-outcome`): `paid` at once; `confirm`, the bank's page for 3-D Secure (the fake page); `pending`,
 * paid `bizumAnswerMs` later; `refused`; `forgotten`, refused and the card dropped. Without a card kept: `notFound`.
 */
export const SAVED_CARD_OUTCOMES = ['paid', 'confirm', 'pending', 'refused', 'forgotten'] as const;
export type SavedCardOutcome = (typeof SAVED_CARD_OUTCOMES)[number];

export function isSavedCardOutcome(value: string): value is SavedCardOutcome {
  return SAVED_CARD_OUTCOMES.some((outcome) => outcome === value);
}

/** The card the fake bank keeps when a try asked to (`saveCard`) and was paid: Redsys's test Visa, «···1234». */
export const MOCK_SAVED_CARD: SavedCard = { brand: 'visa', last4: '1234', expiry: '2049-12' };

/** The limits on Bizum requests the mock keeps (comandes's `BIZUM_LIMITS`, the per-order ones only). */
export const BIZUM_ORDER_LIMITS = {
  perOrder: 3,
  resendAfterMs: 20_000,
  /** The wait `rateLimited` gives for a whole order's quota: comandes's history span, a day. */
  orderQuotaRetryMs: 24 * 60 * 60_000,
} as const;

/**
 * Where a bank's page may send the customer back: the origins quina's API client allows on comandes's staging
 * (localhost and 127.0.0.1 on any port here, and quina's domain), as the mock's CORS does.
 */
const RETURN_ORIGIN = /^(?:http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?|https:\/\/quina\.barrakudesbegur\.org)$/u;

export function isAllowedReturnUrl(returnUrl: string): boolean {
  try {
    return RETURN_ORIGIN.test(new URL(returnUrl).origin);
  } catch {
    return false;
  }
}

/** The return address with `payment=ok|ko` and `orderId` set in its query, keeping its own (comandes's return). */
export function returnLocation(returnUrl: string, payment: 'ok' | 'ko', orderId: string): string {
  const url = new URL(returnUrl);
  url.searchParams.set('payment', payment);
  url.searchParams.set('orderId', orderId);
  return url.href;
}

/** A Redsys order number (`Ds_Merchant_Order`): 4 digits, then 8 capitals and digits; 12 characters. */
export function redsysOrderNumber(count: number): string {
  return `${String(count % 10_000).padStart(4, '0')}${count.toString(36).toUpperCase().padStart(8, '0').slice(-8)}`;
}

/** What the fake page shows for a try. */
export interface BankPageView {
  readonly amountCents: number;
  readonly description: string;
  /** Redsys's page on Bizum (a request the bank didn't take, or Bizum's own confirmation), with the number. */
  readonly bizumPhone?: string;
  /** `open`: it can be paid; otherwise what became of it. */
  readonly state: 'open' | 'paid' | 'confirming' | 'failed' | 'expired';
  /** The card used here is kept for later payments (`saveCard`): said on the page. */
  readonly saveCard?: boolean;
  /** The bank's 3-D Secure for a payment with the card kept (`confirm`). */
  readonly confirmKept?: boolean;
  /** The same for a card typed on the app's own page. */
  readonly confirmTyped?: boolean;
  readonly payLaterSeconds: number;
}

const escape = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const euros = (cents: number): string => `${(cents / 100).toFixed(2).replace('.', ',')} €`;

/** The fake bank page: a plain form whose buttons post `action` (`ok`, `ko`, `later`) back to the same address. */
export function bankPageHtml(view: BankPageView): string {
  const title = view.bizumPhone === undefined ? 'Banc Sabadell (fals)' : 'Banc Sabadell (fals) · Bizum';
  const closed: Record<Exclude<BankPageView['state'], 'open'>, string> = {
    paid: 'Aquest pagament ja està fet.',
    confirming: 'Aquest pagament ja està fet: el banc l’està confirmant.',
    failed: 'Aquest pagament ja s’ha cancel·lat. Torna a l’app per provar-ho de nou.',
    expired: 'Aquest pagament ha caducat. Torna a l’app per provar-ho de nou.',
  };
  const body =
    view.state === 'open'
      ? `<form method="post">
  <button name="action" value="ok">Paga</button>
  <button name="action" value="ko">Cancel·la</button>
  <button name="action" value="later">Paga més tard (es confirma en ${String(view.payLaterSeconds)} s)</button>
</form>`
      : `<p>${closed[view.state]}</p>`;
  return `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font-family: system-ui, sans-serif; max-inline-size: 28rem; margin: 2rem auto; padding: 0 1rem; color: #222; }
  h1 { font-size: 1.25rem; }
  .amount { font-size: 2rem; font-weight: 700; margin: 0.5rem 0; }
  form { display: grid; gap: 0.75rem; margin-block-start: 1.5rem; }
  button { font: inherit; padding: 0.75rem; border-radius: 0.5rem; border: 1px solid #0068b3; background: #fff; color: #0068b3; }
  button[value="ok"] { background: #0068b3; color: #fff; }
  .note { color: #666; font-size: 0.875rem; }
</style>
</head>
<body>
<h1>${title}</h1>
<p class="note">Una pàgina de prova del mock de comandes: no es mou cap diner.</p>
<p>${escape(view.description)}</p>
<p class="amount">${euros(view.amountCents)}</p>
${view.bizumPhone === undefined ? '' : `<p>Bizum al ${escape(view.bizumPhone)}</p>`}
${view.confirmKept === true ? '<p>Confirma el pagament amb la targeta desada (3-D Secure).</p>' : ''}
${view.confirmTyped === true ? '<p>Confirma el pagament amb la targeta que has escrit (3-D Secure).</p>' : ''}
${view.saveCard === true ? '<p class="note">El banc recordarà aquesta targeta per a la propera.</p>' : ''}
${body}
</body>
</html>
`;
}

/** Where a try without a return address lands (comandes's would be its own customer app's order page). */
export function returnedHtml(query: URLSearchParams): string {
  return `<!DOCTYPE html>
<html lang="ca">
<head><meta charset="utf-8"><title>Tornada del banc (mock)</title></head>
<body><p>De tornada del banc: payment=${escape(query.get('payment') ?? '')}, orderId=${escape(query.get('orderId') ?? '')}.</p></body>
</html>
`;
}
