// A player's phone asks for its orders' pushes (`POST /push/subscriptions`) and stops them (`DELETE
// /push/subscriptions`): the bodies, checked with zod, and the subscription's id. The phone names its comandes customer
// at the event (the order response's `customer`, or POST /customers) with comandes's `customerProof` for it (the route
// verifies it: a missing or wrong one is a 403, not a 400): one link covers all that customer's orders there.
// It sends its `PushSubscription.toJSON()`, made with the cloud's VAPID public key as its applicationServerKey
// (GET /ordering.json's `push.vapidPublicKey`).
import { z } from 'zod';
import { base64UrlEncode, decodePushKeys } from './push-crypto.ts';
import { isAllowedPushEndpoint } from './push-endpoints.ts';

/**
 * comandes's ids, as the phone sends them: a prefix, then a ULID in lowercase Crockford base32 (@comandes/domain ids.ts
 * › idPattern). Checked strictly here, since this route is public: a link is only ever made for a real-looking id.
 */
const comandesId = (prefix: 'evt' | 'cus'): z.ZodString => z.string().regex(new RegExp(`^${prefix}_[0-7][0-9a-hjkmnp-tv-z]{25}$`, 'u'), `a ${prefix}_ id`);

const Endpoint = z.string().refine(isAllowedPushEndpoint, 'an https endpoint of a known push service, with its path (FCM, Mozilla, Apple, WNS)');

/** comandes's customer proof, as the phone got it; checked by the route (verifyCustomerProof), so only its size here. */
const CustomerProof = z.string().max(100).optional();

/** `PushSubscription.toJSON()`. */
export const PushSubscriptionJson = z
  .object({
    endpoint: Endpoint,
    expirationTime: z.number().nullish(),
    keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  })
  .refine((subscription) => decodePushKeys(subscription.keys) !== null, { message: 'keys: a P-256 p256dh and a 16-byte auth, base64url', path: ['keys'] });

/** `POST /push/subscriptions`. */
export const SubscribeBody = z.object({ eventId: comandesId('evt'), customerId: comandesId('cus'), customerProof: CustomerProof, subscription: PushSubscriptionJson });
export type SubscribeBody = z.infer<typeof SubscribeBody>;

/** `DELETE /push/subscriptions`: the subscription's endpoint is enough to name it, with the customer's proof. */
export const UnsubscribeBody = z.object({ eventId: comandesId('evt'), customerId: comandesId('cus'), customerProof: CustomerProof, endpoint: Endpoint });
export type UnsubscribeBody = z.infer<typeof UnsubscribeBody>;

/** A subscription's id: its endpoint's SHA-256, base64url (43 characters, where endpoints run to hundreds). */
export async function subscriptionId(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return base64UrlEncode(new Uint8Array(digest));
}
