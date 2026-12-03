/**
 * Server-sent events over fetch: a `text/event-stream` parser that follows the WHATWG HTML standard's "Interpreting
 * an event stream" (https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation), and
 * a connection that reconnects with `Last-Event-ID`. Unlike `EventSource`, fetch can send headers (the client key and
 * the customer token), so no stream tickets are needed. Nothing here knows comandes: stream.ts adds its seq rules.
 */

/** One dispatched event. */
export interface EventStreamMessage {
  /** The `event:` field, or `message` when there was none. */
  readonly type: string;
  /** The `data:` lines, joined with newlines. */
  readonly data: string;
  /** The last `id:` seen on this stream so far (it carries over to later events), or `''`. */
  readonly lastEventId: string;
}

export interface EventStreamParser {
  /** Feeds decoded text, in any chunks. */
  push(chunk: string): void;
  /** The last event ID as of the last dispatched event. */
  readonly lastEventId: string;
}

/**
 * A parser that calls `onMessage` for each dispatched event and `onRetry` for each valid `retry:` field. Text left
 * after the last blank line is an incomplete event; it's dropped when the stream ends (nothing to flush).
 */
export function createEventStreamParser(handlers: {
  readonly onMessage: (message: EventStreamMessage) => void;
  readonly onRetry?: (ms: number) => void;
  /** The last event ID a previous connection ended with. */
  readonly lastEventId?: string;
}): EventStreamParser {
  let buffer = '';
  let started = false;
  /** The previous chunk ended with CR, so a LF at the start of this one belongs to it. */
  let skipLf = false;
  let data = '';
  let type = '';
  let idBuffer = handlers.lastEventId ?? '';
  let lastEventId = idBuffer;

  function dispatch(): void {
    lastEventId = idBuffer;
    if (data === '') {
      type = '';
      return;
    }
    const message: EventStreamMessage = {
      type: type === '' ? 'message' : type,
      data: data.endsWith('\n') ? data.slice(0, -1) : data,
      lastEventId,
    };
    data = '';
    type = '';
    handlers.onMessage(message);
  }

  function processLine(line: string): void {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    switch (field) {
      case 'event':
        type = value;
        return;
      case 'data':
        data += `${value}\n`;
        return;
      case 'id':
        if (!value.includes('\u0000')) idBuffer = value;
        return;
      case 'retry':
        if (/^[0-9]+$/.test(value)) handlers.onRetry?.(Number.parseInt(value, 10));
        return;
      default:
        return;
    }
  }

  return {
    push(chunk: string): void {
      let text = chunk;
      if (!started && text !== '') {
        started = true;
        if (text.startsWith('\uFEFF')) text = text.slice(1);
      }
      if (skipLf && text.startsWith('\n')) text = text.slice(1);
      skipLf = false;
      buffer += text;
      let start = 0;
      for (let index = 0; index < buffer.length; index += 1) {
        const char = buffer[index];
        if (char !== '\n' && char !== '\r') continue;
        processLine(buffer.slice(start, index));
        if (char === '\r') {
          if (index + 1 === buffer.length) skipLf = true;
          else if (buffer[index + 1] === '\n') index += 1;
        }
        start = index + 1;
      }
      buffer = buffer.slice(start);
    },
    get lastEventId(): string {
      return lastEventId;
    },
  };
}

/** Why a connection ended. */
export type EventStreamError =
  /** An answer other than 200 `text/event-stream`; `body` is its text, for a problem+json. */
  | { readonly kind: 'http'; readonly status: number; readonly contentType: string | null; readonly body: string }
  /** fetch failed (offline, DNS, reset), or the body broke off. */
  | { readonly kind: 'network' }
  /** Nothing arrived, not even a comment, for `idleTimeoutMs`. */
  | { readonly kind: 'idle' }
  /** The server ended the stream. */
  | { readonly kind: 'ended' }
  /** The caller dropped the connection with `restart()`, for `reason`. */
  | { readonly kind: 'restarted'; readonly reason: string };

export interface EventStreamTuning {
  /** The first retry waits up to this long, unless the server sent `retry:` (default 1 s). */
  readonly initialRetryMs?: number;
  /** No retry waits longer (default 30 s). */
  readonly maxRetryMs?: number;
  /** A silent connection is dropped and opened again after this long (default 45 s; comandes comments every 20 s). */
  readonly idleTimeoutMs?: number;
  /** A connection that lasted this long resets the backoff (default 10 s). */
  readonly stableAfterMs?: number;
  /**
   * `retryNow()` on an open connection that has heard nothing for longer than this (no event, no comment) drops it
   * and opens another at once (default 25 s; comandes comments every 20 s). A phone that slept, or whose network came
   * back, can hold a stream that's dead without an error, which the idle timeout would only notice later; the new
   * connection catches up from the last event ID (comandes's customer app does the same since 67a3378).
   */
  readonly staleAfterMs?: number;
}

export interface EventStreamOptions extends EventStreamTuning {
  readonly url: string;
  /** Sent on every connection, with `Accept` and `Last-Event-ID` added. */
  readonly headers: Readonly<Record<string, string>>;
  readonly lastEventId: string | null;
  readonly fetch: typeof fetch;
  readonly now: () => number;
  /** In [0, 1): the jitter. */
  readonly random: () => number;
  readonly onOpen: () => void;
  readonly onMessage: (message: EventStreamMessage) => void;
  /** About to wait `delayMs` before connection `attempt` (1, 2…), after `error`. */
  readonly onRetrying: (retry: { readonly attempt: number; readonly delayMs: number; readonly error: EventStreamError }) => void;
  /** No more connections: `error` is why, or `null` after `close()`. */
  readonly onStopped: (error: EventStreamError | null) => void;
}

export interface EventStreamConnection {
  /** Ends the connection and every retry; `onStopped(null)` follows. */
  close(): void;
  /**
   * Call it on `online`, and when the page is visible again: skips the wait before the next retry, or reconnects at
   * once when the open connection has heard nothing for `staleAfterMs`.
   */
  retryNow(): void;
  /**
   * Drops the connection and opens another after the usual backoff, without the last event ID when `fresh` (so the
   * server starts over), for `reason` (which `onRetrying` reports).
   */
  restart(options: { readonly fresh: boolean; readonly reason: string }): void;
  readonly lastEventId: string | null;
}

/** A timer that fires `onIdle` once nothing has re-armed it for `ms`. */
function idleWatch(ms: number, onIdle: () => void): { arm(): void; stop(): void; fired(): boolean } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fired = false;
  return {
    arm(): void {
      // Workers' clearTimeout takes a number or null, not undefined (worker-configuration.d.ts).
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        fired = true;
        onIdle();
      }, ms);
    },
    stop(): void {
      if (timer !== undefined) clearTimeout(timer);
    },
    fired: () => fired,
  };
}

/** Statuses worth retrying: the server is busy or broken for now. Other 4xx answers and 204 stop the stream. */
function retryable(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Connects, and reconnects after drops with exponential backoff and full jitter (each wait is random in
 * [0, min(max, base × 2^n)]), sending the last event ID, until `close()` or an answer that isn't worth retrying.
 * It never polls: between drops it holds one open response.
 */
export function connectEventStream(options: EventStreamOptions): EventStreamConnection {
  const initialRetryMs = options.initialRetryMs ?? 1000;
  const maxRetryMs = options.maxRetryMs ?? 30_000;
  const idleTimeoutMs = options.idleTimeoutMs ?? 45_000;
  const stableAfterMs = options.stableAfterMs ?? 10_000;
  const staleAfterMs = options.staleAfterMs ?? 25_000;

  let closed = false;
  let attempt = 0;
  let retryBaseMs = initialRetryMs;
  let lastEventId = options.lastEventId;
  let current: AbortController | null = null;
  let wake: (() => void) | null = null;
  let restarted: EventStreamError | null = null;
  /** When the open connection last heard anything (null while none is open). */
  let heardAt: number | null = null;
  /** The next connection goes at once, with no backoff (a stale one dropped by `retryNow`). */
  let immediate = false;
  /** Read through a call: `close()` sets it while this code awaits, which TypeScript's narrowing can't see. */
  const isClosed = (): boolean => closed;

  type Outcome =
    | { readonly stop: true; readonly error: EventStreamError | null }
    | { readonly stop: false; readonly error: EventStreamError; readonly openedAt: number | null };

  async function connectOnce(): Promise<Outcome> {
    const controller = new AbortController();
    current = controller;
    restarted = null;
    const headers: Record<string, string> = { ...options.headers, Accept: 'text/event-stream' };
    if (lastEventId !== null && lastEventId !== '') headers['Last-Event-ID'] = lastEventId;
    let response: Response;
    try {
      response = await options.fetch(options.url, { headers, signal: controller.signal });
    } catch {
      return isClosed() ? { stop: true, error: null } : { stop: false, error: { kind: 'network' }, openedAt: null };
    }
    const contentType = response.headers.get('Content-Type');
    if (response.status !== 200 || contentType?.split(';')[0]?.trim().toLowerCase() !== 'text/event-stream') {
      const body = await response.text().catch(() => '');
      const error: EventStreamError = { kind: 'http', status: response.status, contentType, body };
      // A 200 that isn't an event stream is a captive portal or a proxy's page: worth another try.
      const again = response.status === 200 || retryable(response.status);
      return again ? { stop: false, error, openedAt: null } : { stop: true, error };
    }
    if (response.body === null) return { stop: false, error: { kind: 'ended' }, openedAt: null };

    const openedAt = options.now();
    heardAt = openedAt;
    options.onOpen();
    const parser = createEventStreamParser({
      lastEventId: lastEventId ?? '',
      onRetry: (ms) => {
        retryBaseMs = ms;
      },
      onMessage: (message) => {
        // After close() or restart(), the rest of the chunk being parsed is dropped.
        if (closed || restarted !== null) return;
        lastEventId = message.lastEventId;
        options.onMessage(message);
      },
    });
    const idle = idleWatch(idleTimeoutMs, () => {
      controller.abort();
    });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    // Ending the read on abort doesn't rely on the fetch tying its body to the signal.
    controller.signal.addEventListener('abort', () => void reader.cancel().catch(() => undefined), { once: true });
    try {
      idle.arm();
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        heardAt = options.now();
        idle.arm();
        parser.push(chunk.value);
        if (isClosed()) break;
      }
    } catch {
      // Aborted (close, idle) or the body broke off: decided below.
    } finally {
      heardAt = null;
      idle.stop();
      reader.releaseLock();
      controller.abort();
    }
    if (isClosed()) return { stop: true, error: null };
    const error: EventStreamError = takeRestart() ?? (idle.fired() ? { kind: 'idle' } : { kind: 'ended' });
    return { stop: false, error, openedAt };
  }

  /** The pending `restart()`'s error, once. */
  function takeRestart(): EventStreamError | null {
    const error = restarted;
    restarted = null;
    return error;
  }

  function wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(done, ms);
      function done(): void {
        clearTimeout(timer);
        wake = null;
        resolve();
      }
      wake = done;
    });
  }

  async function run(): Promise<void> {
    for (;;) {
      const outcome = await connectOnce();
      current = null;
      if (closed || outcome.stop) {
        closed = true;
        options.onStopped(outcome.error);
        return;
      }
      if (outcome.openedAt !== null && options.now() - outcome.openedAt >= stableAfterMs) attempt = 0;
      const delayMs = immediate ? 0 : Math.floor(options.random() * Math.min(maxRetryMs, retryBaseMs * 2 ** attempt));
      immediate = false;
      attempt += 1;
      options.onRetrying({ attempt, delayMs, error: outcome.error });
      await wait(delayMs);
      if (isClosed()) {
        options.onStopped(null);
        return;
      }
    }
  }

  void run();

  return {
    close(): void {
      if (closed) return;
      closed = true;
      current?.abort();
      wake?.();
    },
    retryNow(): void {
      if (closed) return;
      if (wake !== null) {
        wake();
        return;
      }
      if (heardAt === null || options.now() - heardAt <= staleAfterMs) return;
      immediate = true;
      restarted = { kind: 'restarted', reason: 'stale' };
      current?.abort();
    },
    restart({ fresh, reason }): void {
      if (closed) return;
      if (fresh) lastEventId = null;
      restarted = { kind: 'restarted', reason };
      current?.abort();
    },
    get lastEventId(): string | null {
      return lastEventId;
    },
  };
}
