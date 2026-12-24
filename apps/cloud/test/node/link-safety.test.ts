// The laptop link when its own disk or a handler fails: a local plan offered once per connection when its file can't be
// removed (review #9: link.plan ↔ cloud.plan on every round trip), a journal copy the disk refuses still uploaded, and a
// handler that throws logged, never the end of the process (the supervisor restarted it into the same message forever).
// A fake relay and a fake cloud that answers like the GameRoom, no wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { PROTOCOL_VERSION, reconnectDelayMs } from '@quina/protocol';
import { CloudLink, FLOOD_MIN_ATTEMPT } from '../../laptop/link.ts';
import { JournalCopy } from '../../laptop/journal-copy.ts';
import { FLOOD_CLOSE, TRY_AGAIN_CLOSE } from '../../src/domain/close-codes.ts';
import { LINK_ATTEMPT_HEADER, readLinkAttempt } from '../../src/link-protocol.ts';
import { LOCAL_PLAN_FILE } from '../../../show/relay/plan.ts';
import { fakeRelay } from '../../loadtest/fake-relay.ts';
import { freePort } from '../../loadtest/dev-server.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { PLAN } from '../support/plan.ts';
import { tempDir } from '../support/temp.ts';

const v = PROTOCOL_VERSION;
/** Folder permissions don't stop root: these tests need an ordinary user (as on the laptop and in CI). */
const asRoot = process.getuid?.() === 0;

async function until(what: string, check: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Message = { type: string } & Record<string, unknown>;

/**
 * A stand-in cloud: it records what the laptop sends and answers as the GameRoom would: a welcome to a hello, an ack to
 * each upload (the cloud has them all), and to a link.plan its own plan back (it keeps its newer one).
 */
async function fakeCloud(cloudPlan: { plan: unknown; savedAtMs: number }, { closeHellos = 0 } = {}) {
  /** Hellos for a Game answered by closing the socket with the GameRoom's TRY_AGAIN_CLOSE, as when its switch isn't saved. */
  let toClose = closeHellos;
  const port = await freePort();
  const received: Message[] = [];
  const attempts: ReturnType<typeof readLinkAttempt>[] = [];
  const sockets = new Set<ServerSocket>();
  const wss = new WebSocketServer({ noServer: true });
  const server = http.createServer((_req, res) => void res.writeHead(404).end());
  const send = (ws: ServerSocket, message: object) => ws.send(JSON.stringify({ v, nowMs: Date.now(), ...message }));
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws/show') return socket.destroy();
    attempts.push(readLinkAttempt(String(req.headers[LINK_ATTEMPT_HEADER])));
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws);
      ws.on('close', () => sockets.delete(ws));
      ws.on('message', (data) => {
        const m = JSON.parse(String(data)) as Message;
        received.push(m);
        if (m.type === 'link.hello' && m.gameId !== null && toClose > 0) {
          toClose -= 1;
          return ws.close(TRY_AGAIN_CLOSE, 'the cloud could not switch to this Game now: reconnect and say hello again');
        }
        if (m.type === 'link.hello') {
          send(ws, { type: 'cloud.welcome', edition: '26', gameId: m.gameId, ackSeq: 0, current: null });
          send(ws, { type: 'cloud.plan', ...cloudPlan });
        }
        if (m.type === 'link.journal') {
          const entries = m.entries as { seq: number }[];
          send(ws, { type: 'cloud.ack', gameId: m.gameId, ackSeq: entries.at(-1)?.seq ?? 0 });
        }
        if (m.type === 'link.plan') send(ws, { type: 'cloud.plan', ...cloudPlan });
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${port}/ws/show`,
    received,
    attempts,
    of: (type: string) => received.filter((m) => m.type === type),
    send: (message: object) => sockets.forEach((ws) => send(ws, message)),
    drop: () => sockets.forEach((ws) => ws.terminate()),
    /** Closes every socket as the GameRoom does, with a code and a reason. */
    closeWith: (code: number, reason: string) => sockets.forEach((ws) => ws.close(code, reason)),
    close: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((ws) => ws.terminate());
        server.close(() => resolve());
      }),
  };
}

function newLink(relayUrl: string, cloudUrl: string, dataDir: string, lines: string[]): CloudLink {
  return new CloudLink({
    relayUrl, cloudUrl, cloudHeaders: {}, dataDir, clientId: 'laptop-test', log: (line) => lines.push(line),
    random: () => 0, reconnectFirstMs: 50, reconnectCapMs: 50, phonesEveryMs: 60_000,
  });
}

test("a local plan the cloud answered, whose file can't be moved aside, goes up once per connection, not on every round trip", { skip: asRoot }, async () => {
  const dataDir = tempDir('quina-link-plan-');
  fs.writeFileSync(path.join(dataDir, LOCAL_PLAN_FILE), JSON.stringify({ savedAtMs: 1_000, plan: { ...PLAN, title: 'Desat al portàtil' } }));
  const relay = await fakeRelay();
  // The cloud keeps a newer plan of its own: it answers every link.plan with it.
  const cloud = await fakeCloud({ plan: PLAN, savedAtMs: 2_000 });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, dataDir, lines);
  fs.chmodSync(dataDir, 0o555); // the local plan can't be removed (nor the cloud's written: both logged)
  try {
    link.start();
    await until('the local plan offered', () => cloud.of('link.plan').length === 1);
    await until("the cloud's answer settled", () => lines.some((l) => l.includes(`could not move ${path.join(dataDir, LOCAL_PLAN_FILE)} aside`)));
    await wait(300);
    assert.equal(cloud.of('link.plan').length, 1, 'offered once on this connection, however many cloud.plans follow');
    cloud.send({ type: 'cloud.plan', plan: PLAN, savedAtMs: 2_000 });
    await wait(200);
    assert.equal(cloud.of('link.plan').length, 1);
    // A new connection may offer it once more (the cloud may have lost its plan meanwhile).
    cloud.drop();
    await until('offered again on the next connection', () => cloud.of('link.plan').length === 2);
    await wait(300);
    assert.equal(cloud.of('link.plan').length, 2);
  } finally {
    fs.chmodSync(dataDir, 0o755);
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('a journal copy the disk refuses: the entries still go up, it is said loudly, and the disk gets them once it can', { skip: asRoot }, async () => {
  const dataDir = tempDir('quina-link-disk-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, dataDir, lines);
  const journalDir = path.join(dataDir, 'journal');
  fs.chmodSync(journalDir, 0o555); // as a full disk or a folder with the wrong owner: every append fails
  const game = new JournalBuilder('g-disk').startRound().land(3);
  const uploaded = () => new Set(cloud.of('link.journal').flatMap((m) => (m.entries as { seq: number }[]).map((e) => e.seq)));
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length > 0);
    relay.journal(game.entries);
    await until('every entry uploaded from memory', () => uploaded().size === game.entries.length);
    const loud = lines.filter((l) => l.includes('JOURNAL COPY NOT ON DISK'));
    assert.equal(loud.length, 1, 'said at once, then at most once a minute');
    assert.match(loud[0] ?? '', /still uploaded to the cloud/);
    assert.equal(link.status().journalled, game.entries.length);
    assert.equal(fs.readdirSync(journalDir).length, 0, 'nothing reached the disk');

    // The disk takes them again: the next entry writes the whole backlog, in order.
    fs.chmodSync(journalDir, 0o755);
    game.land();
    relay.journal(game.entries.slice(-1));
    await until('said it is back', () => lines.some((l) => l.includes('copy on disk is complete again')));
    await until('the last entry uploaded too', () => uploaded().size === game.entries.length);
    const reopened = new JournalCopy(dataDir);
    assert.equal(reopened.currentGameId, 'g-disk');
    assert.equal(reopened.contiguous('g-disk'), game.entries.length, 'a restarted link finds them all on disk');
  } finally {
    fs.chmodSync(journalDir, 0o755);
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('a handler that throws is logged once and the link carries on: it never ends the process', async () => {
  const dataDir = tempDir('quina-link-throw-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, dataDir, lines);
  const game = new JournalBuilder('g-throw').startRound().land(2);
  const add = link.journal.add.bind(link.journal);
  let failures = 3;
  link.journal.add = (value: unknown) => {
    if (failures-- > 0) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    return add(value);
  };
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length > 0);
    relay.journal(game.entries); // the first three throw: an uncaught exception here used to end the link
    await until('logged', () => lines.some((l) => l.includes('ERROR in relay journal.entry')));
    assert.equal(lines.filter((l) => l.includes('ERROR in relay journal.entry')).length, 1, 'once, not for each');
    await until('the later entries taken', () => link.status().gameId === 'g-throw');
    // The relay sends the rest again (as the show does when asked): the copy fills, the uploads go.
    relay.journal(game.entries);
    await until('all uploaded', () => cloud.of('link.journal').some((m) => (m.entries as { seq: number }[]).some((e) => e.seq === game.entries.length)));
    assert.equal(link.status().journalled, game.entries.length);
    // A cloud message that makes a handler throw: logged too, and the next one is handled.
    (link as unknown as { keepPlan: () => void }).keepPlan = () => {
      throw new Error('a plan this link cannot keep');
    };
    cloud.send({ type: 'cloud.plan', plan: null, savedAtMs: 5 });
    await until('logged', () => lines.some((l) => l.includes('ERROR in cloud cloud.plan')));
    cloud.send({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    await until('the next message handled', () => relay.received.some((m) => JSON.stringify(m).includes('"screen":2')));
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test("a hello the cloud closes with TRY_AGAIN_CLOSE (its Game switch wasn't saved): the link reconnects, says hello again and uploads", async () => {
  const dataDir = tempDir('quina-link-try-again-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 }, { closeHellos: 2 });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, dataDir, lines);
  const game = new JournalBuilder('g-try-again').startRound().land(2);
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length > 0);
    relay.journal(game.entries); // the show's new Game: the link says hello with it, and the cloud closes the socket (twice)
    await until('every entry uploaded', () => cloud.of('link.journal').some((m) => (m.entries as { seq: number }[]).some((e) => e.seq === game.entries.length)));
    // Its hello on each new connection's open, as always: no hello was sent again on the closed ones.
    assert.deepEqual(cloud.of('link.hello').map((m) => m.gameId), [null, 'g-try-again', 'g-try-again', 'g-try-again']);
    assert.equal(lines.filter((l) => l.includes(`cloud: closed (${TRY_AGAIN_CLOSE} the cloud could not switch`)).length, 2, 'the reason is logged');
    assert.equal(link.status().cloud, 'online');
    // The cloud's origin, for the relay's /card-prices.json (apps/show/relay/card-prices.ts).
    assert.equal(link.status().cloudOrigin, new URL(cloud.url.replace(/^ws/, 'http')).origin);
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test("a socket the cloud cuts for flooding (FLOOD_CLOSE) waits at least attempt 5's backoff, though it was up a minute; a normal close after a minute up still starts the waits again", async () => {
  const dataDir = tempDir('quina-link-flood-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 });
  const lines: string[] = [];
  // The link's clock runs ahead of the real one by `aheadMs`, so a connection is "up a minute" at once. random 1: each
  // wait is its attempt's whole ceiling.
  let aheadMs = 0;
  const first = 20;
  const cap = 10_000;
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: {}, dataDir, clientId: 'laptop-test', log: (line) => lines.push(line),
    now: () => Date.now() + aheadMs, random: () => 1, reconnectFirstMs: first, reconnectCapMs: cap, phonesEveryMs: 60_000,
  });
  const hellos = () => cloud.of('link.hello').length;
  const retryLine = (code: number) => lines.findLast((l) => l.includes(`cloud: closed (${code}`)) ?? '';
  const flooded = reconnectDelayMs(FLOOD_MIN_ATTEMPT, () => 1, first, cap);
  assert.equal(FLOOD_MIN_ATTEMPT, 5);
  assert.equal(flooded, 640);
  try {
    link.start();
    await until('the link online', () => hellos() === 1);

    // Up a minute, then cut for flooding: no reset, and attempt 5's wait (where it was attempt 0's 20 ms).
    aheadMs += 61_000;
    const cutAt = Date.now();
    cloud.closeWith(FLOOD_CLOSE, 'too many messages: 3001 in 10 s, at most 3000 for a show');
    await until('back after the flood', () => hellos() === 2);
    assert.ok(Date.now() - cutAt >= flooded - 5, `back after ${Date.now() - cutAt} ms, before attempt 5's ${flooded} ms`);
    assert.match(retryLine(FLOOD_CLOSE), /too many messages.*retrying in 0\.6 s$/);

    // Up a minute again, then an ordinary close: the waits start again (attempt 0's 20 ms, not attempt 6's 1.3 s).
    aheadMs += 61_000;
    cloud.closeWith(1000, 'bye');
    await until('back after the ordinary close', () => hellos() === 3, 1000);
    assert.match(retryLine(1000), /retrying in 0\.0 s$/);
    assert.equal(link.status().cloud, 'online');
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

/** A line to the cloud that can die without a goodbye, as a phone's hotspot out of range: from `die()` on nothing passes on
 * the connections it has or gets, and none is closed; `back()` lets new ones through (the dead ones stay dead). */
async function mortalLine(cloudUrl: string) {
  const target = new URL(cloudUrl.replace(/^ws/, 'http'));
  let dead = false;
  const sockets = new Set<net.Socket>();
  const server = net.createServer((near) => {
    sockets.add(near);
    near.on('error', () => {});
    if (dead) return void near.pause(); // accepted by this side's kernel, and no answer ever comes
    const far = net.connect(Number(target.port), target.hostname);
    sockets.add(far);
    far.on('error', () => {});
    near.pipe(far);
    far.pipe(near);
  });
  const port = await freePort();
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${port}/ws/show`,
    die: () => {
      dead = true;
      for (const socket of sockets) {
        socket.unpipe();
        socket.pause();
      }
    },
    back: () => void (dead = false),
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

test('a line that dies without a goodbye, and dies again while the link reconnects: the link gives up on both and is back once the line is', async () => {
  const dataDir = tempDir('quina-link-dead-line-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 });
  const line = await mortalLine(cloud.url);
  const lines: string[] = [];
  const link = new CloudLink({
    relayUrl: relay.url, cloudUrl: line.url, cloudHeaders: {}, dataDir, clientId: 'laptop-test', log: (l) => lines.push(l),
    random: () => 0, reconnectFirstMs: 50, reconnectCapMs: 50, phonesEveryMs: 60_000, handshakeTimeoutMs: 400, pingEveryMs: 300, pongTimeoutMs: 300,
  });
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length === 1);
    // Quiet but alive: a cloud that only answers pings is never given up on.
    await wait(3_500);
    assert.equal(link.status().cloud, 'online');
    assert.equal(cloud.of('link.hello').length, 1, 'the one connection held');

    line.die();
    await until('the dead connection given up', () => lines.some((l) => l.includes('cloud: no answer for')));
    // The next one connects to a line that takes it and never answers: before, this waited for ever.
    await until('two tries that got no answer', () => lines.filter((l) => l.includes('cloud: closed (1006')).length >= 3);
    line.back();
    await until('the link back', () => cloud.of('link.hello').length === 2);
    assert.equal(link.status().cloud, 'online');
    // The tries that never got through are counted: the cloud can tell one that arrives late from a new laptop.
    const [before, after] = cloud.attempts;
    assert.ok(before && after && after.run === before.run && after.n >= before.n + 3, JSON.stringify(cloud.attempts));
  } finally {
    link.stop();
    await line.close();
    await relay.close();
    await cloud.close();
  }
});

/** A journal copy whose `current` says g-old, the Game the show played before. */
function copyOnOldGame(prefix: string): string {
  const dataDir = tempDir(prefix);
  const old = new JournalCopy(dataDir);
  for (const entry of new JournalBuilder('g-old').startRound().land(2).entries) old.add(entry);
  assert.equal(new JournalCopy(dataDir).currentGameId, 'g-old');
  return dataDir;
}

test("a new Game whose `current` pointer the disk refuses: the stale one is removed, so a restarted link doesn't switch the phones back", async () => {
  const dataDir = copyOnOldGame('quina-copy-pointer-');
  const blocker = path.join(dataDir, 'current.tmp');
  fs.mkdirSync(blocker); // the pointer's write (to current.tmp, then a rename) fails, as on a full disk
  const copy = new JournalCopy(dataDir);
  const game = new JournalBuilder('g-new').startRound().land(2);
  assert.equal(copy.add(game.entries[0]), 'new');
  assert.equal(copy.currentGameId, 'g-new');
  assert.ok(copy.writeError, 'the refusal is known (the link says it loudly)');
  assert.equal(new JournalCopy(dataDir).currentGameId, null, 'a restart has no Game, rather than the previous one');

  // A link restarted now says hello with no Game: the cloud switches nothing.
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ plan: null, savedAtMs: 0 });
  const link = newLink(relay.url, cloud.url, dataDir, []);
  try {
    link.start();
    await until('its first hello', () => cloud.of('link.hello').length > 0);
    assert.equal(cloud.of('link.hello')[0]?.gameId, null);
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }

  // Once the disk takes it, the next entry writes the pointer again.
  fs.rmdirSync(blocker);
  assert.equal(copy.add(game.entries[1]), 'new');
  assert.equal(copy.writeError, null);
  assert.equal(new JournalCopy(dataDir).currentGameId, 'g-new');
});

test('the same with a folder that refuses changes: the stale pointer is emptied in place', { skip: asRoot }, () => {
  const dataDir = copyOnOldGame('quina-copy-pointer-ro-');
  fs.chmodSync(dataDir, 0o555); // nothing can be made or removed in it; the pointer file itself still takes a write
  try {
    const copy = new JournalCopy(dataDir);
    assert.equal(copy.add(new JournalBuilder('g-new').startRound().entries[0]), 'new');
    assert.ok(copy.writeError);
    assert.equal(fs.existsSync(path.join(dataDir, 'current')), true);
    assert.equal(new JournalCopy(dataDir).currentGameId, null);
  } finally {
    fs.chmodSync(dataDir, 0o755);
  }
});
