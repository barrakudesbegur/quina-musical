// The subscribe and unsubscribe routes' rate limits: requests per key (an IP address, a subscription) over a sliding
// window, in the Worker isolate's memory. Best effort, like the sockets' caps (domain/rate-cap.ts): each isolate counts
// on its own, so it stops a looping client, not a determined one. It costs no request and no row; the hard limits on
// what a client can store are the caps on links per order and per subscription (push-store.ts).
import { SlidingCount } from '../domain/sliding-count.ts';

export class KeyedRate {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  /** In the order each key was last used: the first is the one to forget. */
  private readonly counts = new Map<string, SlidingCount>();

  constructor(max: number, windowMs: number, maxKeys: number) {
    this.max = max;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  /** One request for `key`: whether it is within the limit. A refused request doesn't count. */
  take(key: string, nowMs: number): boolean {
    const count = this.counts.get(key) ?? new SlidingCount(this.windowMs, 10);
    this.counts.delete(key);
    this.counts.set(key, count);
    if (this.counts.size > this.maxKeys) {
      const oldest = this.counts.keys().next();
      if (oldest.done !== true) this.counts.delete(oldest.value);
    }
    if (count.sum(nowMs) >= this.max) return false;
    count.add(nowMs);
    return true;
  }
}

/**
 * The key a caller's address is counted under: an IPv4 address as it is, an IPv6 address by its /64 (`2001:db8:0:12::/64`),
 * since one phone or home is handed a whole /64 and could take a new address for every request. Anything else (no
 * address) is its own key.
 */
export function addressKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const groups = ipv6Groups(ip);
  if (groups === null) return ip;
  // An IPv4-mapped address (::ffff:a.b.c.d) is that IPv4 address.
  const [g6 = 0, g7 = 0] = groups.slice(6);
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return `${String(g6 >> 8)}.${String(g6 & 255)}.${String(g7 >> 8)}.${String(g7 & 255)}`;
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}

/** An IPv6 address's eight 16-bit groups ("::" expanded, an IPv4 tail read as two, a zone dropped), or null. */
function ipv6Groups(ip: string): number[] | null {
  const address = ip.split('%')[0] ?? '';
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string | undefined): number[] | null => {
    if (part === undefined || part === '') return [];
    const out: number[] = [];
    for (const piece of part.split(':')) {
      if (/^[0-9a-f]{1,4}$/iu.test(piece)) out.push(Number.parseInt(piece, 16));
      else if (/^\d{1,3}(\.\d{1,3}){3}$/u.test(piece)) {
        const [a = 0, b = 0, c = 0, d = 0] = piece.split('.').map(Number);
        out.push(a * 256 + b, c * 256 + d);
      } else return null;
    }
    return out;
  };
  const head = parse(halves[0]);
  const tail = parse(halves[1]);
  if (head === null || tail === null) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const missing = 8 - head.length - tail.length;
  return missing < 1 ? null : [...head, ...new Array<number>(missing).fill(0), ...tail];
}
