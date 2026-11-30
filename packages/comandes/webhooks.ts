// comandes's webhooks, signed and verified with the Standard Webhooks spec's symmetric scheme (`v1`): an HMAC-SHA256 over
// `${webhook-id}.${webhook-timestamp}.${body}`, keyed with the bytes the endpoint secret carries in base64 after `whsec_`
// (https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md). comandes signs every
// webhook it sends quina's cloud (`POST /hooks/comandes`); the cloud verifies them, and the local mock
// (tools/comandes-mock) signs its own. WebCrypto only, so it runs the same in Workers, browsers and Node. WebCrypto's
// HMAC is asynchronous, so both functions answer a promise.

/** The three headers every webhook carries. */
export const WEBHOOK_HEADERS = Object.freeze({ id: 'webhook-id', timestamp: 'webhook-timestamp', signature: 'webhook-signature' });

/** How far the `webhook-timestamp` may be from the receiver's clock, either way: 5 minutes, as the spec's libraries use. */
export const WEBHOOK_TOLERANCE_SEC = 5 * 60;

/** The prefix of a symmetric endpoint secret. */
const SECRET_PREFIX = 'whsec_';
/** The prefix of a symmetric signature in the `webhook-signature` list. */
const SIGNATURE_VERSION = 'v1';

/** The raw body as sent: the signature covers these exact bytes (a string is signed as its UTF-8). */
export type WebhookBody = string | Uint8Array;

/** Headers to read: a `Headers` (case-insensitive) or a plain record (looked up case-insensitively too). */
export type WebhookHeaders = { get(name: string): string | null } | Readonly<Record<string, string | undefined>>;

export interface SignWebhookInput {
  /** The `webhook-id`: the same on every retry of one webhook. */
  id: string;
  /** The `webhook-timestamp`, in whole seconds: the time of this attempt. */
  timestampSec: number;
  body: WebhookBody;
  /** The endpoint's secret, `whsec_<base64>`. */
  secret: string;
}

export interface VerifyWebhookInput {
  headers: WebhookHeaders;
  body: WebhookBody;
  secret: string;
  /** The receiver's clock, in seconds. */
  nowSec: number;
  /** Defaults to WEBHOOK_TOLERANCE_SEC. */
  toleranceSec?: number;
}

/** Why a webhook was refused. */
export type WebhookRefusal =
  /** The secret isn't `whsec_` followed by base64. */
  | 'badSecret'
  /** A header is missing or empty. */
  | 'missingHeaders'
  /** `webhook-timestamp` isn't a whole number of seconds. */
  | 'badTimestamp'
  /** The timestamp is further in the past than the tolerance (a replay, or a clock far off). */
  | 'tooOld'
  /** The timestamp is further in the future than the tolerance. */
  | 'tooNew'
  /** No `v1` signature in the list matches. */
  | 'badSignature';

export type WebhookVerification = { ok: true } | { ok: false; reason: WebhookRefusal };

/** The `webhook-signature` header value for one webhook: `v1,<base64 HMAC-SHA256>`. Throws on a malformed secret. */
export async function signWebhook({ id, timestampSec, body, secret }: SignWebhookInput): Promise<string> {
  const key = await importSecret(secret, 'sign');
  if (!key) throw new Error(`a webhook secret is ${SECRET_PREFIX} followed by base64`);
  if (!Number.isSafeInteger(timestampSec) || timestampSec < 0) throw new Error('timestampSec: whole seconds');
  const mac = await crypto.subtle.sign('HMAC', key, signedContent(id, String(timestampSec), body));
  return `${SIGNATURE_VERSION},${encodeBase64(new Uint8Array(mac))}`;
}

/**
 * Checks a received webhook: its headers, its timestamp within the tolerance, and at least one `v1` signature in the
 * space-separated list that matches (several during a secret's rotation; unknown versions and malformed entries are
 * skipped). Each candidate is checked with WebCrypto's HMAC verify, which compares in constant time.
 */
export async function verifyWebhook({ headers, body, secret, nowSec, toleranceSec = WEBHOOK_TOLERANCE_SEC }: VerifyWebhookInput): Promise<WebhookVerification> {
  const key = await importSecret(secret, 'verify');
  if (!key) return refuse('badSecret');
  const id = header(headers, WEBHOOK_HEADERS.id);
  const timestamp = header(headers, WEBHOOK_HEADERS.timestamp);
  const signatures = header(headers, WEBHOOK_HEADERS.signature);
  if (id === null || timestamp === null || signatures === null) return refuse('missingHeaders');
  if (!/^\d{1,15}$/.test(timestamp)) return refuse('badTimestamp');
  const timestampSec = Number(timestamp);
  if (nowSec - timestampSec > toleranceSec) return refuse('tooOld');
  if (timestampSec - nowSec > toleranceSec) return refuse('tooNew');
  const content = signedContent(id, timestamp, body);
  for (const entry of signatures.split(' ')) {
    const comma = entry.indexOf(',');
    if (comma < 0 || entry.slice(0, comma) !== SIGNATURE_VERSION) continue;
    const mac = decodeBase64(entry.slice(comma + 1));
    if (mac && (await crypto.subtle.verify('HMAC', key, mac, content))) return { ok: true };
  }
  return refuse('badSignature');
}

function refuse(reason: WebhookRefusal): WebhookVerification {
  return { ok: false, reason };
}

/** The HMAC key from `whsec_<base64>`, or null when the secret is malformed. */
async function importSecret(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey | null> {
  if (!secret.startsWith(SECRET_PREFIX)) return null;
  const bytes = decodeBase64(secret.slice(SECRET_PREFIX.length));
  if (!bytes || bytes.length === 0) return null;
  return crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

/** `${id}.${timestamp}.` followed by the body's bytes, exactly as sent. */
function signedContent(id: string, timestamp: string, body: WebhookBody): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`${id}.${timestamp}.`);
  const payload = typeof body === 'string' ? encoder.encode(body) : body;
  const content = new Uint8Array(prefix.length + payload.length);
  content.set(prefix);
  content.set(payload, prefix.length);
  return content;
}

/** A header's value, whatever the container and the name's case; null when absent or empty. */
function header(headers: WebhookHeaders, name: string): string | null {
  const value = isHeadersLike(headers) ? headers.get(name) : Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  return value === undefined || value === null || value === '' ? null : value;
}

function isHeadersLike(headers: WebhookHeaders): headers is { get(name: string): string | null } {
  return 'get' in headers && typeof headers.get === 'function';
}

/** Standard base64 (with padding) of some bytes. */
function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The bytes of canonical standard base64 (padded, as encodeBase64 writes it), or null for anything else: the reference
 * libraries compare signatures as text, so an unpadded or otherwise re-spelled signature matches nothing there either.
 */
function decodeBase64(text: string): Uint8Array<ArrayBuffer> | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return encodeBase64(bytes) === text ? bytes : null;
}
