// A count over a sliding window of time, in memory: the write breaker's rows in the last minute (write-guard.ts) and each
// socket's messages in the last seconds (rate-cap.ts). Pure, and small: a fixed ring of buckets, so it never grows.

export class SlidingCount {
  readonly windowMs: number;
  private readonly bucketMs: number;
  /** Which bucket number (time / bucketMs) each slot holds, or −1 for none yet. */
  private readonly slots: number[];
  private readonly counts: number[];

  /** `windowMs` split into `buckets` slots: a sum may include up to one slot's worth of time more than the window. */
  constructor(windowMs: number, buckets = 60) {
    this.windowMs = windowMs;
    this.bucketMs = windowMs / buckets;
    this.slots = new Array<number>(buckets).fill(-1);
    this.counts = new Array<number>(buckets).fill(0);
  }

  add(nowMs: number, n = 1): void {
    if (n <= 0) return;
    const bucket = Math.floor(nowMs / this.bucketMs);
    const i = bucket % this.slots.length;
    if (this.slots[i] !== bucket) {
      this.slots[i] = bucket;
      this.counts[i] = 0;
    }
    this.counts[i] = (this.counts[i] ?? 0) + n;
  }

  /** What was added in the window ending now. */
  sum(nowMs: number): number {
    const bucket = Math.floor(nowMs / this.bucketMs);
    const oldest = bucket - this.slots.length + 1;
    let total = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i] ?? -1;
      if (slot >= oldest && slot <= bucket) total += this.counts[i] ?? 0;
    }
    return total;
  }
}
