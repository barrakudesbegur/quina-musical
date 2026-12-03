// Which push subscription endpoints the cloud will POST to. The endpoint comes from a public request, and the cloud
// sends it a signed VAPID token, so only the browsers' own push services pass, each with the path its subscriptions
// have, checked when a subscription is stored and again before every send (against a blind SSRF: an endpoint naming an
// internal or third-party host, or another API on a push service's host).
// - Chrome, Android and Chromium browsers: Firebase Cloud Messaging, fcm.googleapis.com (never all of googleapis.com,
//   which serves storage and other APIs), `/fcm/send/<token>`, or `/wp/<token>` (Chromium's webpush path). Chrome Beta
//   and Canary subscribe on jmt17.google.com, `/fcm/send/<token>` only.
// - Firefox: Mozilla's autopush, updates.push.services.mozilla.com, `/wpush/v1/<token>` or `/wpush/v2/<token>` (v2 with
//   a VAPID key, as here).
// - Safari (iOS 16.4+ Home Screen apps, macOS): web.push.apple.com, `/<token>`: one path segment. Apple asks for
//   *.push.apple.com to be allowed; the one-segment path keeps APNs's own API (api.push.apple.com `/3/device/…`) out.
// - Edge: Windows Push Notification Services, <region>.notify.windows.com, `/w/?token=<token>`.

interface PushService {
  /** For the tests and the logs. */
  name: string;
  /** The host itself, or a dot-anchored suffix (`.push.apple.com`): `xpush.apple.com` or `push.apple.com.evil.example` never pass. */
  host: { exact: string } | { suffix: string };
  /** Whether the endpoint's path (and query) is one of this service's subscriptions. */
  path: (url: URL) => boolean;
}

/** A path under one of `prefixes`, with something after it. */
const under =
  (...prefixes: string[]) =>
  (url: URL): boolean =>
    prefixes.some((prefix) => url.pathname.startsWith(prefix) && url.pathname.length > prefix.length);

/** One path segment, no query: Apple's `/<token>` (an opaque token; its alphabet isn't documented). */
const ONE_SEGMENT = /^\/[^/]+$/u;

export const PUSH_SERVICES: readonly PushService[] = Object.freeze([
  { name: 'FCM', host: { exact: 'fcm.googleapis.com' }, path: under('/fcm/send/', '/wp/') },
  { name: 'FCM (Chrome Beta, Canary)', host: { exact: 'jmt17.google.com' }, path: under('/fcm/send/') },
  { name: 'Mozilla', host: { suffix: '.push.services.mozilla.com' }, path: under('/wpush/v1/', '/wpush/v2/') },
  { name: 'Apple', host: { suffix: '.push.apple.com' }, path: (url) => ONE_SEGMENT.test(url.pathname) && url.search === '' },
  { name: 'WNS', host: { suffix: '.notify.windows.com' }, path: (url) => url.pathname === '/w/' && url.searchParams.get('token') !== null },
]);

/** Real endpoints are a few hundred characters; anything far longer isn't one. */
const MAX_ENDPOINT_LENGTH = 1024;

/** The push service an endpoint belongs to, or null: https on the default port, no credentials or fragment, its host and path. */
export function pushServiceOf(endpoint: string): PushService | null {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '' || url.hash !== '') return null;
  const host = url.hostname;
  const service = PUSH_SERVICES.find((s) => ('exact' in s.host ? host === s.host.exact : host.endsWith(s.host.suffix)));
  return service?.path(url) === true ? service : null;
}

/** Whether the cloud may send pushes to this endpoint. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  return pushServiceOf(endpoint) !== null;
}

/**
 * Whether the endpoint's browser ignores a notification's `tag` (WebKit: https://webkit.org/b/258922; MDN's
 * compatibility data: Safari «can be set, but has no effect»): a push there never replaces the order's notification,
 * it adds one, so a quiet update isn't sent there.
 */
export function ignoresTags(endpoint: string): boolean {
  return pushServiceOf(endpoint)?.name === 'Apple';
}
