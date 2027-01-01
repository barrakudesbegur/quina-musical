// The phone's feed path: FeedFollower over the contract's followFeed (snapshot, deltas, gap → resync, clock
// offset), the full-jitter backoff, and CloudFeed driven by a fake socket (URL, gap reconnect, retries,
// coming back to the foreground, the printed QR's report).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedClock, clockEstimate, startProbe, finishProbe } from '../../../../../packages/rules/feed-clock.ts';
import { Backoff, resumeDelayMs } from '../../../../player/feed/backoff.ts';
import { CloudFeed, cloudFeedUrl, defaultFeedBase, type SocketLike, type Timers, type VisibilitySource } from '../../../../player/feed/cloud-feed.ts';
import { checkPhoneMessage, LINE_TIMES, PHONE_MESSAGES, type PhoneReport } from '@quina/protocol';
import type { FeedUpdate } from '../../../../player/feed/feed.ts';
import { FeedFollower } from '../../../../player/feed/follow.ts';
import { emptyPublicState, FLOOD_CLOSE, PUBLIC_FEED, type PublicChange, type PublicDelta, type PublicSnapshot } from '../../../../player/feed/public.ts';

const snapshot = (seq: number, nowMs = 10_000): PublicSnapshot => ({ v: 1, type: 'public.state', seq, nowMs, state: { ...emptyPublicState('26'), gameId: 'g' } });
const delta = (seq: number, changes: PublicChange[], nowMs = 10_000): PublicDelta => ({ v: 1, type: 'public.delta', seq, nowMs, changes });
const round = { number: 1, kind: 'normal' as const, startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] };

test('a snapshot, then deltas in order, build the state', () => {
  const f = new FeedFollower();
  assert.equal(f.receive(snapshot(5), 0), 'ok');
  assert.equal(f.receive(delta(6, [{ kind: 'round', round }]), 0), 'ok');
  assert.equal(f.receive(delta(7, [{ kind: 'landed', round: 1, landing: { position: 0, songId: 42, atMs: 1 } }, { kind: 'spin', spin: null }]), 0), 'ok');
  assert.deepEqual(f.state?.rounds[0].landings, [{ position: 0, songId: 42, atMs: 1 }]);
  assert.equal(f.view?.seq, 7);
});

test('a seq gap, or a delta before any snapshot, asks for a resync and changes nothing', () => {
  const f = new FeedFollower();
  assert.equal(f.receive(delta(1, []), 0), 'resync');
  assert.equal(f.state, null);
  f.receive(snapshot(5), 0);
  assert.equal(f.receive(delta(7, [{ kind: 'round', round }]), 0), 'resync');
  assert.equal(f.view?.seq, 5);
  assert.deepEqual(f.state?.rounds, []);
});

test('anything else is ignored: bad JSON, other versions, unknown types', () => {
  const f = new FeedFollower();
  assert.equal(f.receiveText('{nope', 0), 'ignore');
  assert.equal(f.receive({ ...snapshot(1), v: 2 }, 0), 'ignore');
  assert.equal(f.receive({ v: 1, type: 'public.other', seq: 1, nowMs: 0 }, 0), 'ignore');
});

test("every message's nowMs refines the clock offset", () => {
  const f = new FeedFollower();
  f.receive(snapshot(1, 50_000), 40_000);
  assert.equal(f.now(41_000), 51_000);
  f.receive(delta(2, [], 52_500), 42_000);
  assert.equal(f.now(42_000), 52_500, 'the least delayed sample wins');
});

test('backoff: full jitter under a ceiling doubling from 1 s to 30 s, 3 min after 10 failures in a row, reset by a connection that held a minute', () => {
  const max = new Backoff(() => 0.999999);
  const ceilings = Array.from({ length: 12 }, () => max.next());
  assert.deepEqual(ceilings, [999, 1999, 3999, 7999, 15999, 29999, 29999, 29999, 29999, 29999, 179999, 179999]);
  const min = new Backoff(() => 0);
  assert.equal(min.next(), 0);
  // A snapshot alone starts nothing again: the connection has to hold.
  max.up(1000);
  max.ended(1000 + PUBLIC_FEED.reconnectStableMs - 1);
  assert.equal(max.attempt, 12, 'up 59.999 s: still 12 failures in a row');
  max.up(100_000);
  max.up(130_000);
  max.ended(100_000 + PUBLIC_FEED.reconnectStableMs);
  assert.equal(max.attempt, 0, 'up a minute from its first snapshot: from the start again');
  assert.ok(max.next() < 1000);
  max.ended(500_000);
  assert.equal(max.attempt, 1, 'an end with no snapshot since is no connection that held');
  assert.ok(resumeDelayMs(() => 0.999999) < PUBLIC_FEED.resumeJitterMs);
  assert.equal(resumeDelayMs(() => 0), 0);
});

test('the feed URL names up to 30 valid cards, sorted and unique', () => {
  assert.equal(cloudFeedUrl('wss://h/feed', []), 'wss://h/feed');
  assert.equal(cloudFeedUrl('wss://h/feed', [123, 12, 123, 0, 10000]), 'wss://h/feed?cards=12,123');
  const many = Array.from({ length: 40 }, (_, i) => i + 1);
  assert.equal(cloudFeedUrl('wss://h/feed', many).split('=')[1].split(',').length, 30);
  assert.equal(defaultFeedBase({ protocol: 'https:', host: 'quina.barrakudesbegur.org' }), 'wss://quina.barrakudesbegur.org/feed');
  assert.equal(defaultFeedBase({ protocol: 'http:', host: 'localhost:8787' }), 'ws://localhost:8787/feed');
});

// ---- CloudFeed with fakes ---------------------------------------------------------------------------------
class FakeSocket implements SocketLike {
  readyState = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  /** What the page sent on it. */
  readonly sent: string[] = [];
  send(data: string) {
    if (this.readyState !== 1) throw new Error('not open');
    this.sent.push(data);
  }
  /** The cloud sends `message`. */
  deliver(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  /** Closed by the page (a browser's 1005) or by the cloud with `code`. */
  close(code = 1005) {
    this.closed = true;
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

class FakeTimers implements Timers {
  pending: { fn: () => void; ms: number; id: number }[] = [];
  private next = 1;
  set(fn: () => void, ms: number) {
    const id = this.next++;
    this.pending.push({ fn, ms, id });
    return id;
  }
  clear(handle: unknown) {
    this.pending = this.pending.filter((t) => t.id !== handle);
  }
  runAll() {
    const due = this.pending;
    this.pending = [];
    for (const t of due) t.fn();
  }
}

class FakeVisibility implements VisibilitySource {
  hidden = false;
  private listener: (() => void) | null = null;
  addEventListener(_: 'visibilitychange', l: () => void) {
    this.listener = l;
  }
  removeEventListener() {
    this.listener = null;
  }
  set(hidden: boolean) {
    this.hidden = hidden;
    this.listener?.();
  }
}

function setup(cards: number[] = [57, 123], edition?: string) {
  const sockets: FakeSocket[] = [];
  const timers = new FakeTimers();
  const line = new FakeTimers();
  const visibility = new FakeVisibility();
  let now = 1_000_000;
  const feed = new CloudFeed({
    url: 'wss://h/feed',
    edition,
    cards,
    createSocket: (u) => {
      const s = new FakeSocket(u);
      sockets.push(s);
      return s;
    },
    random: () => 0.5,
    timers,
    lineTimers: line,
    visibility,
    clock: () => now,
  });
  const updates: FeedUpdate[] = [];
  feed.subscribe((u) => updates.push(u));
  return { feed, sockets, timers, line, visibility, updates, advance: (ms: number) => (now += ms) };
}

test('an open subscription confirms each new Game once, after receiving its matching snapshot', () => {
  const { feed, sockets } = setup([100], '26');
  feed.start();
  const socket = sockets[0];
  socket.open();
  socket.deliver(snapshot(1));
  socket.deliver({ ...snapshot(2), state: { ...emptyPublicState('27'), gameId: 'other-edition' } });
  socket.deliver({ ...snapshot(3), state: { ...emptyPublicState('26'), gameId: 'old', scene: 'after' } });
  const next = { ...emptyPublicState('26'), gameId: 'next' };
  socket.deliver({ ...snapshot(4), state: next });
  socket.deliver({ ...snapshot(5), state: next });
  assert.equal(sockets.length, 1);
  assert.deepEqual(socket.sent.map(m => JSON.parse(m).gameId), ['g', 'next']);
});

test('a waiting phone confirms the Game on its first live snapshot and again on a fresh subscription', () => {
  const { feed, sockets } = setup([57], '26');
  feed.start();
  sockets[0].open();
  sockets[0].deliver({ ...snapshot(1), state: emptyPublicState('26') });
  assert.deepEqual(sockets[0].sent, []);
  sockets[0].deliver(snapshot(2));
  sockets[0].deliver(snapshot(3));
  assert.deepEqual(sockets[0].sent.map((m) => JSON.parse(m)), [{ v: 1, type: 'phone.following', gameId: 'g', edition: '26' }]);
  feed.setCards([1, 2]);
  sockets[1].open();
  sockets[1].deliver(snapshot(4));
  assert.deepEqual(sockets[1].sent, sockets[0].sent);
  feed.setCards([3]);
  sockets[2].open();
  sockets[2].deliver({ ...snapshot(5), state: { ...emptyPublicState('27'), gameId: 'other' } });
  assert.deepEqual(sockets[2].sent, []);
});

test('CloudFeed connects with the cards, goes online with the first snapshot, follows deltas', () => {
  const { feed, sockets, updates } = setup();
  feed.start();
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, 'wss://h/feed?cards=57,123');
  sockets[0].open();
  assert.equal(updates.at(-1)?.connection.online, false, 'not online until a snapshot arrives');
  sockets[0].deliver(snapshot(1));
  assert.equal(updates.at(-1)?.connection.online, true);
  sockets[0].deliver(delta(2, [{ kind: 'scene', scene: 'play' }]));
  assert.equal(updates.at(-1)?.state?.scene, 'play');
});

test('CloudFeed reconnects for a fresh snapshot on a gap, keeping the last state on screen', () => {
  const { feed, sockets, timers, updates } = setup();
  feed.start();
  sockets[0].open();
  sockets[0].deliver(snapshot(1));
  sockets[0].deliver(delta(3, [{ kind: 'scene', scene: 'play' }]));
  assert.equal(sockets[0].closed, true);
  assert.equal(updates.at(-1)?.state?.scene, 'before', 'the gapped delta was not applied');
  assert.equal(timers.pending.length, 1);
  assert.ok(timers.pending[0].ms < 1000, 'the first retry is within 1 s');
  timers.runAll();
  assert.equal(sockets.length, 2);
  sockets[1].open();
  sockets[1].deliver(snapshot(9));
  assert.equal(updates.at(-1)?.connection.online, true);
});

test('CloudFeed backs off while the socket keeps closing, and starts again after a connection that held a minute', () => {
  const { feed, sockets, timers, advance } = setup();
  feed.start();
  const waits: number[] = [];
  for (let i = 0; i < 4; i++) {
    sockets.at(-1)!.close();
    waits.push(timers.pending[0].ms);
    timers.runAll();
  }
  assert.deepEqual(waits, [500, 1000, 2000, 4000], 'random 0.5 × 1, 2, 4, 8 s');
  assert.equal(feed.attempts, 4);
  sockets.at(-1)!.deliver(snapshot(1));
  assert.equal(feed.attempts, 4, 'a snapshot alone is no proof: the connection has to hold');
  advance(PUBLIC_FEED.reconnectStableMs);
  sockets.at(-1)!.close();
  assert.equal(timers.pending[0].ms, 500, 'it held a minute: the next try within 1 s');
  assert.equal(feed.attempts, 1);
});

test('CloudFeed against a room that accepts, sends the snapshot and closes at once: the waits grow as for a cloud that is down (it was 0.5 s every time)', () => {
  const f = setup();
  f.feed.start();
  const waits: number[] = [];
  let elapsedMs = 0;
  for (;;) {
    const socket = f.sockets.at(-1)!;
    socket.open();
    socket.deliver(snapshot(1));
    f.advance(50);
    socket.close();
    const ms = f.timers.pending[0].ms;
    if (elapsedMs + 50 + ms > 3_600_000) break;
    elapsedMs += 50 + ms;
    waits.push(ms);
    f.advance(ms);
    f.timers.runAll();
  }
  assert.deepEqual(waits.slice(0, 12), [500, 1000, 2000, 4000, 8000, 15_000, 15_000, 15_000, 15_000, 15_000, 90_000, 90_000], 'random 0.5 × the ceiling');
  // As a cloud that is down: 49 connections an hour. The old reset on every snapshot made it one every 0.55 s, 6,546
  // an hour (400 phones: about 2.6 million Worker requests an hour).
  assert.equal(f.sockets.length, 49);
  assert.equal(f.updates.at(-1)?.connection.online, false);
});

test('CloudFeed: a connection that held a minute comes back within 1 s; one that held 59 s waits longer', () => {
  const f = setup();
  f.feed.start();
  f.sockets[0].close();
  for (let i = 0; i < 4; i++) failNextTry(f);
  const hold = (ms: number): number => {
    f.advance(f.timers.pending[0].ms);
    f.timers.runAll();
    const socket = f.sockets.at(-1)!;
    socket.open();
    socket.deliver(snapshot(1));
    f.advance(ms);
    socket.close();
    return f.timers.pending[0].ms;
  };
  assert.equal(hold(PUBLIC_FEED.reconnectStableMs - 1000), 15_000, 'up 59 s: the sixth failure in a row');
  assert.equal(hold(PUBLIC_FEED.reconnectStableMs), 500, 'up a minute: within 1 s');
  assert.equal(hold(PUBLIC_FEED.reconnectStableMs), 500, 'and again');
});

test('CloudFeed: a socket the cloud cut for flooding (4429) waits up to the 30 s ceiling, even after an hour up', () => {
  const f = setup();
  f.feed.start();
  f.sockets[0].open();
  f.sockets[0].deliver(snapshot(1));
  f.advance(3_600_000);
  f.sockets[0].close(FLOOD_CLOSE);
  assert.equal(f.timers.pending[0].ms, 15_000, 'random 0.5 × 30 s, where an hour up would have been 0.5 × 1 s');
  assert.equal(failNextTry(f), 15_000);
  assert.equal(f.timers.pending[0].ms, 15_000, 'the failures after it carry on from the ceiling');
  const max = new Backoff(() => 0.999999);
  max.ended(0, FLOOD_CLOSE);
  assert.equal(max.next(), 29_999, 'never past the ceiling');
});

test('CloudFeed reconnects after 0–2 s when back in the foreground with a dead or old socket', () => {
  const { feed, sockets, timers, visibility, advance } = setup();
  feed.start();
  sockets[0].open();
  sockets[0].deliver(snapshot(1));
  visibility.set(true);
  advance(2000);
  visibility.set(false);
  assert.equal(timers.pending.length, 0, 'a short hide with a healthy socket keeps it');
  visibility.set(true);
  advance(60_000);
  visibility.set(false);
  assert.equal(timers.pending.length, 1);
  assert.ok(timers.pending[0].ms <= PUBLIC_FEED.resumeJitterMs);
  timers.runAll();
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].closed, true);
});

/** Let the pending retry fire (the clock moves by its wait), and the socket it opens fail at once. Returns the wait. */
function failNextTry({ sockets, timers, advance }: ReturnType<typeof setup>): number {
  const ms = timers.pending[0].ms;
  advance(ms);
  timers.runAll();
  sockets.at(-1)!.close();
  return ms;
}

test('CloudFeed slows to one try every 1.5 min on average once 10 tries in a row have failed, and a connection that holds makes it quick again', () => {
  const feed = setup();
  feed.feed.start();
  feed.sockets[0].close();
  const waits = Array.from({ length: 13 }, () => failNextTry(feed));
  assert.deepEqual(waits, [500, 1000, 2000, 4000, 8000, 15_000, 15_000, 15_000, 15_000, 15_000, 90_000, 90_000, 90_000], 'random 0.5 × the ceiling');
  assert.equal(feed.feed.attempts, 14);
  assert.equal(feed.updates.at(-1)?.connection.online, false, 'still offline while it waits');
  feed.advance(feed.timers.pending[0].ms);
  feed.timers.runAll();
  feed.sockets.at(-1)!.open();
  feed.sockets.at(-1)!.deliver(snapshot(1));
  assert.equal(feed.updates.at(-1)?.connection.online, true);
  feed.advance(PUBLIC_FEED.reconnectStableMs);
  feed.sockets.at(-1)!.close();
  assert.equal(feed.timers.pending[0].ms, 500, 'once it held a minute, the next drop retries within 1 s again');
});

test('CloudFeed in the slow phase still tries within 0–2 s when back in the foreground, then carries on slowly', () => {
  const feed = setup();
  const { sockets, timers, visibility, advance } = feed;
  feed.feed.start();
  sockets[0].close();
  for (let i = 0; i < 12; i++) failNextTry(feed);
  assert.equal(timers.pending[0].ms, 90_000);
  visibility.set(true);
  advance(30_000);
  visibility.set(false);
  assert.equal(timers.pending.length, 1);
  assert.equal(timers.pending[0].ms, 1000, 'the resume jitter (random 0.5 × 2 s), not the 90 s left');
  const before = sockets.length;
  assert.equal(failNextTry(feed), 1000);
  assert.equal(sockets.length, before + 1, 'one try');
  assert.equal(timers.pending[0].ms, 90_000, 'that failure is the 14th: still the slow ceiling, not a fresh start');
});

test('CloudFeed against a cloud that stays down for an hour: about 50 tries, not 240 (400 phones: about 20,000 Worker requests, not 96,000)', () => {
  const feed = setup();
  feed.feed.start();
  feed.sockets[0].close();
  let elapsedMs = 0;
  while (elapsedMs + feed.timers.pending[0].ms <= 3_600_000) elapsedMs += failNextTry(feed);
  // random 0.5: the first connection, 10 tries in the next 90.5 s, then one every 90 s. The old 30 s cap made it
  // one every 15 s: 244 connections.
  assert.equal(feed.sockets.length, 49);
  assert.equal(feed.updates.at(-1)?.connection.online, false);
  assert.equal(feed.updates.at(-1)?.connection.sinceMs, 1_000_000, 'the outage still counts from its start, so the strip says offline throughout');
});

test('CloudFeed reconnects when the cards change, and stop() ends everything', () => {
  const { feed, sockets, timers } = setup([5]);
  feed.start();
  feed.setCards([5]);
  assert.equal(sockets.length, 1, 'same cards: no reconnect');
  feed.setCards([5, 6]);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[1].url, 'wss://h/feed?cards=5,6');
  feed.stop();
  assert.equal(sockets[1].closed, true);
  assert.equal(timers.pending.length, 0);
});

/** A printed QR's report, as the app hands it to the feed (logic/qr-opened.ts). */
const qrReport = (code: string): PhoneReport => ({
  v: 1,
  type: 'phone.qrOpened',
  edition: '26',
  code,
  qrKind: 'spare',
  label: null,
  tableId: null,
  savedData: 'fresh',
  cards: 0,
  destination: null,
  sameTable: null,
  standalone: false,
  installed: false,
  ordering: false,
});

test("CloudFeed's report (U303): held until a connection's snapshot, sent on it once with how long it waited, never again", () => {
  const { feed, sockets, timers, advance } = setup();
  feed.report(qrReport('extra-4'), 1_000_000);
  feed.start();
  sockets[0].open();
  advance(1_500);
  assert.deepEqual(sockets[0].sent, [], 'not before the snapshot: the cloud may still refuse the connection');
  sockets[0].deliver(snapshot(1));
  assert.equal(sockets[0].sent.length, 1);
  assert.deepEqual(JSON.parse(sockets[0].sent[0] ?? ''), { ...qrReport('extra-4'), agoMs: 1_500 });
  sockets[0].deliver(delta(2, [{ kind: 'scene', scene: 'play' }]));
  assert.equal(sockets[0].sent.length, 1, 'once');
  // A reconnect (a gap) sends nothing again.
  sockets[0].deliver(delta(4, [{ kind: 'scene', scene: 'play' }]));
  timers.runAll();
  const next = sockets.at(-1);
  assert.ok(next && next !== sockets[0]);
  next.open();
  next.deliver(snapshot(5));
  assert.deepEqual(next.sent, []);
});

test("CloudFeed's report while online goes at once, and the next connection never sends it again", () => {
  const { feed, sockets, timers } = setup();
  feed.start();
  sockets[0].open();
  sockets[0].deliver(snapshot(1));
  feed.report(qrReport('a1'), 1_000_000);
  assert.equal(sockets[0].sent.length, 1);
  assert.equal((JSON.parse(sockets[0].sent[0] ?? '') as { agoMs: number }).agoMs, 0);
  sockets[0].close();
  timers.runAll();
  const second = sockets.at(-1);
  assert.ok(second && second !== sockets[0]);
  second.open();
  second.deliver(snapshot(1));
  assert.deepEqual(second.sent, [], 'already sent');
});

test("CloudFeed holds at most PHONE_MESSAGES.qrOpenedPerConnection reports, and sends nothing personal: only the report's fields and agoMs", () => {
  const { feed, sockets } = setup([12, 57]);
  for (const code of ['a1', 'a2', 'a3', 'a4', 'a5']) feed.report(qrReport(code), 1_000_000);
  feed.start();
  sockets[0].open();
  sockets[0].deliver(snapshot(1));
  assert.equal(sockets[0].sent.length, PHONE_MESSAGES.qrOpenedPerConnection);
  for (const text of sockets[0].sent) {
    const sent = JSON.parse(text) as Record<string, unknown>;
    assert.deepEqual(Object.keys(sent).sort(), [...Object.keys(qrReport('a1')), 'agoMs'].sort());
    assert.ok(checkPhoneMessage(sent).ok, 'the cloud takes it');
    assert.doesNotMatch(text, /\b(12|57)\b/, "never the phone's cards");
  }
});

test('a live phone subtracts travel time even if a later delta is delayed, with no change of feed sequence', () => {
  const { feed, sockets, advance, updates } = setup();
  feed.start();
  const ws = sockets[0];
  ws.open();
  const msg = snapshot(1, 1_000_470);
  ws.deliver({ ...msg, state: { ...msg.state, link: { online: true, sinceMs: 1 } } });
  assert.equal(feed.now(), 1_000_470);
  const ping = JSON.parse(ws.sent[0]);
  assert.equal(ping.type, 'clock.ping');
  advance(60);
  ws.deliver({ ...ping, type: 'clock.pong', relayMs: 1_000_530 });
  assert.equal(feed.now(), 1_000_560);
  ws.deliver({ ...ping, type: 'clock.pong', relayMs: 2_000_000 });
  advance(100);
  ws.deliver(delta(2, [{ kind: 'scene', scene: 'play' }], 1_000_561));
  assert.equal(feed.now(), 1_000_660);
  assert.equal(updates.at(-1)?.state?.scene, 'play');
  assert.equal(ws.sent.length, 1);
});

test('clock probes stay sparse on older servers and reject sleeping sockets and duplicate replies', () => {
  const clock = feedClock();
  assert.ok(startProbe(clock, 1000));
  assert.ok(!startProbe(clock, 5000));
  assert.ok(startProbe(clock, 91_000));
  assert.ok(!finishProbe(clock, 1000, 7100, 91_002));
  assert.ok(finishProbe(clock, 91_000, 90_510, 91_020));
  assert.ok(!finishProbe(clock, 91_000, 90_510, 91_021));
  assert.ok(startProbe(clock, 92_000));
  assert.ok(finishProbe(clock, 92_000, 91_610, 92_120));
  assert.equal(clockEstimate(clock, 92_120), -500);
  assert.ok(startProbe(clock, 93_000));
  assert.ok(!finishProbe(clock, 93_000, 92_501, 98_000));
  assert.equal(clockEstimate(clock, 500_000), null);
});

/** The line watch's one timer: how long it waits, and its end. */
const watching = (line: FakeTimers) => {
  assert.equal(line.pending.length, 1, 'one timer watches the line');
  return line.pending[0]?.ms;
};

test('CloudFeed: a connection gone quiet is asked once; an answer keeps it, silence gives it up and the next snapshot brings the phone back', () => {
  const { feed, sockets, timers, line, updates, advance } = setup();
  feed.start();
  const first = sockets[0] as FakeSocket;
  first.open();
  first.deliver(snapshot(1));
  first.sent.length = 0;
  assert.equal(watching(line), LINE_TIMES.cloud.quietMs + LINE_TIMES.cloud.spreadMs / 2);
  // The doors: nothing for a while. It asks, and the cloud answers.
  advance(35_000);
  line.runAll();
  const ping = JSON.parse(first.sent[0] as string) as { type: string; id: number; sentMs: number };
  assert.equal(ping.type, 'clock.ping');
  assert.equal(watching(line), LINE_TIMES.cloud.answerMs);
  first.deliver({ v: 1, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs: 5 });
  assert.equal(watching(line), LINE_TIMES.cloud.quietMs + LINE_TIMES.cloud.spreadMs / 2, 'alive: it waits again');
  assert.equal(first.closed, false);
  // The line dies: the browser still says it's open, and nothing comes back.
  advance(35_000);
  line.runAll();
  line.runAll();
  assert.equal(first.closed, true);
  assert.equal(updates.at(-1)?.connection.online, false, 'the phone knows, so its pill can say so');
  timers.runAll();
  assert.equal(sockets.length, 2);
  const second = sockets[1] as FakeSocket;
  second.open();
  second.deliver(snapshot(90));
  assert.equal(updates.at(-1)?.connection.online, true);
  feed.stop();
  assert.equal(line.pending.length, 0, 'stop() leaves nothing watching');
});

test('CloudFeed: a connection that never opens is tried again; off screen nothing is asked nor given up', () => {
  const { feed, sockets, timers, line, visibility } = setup();
  feed.start();
  assert.equal(watching(line), LINE_TIMES.cloud.openMs);
  line.runAll();
  timers.runAll();
  assert.equal(sockets.length, 2, 'it waited for ever');
  const second = sockets[1] as FakeSocket;
  second.open();
  second.deliver(snapshot(1));
  second.sent.length = 0;
  visibility.hidden = true;
  line.runAll();
  assert.deepEqual(second.sent, []);
  assert.equal(second.closed, false);
  assert.equal(watching(line), LINE_TIMES.cloud.quietMs + LINE_TIMES.cloud.spreadMs / 2);
  feed.stop();
});

test('CloudFeed in play: what comes starts the wait again, so a room following the songs asks nothing', () => {
  const { feed, sockets, line } = setup();
  feed.start();
  const socket = sockets[0] as FakeSocket;
  socket.open();
  socket.deliver(snapshot(1));
  socket.sent.length = 0;
  const before = line.pending[0]?.id;
  socket.deliver(delta(2, [{ kind: 'round', round }]));
  assert.notEqual(line.pending[0]?.id, before);
  assert.equal(watching(line), LINE_TIMES.cloud.quietMs + LINE_TIMES.cloud.spreadMs / 2);
  assert.equal(socket.sent.filter((m) => m.includes('clock.ping')).length, 0);
  feed.stop();
});
