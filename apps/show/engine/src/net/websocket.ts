// The relay's WebSocket for a page: the Transport (net/bus.ts) a browser connects its Bus through. Kept apart from
// bus.ts, which the engine's core imports and which touches no browser global (runtime/, D348).
import type { Transport, TransportHandlers } from './bus.ts';

/** The relay's WebSocket on this page's host (`/ws`). */
export function relayUrl(): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/** A WebSocket that reconnects with backoff (0.5 s doubling to 5 s). */
export class WebSocketTransport implements Transport {
  readonly url: string;
  socket: WebSocket | null = null;

  constructor(url = relayUrl()) {
    this.url = url;
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  connect(handlers: TransportHandlers): void {
    let retry = 500;
    const open = () => {
      const socket = new WebSocket(this.url);
      this.socket = socket;
      socket.addEventListener('open', () => {
        retry = 500;
        handlers.open();
      });
      socket.addEventListener('message', (event: MessageEvent<unknown>) => handlers.message(String(event.data)));
      socket.addEventListener('close', () => {
        handlers.close();
        setTimeout(open, retry);
        retry = Math.min(retry * 2, 5000);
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
