// The two streams through the client against a fake SSE server: frames as the contract sends them, replays dropped
// by seq, a snapshot always taken, every public message comandes sends (the venue map's included) read on one
// connection, a snapshot without the map's version refused, a message that doesn't parse answered with a fresh connection (no Last-Event-ID, so
// comandes starts over with a snapshot), `done` and `error` frames answered with a resuming reconnect, and a 401 that
// stops the stream with its problem.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { createComandesClient } from './client.ts';
import { AT, combinat, refresc, wireOrder } from './fixtures.test-data.ts';
import { PublicStreamEventSchema, type CustomerStreamEvent, type PublicStreamEvent } from './schemas.ts';
import type { StreamStatus } from './stream.ts';

const TOKEN = 'ct_0123456789abcdefghjkmnpqrstvwxyz';

interface Connection {
  readonly headers: Headers;
  readonly url: string;
  write(text: string): void;
  end(): void;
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

/** A fetch whose every call is a stream the test writes to (or `answer` for a plain response). */
function sseServer(answer?: (index: number) => Response | null) {
  const connections: Connection[] = [];
  const encoder = new TextEncoder();
  const fetchFake: typeof fetch = (input, init) => {
    const fixed = answer?.(connections.length) ?? null;
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    connections.push({
      headers: new Headers(init?.headers),
      url: input instanceof Request ? input.url : input.toString(),
      write: (text) => controller?.enqueue(encoder.encode(text)),
      end: () => controller?.close(),
    });
    return Promise.resolve(fixed ?? new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }));
  };
  const raw = createComandesClient({
    baseUrl: 'https://comandes.test/v1',
    clientKey: 'cpk_test',
    fetch: fetchFake,
    random: () => 0,
    stream: { initialRetryMs: 1 },
  });
  const client: typeof raw = { ...raw, streamEvent: (params) => kept(raw.streamEvent(params)), streamCustomerOrders: (params) => kept(raw.streamCustomerOrders(params)) };
  return { client, connections };
}

const frame = (seq: number, data: unknown): string => `event: message\nid: ${String(seq)}\ndata: ${JSON.stringify(data)}\n\n`;

/** The `index`th item, which the test expects to be there. */
function nth<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) assert.fail(`no item ${String(index)}`);
  return item;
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

const eventState = { status: 'open', customerOrdering: { paused: false } };
const snapshot = (seq: number, venueMapVersion = 1) => ({
  type: 'snapshot',
  seq,
  at: AT,
  event: eventState,
  readyBoard: { ready: [], preparing: [] },
  venueMapVersion,
});

test('the public stream: a snapshot, then events in order, replays dropped, unknown types delivered as unknown', async () => {
  const { client, connections } = sseServer();
  const events: PublicStreamEvent[] = [];
  const statuses: StreamStatus['kind'][] = [];
  const stream = client.streamEvent({
    eventId: 'evt_1',
    handlers: { onEvent: (event) => events.push(event), onStatus: (status) => statuses.push(status.kind) },
  });
  await until(() => connections.length === 1);
  assert.equal(nth(connections, 0).url, 'https://comandes.test/v1/events/evt_1/stream');
  assert.equal(nth(connections, 0).headers.get('Comandes-Client'), 'cpk_test');
  assert.equal(nth(connections, 0).headers.get('Last-Event-ID'), null);
  nth(connections, 0).write(': ping\n\n');
  nth(connections, 0).write(frame(10, snapshot(10)));
  nth(connections, 0).write(frame(11, { type: 'event.updated', seq: 11, at: AT, event: { ...eventState, customerOrdering: { paused: true } } }));
  nth(connections, 0).write(frame(11, { type: 'event.updated', seq: 11, at: AT, event: eventState }));
  nth(connections, 0).write(frame(12, { type: 'ready_board.updated', seq: 12, at: AT, readyBoard: { ready: [7], preparing: [] }, change: { kind: 'ready', number: 7 } }));
  nth(connections, 0).write(frame(13, { type: 'bar.lightsOn', seq: 13, at: AT }));
  await until(() => events.length === 4);
  assert.deepEqual(
    events.map((event) => [event.type, event.seq]),
    [
      ['snapshot', 10],
      ['event.updated', 11],
      ['ready_board.updated', 12],
      ['unknown', 13],
    ],
  );
  assert.deepEqual(statuses.slice(0, 2), ['connecting', 'live']);
  assert.equal(stream.lastEventId, '13');
  stream.close();
  await until(() => statuses.at(-1) === 'stopped');
});

/** Every public message comandes sends (2a89b89 on both environments since 1 Dec 2026), then the venue map's. */
const PUBLIC_MESSAGES = [
  snapshot(10),
  { type: 'event.updated', seq: 11, at: AT, event: { ...eventState, customerOrdering: { paused: true, message: 'La barra està plena' } } },
  { type: 'menu.entry_updated', seq: 12, at: AT, entry: combinat },
  { type: 'menu.entry_removed', seq: 13, at: AT, menuEntryId: refresc.id },
  { type: 'ready_board.updated', seq: 14, at: AT, readyBoard: { ready: [7], preparing: [8] }, change: { kind: 'ready', number: 7 } },
] as const;
const VENUE_MAP_MESSAGES = [
  { type: 'venue_map.updated', seq: 15, at: AT, version: 2 },
  snapshot(16, 2),
] as const;
/** A category changed in comandes's catalog (9aa17bc, on staging since 5 Dec 2026): comandes's own example. */
const CATEGORY_MESSAGES = [
  {
    type: 'menu.category_updated',
    seq: 17,
    at: AT,
    category: {
      id: 'cat_01mawhdag31800000000000003',
      name: 'Begudes',
      sortOrder: 1,
      tone: 'drink',
      icon: { url: 'https://comandes.barrakudesbegur.org/v1/illustrations/icon-refresc.3f9a1c0b7d22.svg', mediaType: 'image/svg+xml' },
    },
  },
] as const;

test('every public message parses, the venue map and category ones included: each delivered as its own type, on one connection', async () => {
  const { client, connections } = sseServer();
  const events: PublicStreamEvent[] = [];
  const statuses: StreamStatus['kind'][] = [];
  const stream = client.streamEvent({
    eventId: 'evt_1',
    handlers: { onEvent: (event) => events.push(event), onStatus: (status) => statuses.push(status.kind) },
  });
  await until(() => connections.length === 1);
  for (const message of [...PUBLIC_MESSAGES, ...VENUE_MAP_MESSAGES, ...CATEGORY_MESSAGES]) nth(connections, 0).write(frame(message.seq, message));
  await until(() => events.length === 8);
  assert.deepEqual(
    events.map((event) => [event.type, event.seq]),
    [
      ['snapshot', 10],
      ['event.updated', 11],
      ['menu.entry_updated', 12],
      ['menu.entry_removed', 13],
      ['ready_board.updated', 14],
      ['venue_map.updated', 15],
      ['snapshot', 16],
      ['menu.category_updated', 17],
    ],
  );
  const first = nth(events, 0);
  assert.ok(first.type === 'snapshot');
  assert.equal(first.venueMapVersion, 1);
  const mapChanged = nth(events, 5);
  assert.ok(mapChanged.type === 'venue_map.updated');
  assert.equal(mapChanged.version, 2);
  const second = nth(events, 6);
  assert.ok(second.type === 'snapshot');
  assert.equal(second.venueMapVersion, 2);
  const category = nth(events, 7);
  assert.ok(category.type === 'menu.category_updated');
  assert.equal(category.category.icon?.url, 'https://comandes.barrakudesbegur.org/v1/illustrations/icon-refresc.3f9a1c0b7d22.svg');
  // A message that didn't parse would have opened a fresh connection (and a `retrying` status) instead.
  assert.equal(connections.length, 1);
  assert.ok(!statuses.includes('retrying'));
  assert.equal(stream.lastEventId, '17');
  stream.close();
  await until(() => statuses.at(-1) === 'stopped');
});

test('every public message parses with PublicStreamEventSchema', () => {
  for (const message of [...PUBLIC_MESSAGES, ...VENUE_MAP_MESSAGES, ...CATEGORY_MESSAGES]) {
    const parsed = PublicStreamEventSchema.safeParse(message);
    assert.ok(parsed.success, `${message.type} ${String(message.seq)}: ${JSON.stringify(parsed.error?.issues)}`);
    assert.equal(parsed.data.type, message.type);
  }
  assert.deepEqual(PublicStreamEventSchema.parse(VENUE_MAP_MESSAGES[0]), VENUE_MAP_MESSAGES[0]);
});

test('a snapshot without the venue map’s version is refused (comandes sends it on both environments)', () => {
  const { venueMapVersion: _, ...old } = snapshot(10);
  assert.equal(PublicStreamEventSchema.safeParse(old).success, false);
});

test('a reconnect resumes with Last-Event-ID; done and error frames reconnect', async () => {
  const { client, connections } = sseServer();
  const events: CustomerStreamEvent[] = [];
  const stream = client.streamCustomerOrders({ eventId: 'evt_1', customerToken: TOKEN, lastEventId: '40', handlers: { onEvent: (event) => events.push(event) } });
  await until(() => connections.length === 1);
  assert.equal(nth(connections, 0).headers.get('Authorization'), `Bearer ${TOKEN}`);
  assert.equal(nth(connections, 0).headers.get('Last-Event-ID'), '40');
  nth(connections, 0).write(frame(40, { type: 'order.ready', seq: 40, at: AT, order: wireOrder({ status: 'ready' }) }));
  nth(connections, 0).write(frame(41, { type: 'order.taken', seq: 41, at: AT, order: wireOrder({ status: 'ready', taken: { memberId: 'mem_1', at: AT } }) }));
  nth(connections, 0).write('event: done\ndata: \n\n');
  await until(() => connections.length === 2);
  assert.equal(nth(connections, 1).headers.get('Last-Event-ID'), '41');
  nth(connections, 1).write('event: error\ndata: {}\n\n');
  await until(() => connections.length === 3);
  assert.equal(nth(connections, 2).headers.get('Last-Event-ID'), '41');
  assert.deepEqual(
    events.map((event) => event.type),
    ['order.taken'],
  );
  stream.close();
});

test('a message that does not parse starts over without Last-Event-ID, and the snapshot that follows is taken', async () => {
  const { client, connections } = sseServer();
  const events: CustomerStreamEvent[] = [];
  const stream = client.streamCustomerOrders({ eventId: 'evt_1', customerToken: TOKEN, lastEventId: '50', handlers: { onEvent: (event) => events.push(event) } });
  await until(() => connections.length === 1);
  nth(connections, 0).write(frame(51, { type: 'order.ready', seq: 51, at: AT, order: { id: 'ord_1' } }));
  nth(connections, 0).write(frame(52, { type: 'order.ready', seq: 52, at: AT, order: wireOrder() }));
  await until(() => connections.length === 2);
  assert.equal(nth(connections, 1).headers.get('Last-Event-ID'), null);
  // A server whose log started over: a snapshot with a lower seq still counts, and so does what follows it.
  nth(connections, 1).write(frame(3, { type: 'snapshot', seq: 3, at: AT, orders: [wireOrder()] }));
  nth(connections, 1).write(frame(4, { type: 'order.cancelled', seq: 4, at: AT, order: wireOrder({ status: 'cancelled' }) }));
  await until(() => events.length === 2);
  assert.deepEqual(
    events.map((event) => [event.type, event.seq]),
    [
      ['snapshot', 3],
      ['order.cancelled', 4],
    ],
  );
  stream.close();
});

test('a 401 stops the stream with its problem', async () => {
  const problem = { type: 'x', title: 'Not signed in', status: 401, code: 'unauthorized' };
  const { client } = sseServer(() => new Response(JSON.stringify(problem), { status: 401, headers: { 'Content-Type': 'application/problem+json' } }));
  let stopped: StreamStatus | null = null;
  client.streamCustomerOrders({
    eventId: 'evt_1',
    customerToken: TOKEN,
    handlers: {
      onEvent: () => undefined,
      onStatus: (status) => {
        if (status.kind === 'stopped') stopped = status;
      },
    },
  });
  await until(() => stopped !== null);
  assert.deepEqual(stopped, { kind: 'stopped', error: { kind: 'problem', problem: { ...problem, httpStatus: 401 } } });
});
