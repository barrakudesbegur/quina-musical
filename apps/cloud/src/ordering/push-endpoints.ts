// Which push subscription endpoints the cloud will POST to. The endpoint comes from a public request, and the cloud
// sends it a signed VAPID token, so only the browsers' own push services pass, checked when a subscription is stored
// and again before every send (against a blind SSRF: an endpoint naming an internal or third-party host).
// - Chrome, Android and Chromium browsers: Firebase Cloud Messaging, fcm.googleapis.com (never all of googleapis.com,
//   which serves storage and other APIs).
// - Firefox: Mozilla's autopush, updates.push.services.mozilla.com.
// - Safari (iOS 16.4+ Home Screen apps, macOS): web.push.apple.com; Apple asks for *.push.apple.com to be allowed.
// - Edge: Windows Push Notification Services, <region>.notify.windows.com.

export const PUSH_SERVICES = Object.freeze({
  hosts: Object.freeze(['fcm.googleapis.com']),
  /** Dot-anchored: a host must end with one of these, so `xpush.apple.com` or `push.apple.com.evil.example` never pass. */
  suffixes: Object.freeze(['.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com']),
});

/** Real endpoints are a few hundred characters; anything far longer isn't one. */
const MAX_ENDPOINT_LENGTH = 1024;

/** Whether the cloud may send pushes to this endpoint: https on the default port, no credentials, a known push service. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') return false;
  const host = url.hostname;
  return PUSH_SERVICES.hosts.includes(host) || PUSH_SERVICES.suffixes.some((suffix) => host.endsWith(suffix));
}
