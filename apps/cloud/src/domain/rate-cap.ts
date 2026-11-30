// The last net for a runaway client: each WebSocket's incoming messages over a sliding window. Every incoming message is
// billed (20 make a request), whatever the GameRoom does with it, so a client stuck in a loop costs requests even when
// the GameRoom ignores it. Above an extreme sustained rate the GameRoom closes that socket (its client reconnects with
// its own backoff). Pure: the caps, and the count per socket.
import { SlidingCount } from './sliding-count.ts';

/**
 * Messages one socket may send in `windowMs`, by role. Far above what each sends on a show night:
 * - show (the laptop link): `state` at most 4 a second (LINK.stateEveryMs), a few events per Spin, journal uploads one
 *   at a time (each waits for its ack), a keepalive: under 10 a second even right after a reconnect. 60 a second for
 *   10 s is a loop.
 * - projector: a hello, a `getState`, a burst of 8 clock pings 120 ms apart at the start, then one every 2 s
 *   (apps/stage/config.ts). A page that gets no pong (no laptop on the link) stays in its burst, about 8 a second, and
 *   must not be cut for it: 15 a second leaves room.
 * - console: a hello and the presenters' commands, by hand: 10 a second for 10 s is a loop.
 * - phone: phones send nothing (whatever arrives is ignored, and billed): 3 a second is already a broken client.
 */
export const MESSAGE_CAPS = Object.freeze({
  windowMs: 10_000,
  perWindow: Object.freeze({ show: 600, projector: 150, console: 100, phone: 30 }),
});

export type CappedRole = keyof typeof MESSAGE_CAPS.perWindow;

/**
 * The close code for a socket over its cap. Cloud-only (the link and the browsers reconnect on any code but the link's
 * `replaced`), so it is no part of the link protocol's CLOSE.
 */
export const FLOOD_CLOSE = 4429;

/** One socket's messages over the last `windowMs`. */
export class MessageRate {
  private readonly count: SlidingCount;
  private readonly max: number;
  /** Set once it went over: the socket is being closed, and what it still sends is dropped. */
  over = false;

  constructor(max: number, windowMs: number = MESSAGE_CAPS.windowMs) {
    this.max = max;
    this.count = new SlidingCount(windowMs, 10);
  }

  static forRole(role: CappedRole): MessageRate {
    return new MessageRate(MESSAGE_CAPS.perWindow[role]);
  }

  /** One message arrived: is the socket still within its cap? */
  take(nowMs: number): boolean {
    if (this.over) return false;
    this.count.add(nowMs);
    if (this.count.sum(nowMs) > this.max) this.over = true;
    return !this.over;
  }

  /** Messages in the window now. */
  inWindow(nowMs: number): number {
    return this.count.sum(nowMs);
  }
}

/** The close reason and the log line for a socket over its cap. */
export function floodReason(role: CappedRole, count: number): string {
  return `too many messages: ${count} in ${MESSAGE_CAPS.windowMs / 1000} s, at most ${MESSAGE_CAPS.perWindow[role]} for a ${role}`;
}
