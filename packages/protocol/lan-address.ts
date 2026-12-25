// The show laptop's https address on the hotspot (D684). A browser keeps a tablet's screen on only for a page it
// considers secure, and http://<the laptop's address> isn't one. So each private address has a name of its own under
// LAN_DOMAIN, 172-20-10-2.quina-lan.barrakudesbegur.org for 172.20.10.2, whose DNS record says that address and never
// changes; the laptop holds a certificate for all of them and serves the same pages one port above its http one. The
// address can be read back from the name, so a page served under it knows the http address with nobody's help: that
// one needs no DNS and no certificate, and stays the console's way back.
// Pure: the Worker, the relay, the supervisor and the console share it.
import { PROTOCOL_VERSION, type ProtocolVersion } from './vocabulary.ts';

/** The Cloudflare zone the names live in. */
export const LAN_ZONE = 'barrakudesbegur.org';
/** The names' parent, a sibling of the cloud's name: no cookie or rule of the cloud's reaches it. */
export const LAN_DOMAIN = `quina-lan.${LAN_ZONE}`;

/** An IPv4 address of a private network (RFC 1918): the only kind that gets a name. */
export function isPrivateIPv4(address: string): boolean {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address)?.slice(1);
  if (!parts || parts.some((p) => Number(p) > 255 || String(Number(p)) !== p)) return false;
  const [a, b] = [Number(parts[0]), Number(parts[1])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** The name of a private address. */
export const lanName = (address: string): string => `${address.replaceAll('.', '-')}.${LAN_DOMAIN}`;

/** The private address a name says, or null when it isn't one of ours. */
export function lanNameAddress(hostname: string): string | null {
  const host = hostname.toLowerCase();
  if (!host.endsWith(`.${LAN_DOMAIN}`)) return null;
  const address = host.slice(0, -LAN_DOMAIN.length - 1).replaceAll('-', '.');
  return isPrivateIPv4(address) && lanName(address) === host ? address : null;
}

/** The https port of a laptop whose http one is `port`. */
export const securePort = (port: number): number => port + 1;

/** The https origin of the laptop at `address`. */
export const secureOrigin = (address: string, port: number): string => `https://${lanName(address)}:${securePort(port)}`;

/** The http origin of the laptop that serves `pageUrl` under one of our names, or null for any other page. */
export function plainOrigin(pageUrl: string | URL): string | null {
  const url = new URL(pageUrl);
  const address = url.protocol === 'https:' ? lanNameAddress(url.hostname) : null;
  const port = Number(url.port);
  return address && port > 1 ? `http://${address}:${port - 1}` : null;
}

/** Answered 204 by the relay on both addresses: the laptop asks it of itself, and a tablet before it moves to https. */
export const SECURE_CHECK_PATH = '/secure-check';

/**
 * The laptop's https origin (`url`), from the relay to its paired consoles: once it has proved, on the laptop, that the
 * name says the laptop's address now, the certificate is good and the listener answers; null when it no longer does. A
 * laptop with no certificate sends none at all.
 */
export const RELAY_SECURE_TYPE = 'relay.secure';

export interface RelaySecure {
  v: ProtocolVersion;
  type: typeof RELAY_SECURE_TYPE;
  url: string | null;
}

export const relaySecureMessage = (url: string | null): RelaySecure => ({ v: PROTOCOL_VERSION, type: RELAY_SECURE_TYPE, url });

/** A `relay.secure` message (untrusted): its origin when it is one of ours, null for "none now"; undefined for any
 * other message. */
export function readRelaySecure(message: unknown): string | null | undefined {
  if (!message || typeof message !== 'object') return undefined;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== RELAY_SECURE_TYPE) return undefined;
  if (typeof m.url !== 'string' || !URL.canParse(m.url)) return null;
  return new URL(m.url).origin === m.url && plainOrigin(m.url) ? m.url : null;
}
