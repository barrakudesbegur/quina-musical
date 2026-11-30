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
