// A fake WebSocket for a node test of a page's socket (engine/src/net/websocket.ts): `fakeWebSocket(t, server)` puts it
// in place of the global for the test, notes when each try starts (on the test's clock, mocked or not) and hands each
// new socket to `server`, which accepts, fails or closes it, typically from mocked timers.
import type { TestContext } from 'node:test';

/** What the fake server does with each new socket. */
export type FakeServer = (socket: FakeSocket) => void;

/** What a test sees: when each try started, and its socket. */
export interface FakeWorld {
  tries: number[];
  sockets: FakeSocket[];
}

let current: (FakeWorld & { server: FakeServer }) | null = null;

export class FakeSocket {
  static readonly OPEN = 1;
  readyState = 0;
  readonly url: string;
  readonly sent: string[] = [];
  private readonly listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor(url: string) {
    this.url = url;
    if (!current) throw new Error('fake-websocket: not installed');
    current.tries.push(Date.now());
    current.sockets.push(this);
    current.server(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  /** The server took the connection. */
  accept(): void {
    this.readyState = FakeSocket.OPEN;
    this.emit('open', {});
  }

  /** The server said something. */
  say(text: string): void {
    this.emit('message', { data: text });
  }

  /** The connection failed (refused, or the server is down): an error, then the close the page asks for. */
  fail(): void {
    this.emit('error', {});
  }

  /** Closed by the page (no code: a browser's 1005) or by the server with `code`. */
  close(code = 1005): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close', { code });
  }

  send(text: string): void {
    this.sent.push(text);
  }

  private emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

/** The fake in place of `WebSocket` until the test ends; the world fills as the page opens sockets. */
export function fakeWebSocket(t: TestContext, server: FakeServer): FakeWorld {
  const original = globalThis.WebSocket;
  const world: FakeWorld & { server: FakeServer } = { tries: [], sockets: [], server };
  current = world;
  Object.assign(globalThis, { WebSocket: FakeSocket });
  t.after(() => {
    Object.assign(globalThis, { WebSocket: original });
    current = null;
  });
  return world;
}

/** A server that is down: every try fails 30 ms after it starts. */
export const serverDown: FakeServer = (socket) => void setTimeout(() => socket.fail(), 30);

/** Let `ms` pass on mocked timers in 5 ms steps (a mocked tick runs only the timers already due by its end, none they set). */
export function advance(t: TestContext, ms: number): void {
  for (let passed = 0; passed < ms; passed += 5) t.mock.timers.tick(5);
}

/** The waits between tries, in ms. */
export const gaps = (tries: number[]): number[] => tries.slice(1).map((at, i) => at - tries[i]!);
