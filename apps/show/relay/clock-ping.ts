// The projector page's clock against the relay's (D277, plan §1.3): a paired socket's `clock.ping` gets a `clock.pong`
// back, to it alone, with the relay's clock (epoch ms in sub-ms steps: `performance.timeOrigin + performance.now()`, the
// same clock the show page's sound-out times are on, on this laptop). Pure but for the clock passed in; tested in
// tests/relay-screens.test.ts.
import { PROTOCOL_VERSION, readClockPing, type ClockPong } from '@quina/protocol';

/** The relay's clock, epoch ms with sub-ms resolution. */
export const relayClockMs = (): number => performance.timeOrigin + performance.now();

/** The answer to a `clock.ping`, or null when the message isn't a well-formed one. */
export function clockPong(message: unknown, relayMs: number): string | null {
  const ping = readClockPing(message);
  return ping && JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs } satisfies ClockPong);
}
