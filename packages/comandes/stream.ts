/**
 * comandes's two SSE streams on top of sse.ts, as the contract has them (realtime/streams.ts): each frame is
 * `event: message` with `id: <seq>` and the event as JSON data; `event: done` and `event: error` end a connection,
 * and the client reconnects with `Last-Event-ID`. comandes then sends what was missed, or, when it can't (the first
 * connection, or one after too long away), starts with a `snapshot`.
 *
 * What this layer adds:
 * - **Replays dropped by seq:** an event whose seq isn't above the last one delivered is skipped. A snapshot is
 *   always delivered, and counting restarts from its seq (so a server whose log started over can't freeze the stream).
 * - **A message that doesn't parse** means this client may be missing something: it drops the connection and opens
 *   a fresh one without `Last-Event-ID`, so comandes starts over with a snapshot.
 */
import type * as z from 'zod/mini';
import type { ComandesError } from './result.ts';
import { ProblemBodySchema } from './schemas.ts';
import {
  connectEventStream,
  type EventStreamConnection,
  type EventStreamError,
  type EventStreamMessage,
  type EventStreamTuning,
} from './sse.ts';

export type StreamStatus =
  /** Opening the first connection. */
  | { readonly kind: 'connecting' }
  /** Connected: events arrive as they happen. */
  | { readonly kind: 'live' }
  /** Dropped, reconnecting: connection `attempt` opens after `delayMs`. */
  | { readonly kind: 'retrying'; readonly attempt: number; readonly delayMs: number }
  /** No more connections: `error` is why (a problem such as `unauthorized`), or absent after `close()`. */
  | { readonly kind: 'stopped'; readonly error?: ComandesError };

export interface StreamHandlers<E> {
  /**
   * Each new event, in order. A `snapshot` replaces what this stream keeps up to date (the customer's orders; the
   * event's state and ready board, and then fetch the menu again, which the public snapshot doesn't carry).
   */
  readonly onEvent: (event: E) => void;
  readonly onStatus?: (status: StreamStatus) => void;
}

export interface ComandesStream {
  /** Ends the stream; `onStatus` then gets `stopped` with no error. */
  close(): void;
  /**
   * Call it on `online`, and when the page becomes visible again: skips a retry's wait, or reconnects at once when the
   * open connection has heard nothing for 25 s (`staleAfterMs`), resuming from the last event.
   */
  retryNow(): void;
  /** The last event's id (its seq), to keep and pass back as `lastEventId` when the page opens again. */
  readonly lastEventId: string | null;
}

export interface OpenStreamOptions<E extends { readonly type: string; readonly seq: number }> {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly lastEventId: string | null;
  readonly schema: z.ZodMiniType<E>;
  readonly handlers: StreamHandlers<E>;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  readonly random: () => number;
  readonly tuning: EventStreamTuning;
}

function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

/** Why a stream stopped, as the client's error union. */
function stoppedError(error: EventStreamError): ComandesError {
  if (error.kind !== 'http') return { kind: 'network', reason: 'offline' };
  const body = ProblemBodySchema.safeParse(parseJson(error.body));
  if (body.success) return { kind: 'problem', problem: { ...body.data, httpStatus: error.status } };
  return { kind: 'badResponse', status: error.status, message: `HTTP ${String(error.status)} without a problem` };
}

export function openStream<E extends { readonly type: string; readonly seq: number }>(
  options: OpenStreamOptions<E>,
): ComandesStream {
  const { handlers } = options;
  const given = options.lastEventId === null ? Number.NaN : Number(options.lastEventId);
  let lastSeq: number | null = Number.isSafeInteger(given) ? given : null;
  let connection: EventStreamConnection | null = null;

  function onData(text: string): void {
    const parsed = options.schema.safeParse(parseJson(text));
    if (!parsed.success) {
      connection?.restart({ fresh: true, reason: 'a message did not parse' });
      return;
    }
    const event = parsed.data;
    if (event.type !== 'snapshot' && lastSeq !== null && event.seq <= lastSeq) return;
    lastSeq = event.seq;
    handlers.onEvent(event);
  }

  function onMessage(message: EventStreamMessage): void {
    switch (message.type) {
      case 'message':
        onData(message.data);
        return;
      case 'done':
      case 'error':
        // The server ended this connection: reconnect (after the backoff) and resume from the last event.
        connection?.restart({ fresh: false, reason: `server sent ${message.type}` });
        return;
      default:
        return;
    }
  }

  handlers.onStatus?.({ kind: 'connecting' });
  connection = connectEventStream({
    ...options.tuning,
    url: options.url,
    headers: options.headers,
    lastEventId: options.lastEventId,
    fetch: options.fetch,
    now: options.now,
    random: options.random,
    onOpen: () => {
      handlers.onStatus?.({ kind: 'live' });
    },
    onMessage,
    onRetrying: ({ attempt, delayMs }) => {
      handlers.onStatus?.({ kind: 'retrying', attempt, delayMs });
    },
    onStopped: (error) => {
      handlers.onStatus?.(error === null ? { kind: 'stopped' } : { kind: 'stopped', error: stoppedError(error) });
    },
  });
  return connection;
}
