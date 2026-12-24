// Where a console (or Admin) connects, decided by where the page was served from (ADR 0003):
// - Served by the show laptop on the hotspot LAN (localhost, a private IPv4 or a .local name): the laptop's
//   relay at `/ws`.
// - Served by the cloud hostname: the cloud's console socket at `/ws/console`. It speaks the same relay
//   protocol, behind Cloudflare Access. A projector page (role `drum`, D300) takes the cloud's public projector
//   socket instead, `/ws/projector`, which hears only what a projector draws.
// Either way the socket is on the page's own origin, so nothing needs configuring. Pure, with a URL passed in.
import { LINE_TIMES, type LineTimes, type Role } from '@quina/protocol';
import { RECONNECT, type ReconnectPolicy } from '../../../apps/show/engine/src/net/websocket.ts';

/** Is this hostname the show laptop on a local network (or this machine)? */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.localhost')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** The control socket's URL for a page at `pageUrl`: the relay on the LAN; in the cloud the console socket, or a
 *  projector page's (`role` drum) own. */
export function controlSocketUrl(pageUrl: string | URL, role: Role | null = null): string {
  const url = new URL(pageUrl);
  const scheme = url.protocol === 'https:' ? 'wss' : 'ws';
  const path = isLocalHost(url.hostname) ? '/ws' : role === 'drum' ? '/ws/projector' : '/ws/console';
  return `${scheme}://${url.host}${path}`;
}

/** How the control socket of a page at `pageUrl` retries (net/websocket.ts RECONNECT): quickly to the relay on the LAN,
 *  slowly toward the cloud, where every try is a billed request. */
export function controlSocketReconnect(pageUrl: string | URL): ReconnectPolicy {
  return isLocalHost(new URL(pageUrl).hostname) ? RECONNECT.lan : RECONNECT.cloud;
}

/** How a page at `pageUrl` notices that its line died (protocol line-watch.ts). Null for a projector page: it pings for its
 *  clock already, and through the cloud nothing answers it while the laptop is away. */
export function controlSocketLine(pageUrl: string | URL, role: Role | null = null): LineTimes | null {
  if (role === 'drum') return null;
  return isLocalHost(new URL(pageUrl).hostname) ? LINE_TIMES.lan : LINE_TIMES.cloud;
}

/**
 * A device label made safe for ids: "Mòbil admin" → "Mobil_admin" (letters, digits and underscores, at
 * most 24). No dashes, because ids join their parts with dashes ("Mobil_admin-r…"), so the label reads back whole.
 */
export function labelForId(label: string): string {
  const ascii = label.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const cleaned = ascii.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
  return cleaned || 'device';
}
