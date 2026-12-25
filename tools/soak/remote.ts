// The run's own line to the show, as a tablet on this laptop: the latest state, every event to its listeners (none kept:
// five hours of them would be this harness's own leak), commands, and a connection that comes back when the show does.
import WebSocket from 'ws';
import { PROTOCOL_VERSION, type CommandName, type ShowState } from '@quina/protocol';

type Event = Record<string, unknown> & { type: string };

export class Remote {
  /** Its own name, as each console has: the relay retires an older socket with the same one. */
  private readonly id = `Robot-${Math.random().toString(36).slice(2, 6)}`;
  state: ShowState | null = null;
  readonly listeners: ((e: Event) => void)[] = [];
  drops = 0;
  lastMessageAtMs = Date.now();
  private readonly url: string;
  private ws: WebSocket | null = null;
  private seq = 0;
  private waiters: (() => void)[] = [];
  private closed = false;

  constructor(url: string) {
    this.url = url;
    this.connect();
  }

  private connect(): void {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.on('open', () => ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'hello', role: 'tablet', clientId: this.id })));
    ws.on('error', () => {});
    ws.on('close', () => {
      if (this.closed) return;
      this.drops += 1;
      setTimeout(() => this.connect(), 500);
    });
    ws.on('message', (data) => {
      this.lastMessageAtMs = Date.now();
      const message = JSON.parse(String(data)) as Event;
      if (message.type === 'state') this.state = message as unknown as ShowState;
      for (const listener of this.listeners) listener(message);
      for (const wake of this.waiters.splice(0)) wake();
    });
  }

  /** Sends a command; throws when the show refuses it within a moment. */
  async command(cmd: CommandName, fields: Record<string, unknown> = {}): Promise<void> {
    const reqId = `soak-${String(++this.seq)}`;
    let refused: string | null = null;
    const listen = (e: Event) => {
      if (e.type === 'command.rejected' && e.reqId === reqId) refused = `${cmd} rejected: ${String(e.reason)}${e.detail ? ` (${JSON.stringify(e.detail)})` : ''}`;
    };
    this.listeners.push(listen);
    this.ws?.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'cmd', cmd, reqId, ...fields }));
    await this.waitFor(() => (refused === null ? null : true), 700, true);
    this.listeners.splice(this.listeners.indexOf(listen), 1);
    if (refused !== null) throw new Error(refused);
  }

  async waitFor<T>(check: () => T | null | undefined | false, timeoutMs: number, quiet = false): Promise<T | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = check();
      if (found) return found;
      const left = deadline - Date.now();
      if (left <= 0) {
        if (quiet) return null;
        throw new Error(`timed out after ${String(timeoutMs)} ms at ${JSON.stringify(this.where())}`);
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(left, 250));
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  async until(what: string, test: (s: ShowState) => boolean, timeoutMs = 60_000): Promise<ShowState> {
    try {
      return (await this.waitFor(() => (this.state && test(this.state) ? this.state : null), timeoutMs)) as ShowState;
    } catch (error) {
      throw new Error(`waiting for ${what}: ${(error as Error).message}`);
    }
  }

  where(): Record<string, unknown> | null {
    const s = this.state;
    return s && { scene: s.scene, status: s.status, round: s.round.number, position: s.queue.position, song: s.current?.songId ?? null, hold: s.hold?.reason ?? null, pause: Boolean(s.pause), suspense: Boolean(s.suspense), transition: s.transition?.id ?? null, check: s.check ? { card: s.check.cardId, revealed: s.check.revealed.length, cue: s.check.cue } : null, claims: s.claims.map((c) => `${String(c.cardId)}:${c.status}`) };
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }
}
