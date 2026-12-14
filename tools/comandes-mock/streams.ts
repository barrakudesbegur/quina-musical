// The mock's two SSE streams, as comandes sends them: frames of `id: <seq>`, `event: message` and the event as JSON
// data; a comment every few seconds; a reconnect with `Last-Event-ID` gets what it missed from the event log, and a
// connection that can't resume (no id, too old, or newer than the log after a reset) starts with a `snapshot` (the
// public one with the venue map's version).
import type { ServerResponse } from 'node:http';
import type { EventState, Order, ReadyBoard, Tables } from '../../packages/comandes/index.ts';
import type { LogEntry } from './event.ts';

export interface StreamSources {
  eventState(): EventState;
  readyBoard(): ReadyBoard;
  /** The table list and the venue map: the public snapshot carries the map's version. */
  tables(): Tables;
  ordersOf(customerId: string): readonly Order[];
}

export interface StreamHub {
  publish(entry: LogEntry): void;
  openPublic(response: ServerResponse, lastEventId: number | null): void;
  openCustomer(response: ServerResponse, customerId: string, lastEventId: number | null): void;
  /** Ends every connection with `event: done` (clients reconnect), and forgets the log. */
  reset(): void;
  close(): void;
}

type Audience = { readonly kind: 'public' } | { readonly kind: 'customer'; readonly customerId: string };

interface Subscriber {
  readonly response: ServerResponse;
  readonly audience: Audience;
}

/** What `entry` is on a stream for `audience`, or null when it isn't on it. */
function eventFor(entry: LogEntry, audience: Audience): Record<string, unknown> | null {
  switch (entry.kind) {
    case 'order':
      return audience.kind === 'customer' && entry.order.customerId === audience.customerId
        ? { type: entry.type, seq: entry.seq, at: entry.at, order: entry.order }
        : null;
    case 'menu':
      return audience.kind === 'public' && entry.entry.customerVisible
        ? { type: 'menu.entry_updated', seq: entry.seq, at: entry.at, entry: entry.entry }
        : null;
    case 'event':
      return audience.kind === 'public' ? { type: 'event.updated', seq: entry.seq, at: entry.at, event: entry.event } : null;
    case 'readyBoard':
      return audience.kind === 'public'
        ? { type: 'ready_board.updated', seq: entry.seq, at: entry.at, readyBoard: entry.readyBoard, change: entry.change }
        : null;
    case 'venueMap':
      return audience.kind === 'public' ? { type: 'venue_map.updated', seq: entry.seq, at: entry.at, version: entry.version } : null;
    case 'category':
      return audience.kind === 'public' && entry.customersSee
        ? { type: 'menu.category_updated', seq: entry.seq, at: entry.at, category: entry.category }
        : null;
    case 'payment':
      // A payment try is members-only in comandes: the customer stream carries the order turning paid, not its tries.
      return null;
    default:
      return entry satisfies never;
  }
}

const frame = (seq: number, data: unknown): string => `id: ${String(seq)}\nevent: message\ndata: ${JSON.stringify(data)}\n\n`;

export function createStreamHub(options: {
  readonly sources: () => StreamSources;
  /** How many log entries are kept for resuming (comandes keeps more). */
  readonly logLimit: number;
  /** A comment this often keeps proxies from closing a quiet stream (comandes: 20 s). */
  readonly pingMs: number;
  readonly now: () => number;
}): StreamHub {
  let log: LogEntry[] = [];
  const subscribers = new Set<Subscriber>();
  const ping = setInterval(() => {
    for (const subscriber of subscribers) subscriber.response.write(': ping\n\n');
  }, options.pingMs);
  ping.unref();

  function head(): number {
    return log.at(-1)?.seq ?? 0;
  }

  function snapshot(audience: Audience): Record<string, unknown> {
    const sources = options.sources();
    const base = { type: 'snapshot', seq: Math.max(1, head()), at: new Date(options.now()).toISOString() };
    return audience.kind === 'public'
      ? { ...base, event: sources.eventState(), readyBoard: sources.readyBoard(), venueMapVersion: sources.tables().version }
      : { ...base, orders: sources.ordersOf(audience.customerId) };
  }

  function open(response: ServerResponse, audience: Audience, lastEventId: number | null): void {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const oldest = log[0]?.seq ?? head() + 1;
    const resumable = lastEventId !== null && lastEventId >= oldest - 1 && lastEventId <= head();
    if (resumable) {
      for (const entry of log) {
        if (entry.seq <= lastEventId) continue;
        const event = eventFor(entry, audience);
        if (event !== null) response.write(frame(entry.seq, event));
      }
    } else {
      const event = snapshot(audience);
      response.write(frame(Math.max(1, head()), event));
    }
    const subscriber: Subscriber = { response, audience };
    subscribers.add(subscriber);
    response.on('close', () => subscribers.delete(subscriber));
  }

  return {
    publish(entry) {
      log.push(entry);
      if (log.length > options.logLimit) log = log.slice(-options.logLimit);
      for (const subscriber of subscribers) {
        const event = eventFor(entry, subscriber.audience);
        if (event !== null) subscriber.response.write(frame(entry.seq, event));
      }
    },
    openPublic: (response, lastEventId) => {
      open(response, { kind: 'public' }, lastEventId);
    },
    openCustomer: (response, customerId, lastEventId) => {
      open(response, { kind: 'customer', customerId }, lastEventId);
    },
    reset() {
      log = [];
      for (const subscriber of subscribers) subscriber.response.end('event: done\ndata: \n\n');
      subscribers.clear();
    },
    close() {
      clearInterval(ping);
      for (const subscriber of subscribers) subscriber.response.end();
      subscribers.clear();
    },
  };
}
