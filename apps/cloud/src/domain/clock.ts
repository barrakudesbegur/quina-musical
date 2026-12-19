// Fallback until the first round trip and for older laptops. Incoming messages alone include one-way delay.
/** The new offset estimate (cloud − laptop, ms) after one more message. */
export function nextClockOffset(previous: number | null, receivedAtMs: number, sentAtMs: number): number {
  const sample = receivedAtMs - sentAtMs;
  return previous === null ? sample : Math.min(previous, sample);
}

/** Convert laptop-clock epoch ms to the cloud's clock (an unknown offset counts as 0). */
export function toCloudMs(laptopMs: number, offsetMs: number | null): number {
  return Math.round(laptopMs + (offsetMs ?? 0));
}
