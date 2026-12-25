// The console's two addresses on the laptop (D684, @quina/protocol lan-address.ts): http, which always works, and https,
// where the browser keeps the tablet's screen on. Moving between them keeps the pairing and this device's own settings
// (each address has a storage of its own in the browser), so the console the presenters see is the same one. Pure.
import { CONSOLE } from '../config.ts';

const KEYS: readonly string[] = Object.values(CONSOLE.storage);

/** What this device keeps, as it travels in the link's fragment (which no server ever sees). */
export function packDevice(read: (key: string) => string | null): string {
  const kept = Object.fromEntries(KEYS.map((key) => [key, read(key)]).filter(([, value]) => value !== null));
  return `device=${encodeURIComponent(JSON.stringify(kept))}`;
}

/** The settings a link brought, by their storage key (untrusted: only the console's own keys, short strings), or null. */
export function unpackDevice(hash: string): Record<string, string> | null {
  const packed = /^#device=(.+)$/.exec(hash)?.[1];
  if (!packed) return null;
  try {
    const kept = JSON.parse(decodeURIComponent(packed)) as unknown;
    if (!kept || typeof kept !== 'object') return null;
    return Object.fromEntries(Object.entries(kept).filter((e): e is [string, string] => KEYS.includes(e[0]) && typeof e[1] === 'string' && e[1].length <= 500));
  } catch {
    return null;
  }
}

/** The console at another of the laptop's origins. */
export function consoleAt(origin: string, token: string | null, device: string): string {
  const url = new URL('/console/', origin);
  if (token) url.searchParams.set('t', token);
  url.hash = device;
  return url.toString();
}
