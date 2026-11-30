// Reconnection timing for the phones, on top of the feed contract's `reconnectDelayMs` (full jitter: a random wait
// between 0 and a ceiling that doubles from 1 s to 30 s, and after 10 failures in a row up to 3 min), so 400 phones
// never come back together, and a cloud that stays down isn't hit by all of them every 15 s. A connection counts as
// working only once it stayed up PUBLIC_FEED.reconnectStableMs from its snapshot: a room that accepts, sends the
// snapshot and closes keeps the waits growing, as a room that refuses does. A FLOOD_CLOSE goes straight to the 30 s
// ceiling. Pure apart from the random source, which is passed in; the caller says when.
import { FLOOD_CLOSE, PUBLIC_FEED, reconnectDelayMs } from './public.ts';

/** The failures in a row whose ceiling is PUBLIC_FEED.reconnectCapMs (1 s doubled five times passes 30 s). */
const CAP_ATTEMPT = Math.ceil(Math.log2(PUBLIC_FEED.reconnectCapMs / PUBLIC_FEED.reconnectFirstMs));

/** Counts failed attempts in a row. */
export class Backoff {
  attempt = 0;
  private readonly random: () => number;
  /** When the current connection proved itself (its snapshot arrived), or null. */
  private upSinceMs: number | null = null;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** The connection proved itself at `nowMs` (its snapshot arrived): the first call per connection counts. */
  up(nowMs: number): void {
    this.upSinceMs ??= nowMs;
  }

  /** The connection ended at `nowMs`, by itself or on purpose, with its close `code`: one up
   * PUBLIC_FEED.reconnectStableMs or more since it proved itself starts the waits again; one the cloud cut for
   * flooding (FLOOD_CLOSE; phones send nothing, so a broken client) never does, and waits the 30 s ceiling at least.
   * Counts no failure by itself (`next` does). */
  ended(nowMs: number, code?: number): void {
    if (code === FLOOD_CLOSE) this.attempt = Math.max(this.attempt, CAP_ATTEMPT);
    else if (this.upSinceMs !== null && nowMs - this.upSinceMs >= PUBLIC_FEED.reconnectStableMs) this.attempt = 0;
    this.upSinceMs = null;
  }

  /** The wait before the next try; each call counts one more failure. */
  next(): number {
    const delay = reconnectDelayMs(this.attempt, this.random);
    this.attempt++;
    return delay;
  }
}

/** The wait before reconnecting when the page comes back to the foreground: 0–2 s, so a room spreads out. It counts
 * no failure and resets nothing: if that try fails too, the next wait is the backoff's (3 min after 10 failures). */
export function resumeDelayMs(random: () => number = Math.random): number {
  return Math.floor(Math.min(0.999999, Math.max(0, random())) * PUBLIC_FEED.resumeJitterMs);
}
