// The last net for a runaway client: each WebSocket's incoming messages over a sliding window. Every incoming message is
// billed (20 make a request), whatever the GameRoom does with it, so a client stuck in a loop costs requests even when
// the GameRoom ignores it. Above an extreme sustained rate the GameRoom closes that socket (its client reconnects with
// its own backoff). Pure: the caps, and the count per socket.
import { SlidingCount } from './sliding-count.ts';

/**
 * Messages one socket may send in `windowMs`, by role. A net for a truly runaway client only (a loop sends thousands a
 * second), never for a busy one, so each cap is many times its role's legitimate peak, and a false positive (a presenter
 * cut off mid-drag) is the worse mistake. They stay this generous on purpose, though today's clients send far less: a
 * client closed here waits its longest before coming back (FLOOD_CLOSE), so a wrong cut keeps that screen away for up
 * to half a minute.
 * - show (the laptop link): `state` at most 4 a second (LINK.stateEveryMs), a few events per Spin, journal uploads one
 *   at a time (each waits for its ack), a keepalive: under 10 a second even right after a reconnect. 300 a second for
 *   10 s is a loop.
 * - projector: a hello, a `getState`, then its clock pings (apps/stage/config.ts PROJECTOR.clock): a burst of 8, 120 ms
 *   apart, at the start, then one every 2 s, and one every 10 s while none of its pongs come back (the laptop's link
 *   away). About 15 in its first window, 5 in each after; 60 a second is a loop.
 * - console: a hello and the presenters' commands. A dragged volume slider sends at most one `setVolume` every 100 ms
 *   (apps/console/logic/volumes.ts VOLUME_SEND_EVERY_MS), about 10 a second, 100 in a window; all its sliders dragged
 *   at once with every button pressed stay in the hundreds. 200 a second for 10 s is a loop.
 * - phone: only a `phone.qrOpened` as it opens a printed QR (protocol phone.ts), about one per page load; anything else
 *   is ignored (and billed): 3 a second is already a broken client.
 */
export const MESSAGE_CAPS = Object.freeze({
  windowMs: 10_000,
  perWindow: Object.freeze({ show: 3_000, projector: 600, console: 2_000, phone: 30 }),
});

export type CappedRole = keyof typeof MESSAGE_CAPS.perWindow;

/** The close code for a socket over its cap (close-codes.ts). */
export { FLOOD_CLOSE } from './close-codes.ts';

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
