// The cloud's side of the activity log (src/domain/activity.ts, tools/activity/README.md): a link.activity upload checked
// row by row, the cloud's own rows, the minute's phone gauge, a phone's `phone.qrOpened` read and its row, GET
// /api/activity's query and pages, and the write breaker's `activity` kind. The GameRoom's SQL is tested in workerd (test/worker/activity.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY_BATCH_MAX, PHONE_MESSAGES, PROTOCOL_VERSION, checkActivityRow, checkPhoneMessage, emptyPublicState, type PhoneQrOpened } from '@quina/protocol';
import {
  ACTIVITY_INSERT,
  activityColumns,
  activityPageSql,
  actorOf,
  CloudActivityLog,
  consoleLabel,
  formatActivityCursor,
  newActivitySessionId,
  parseActivityCursor,
  PHONE_GAUGE_EVERY_MS,
  PHONE_GAUGE_SESSION,
  PhoneGauge,
  qrOpenedFields,
  readActivityBatch,
  readActivityQuery,
  readPhoneMessage,
} from '../../src/domain/activity.ts';
import { WRITE_GUARD, WriteGuard, statementOf } from '../../src/domain/write-guard.ts';
import { checkLinkMessage, isCloudMessage } from '../../src/link-protocol.ts';

const T = Date.UTC(2026, 11, 27, 19, 0);
const row = (src: string, sessionId: string, seq: number, extra: Record<string, unknown> = {}) => ({ v: 1, src, sessionId, seq, atMs: T + seq, monoMs: seq, kind: 'song.landed', ...extra });

test('link.activity: a list of at most ACTIVITY_BATCH_MAX rows; the rows themselves are the GameRoom\'s to check', () => {
  const ok = checkLinkMessage({ v: PROTOCOL_VERSION, type: 'link.activity', rows: [row('engine', 'a', 1), { junk: true }], sentAtMs: T });
  assert.equal(ok.ok, true, 'a bad row never fails the message');
  const big = checkLinkMessage({ v: PROTOCOL_VERSION, type: 'link.activity', rows: Array.from({ length: ACTIVITY_BATCH_MAX + 1 }, (_, i) => row('engine', 'a', i + 1)), sentAtMs: T });
  assert.deepEqual(big, { ok: false, error: `at most ${ACTIVITY_BATCH_MAX} rows per link.activity` });
  assert.equal(checkLinkMessage({ v: PROTOCOL_VERSION, type: 'link.activity', rows: 'no', sentAtMs: T }).ok, false);
  assert.equal(isCloudMessage({ v: PROTOCOL_VERSION, type: 'cloud.activityAck', acked: [], skipped: 0, later: false, nowMs: T }), true);
});

test('an upload: bad rows skipped and counted, never the batch; the highest seq of each session acked', () => {
  const batch = readActivityBatch([
    row('engine', 'a', 1),
    row('engine', 'a', 3),
    row('engine', 'a', 2),
    { ...row('engine', 'a', 9), kind: 'NotAKind' },
    row('relay', 'b', 7, { gameId: 'g-night' }),
    'junk',
    { ...row('engine', 'a', 10), v: 2 },
  ]);
  assert.equal(batch.rows.length, 4);
  assert.equal(batch.bad, 3);
  assert.match(batch.firstError ?? '', /kind must be object\.action/);
  assert.deepEqual(batch.acked, [
    { src: 'engine', sessionId: 'a', seq: 3 },
    { src: 'relay', sessionId: 'b', seq: 7 },
  ]);
  const [first] = batch.rows;
  assert.ok(first);
  assert.deepEqual(activityColumns(first.row, first.json), ['engine', 'a', 1, T + 1, 'song.landed', null, first.json]);
  const relay = batch.rows[3];
  assert.ok(relay);
  assert.equal(activityColumns(relay.row, relay.json)[5], 'g-night');
  assert.match(ACTIVITY_INSERT, /^INSERT OR IGNORE INTO activity/, 'sent twice, stored once');
});

test("the cloud's own rows: a session per wake, seq 1, 2, 3 taken only once written", () => {
  const id = newActivitySessionId();
  assert.match(id, /^[A-Za-z0-9_-]{12}$/);
  const log = new CloudActivityLog(id, T);
  const first = log.next({ kind: 'link.online', clientId: 'laptop-1a2b3c' }, T + 500, 'g-night');
  assert.deepEqual(first, { kind: 'link.online', clientId: 'laptop-1a2b3c', v: 1, src: 'cloud', sessionId: id, seq: 1, atMs: T + 500, monoMs: 500, gameId: 'g-night' });
  // Not written (the breaker): the next row takes the same seq, so there is no hole.
  assert.equal(log.next({ kind: 'phones.sampled' }, T + 600, null).seq, 1);
  log.wrote(first);
  assert.equal(log.next({ kind: 'phones.sampled' }, T + 700, null).seq, 2);
  // A row's fields can't take the envelope's place.
  assert.equal(log.next({ kind: 'x.y', src: 'engine', seq: 99 }, T, null).src, 'cloud');
});

test('who: a role, never an email; a console by its label', () => {
  assert.equal(actorOf('person:organizer@example.org'), 'organizer');
  assert.equal(actorOf('service:abc.access'), 'laptop');
  assert.equal(actorOf('dev'), 'dev');
  assert.equal(consoleLabel('Tauleta-3f2a'), 'Tauleta');
  assert.equal(consoleLabel('tablet'), 'tablet');
  assert.equal(consoleLabel(null), null);
});

test("the phones' gauge: one row a minute, keyed by the minute, counts only, the minute's connects and disconnects", () => {
  const gauge = new PhoneGauge(T);
  assert.equal(gauge.newMinute(T + 1_000), true, 'the first try');
  assert.equal(gauge.newMinute(T + 59_000), false, 'once a minute');
  for (let i = 0; i < 5; i++) gauge.connected();
  gauge.disconnected();
  const fields = gauge.sample(T + 1_000, [[12, 33], [33], []], { consoles: 1, projectors: 2, linkOnline: true });
  assert.deepEqual(fields, {
    kind: 'phones.sampled', phones: 3, phonesWithCards: 2, cardsFollowed: 3, distinctCards: 2, connects: 5, disconnects: 1,
    countedFromMs: T, windowMs: 1_000, consoles: 1, projectors: 2, linkOnline: true,
  });
  const row = gauge.row(fields, T + 1_000, T - 5_000, 'g-night');
  assert.equal(row.sessionId, PHONE_GAUGE_SESSION);
  assert.equal(row.seq, Math.floor((T + 1_000) / PHONE_GAUGE_EVERY_MS), 'the minute: a wake in the same minute writes the same row');
  assert.deepEqual([row.src, row.monoMs, row.gameId], ['cloud', 6_000, 'g-night']);
  gauge.taken(T + 1_000);
  assert.equal(gauge.newMinute(T + 60_000), true);
  const next = gauge.sample(T + 61_000, [], { consoles: 0, projectors: 0, linkOnline: true });
  assert.equal(next.connects, 0, 'counted from the last sample');
  assert.equal(next.windowMs, 60_000);
});

/** A phone's `phone.qrOpened` (protocol phone.ts), as CloudFeed sends it. */
const qrOpened = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: PROTOCOL_VERSION,
  type: 'phone.qrOpened',
  edition: '26',
  code: 'a1',
  qrKind: 'table',
  label: 'A1',
  tableId: 'zaqts',
  agoMs: 1_200,
  savedData: 'kept',
  cards: 2,
  destination: 'table',
  sameTable: false,
  standalone: false,
  installed: false,
  ordering: true,
  ...extra,
});

test("a phone's phone.qrOpened: JSON text of at most PHONE_MESSAGES.maxBytes, checked field by field; a field it doesn't know is dropped", () => {
  const read = readPhoneMessage(JSON.stringify(qrOpened({ cardIds: [12, 57], name: 'Anna' })));
  assert.ok(read.ok);
  assert.deepEqual(read.message, qrOpened(), 'only the checked fields: never the extra ones a client adds');
  for (const [bad, why] of [
    ['hello?', 'not JSON'],
    [new ArrayBuffer(8), 'binary'],
    [JSON.stringify(qrOpened({ padding: 'x'.repeat(PHONE_MESSAGES.maxBytes) })), 'too long, though only by a field it would drop'],
    [JSON.stringify(qrOpened({ v: 2 })), 'another version'],
    [JSON.stringify(qrOpened({ type: 'phone.hello' })), 'another type'],
    [JSON.stringify(qrOpened({ code: '../a1' })), 'not a code'],
    [JSON.stringify(qrOpened({ code: 'A1' })), 'a code is lowercase'],
    [JSON.stringify(qrOpened({ edition: '2026' })), 'an edition is two digits'],
    [JSON.stringify(qrOpened({ qrKind: 'Table!' })), 'a kind is a word'],
    [JSON.stringify(qrOpened({ label: '' })), 'an empty label'],
    [JSON.stringify(qrOpened({ tableId: 'Z!' })), 'not a table id'],
    [JSON.stringify(qrOpened({ agoMs: -1 })), 'a negative wait'],
    [JSON.stringify(qrOpened({ cards: 1.5 })), 'a count is whole'],
    [JSON.stringify(qrOpened({ destination: 'Al bar' })), "a destination's words"],
    [JSON.stringify(qrOpened({ sameTable: 'yes' })), 'sameTable'],
    [JSON.stringify(qrOpened({ ordering: 1 })), 'a boolean'],
  ] as const) {
    assert.equal(readPhoneMessage(bad).ok, false, why);
  }
  assert.ok(checkPhoneMessage(qrOpened({ qrKind: 'stage', label: null, tableId: null, destination: null, sameTable: null })).ok, 'a later kind passes; nulls are fine');
});

test('a phone.qrOpened row: its fields, the open on the cloud\'s clock, where the show was; a valid row, nothing else', () => {
  const read = checkPhoneMessage(qrOpened());
  assert.ok(read.ok);
  const show = { ...emptyPublicState('26'), scene: 'play' as const, rounds: [{ number: 1, kind: 'normal' as const, startedAtMs: 0, lineConfirmed: true, ended: true, landings: [] }, { number: 2, kind: 'normal' as const, startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }] };
  const fields = qrOpenedFields(read.message satisfies PhoneQrOpened, T, show);
  assert.deepEqual(fields, {
    kind: 'phone.qrOpened',
    edition: '26',
    code: 'a1',
    qrKind: 'table',
    label: 'A1',
    tableId: 'zaqts',
    agoMs: 1_200,
    savedData: 'kept',
    cards: 2,
    destination: 'table',
    sameTable: false,
    standalone: false,
    installed: false,
    ordering: true,
    openedAtMs: T - 1_200,
    scene: 'play',
    round: 2,
  });
  assert.equal(qrOpenedFields(read.message, T, emptyPublicState('26')).round, null, 'before the first round');
  assert.ok(checkActivityRow(new CloudActivityLog('wake-1', T - 5_000).next(fields, T, 'g-night')).ok);
});

test('GET /api/activity: its query checked, its pages in key order after the cursor', () => {
  const read = readActivityQuery(new URLSearchParams(`since=${T}&game=g-night&src=engine&limit=50&cursor=engine.a-b_c.42`));
  assert.deepEqual(read, { ok: true, query: { sinceMs: T, gameId: 'g-night', src: 'engine', after: { src: 'engine', sessionId: 'a-b_c', seq: 42 }, limit: 50 } });
  assert.deepEqual(readActivityQuery(new URLSearchParams('')), { ok: true, query: { sinceMs: null, gameId: null, src: null, after: null, limit: 1_000 } });
  for (const bad of ['since=soon', 'src=phone', 'limit=0', 'limit=5001', 'cursor=nope']) assert.equal(readActivityQuery(new URLSearchParams(bad)).ok, false, bad);
  const cursor = { src: 'cloud', sessionId: 'Zx_9-a', seq: 7 };
  assert.deepEqual(parseActivityCursor(formatActivityCursor(cursor)), cursor);

  const all = activityPageSql({ sinceMs: null, gameId: null, src: null, after: null, limit: 10 });
  assert.equal(all.sql, 'SELECT src, session_id, seq, row FROM activity ORDER BY src, session_id, seq LIMIT ?');
  assert.deepEqual(all.bindings, [11], 'one more than asked: whether a page follows');
  const page = activityPageSql({ sinceMs: T, gameId: 'g', src: 'engine', after: cursor, limit: 10 });
  assert.equal(page.sql, 'SELECT src, session_id, seq, row FROM activity WHERE (src, session_id, seq) > (?, ?, ?) AND src = ? AND at_ms >= ? AND game_id = ? ORDER BY src, session_id, seq LIMIT ?');
  assert.deepEqual(page.bindings, ['cloud', 'Zx_9-a', 7, 'engine', T, 'g', 11]);
});

test("the write breaker: activity is its own kind, held to its budget, skipped while tripped, and never trips it", () => {
  const activity = statementOf('INSERT OR IGNORE INTO activity (src, session_id, seq, at_ms, kind, game_id, row) VALUES (?, ?, ?, ?, ?, ?, ?)');
  assert.deepEqual(activity, { key: 'INSERT activity', kind: 'activity' });
  assert.equal(statementOf('CREATE TABLE IF NOT EXISTS activity (src TEXT)').kind, 'essential', 'its schema is the schema');

  const g = new WriteGuard(T);
  // A link's backlog at full speed: 200 rows every 15 s is 800 a minute, under the budget, and never a trip.
  for (let s = 0; s < 600; s += 15) {
    assert.equal(g.mayWriteActivity(200, T + s * 1000), true, `at ${s} s`);
    g.wrote(activity, 200, T + s * 1000);
  }
  assert.equal(g.isTripped(T + 600_000), false);
  assert.equal(g.state(T + 600_000).lastMinute.counted, 0, 'not counted towards a trip');
  // Faster than the budget: the batch that would pass it waits.
  const h = new WriteGuard(T);
  let taken = 0;
  for (let k = 0; k < 10; k++) {
    if (!h.mayWriteActivity(200, T + k)) continue;
    h.wrote(activity, 200, T + k);
    taken += 200;
  }
  assert.equal(taken, WRITE_GUARD.activityRowsPerMin);
  assert.equal(h.state(T + 10).activity.skippedSinceWake, 1_000);
  assert.equal(h.isTripped(T + 10), false, 'skipped activity never trips it either');
  assert.equal(h.mayWriteActivity(200, T + 61_000), true, 'a minute later it goes on');

  // Tripped by something else: activity waits until it clears.
  const tripped: number[] = [];
  const t = new WriteGuard(T, { error: () => {}, info: () => {}, tripped: ({ counted }) => tripped.push(counted) });
  const projector = statementOf('INSERT INTO projector (key, body) VALUES (?, ?)');
  for (let k = 0; k < WRITE_GUARD.tripRows; k++) t.wrote(projector, 1, T);
  assert.deepEqual(tripped, [WRITE_GUARD.tripRows], 'the trip is told once, for its row');
  assert.equal(t.mayWriteActivity(1, T + 1), false);
  assert.equal(t.mayWriteActivity(1, T + WRITE_GUARD.quietMs + 61_000), true);
});
