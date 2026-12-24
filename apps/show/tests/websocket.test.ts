// A page's socket (engine/src/net/websocket.ts): how often it tries again. The cloud's review after the 30 Nov outage
// found that consoles, Admin and projector pages on the cloud retried as they do on the LAN: 0.5 s doubling to 5 s,
// with no jitter, from the start again on every open, forever. That is 720 billed requests an hour per page while the
// cloud is down, and one every 0.5 s from a cloud that accepts and then drops. Toward the cloud the waits now grow to
// 30 s, with jitter, and start again only after a minute up; to the laptop's relay they stay as short as before.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { FLOOD_CLOSE, LINE_TIMES } from '@quina/protocol';
import { Backoff, RECONNECT, WebSocketTransport, type ReconnectPolicy } from '../engine/src/net/websocket.ts';
import { advance, fakeWebSocket, gaps, serverDown, type FakeServer, type FakeWorld } from './support/fake-websocket.ts';

let world: FakeWorld = { tries: [], sockets: [] };

/** Mocked timers and clock from 0, a fixed jitter, the fake WebSocket; then the transport, connected. */
function start(t: TestContext, reconnect: ReconnectPolicy, server: FakeServer, random = 1): WebSocketTransport {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(Math, 'random', () => random);
  world = fakeWebSocket(t, server);
  const transport = new WebSocketTransport('wss://quina.example/ws/console', reconnect);
  transport.connect({ open() {}, message() {}, close() {} });
  return transport;
}

test('the waits: a ceiling doubling from the first to the cap, each between half of it and all of it', () => {
  const policy: ReconnectPolicy = { firstMs: 500, maxMs: 30_000, stableMs: 60_000 };
  const longest = new Backoff(policy, () => 1);
  assert.deepEqual(Array.from({ length: 9 }, () => longest.closed(0)), [500, 1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]);
  const shortest = new Backoff(policy, () => 0);
  assert.deepEqual(Array.from({ length: 9 }, () => shortest.closed(0)), [250, 500, 1000, 2000, 4000, 8000, 15_000, 15_000, 15_000]);
});

test('a connection that stayed up the stable time starts the waits again; a shorter one counts as a failure', () => {
  const backoff = new Backoff({ firstMs: 500, maxMs: 30_000, stableMs: 60_000 }, () => 1);
  for (let i = 0; i < 4; i++) backoff.closed(0);
  backoff.opened(1000);
  assert.equal(backoff.closed(1000 + 59_000), 8000, 'up 59 s: the next wait still grows');
  backoff.opened(100_000);
  assert.equal(backoff.closed(100_000 + 60_000), 500, 'up a minute: from the first wait again');
});

test('a flood close (4429) waits the longest at once, however long the socket was up, and is never the stable reset', () => {
  const cloud = new Backoff(RECONNECT.cloud, () => 1);
  cloud.opened(0);
  assert.equal(cloud.closed(3_600_000, FLOOD_CLOSE), 30_000, 'up an hour, then cut for flooding: 30 s, not 0.5 s');
  cloud.opened(3_630_000);
  assert.equal(cloud.closed(3_635_000), 30_000, 'a short connection after it: still the longest');
  cloud.opened(3_700_000);
  assert.equal(cloud.closed(3_760_000), 500, 'one that held a minute starts again');
  const lan = new Backoff(RECONNECT.lan, () => 1);
  lan.opened(0);
  assert.equal(lan.closed(10, FLOOD_CLOSE), 5000, "the LAN's longest (the relay never sends it)");
  const shortest = new Backoff(RECONNECT.cloud, () => 0);
  assert.equal(shortest.closed(0, FLOOD_CLOSE), 15_000, 'with jitter: between half of it and all of it');
});

test('toward the cloud, a socket cut for flooding after an hour comes back 30 s later, not within 0.5 s', (t) => {
  // An hour up, then the cloud closes it with 4429; the next holds 5 s and drops; the next holds 61 s.
  const holds = [3_600_000, 5000, 61_000, 61_000];
  start(t, RECONNECT.cloud, (socket) => {
    const i = world.tries.length - 1;
    setTimeout(() => socket.accept(), 20);
    setTimeout(() => socket.close(i === 0 ? FLOOD_CLOSE : 1006), 20 + (holds[i] ?? 61_000));
  });
  advance(t, 3_600_000 + 30_000 + 5000 + 30_000 + 61_000 + 1000);
  // The old waits started again after a minute up, so the flood was back 0.5 s later.
  assert.deepEqual(gaps(world.tries), [3_600_020 + 30_000, 5020 + 30_000, 61_020 + 500]);
});

test('toward the cloud, a server that is down: about 160 tries an hour, not 720', (t) => {
  start(t, RECONNECT.cloud, serverDown, 0.5);
  advance(t, 3_600_000);
  // 7 tries in the first 25 s, then one every 22.5 s (the old waits made it 719).
  assert.equal(world.tries.length, 165, 'tries in an hour at the mean jitter');
});

test('toward the cloud, a server that is down: the waits grow to 30 s at the longest jitter, and never past it', (t) => {
  start(t, RECONNECT.cloud, serverDown);
  advance(t, 3_600_000);
  const waits = gaps(world.tries);
  assert.deepEqual(waits.slice(0, 8), [530, 1030, 2030, 4030, 8030, 16_030, 30_030, 30_030]);
  assert.ok(waits.every((ms) => ms <= 30_030), `never more than 30 s apart: ${Math.max(...waits)}`);
  assert.equal(world.tries.length, 125);
});

test('toward the cloud, a server that is down: at the shortest jitter still 15 s apart once backed off', (t) => {
  start(t, RECONNECT.cloud, serverDown, 0);
  advance(t, 3_600_000);
  const waits = gaps(world.tries);
  assert.deepEqual(waits.slice(0, 8), [280, 530, 1030, 2030, 4030, 8030, 15_030, 15_030]);
  assert.ok(waits.slice(6).every((ms) => ms >= 15_000));
  assert.equal(world.tries.length, 245);
});

test('a cloud that accepts and drops at once is a failure too: the waits keep growing, not 0.5 s each time', (t) => {
  start(t, RECONNECT.cloud, (socket) => {
    setTimeout(() => socket.accept(), 20);
    setTimeout(() => socket.close(), 50);
  });
  advance(t, 600_000);
  const waits = gaps(world.tries);
  assert.deepEqual(waits.slice(0, 8), [550, 1050, 2050, 4050, 8050, 16_050, 30_050, 30_050]);
  assert.equal(world.tries.length, 25, 'in 10 minutes');
});

test('a cloud connection that held a minute or more comes back within half a second', (t) => {
  let held = 0;
  start(t, RECONNECT.cloud, (socket) => {
    // The first five tries fail (the cloud was down); then each connection holds 61 s and drops.
    if (world.tries.length <= 5) return void setTimeout(() => socket.fail(), 30);
    setTimeout(() => socket.accept(), 20);
    setTimeout(() => {
      held++;
      socket.close();
    }, 20 + 61_000);
  });
  advance(t, 600_000);
  assert.equal(held, 9);
  // Each wait after a held connection: its 61.02 s up, then the first wait (0.5 s at the longest jitter).
  assert.deepEqual(gaps(world.tries).slice(4), [8030, ...Array(9).fill(61_520)]);
});

test('to the relay on the LAN, as quick as before: a drop is retried within 0.5 s, even after a drop a moment ago', (t) => {
  let up = 0;
  start(t, RECONNECT.lan, (socket) => {
    // The relay restarts: four tries fail; then each connection holds 2 s (a flaky Wi-Fi) and drops.
    if (world.tries.length <= 4) return void setTimeout(() => socket.fail(), 30);
    setTimeout(() => socket.accept(), 5);
    setTimeout(() => {
      up++;
      socket.close();
    }, 5 + 2000);
  });
  advance(t, 60_000);
  assert.equal(up, 21);
  const waits = gaps(world.tries);
  assert.deepEqual(waits.slice(0, 4), [530, 1030, 2030, 4030], 'the relay down: 0.5 s doubling, as before');
  // Each wait after an open: its 2.005 s up, then 0.5 s at the longest jitter (the wait starts again on every open).
  assert.deepEqual(waits.slice(4), Array(20).fill(2505));
});

test('to the relay on the LAN, a relay that stays down is tried every 5 s at most', (t) => {
  start(t, RECONNECT.lan, serverDown);
  advance(t, 120_000);
  const waits = gaps(world.tries);
  assert.deepEqual(waits.slice(0, 6), [530, 1030, 2030, 4030, 5030, 5030]);
  assert.ok(waits.every((ms) => ms <= 5030));
  assert.equal(world.tries.length, 27, 'in 2 minutes');
});

test('the transport says where it goes and how it retries', () => {
  assert.equal(new WebSocketTransport('ws://localhost:5174/ws').reconnect, RECONNECT.lan);
  assert.equal(new WebSocketTransport('wss://quina.example/ws/console', RECONNECT.cloud).reconnect, RECONNECT.cloud);
});

test("a line that died without a goodbye: asked after 7 s of silence, given up 4 s later, and nothing late from it is heard", (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(Math, 'random', () => 1);
  world = fakeWebSocket(t, (socket) => void setTimeout(() => socket.accept(), 30));
  const seen: string[] = [];
  const transport = new WebSocketTransport('ws://172.20.10.3:5174/ws', RECONNECT.lan, LINE_TIMES.lan);
  transport.connect({ open: () => seen.push('open'), message: (text) => seen.push(text), close: () => seen.push('close') });
  advance(t, 60_000);
  assert.equal(world.tries.length, 1, 'a device that was never spoken to (not paired) keeps its connection');
  const first = world.sockets[0]!;
  first.say('state');
  advance(t, 6_900);
  first.say('health');
  advance(t, 6_900);
  assert.deepEqual(first.sent, [], 'a laptop that speaks is asked nothing');
  advance(t, 200);
  assert.equal((JSON.parse(first.sent[0]!) as { type: string }).type, 'clock.ping');
  first.say('pong');
  advance(t, 7_100);
  assert.equal(first.sent.length, 2, 'answered: it waits again, and asks again');
  assert.equal(transport.connected, true);
  advance(t, 4_000);
  assert.equal(transport.connected, false, 'no answer: the page says so');
  first.say('late');
  advance(t, 600);
  assert.equal(world.tries.length, 2);
  assert.equal(transport.connected, true);
  assert.deepEqual(seen, ['open', 'state', 'health', 'pong', 'close', 'open'], 'one close, and the dead line says nothing more');
  advance(t, 5_600);
  assert.equal(world.tries.length, 3, 'the line died again before a word: given up as one that never opened');
});

test('a connection the laptop never takes is tried again after 5 s', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(Math, 'random', () => 1);
  world = fakeWebSocket(t, () => {});
  new WebSocketTransport('ws://172.20.10.3:5174/ws', RECONNECT.lan, LINE_TIMES.lan).connect({ open() {}, message() {}, close() {} });
  advance(t, 20_000);
  assert.deepEqual(gaps(world.tries), [5500, 6000, 7000]);
});
