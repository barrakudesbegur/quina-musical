// Sending one Web Push message (RFC 8030 §5) to one subscription: the encrypted body, the VAPID Authorization, and
// TTL, Urgency and Topic, POSTed to the subscription's push service. What the answer means for the subscription is
// decided here too; the caller deletes a gone one.
import { ORDER_PUSHES, type PushUrgency } from './push-config.ts';
import { base64UrlEncode, decodePushKeys, encryptPushMessage, vapidAuthorization, vapidJwt } from './push-crypto.ts';
import { isAllowedPushEndpoint } from './push-endpoints.ts';

/** A stored subscription: where to send, and its keys as `PushSubscription.toJSON()` gave them. */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** The cloud's VAPID identity: its signing key, its public key (base64url) and the `sub` contact. */
export interface VapidSigner {
  key: CryptoKey;
  publicKey: string;
  subject: string;
}

export interface PushOptions {
  ttlSec: number;
  urgency: PushUrgency;
  /** RFC 8030 §5.4: a newer push with the same topic replaces one the service still holds. 1–32 base64url chars. */
  topic: string;
}

/** What became of one push. */
export type PushOutcome =
  /** The push service took it (201). */
  | 'sent'
  /** 404 or 410: the subscription has expired or was removed; delete it. */
  | 'gone'
  /** Refused for good (400, 401, 403, 413, a redirect, …): logged; the subscription stays. */
  | 'refused'
  /** 429, 5xx or no answer, after its one retry. */
  | 'failed'
  /** The stored subscription can't be sent to (an endpoint no longer allowed, broken keys); delete it. */
  | 'invalid';

export interface PushResult {
  outcome: PushOutcome;
  /** The push service's last status, or null when it never answered. */
  status: number | null;
}

/** A Topic for any string: the first 32 characters of its SHA-256 in base64url (ids are opaque, so never sent as they are). */
export async function pushTopic(of: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(of));
  return base64UrlEncode(new Uint8Array(digest)).slice(0, 32);
}

/** The push service request for one message, or null when the target can't be sent to. */
export async function pushRequest(target: PushTarget, message: string, options: PushOptions, vapid: VapidSigner, nowSec: number): Promise<Request | null> {
  const keys = decodePushKeys(target);
  if (!keys || !isAllowedPushEndpoint(target.endpoint)) return null;
  const body = await encryptPushMessage(new TextEncoder().encode(message), keys);
  const claims = { aud: new URL(target.endpoint).origin, exp: nowSec + ORDER_PUSHES.vapidLifetimeSec, sub: vapid.subject };
  const jwt = await vapidJwt(claims, vapid.key, nowSec);
  return new Request(target.endpoint, {
    method: 'POST',
    // Never followed: a push service answers 201, and a redirect could lead anywhere with the token.
    redirect: 'manual',
    headers: {
      authorization: vapidAuthorization(jwt, vapid.publicKey),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: String(options.ttlSec),
      urgency: options.urgency,
      topic: options.topic,
    },
    body,
  });
}

/** What a push service's status means (RFC 8030 §5, §7; the services' own docs agree on 404 and 410). */
export function outcomeOf(status: number): PushOutcome | 'retry' {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 404 || status === 410) return 'gone';
  if (status === 429 || status >= 500) return 'retry';
  return 'refused';
}

export interface SendDeps {
  fetcher: (request: Request) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  nowSec: () => number;
}

const realDeps: SendDeps = {
  fetcher: (request) => fetch(request, { signal: AbortSignal.timeout(ORDER_PUSHES.sendTimeoutMs) }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  nowSec: () => Math.floor(Date.now() / 1000),
};

/**
 * When a failed try is tried again: `any` (an order's push: after a 429, a 5xx or no answer), or `answered` (a song's:
 * only after the push service answered 429 or 5xx, so it surely didn't take the first; with no answer it may have, and
 * a second try could ring the phone twice).
 */
export type RetryRule = 'any' | 'answered';

/**
 * Sends one push, with one retry by `retry`'s rule (each try is one of the invocation's subrequests). Never throws: a
 * request that can't be built (an endpoint no longer allowed, keys that don't decode, or a key WebCrypto refuses as it
 * encrypts) is `invalid`, which removes the link.
 */
export async function sendPush(target: PushTarget, message: string, options: PushOptions, vapid: VapidSigner, deps: SendDeps = realDeps, retry: RetryRule = 'any'): Promise<PushResult> {
  let status: number | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    // Signed and encrypted afresh each try: a new salt and key pair for every message sent (RFC 8291 §3.4).
    let request: Request | null;
    try {
      request = await pushRequest(target, message, options, vapid, deps.nowSec());
    } catch {
      request = null;
    }
    if (!request) return { outcome: 'invalid', status: null };
    let retryAfterMs: number = ORDER_PUSHES.retryDelayMs;
    try {
      const response = await deps.fetcher(request);
      status = response.status;
      // The body is never read (it says nothing the status doesn't), but it's released.
      await response.body?.cancel();
      const outcome = outcomeOf(status);
      if (outcome !== 'retry') return { outcome, status };
      retryAfterMs = retryAfter(response.headers.get('retry-after'));
    } catch {
      status = null;
      if (retry === 'answered') return { outcome: 'failed', status };
    }
    if (attempt === 0) await deps.sleep(retryAfterMs);
  }
  return { outcome: 'failed', status };
}

/** A Retry-After in seconds, as ms within the retry's bounds (an HTTP date or nothing: the default delay). */
function retryAfter(header: string | null): number {
  const seconds = header === null ? Number.NaN : Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return ORDER_PUSHES.retryDelayMs;
  return Math.min(seconds * 1000, ORDER_PUSHES.retryDelayMaxMs);
}
