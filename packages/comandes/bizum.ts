/**
 * comandes's own Bizum rules for the phone (@comandes/domain › bizum.ts at the contract's commit; docs/plan-bizum-rtp.md
 * there): what counts as a Bizum number, how it's shown, and how long Bizum waits for the customer's approval. The
 * player checks the number with these before `requestBizumPayment`, which comandes checks again (`validation`). The
 * limits on how many requests go out are the API's, not mirrored. Pure.
 */

/** How long Bizum waits for the customer to approve a request in their bank's app, then drops it (Bizum: 4 minutes). */
export const BIZUM_REQUEST_TTL_MS = 4 * 60_000;

/**
 * A Bizum number as typed, in E.164 (`+34600000001`), or `undefined` when it can't be one. Spaces, dashes, dots,
 * slashes and brackets are ignored, as is a `+34`, `0034` or `34` before a Spanish number. A Spanish number is 9 digits
 * starting with 6 or 7 (mobiles, and Redsys's test number 700 000 000). Bizum also takes numbers from abroad, typed with
 * `+` (or `00`) and their country code.
 */
export function bizumPhone(typed: string): string | undefined {
  const compact = typed.trim().replace(/[\s.\-()/]/gu, '');
  const international = compact.startsWith('+') ? compact.slice(1) : compact.startsWith('00') ? compact.slice(2) : '';
  if (international !== '') {
    if (!/^[1-9]\d{6,14}$/u.test(international)) return undefined;
    if (international.startsWith('34')) return spanish(international.slice(2));
    return `+${international}`;
  }
  if (/^34\d{9}$/u.test(compact)) return spanish(compact.slice(2));
  return spanish(compact);
}

function spanish(national: string): string | undefined {
  return /^[67]\d{8}$/u.test(national) ? `+34${national}` : undefined;
}

/** A Bizum number as people read it: `600 00 00 01` for Spain, the rest as they are (`+447700900123`). */
export function formatBizumPhone(e164: string): string {
  const national = /^\+34(\d{9})$/u.exec(e164)?.[1];
  if (national === undefined) return e164;
  return `${national.slice(0, 3)} ${national.slice(3, 5)} ${national.slice(5, 7)} ${national.slice(7)}`;
}

/** The last three digits, for «al ···· 001»: enough to recognise one's number, without showing it. */
export function bizumPhoneEnding(e164: string): string {
  return e164.slice(-3);
}
