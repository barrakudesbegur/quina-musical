// The relay's WebSocket for a page: the Transport (net/bus.ts) a browser connects its Bus through. Kept apart from
// bus.ts, which the engine's core imports and which touches no browser global (runtime/, D348).
import { FLOOD_CLOSE, LineWatch, PROTOCOL_VERSION, type LineTimes } from '@quina/protocol';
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

/** What the relay and the cloud always answer, to that socket alone. */
function clockPing(): string {
  const sentMs = Date.now();
  return JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.ping', id: sentMs, sentMs });
}

/** A WebSocket that reconnects with backoff (`RECONNECT`: the relay's on the LAN unless told otherwise), also, with
 *  `lineTimes`, from a line that died without a goodbye (protocol line-watch.ts). */
export class WebSocketTransport implements Transport {
  readonly url: string;
  readonly reconnect: ReconnectPolicy;
  readonly lineTimes: LineTimes | null;
  socket: WebSocket | null = null;

  constructor(url = relayUrl(), reconnect: ReconnectPolicy = RECONNECT.lan, lineTimes: LineTimes | null = null) {
    this.url = url;
    this.reconnect = reconnect;
    this.lineTimes = lineTimes;
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  connect(handlers: TransportHandlers): void {
    const backoff = new Backoff(this.reconnect);
    /** Something has come on some connection: the other end speaks to this page. */
    let spoken = false;
    const open = () => {
      const socket = new WebSocket(this.url);
      this.socket = socket;
      /** Once per socket: the browser's word that it closed, or the watch's that its line is dead. */
      const over = (code?: number) => {
        if (this.socket !== socket) return;
        this.socket = null;
        line?.stop();
        handlers.close();
        setTimeout(open, backoff.closed(Date.now(), code));
      };
      const line = this.lineTimes && new LineWatch({
        times: this.lineTimes,
        timers: { set: (run, ms) => setTimeout(run, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) },
        random: Math.random,
        hidden: () => typeof document !== 'undefined' && document.hidden,
        ask: () => this.send(clockPing()),
        // Its own close would only come once the browser has waited for the other end's goodbye.
        dead: () => {
          over();
          socket.close();
        },
      });
      line?.opening();
      socket.addEventListener('open', () => {
        if (this.socket !== socket) return;
        // It speaks at once, except the relay to a device that isn't paired: there, nothing to watch until it does.
        if (spoken) line?.opening();
        else line?.stop();
        backoff.opened(Date.now());
        handlers.open();
      });
      socket.addEventListener('message', (event: MessageEvent<unknown>) => {
        if (this.socket !== socket) return;
        spoken = true;
        line?.heard();
        handlers.message(String(event.data));
      });
      socket.addEventListener('close', (event: CloseEvent) => over(event.code));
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
