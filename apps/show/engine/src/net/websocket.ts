// The relay's WebSocket for a page: the Transport (net/bus.ts) a browser connects its Bus through. Kept apart from
// bus.ts, which the engine's core imports and which touches no browser global (runtime/, D348).
import { FLOOD_CLOSE } from '@quina/protocol';
import type { Transport, TransportHandlers } from './bus.ts';

/** The relay's WebSocket on this page's host (`/ws`). */
export function relayUrl(): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/** How a page's socket waits between tries (`Backoff`). */
export interface ReconnectPolicy {
  /** The longest wait after the first failure. */
  readonly firstMs: number;
  /** The longest wait of all: the waits double from `firstMs` up to it. */
  readonly maxMs: number;
  /** A connection that stayed open this long was a real one: after it the waits start from `firstMs` again. A
   *  shorter one (accepted, then dropped) counts as one more failure. */
  readonly stableMs: number;
}

/**
 * The waits, by where the socket goes (packages/ui/client/endpoints.ts picks one). The laptop's relay on the LAN costs
 * nothing per try and the show wants its consoles back at once, so its waits stay short (0.5 s doubling to 5 s, from
 * the start again on every open). In the cloud every try is a billed Worker request (and the GameRoom's), so the waits
 * grow to 30 s and start again only after a minute up. The old waits, the LAN's everywhere, meant 720 tries an hour per
 * page while the cloud was down and one every 0.5 s from a cloud that accepted and dropped (the cloud review after the
 * 30 Nov outage).
 */
export const RECONNECT = Object.freeze({
  lan: Object.freeze({ firstMs: 500, maxMs: 5_000, stableMs: 0 }),
  cloud: Object.freeze({ firstMs: 500, maxMs: 30_000, stableMs: 60_000 }),
} satisfies Record<string, ReconnectPolicy>);

/**
 * A socket's waits between tries: each is a ceiling that doubles per failure from `firstMs` to `maxMs`, with equal
 * jitter (half of it fixed, the other half random), so pages that lost the same server come back spread out and never
 * later than the ceiling. A FLOOD_CLOSE (the cloud cut the socket for sending far too much) goes straight to `maxMs`,
 * however long the socket was up. Pure: the caller says when the socket opened and closed.
 */
export class Backoff {
  private readonly policy: ReconnectPolicy;
  private readonly random: () => number;
  private failures = 0;
  private openedAtMs: number | null = null;

  constructor(policy: ReconnectPolicy, random: () => number = Math.random) {
    this.policy = policy;
    this.random = random;
  }

  /** The socket opened at `nowMs`. */
  opened(nowMs: number): void {
    this.openedAtMs = nowMs;
  }

  /** The socket closed at `nowMs` (or never opened), with its close `code`: the wait before the next try, in ms. */
  closed(nowMs: number, code?: number): number {
    const { firstMs, maxMs, stableMs } = this.policy;
    // A flood: the longest wait now and for the failures after it; never the stable reset, which a loop that ran a
    // while would otherwise earn.
    if (code === FLOOD_CLOSE) this.failures = Math.max(this.failures, Math.ceil(Math.log2(maxMs / firstMs)));
    else if (this.openedAtMs !== null && nowMs - this.openedAtMs >= stableMs) this.failures = 0;
    this.openedAtMs = null;
    const ceilingMs = Math.min(maxMs, firstMs * 2 ** this.failures);
    if (ceilingMs < maxMs) this.failures++;
    return ceilingMs / 2 + (this.random() * ceilingMs) / 2;
  }
}

/** A WebSocket that reconnects with backoff (`RECONNECT`: the relay's on the LAN unless told otherwise). */
export class WebSocketTransport implements Transport {
  readonly url: string;
  readonly reconnect: ReconnectPolicy;
  socket: WebSocket | null = null;

  constructor(url = relayUrl(), reconnect: ReconnectPolicy = RECONNECT.lan) {
    this.url = url;
    this.reconnect = reconnect;
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  connect(handlers: TransportHandlers): void {
    const backoff = new Backoff(this.reconnect);
    const open = () => {
      const socket = new WebSocket(this.url);
      this.socket = socket;
      socket.addEventListener('open', () => {
        backoff.opened(Date.now());
        handlers.open();
      });
      socket.addEventListener('message', (event: MessageEvent<unknown>) => handlers.message(String(event.data)));
      socket.addEventListener('close', (event: CloseEvent) => {
        handlers.close();
        setTimeout(open, backoff.closed(Date.now(), event.code));
      });
      socket.addEventListener('error', () => socket.close());
    };
    open();
  }

  send(text: string): boolean {
    if (!this.connected || !this.socket) return false;
    this.socket.send(text);
    return true;
  }
}
