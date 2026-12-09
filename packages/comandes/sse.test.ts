// The event-stream parser against the WHATWG standard's examples and rules, and the reconnecting connection
// (Last-Event-ID, backoff with jitter and a cap, which answers stop it, retryNow, close, the idle watch).
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { connectEventStream, createEventStreamParser, type EventStreamError, type EventStreamMessage } from './sse.ts';

function parseAll(chunks: readonly string[], lastEventId?: string): { messages: EventStreamMessage[]; retries: number[] } {
  const messages: EventStreamMessage[] = [];
  const retries: number[] = [];
  const parser = createEventStreamParser({
    onMessage: (message) => messages.push(message),
    onRetry: (ms) => retries.push(ms),
    ...(lastEventId === undefined ? {} : { lastEventId }),
  });
  for (const chunk of chunks) parser.push(chunk);
  return { messages, retries };
}

const data = (messages: readonly EventStreamMessage[]): string[] => messages.map((message) => message.data);

test('WHATWG example: three messages, the second with two data lines', () => {
  const { messages } = parseAll([
    'data: This is the first message.\n\ndata: This is the second message, it\ndata: has two lines.\n\ndata: This is the third message.\n\n',
  ]);
  assert.deepEqual(data(messages), [
    'This is the first message.',
    'This is the second message, it\nhas two lines.',
    'This is the third message.',
  ]);
  assert.ok(messages.every((message) => message.type === 'message'));
});

test('WHATWG example: event types', () => {
  const { messages } = parseAll(['event: add\ndata: 73857293\n\nevent: remove\ndata: 2153\n\nevent: add\ndata: 113411\n\n']);
  assert.deepEqual(
    messages.map((message) => [message.type, message.data]),
    [
      ['add', '73857293'],
      ['remove', '2153'],
      ['add', '113411'],
    ],
  );
});

test('WHATWG example: data lines joined with newlines', () => {
  assert.deepEqual(data(parseAll(['data: YHOO\ndata: +2\ndata: 10\n\n']).messages), ['YHOO\n+2\n10']);
});

test('WHATWG example: a comment, ids carried over and reset, one leading space removed', () => {
  const { messages } = parseAll([': test stream\n\ndata: first event\nid: 1\n\ndata:second event\nid\n\ndata:  third event\n\n']);
  assert.deepEqual(
    messages.map((message) => [message.data, message.lastEventId]),
    [
      ['first event', '1'],
      ['second event', ''],
      [' third event', ''],
    ],
  );
});

test('WHATWG example: empty data dispatches, and an event cut off at the end is dropped', () => {
  assert.deepEqual(data(parseAll(['data\n\ndata\ndata\n\ndata:']).messages), ['', '\n']);
});

test('WHATWG example: a space after the colon is optional', () => {
  assert.deepEqual(data(parseAll(['data:test\n\ndata: test\n\n']).messages), ['test', 'test']);
});

test('CR, LF and CRLF all end lines, even when a CRLF is split across chunks', () => {
  assert.deepEqual(data(parseAll(['data: a\r\rdata: b\r\n\r\ndata: c\n\n']).messages), ['a', 'b', 'c']);
  assert.deepEqual(data(parseAll(['data: a\r', '\n', '\r', '\ndata: b\r', '\r']).messages), ['a', 'b']);
});

test('a field split across chunks, and a leading byte order mark', () => {
  assert.deepEqual(
    parseAll(['\uFEFFev', 'ent: hel', 'lo\nda', 'ta: {"seq":3}\n', '\n']).messages.map((message) => [message.type, message.data]),
    [['hello', '{"seq":3}']],
  );
});

test('retry takes ASCII digits only; an id with NUL is ignored; unknown fields are ignored', () => {
  const { messages, retries } = parseAll(['retry: 2500\nretry: 1s\nretry: -5\nid: 7\nid: 8\u0000\nfoo: bar\ndata: x\n\n']);
  assert.deepEqual(retries, [2500]);
  assert.equal(messages[0]?.lastEventId, '7');
});

test('the last event id carries over from a previous connection, and only moves when an event dispatches', () => {
  const parser = createEventStreamParser({ onMessage: () => undefined, lastEventId: '41' });
  assert.equal(parser.lastEventId, '41');
  parser.push('id: 42\n');
  assert.equal(parser.lastEventId, '41');
  parser.push('\n');
  assert.equal(parser.lastEventId, '42');
});

// ---------------------------------------------------------------------------------------------------------------
// The connection

/** A response whose body the test writes to. */
function streamResponse(status = 200, contentType = 'text/event-stream'): {
  response: Response;
  write: (text: string) => void;
  end: () => void;
} {
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const encoder = new TextEncoder();
  return {
    response: new Response(body, { status, headers: { 'Content-Type': contentType } }),
    write: (text) => controller?.enqueue(encoder.encode(text)),
    end: () => controller?.close(),
  };
}

interface FakeServer {
  readonly fetch: typeof fetch;
  /** The Last-Event-ID of each connection, in order. */
  readonly lastEventIds: (string | null)[];
  readonly headers: Headers[];
}

/** A fetch that answers each connection with the next of `answers` (a function of the connection's index). */
function fakeServer(answer: (index: number, signal: AbortSignal) => Response | Promise<Response>): FakeServer {
  const lastEventIds: (string | null)[] = [];
  const headers: Headers[] = [];
  const fetchFake: typeof fetch = (_input, init) => {
    const requestHeaders = new Headers(init?.headers);
    headers.push(requestHeaders);
    lastEventIds.push(requestHeaders.get('Last-Event-ID'));
    const signal = init?.signal ?? new AbortController().signal;
    return Promise.resolve(answer(lastEventIds.length - 1, signal));
  };
  return { fetch: fetchFake, lastEventIds, headers };
}

function until(check: () => boolean, ms = 2000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = (): void => {
      if (check()) resolve();
      else if (Date.now() - started > ms) reject(new Error('timed out waiting'));
      else setTimeout(tick, 2);
    };
    tick();
  });
}

interface Recorded {
  readonly messages: EventStreamMessage[];
  readonly retries: { attempt: number; delayMs: number; error: EventStreamError }[];
  stopped: { error: EventStreamError | null } | null;
}

function record(): Recorded {
  return { messages: [], retries: [], stopped: null };
}

// Every stream a test opens is closed after it, whatever happened: a failed assertion skipped the test's own close(),
// and the stream went on retrying (every millisecond) for ever, which kept the file's process alive until the gate's
// step timeout (the comandes mock's test did, 7 Dec).
const openStreams = new Set<{ close(): void }>();
function kept<S extends { close(): void }>(stream: S): S {
  openStreams.add(stream);
  return stream;
}
afterEach(() => {
  for (const stream of openStreams) stream.close();
  openStreams.clear();
});

function connect(server: FakeServer, recorded: Recorded, extra: Partial<Parameters<typeof connectEventStream>[0]> = {}) {
  return kept(connectEventStream({
    url: 'https://comandes.test/v1/events/evt_1/stream',
    headers: { 'Comandes-Client': 'cpk_test' },
    lastEventId: null,
    fetch: server.fetch,
    now: Date.now,
    random: () => 0,
    initialRetryMs: 1,
    onOpen: () => undefined,
    onMessage: (message) => recorded.messages.push(message),
    onRetrying: (retry) => recorded.retries.push(retry),
    onStopped: (error) => {
      recorded.stopped = { error };
    },
    ...extra,
  }));
}

test('reconnects after the server ends the stream, sending the last event id', async () => {
  const bodies: ReturnType<typeof streamResponse>[] = [];
  const server = fakeServer(() => {
    const next = streamResponse();
    bodies.push(next);
    return next.response;
  });
  const recorded = record();
  const connection = connect(server, recorded, { lastEventId: '10' });
  await until(() => bodies.length === 1);
  bodies[0]?.write('id: 11\nevent: x\ndata: {}\n\n');
  bodies[0]?.end();
  await until(() => bodies.length === 2);
  assert.deepEqual(server.lastEventIds, ['10', '11']);
  assert.equal(server.headers[0]?.get('Accept'), 'text/event-stream');
  assert.equal(server.headers[0].get('Comandes-Client'), 'cpk_test');
  assert.equal(recorded.retries[0]?.error.kind, 'ended');
  assert.equal(connection.lastEventId, '11');
  connection.close();
  await until(() => recorded.stopped !== null);
  assert.deepEqual(recorded.stopped, { error: null });
});

test('backoff grows exponentially with full jitter, up to the cap, and the server\'s retry sets its base', async () => {
  const server = fakeServer(() => new Response('busy', { status: 503 }));
  const recorded = record();
  const connection = connect(server, recorded, { random: () => 0.999, initialRetryMs: 4, maxRetryMs: 20 });
  await until(() => recorded.retries.length >= 5);
  connection.close();
  assert.deepEqual(
    recorded.retries.slice(0, 5).map((retry) => retry.delayMs),
    [3, 7, 15, 19, 19],
  );
  assert.equal(recorded.retries[0]?.error.kind, 'http');

  const withRetry = fakeServer((index) => {
    if (index > 0) return new Response('busy', { status: 503 });
    const next = streamResponse();
    next.write('retry: 8\n\n');
    next.end();
    return next.response;
  });
  const second = record();
  const again = connect(withRetry, second, { random: () => 0.5, initialRetryMs: 1000 });
  await until(() => second.retries.length >= 2);
  again.close();
  assert.deepEqual(
    second.retries.slice(0, 2).map((retry) => retry.delayMs),
    [4, 8],
  );
});

test('401, 403, 404 and 204 stop the stream; 429, 5xx and a 200 that isn\'t a stream are retried', async () => {
  for (const status of [401, 403, 404, 204]) {
    const recorded = record();
    connect(fakeServer(() => new Response(status === 204 ? null : '{}', { status })), recorded);
    await until(() => recorded.stopped !== null);
    const error = recorded.stopped?.error;
    assert.equal(error?.kind === 'http' ? error.status : null, status);
    assert.equal(recorded.retries.length, 0);
  }
  for (const response of [
    () => new Response('', { status: 429 }),
    () => new Response('', { status: 502 }),
    () => new Response('<html>wifi</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
  ]) {
    const recorded = record();
    const connection = connect(fakeServer(response), recorded);
    await until(() => recorded.retries.length >= 2);
    connection.close();
  }
});

test('a fetch that fails is a network error, retried', async () => {
  const server = fakeServer(() => Promise.reject(new TypeError('Failed to fetch')));
  const recorded = record();
  const connection = connect(server, recorded);
  await until(() => recorded.retries.length >= 2);
  connection.close();
  assert.equal(recorded.retries[0]?.error.kind, 'network');
});

test('retryNow skips the wait; close during the wait stops it', async () => {
  const server = fakeServer(() => new Response('', { status: 503 }));
  const recorded = record();
  const connection = connect(server, recorded, { random: () => 0.999, initialRetryMs: 60_000 });
  await until(() => recorded.retries.length === 1);
  connection.retryNow();
  await until(() => recorded.retries.length === 2);
  assert.equal(server.lastEventIds.length, 2);
  connection.close();
  await until(() => recorded.stopped !== null);
  assert.equal(server.lastEventIds.length, 2);
});

test('a silent connection is dropped after idleTimeoutMs and opened again; comments keep it alive', async () => {
  const bodies: ReturnType<typeof streamResponse>[] = [];
  const server = fakeServer(() => {
    const next = streamResponse();
    bodies.push(next);
    return next.response;
  });
  const recorded = record();
  const connection = connect(server, recorded, { idleTimeoutMs: 60 });
  await until(() => bodies.length === 1);
  for (let index = 0; index < 4; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    bodies[0]?.write(': ping\n');
  }
  assert.equal(bodies.length, 1);
  await until(() => bodies.length === 2);
  assert.equal(recorded.retries[0]?.error.kind, 'idle');
  connection.close();
});

test('a connection that lasted stableAfterMs resets the backoff', async () => {
  let clock = 0;
  const server = fakeServer((index) => {
    const next = streamResponse();
    if (index === 2) {
      setTimeout(() => {
        clock += 100;
        next.end();
      }, 5);
    } else next.end();
    return next.response;
  });
  const recorded = record();
  const connection = connect(server, recorded, { now: () => clock, random: () => 0.999, initialRetryMs: 2, stableAfterMs: 50 });
  await until(() => recorded.retries.length >= 4);
  connection.close();
  // Waits 1, 3, then (after a connection that "lasted" 100 ms) back to 1.
  assert.deepEqual(
    recorded.retries.slice(0, 4).map((retry) => retry.delayMs),
    [1, 3, 1, 3],
  );
});

test('retryNow on an open connection silent for staleAfterMs reconnects at once from the last event; a lively one stays', async () => {
  let clock = 0;
  const bodies: ReturnType<typeof streamResponse>[] = [];
  const server = fakeServer(() => {
    const next = streamResponse();
    bodies.push(next);
    return next.response;
  });
  const recorded = record();
  // A long backoff and idle timeout: only the stale check can reconnect within the test.
  const connection = connect(server, recorded, { now: () => clock, random: () => 0.999, initialRetryMs: 60_000, idleTimeoutMs: 60_000, staleAfterMs: 25_000 });
  await until(() => bodies.length === 1);
  bodies[0]?.write('id: 7\nevent: x\ndata: {}\n\n');
  await until(() => recorded.messages.length === 1);
  clock += 20_000;
  bodies[0]?.write(': ping\n');
  await new Promise((resolve) => setTimeout(resolve, 10));
  clock += 20_000;
  connection.retryNow();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(bodies.length, 1, 'a comment 20 s ago: still alive, kept');
  clock += 6000;
  connection.retryNow();
  await until(() => bodies.length === 2);
  assert.deepEqual(recorded.retries.map((retry) => [retry.delayMs, retry.error]), [[0, { kind: 'restarted', reason: 'stale' }]], 'at once, no backoff');
  assert.deepEqual(server.lastEventIds, [null, '7'], 'it resumes after the last event');
  connection.close();
  await until(() => recorded.stopped !== null);
});
