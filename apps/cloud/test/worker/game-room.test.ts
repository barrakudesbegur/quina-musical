// The GameRoom end to end in workerd: the laptop uploads its journal, phones follow the public feed, the snapshot
// survives the GameRoom restarting, and the export replays to the same record.
import { createExecutionContext, createScheduledController, env, evictDurableObject, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { BREAK_GUIDE_SEC, parseResumeToken, projectorMessage, publicPlan, replayJournal, type GamePlan, type IncomingEvent, type JournalEntry } from '@quina/protocol';
import type { CloudMessage } from '../../src/link-protocol.ts';
import { CLOSE, LINK_ATTEMPT_HEADER } from '../../src/link-protocol.ts';
import type { EditionExport, RoomStats } from '../../src/api.ts';
import type { GameRoom } from '../../src/game-room.ts';
import { MAC_RELEASE_TAG } from '../../src/domain/mac-release.ts';
import worker, { isDigestMismatch, roomOf } from '../../src/worker.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { PLAN, SECRET_PRIZE } from '../support/plan.ts';
import { BASE, connect, getJson, hangUp, laptop, now, phone, upload, v, type Client } from './clients.ts';

/** A message of this type. */
const isType = (type: string) => (message: unknown) => (message as { type?: string }).type === type;

/**
 * Wait until the clock is past `ms`. A laptop's plan wins only when it is newer than the cloud's (game-room.ts
 * onLinkPlan, and never later than the cloud's own clock), so a test that wants it to win stamps it after this;
 * stamped in the same millisecond as Admin's save, it rightly loses.
 */
async function pastMs(ms: number): Promise<void> {
  while (now() <= ms) await new Promise((resolve) => setTimeout(resolve, 1));
}

describe('the laptop and the phones', () => {
  it('measures both network hops independently without sending the laptop clock to phones', async () => {
    const p = await connect('/feed');
    expect(await p.next()).toMatchObject({ type: 'public.state' });
    p.send({ v, type: 'clock.ping', sentMs: 123, id: 123 });
    expect(await p.next()).toMatchObject({ v, type: 'clock.pong', id: 123, sentMs: 123, relayMs: expect.any(Number) });
    const mac = await connect('/ws/show');
    mac.send({ v, type: 'link.hello', clientId: 'clock', gameId: null, lastSeq: 0, clockSync: true, sentAtMs: now() + 4000 });
    expect(await mac.next()).toMatchObject({ type: 'cloud.welcome' });
    const replies = await mac.until(isType('clock.ping'), 'a time sample');
    const ping = replies.at(-1) as { sentMs: number };
    mac.send({ v, type: 'link.ping', echoMs: ping.sentMs, sentAtMs: now() + 4000 });
    p.send({ v, type: 'clock.ping', id: 456, sentMs: 456 });
    const phoneReplies = await p.until(isType('clock.pong'), 'cloud time');
    expect((phoneReplies.at(-1) as { relayMs: number }).relayMs).toBeLessThanOrEqual(now());
    mac.ws.close();
    p.ws.close();
  });

  it('a phone gets the snapshot at once, then each landing as it is uploaded', async () => {
    const p = await phone();
    expect((await p.view()).state.edition).toBe('26');
    expect((await p.view()).state.link.online).toBe(false);

    const game = JournalBuilder.sampleGame('g-live');
    const { client, welcome } = await laptop('g-live');
    expect(welcome).toMatchObject({ type: 'cloud.welcome', edition: '26', gameId: 'g-live', ackSeq: 0 });

    const firstLanding = game.entries.findIndex((e) => e.kind === 'song.landed');
    const ack = await upload(client, 'g-live', game.entries.slice(0, firstLanding + 1));
    expect(ack.ackSeq).toBe(firstLanding + 1);
    let view = await p.view();
    expect(view.state.gameId).toBe('g-live');
    expect(view.state.link.online).toBe(true);
    expect(view.state.rounds[0]?.landings).toHaveLength(1);
    const landed = game.entries[firstLanding] as Extract<JournalEntry, { kind: 'song.landed' }>;
    expect(view.state.rounds[0]?.landings[0]?.songId).toBe(landed.songId);

    await upload(client, 'g-live', game.entries.slice(firstLanding + 1));
    view = await p.view();
    expect(view.state.winners).toEqual([
      { round: 1, kind: 'line', cardIds: [33, 77] },
      { round: 1, kind: 'bingo', cardIds: [150] },
    ]);
    expect(JSON.stringify(view)).not.toContain('Àvia Rosa');
    expect(JSON.stringify(view)).not.toContain('"queue"');
  });

  it('resending is harmless, a gap asks for the rest, a different entry is a conflict', async () => {
    const game = JournalBuilder.sampleGame('g-resend');
    const { client } = await laptop('g-resend');
    await upload(client, 'g-resend', game.entries.slice(0, 10));
    expect((await upload(client, 'g-resend', game.entries.slice(0, 10))).ackSeq).toBe(10);

    expect((await upload(client, 'g-resend', game.entries.slice(12, 14))).ackSeq).toBe(10);
    expect(await client.next()).toMatchObject({ type: 'cloud.need', fromSeq: 11 });

    const different = { ...game.entries[5], atMs: 1 };
    expect((await upload(client, 'g-resend', [different])).ackSeq).toBe(10);
    expect(await client.next()).toMatchObject({ type: 'cloud.conflict', seq: 6 });

    const stats = await getJson<RoomStats>('/api/stats');
    expect(stats.duplicates).toBe(10);
    expect(stats.gaps).toBe(1);
    expect(stats.conflicts).toBe(1);
  });

  it('hibernation: the GameRoom wakes from its snapshot, and the same sockets carry on without a gap', async () => {
    const game = JournalBuilder.sampleGame('g-hibernate');
    const { client } = await laptop('g-hibernate');
    await upload(client, 'g-hibernate', game.entries.slice(0, 20));
    const p = await phone();
    const before = await p.view();

    await evictDurableObject(roomOf(env)); // memory gone, hibernated WebSockets kept
    expect((await upload(client, 'g-hibernate', game.entries.slice(20, 30))).ackSeq).toBe(30);
    const after = await p.view(); // followFeed throws on a gap
    expect(after.seq).toBeGreaterThan(before.seq);
    expect(after.state.rounds[0]?.landings.length).toBeGreaterThan(before.state.rounds[0]?.landings.length ?? 0);
  });

  it('a laptop that reconnects after a restart learns where to resume', async () => {
    const game = JournalBuilder.sampleGame('g-resume');
    const first = await laptop('g-resume');
    await upload(first.client, 'g-resume', game.entries.slice(0, 20));

    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // a restart: only SQLite remains
    const second = await laptop('g-resume', 20);
    expect(second.welcome).toMatchObject({ ackSeq: 20 });
    await upload(second.client, 'g-resume', game.entries.slice(20));
    const view = await (await phone()).view();
    expect(view.state.rounds.map((r) => r.number)).toEqual([1, 2]);
  });

  it('a new laptop replaces the old one, which is told not to come back', async () => {
    const old = await laptop(null);
    await laptop(null);
    expect((await old.client.closing()).code).toBe(CLOSE.replaced);
  });

  it("a link's own late request, given up on before, never replaces its live connection; a newer one and another laptop do", async () => {
    const open = (attempt: string) => connect('/ws/show', { [LINK_ATTEMPT_HEADER]: attempt });
    const live = await open('aa.2');
    await expect(open('aa.1')).rejects.toThrow('409');
    live.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId: null, lastSeq: 0, sentAtMs: now() });
    expect(await live.next()).toMatchObject({ type: 'cloud.welcome' });

    await evictDurableObject(roomOf(env)); // the attempt outlives the GameRoom's memory
    await expect(open('aa.1')).rejects.toThrow('409');
    const next = await open('aa.3');
    expect((await live.closing()).code).toBe(CLOSE.replaced);
    await open('bb.1');
    expect((await next.closing()).code).toBe(CLOSE.replaced);
  });

  it('a new Game resets the rounds on the phones; going back to an old Game rebuilds it from its journal', async () => {
    const a = JournalBuilder.sampleGame('g-a');
    const { client } = await laptop('g-a');
    await upload(client, 'g-a', a.entries);
    const p = await phone();

    const b = new JournalBuilder('g-b').startRound().land(2);
    await upload(client, 'g-b', b.entries);
    let view = await p.view();
    expect(view.state.gameId).toBe('g-b');
    expect(view.state.rounds[0]?.landings).toHaveLength(2);
    expect(view.state.winners).toEqual([]);

    client.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId: 'g-a', lastSeq: a.entries.length, sentAtMs: now() });
    expect(await client.next()).toMatchObject({ type: 'cloud.welcome', gameId: 'g-a', ackSeq: a.entries.length });
    expect(await client.next()).toMatchObject({ type: 'cloud.consoles' });
    expect(await client.next()).toMatchObject({ type: 'cloud.screens' });
    expect(await client.next()).toMatchObject({ type: 'cloud.plan' });
    expect(await client.next()).toMatchObject({ type: 'cloud.notice' });
    view = await p.view();
    expect(view.state.gameId).toBe('g-a');
    expect(view.state.winners).toHaveLength(2);
  });

  it("a Game switched to, or resumed in Admin, during a Break keeps its round after and its countdown (L11), with and without the presenters' end", async () => {
    const inBreak = (gameId: string) => {
      const b = new JournalBuilder(gameId).cards('1-180').settings().startRound().land(10);
      const bingo = b.claim(150, 'bingo');
      return b.scene('check').decide(bingo, 'valid').scene('celebration').scene('interval');
    };
    const guide = inBreak('g-guide');
    const guideSince = guide.nowMs;
    const moved = inBreak('g-moved');
    const movedSince = moved.nowMs;
    const movedEnd = moved.nowMs + 9 * 60_000;
    moved.intervalEnd(movedEnd);
    const other = new JournalBuilder('g-other').startRound().land(2);
    const { client } = await laptop('g-guide');
    await upload(client, 'g-guide', guide.entries);
    await upload(client, 'g-moved', moved.entries);
    await upload(client, 'g-other', other.entries);
    const p = await phone();
    expect((await p.view()).state.interval).toBeNull();
    // Admin's resume: the countdown the engine counts, from the Break's start (no plan here: the engine's guide).
    const resumed = await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-guide' }) });
    expect(resumed.status).toBe(200);
    let view = await p.view();
    expect(view.state.gameId).toBe('g-guide');
    expect(view.state.interval).toEqual({ nextRound: 2, sinceMs: guideSince, guideEndMs: guideSince + BREAK_GUIDE_SEC * 1000 });
    // A laptop switching to the other Game: the end the presenters set (F31).
    client.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId: 'g-moved', lastSeq: moved.entries.length, sentAtMs: now() });
    await client.until(isType('cloud.notice'), 'the greeting');
    view = await p.view();
    expect(view.state.gameId).toBe('g-moved');
    expect(view.state.interval).toEqual({ nextRound: 2, sinceMs: movedSince, guideEndMs: movedEnd });
  });

  it('updates animation limits on connected phones, late joins and restarts, then resets on a new Game', async () => {
    const b = new JournalBuilder('g-motion').settings();
    const { client } = await laptop(b.gameId);
    await upload(client, b.gameId, b.entries);
    const p = await phone();
    expect((await p.view()).state.phoneMotion).toBe('free');
    b.settings({ phoneMotion: 'few' });
    await upload(client, b.gameId, b.entries.slice(-1));
    expect((await p.view()).state.phoneMotion).toBe('few');
    expect((await (await phone()).view()).state.phoneMotion).toBe('few');
    expect(JSON.stringify(p.seen)).not.toContain('"settings"');
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const reconnected = await phone();
    expect((await reconnected.view()).state.phoneMotion).toBe('few');
    const resumed = await laptop(b.gameId, b.entries.length);
    await upload(resumed.client, 'g-free', new JournalBuilder('g-free').settings().entries);
    expect((await reconnected.view()).state.phoneMotion).toBe('free');
  });

  it("the phones' LÍNIA!/QUINA! switch comes from the journal's settings, and is rebuilt with its Game after a switch or a restart", async () => {
    // Switched off, as the engine journals it: every entry with the Game's settings carries it.
    const off = new JournalBuilder('g-quiet').settings().startRound().land(1).entries.map((e) =>
      'settings' in e ? ({ ...e, settings: { ...e.settings, announceWins: false } } as JournalEntry) : e,
    );
    const { client } = await laptop('g-quiet');
    await upload(client, 'g-quiet', off);
    const p = await phone();
    let view = await p.view();
    expect(view.state.announceWins).toBe(false);
    expect(view.state.beat).toBeNull();
    expect(JSON.stringify(p.seen)).not.toContain('"settings"');

    // Another Game has its own: on, as its journal doesn't say.
    await upload(client, 'g-loud', new JournalBuilder('g-loud').settings().startRound().entries);
    view = await p.view();
    expect(view.state.gameId).toBe('g-loud');
    expect(view.state.announceWins).toBe(true);

    // Back to the first Game: rebuilt from its journal.
    client.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId: 'g-quiet', lastSeq: off.length, sentAtMs: now() });
    expect(await client.next()).toMatchObject({ type: 'cloud.welcome', gameId: 'g-quiet' });
    expect(await client.next()).toMatchObject({ type: 'cloud.consoles' });
    expect(await client.next()).toMatchObject({ type: 'cloud.screens' });
    expect(await client.next()).toMatchObject({ type: 'cloud.plan' });
    expect(await client.next()).toMatchObject({ type: 'cloud.notice' });
    view = await p.view();
    expect(view.state.gameId).toBe('g-quiet');
    expect(view.state.announceWins).toBe(false);

    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // a restart: only SQLite remains
    expect((await (await phone()).view()).state.announceWins).toBe(false);
  });

  it('live events move the Spin, with its landing song (D277); the private fields never reach the phones', async () => {
    const game = new JournalBuilder('g-spin').startRound().land(1);
    const { client } = await laptop('g-spin');
    await upload(client, 'g-spin', game.entries);
    const p = await phone();
    const target = 987_654;
    const secret = 123_457; // the drum's removeId
    client.send({
      v,
      type: 'link.event',
      sentAtMs: now(),
      event: { v, type: 'transition.scheduled', id: 't9', to: target, drum: { removeId: secret, targetId: target, minLaps: 1 }, spinStartAtMs: now(), landAtMs: now() + 8000 },
    });
    const view = await p.next();
    expect(p.seen).toHaveLength(2); // the snapshot, then the Spin
    const seen = JSON.stringify(p.seen);
    expect(seen).not.toContain(String(secret));
    for (const key of ['"drum"', '"removeId"', '"minLaps"', '"to"']) expect(seen).not.toContain(key);
    expect(view.state.spin?.landAtMs).toBeGreaterThan(now());
    expect(view.state.spin?.targetId).toBe(target);
  });

  it("the drum's public seeds (D237) reach the phones, and a phone that connects after a restart still gets them", async () => {
    const game = new JournalBuilder('g-seeds').startRound().land(1);
    const drumSeed = (game.entries.find((e) => e.kind === 'round.started') as { drumSeed?: number }).drumSeed;
    expect(typeof drumSeed).toBe('number');
    const { client } = await laptop('g-seeds');
    await upload(client, 'g-seeds', game.entries);
    const p = await phone();
    const target = 987_654;
    const secret = 123_457; // the drum's removeId
    const spinSeed = 4_294_967_295;
    client.send({
      v,
      type: 'link.event',
      sentAtMs: now(),
      event: { v, type: 'transition.scheduled', id: 't7', to: target, drum: { removeId: secret, targetId: target, minLaps: 1 }, spinStartAtMs: now(), landAtMs: now() + 8000, spinSeed },
    });
    const view = await p.next();
    expect(view.state.rounds.at(-1)?.drumSeed).toBe(drumSeed);
    expect(view.state.spin?.spinSeed).toBe(spinSeed);
    expect(view.state.spin?.targetId).toBe(target);
    expect(JSON.stringify(p.seen)).not.toContain(String(secret));

    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // a restart: only SQLite remains
    const late = await (await phone()).view();
    expect(late.state.rounds.at(-1)?.drumSeed).toBe(drumSeed);
    expect(late.state.spin).toMatchObject({ spinSeed, targetId: target });
    expect(JSON.stringify(late)).not.toContain(String(secret));
  });

  it('a silent laptop is marked offline by the alarm', async () => {
    await laptop(null);
    const p = await phone();
    expect((await p.view()).state.link.online).toBe(true);
    const stub = roomOf(env);
    await runInDurableObject(stub, (_instance: GameRoom, state) => {
      for (const ws of state.getWebSockets('show')) ws.serializeAttachment({ ...(ws.deserializeAttachment() as object), lastSeenMs: 0 });
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await p.view()).state.link.online).toBe(false);
  });

  it("a fresh landing's song pushes are queued with its journal entry; a drain empties the queue, the alarm's after a restart", async () => {
    const game = JournalBuilder.sampleGame('g-songs', now());
    const { client } = await laptop('g-songs');
    const firstLanding = game.entries.findIndex((e) => e.kind === 'song.landed');
    await upload(client, 'g-songs', game.entries.slice(0, firstLanding + 1));
    const stub = roomOf(env);
    const queued = () => runInDurableObject(stub, (_room: GameRoom, state) => state.storage.sql.exec('SELECT seq, cursor FROM song_push_queue').toArray());
    // No phone has turned them on here: the drain finds nobody and the landing leaves the queue. The upload's drain is
    // under way or done by its ack; drain() during one waits for it (song-pushes.ts), so this awaits it whatever the
    // machine's speed (a 1 s poll here could end first on a busy one).
    await runInDurableObject(stub, (room: GameRoom) => (room as unknown as { songPushes: { drain(): Promise<void> } }).songPushes.drain());
    expect(await queued()).toEqual([]);
    // A landing left in the queue (the room restarted mid-drain) is pushed by the next alarm's drain.
    await runInDurableObject(stub, (_room: GameRoom, state) => {
      state.storage.sql.exec("INSERT INTO song_push_queue (game_id, seq, card_type, side, song_id, at_ms, cursor) VALUES ('g-songs', 999, 'normal', 1, 5, ?, '')", Date.now());
    });
    await runDurableObjectAlarm(stub);
    expect(await queued()).toEqual([]);
  });

  it('the laptop must say hello first, and malformed messages are refused, not thrown', async () => {
    const quiet = await connect('/ws/show');
    quiet.send({ v, type: 'link.ping', sentAtMs: now() });
    expect((await quiet.closing()).code).toBe(CLOSE.badHello);

    const { client } = await laptop(null);
    client.ws.send('not json');
    expect(await client.next()).toMatchObject({ type: 'cloud.refused', detail: 'not JSON' });
    client.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'journal.entry', entry: {} } });
    expect(await client.next()).toMatchObject({ type: 'cloud.refused' });
  });
});

describe('consoles through the cloud', () => {
  async function consoleClient(clientId = 'Tauleta-3f2a', role = 'tablet') {
    const client = await connect('/ws/console');
    client.send({ v, type: 'hello', role, clientId });
    return client;
  }
  /** A console's messages up to its next client list (`relay.clients`) that `match` accepts. */
  const clientsUntil = (c: Client, match: (clients: { role: string; clientId: string }[]) => boolean = () => true) =>
    c.until((m) => isType('relay.clients')(m) && match((m as { clients: { role: string; clientId: string }[] }).clients), 'relay.clients');
  const clientsIn = (messages: unknown[]) => messages.filter((m) => (m as { type?: string }).type === 'relay.clients').at(-1) as { clients: { role: string; clientId: string }[] } | undefined;

  it('without the laptop: the console sees only itself, and a command is refused as notReady at once', async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // no laptop left over from other tests
    const c = await consoleClient();
    expect(clientsIn(await clientsUntil(c))?.clients).toEqual([{ role: 'tablet', clientId: 'Tauleta-3f2a' }]);
    c.send({ v, type: 'cmd', cmd: 'next', reqId: 'Tauleta-r-1' });
    expect(await c.next()).toMatchObject({ type: 'command.rejected', reqId: 'Tauleta-r-1', cmd: 'next', reason: 'notReady' });
    c.send({ v, type: 'cmd', cmd: 'setPace', reqId: 'Tauleta-r-2', pace: 'fast' });
    expect(await c.next()).toMatchObject({ type: 'command.rejected', reqId: 'Tauleta-r-2', reason: 'invalid' });
    await hangUp(c);
  });

  it('with the laptop: commands go to the link, events come back raw, the client list is merged', async () => {
    const { client: link } = await laptop(null);
    const c = await consoleClient('Mobil-admin-77', 'admin');
    expect(await link.next()).toMatchObject({ type: 'cloud.consoles', count: 1 });

    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'cloud', clientId: 'laptop-1' }] } });
    await clientsUntil(c, (clients) => clients.some((x) => x.clientId === 'show-1')); // the laptop's list, merged
    c.send({ v, type: 'cmd', cmd: 'hold', reqId: 'Mobil-r-1', on: true });
    expect(await link.next()).toMatchObject({ type: 'cloud.command', command: { v, type: 'cmd', cmd: 'hold', reqId: 'Mobil-r-1', on: true } });

    const p = await phone();
    const secret = 424_242; // the drum's removeId: the landing song is public (D277), the rest of the drum isn't
    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'transition.scheduled', id: 't', to: 5, drum: { removeId: secret, targetId: 5, minLaps: 1 }, spinStartAtMs: now(), landAtMs: now() + 5000 } });
    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'claim.opened', claim: { claimId: 'cl-1', cardId: 12 } } });
    const got = [await c.next(), await c.next()];
    expect(got.map((m) => (m as { type: string }).type)).toEqual(['transition.scheduled', 'claim.opened']);
    expect((got[0] as { drum: { removeId: number } }).drum.removeId).toBe(secret); // consoles see the private fields, as on the relay
    await p.view();
    expect(JSON.stringify(p.seen)).not.toContain(String(secret)); // phones never do

    const fresh = await consoleClient('Tauleta-9');
    const greeting = await clientsUntil(fresh);
    expect(clientsIn(greeting)?.clients.map((x) => x.clientId)).toEqual(['show-1', 'laptop-1', 'Mobil-admin-77', 'Tauleta-9']);

    await Promise.all([fresh, c].map(hangUp));
    await link.until((m) => isType('cloud.consoles')(m) && (m as { count: number }).count === 0, 'cloud.consoles with no console left');
    const stats = await getJson<RoomStats>('/api/stats');
    expect(stats.commandsRelayed).toBeGreaterThanOrEqual(1);
    expect(stats.consolesConnected).toBe(0);
  });

  it("D234: each console's command carries its own cloud:<clientId>, never the browser's; the link hears who is connected", async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // no consoles left over from other tests
    const { client: link, greeting } = await laptop(null);
    expect(greeting[0]).toMatchObject({ type: 'cloud.consoles', count: 0, ids: [] });
    // Each console's hello sends the link one cloud.consoles: the list after the last `n` hellos.
    const consolesAfter = async (n = 1) => {
      let last: unknown;
      for (let i = 0; i < n; i++) last = (await link.until(isType('cloud.consoles'), 'cloud.consoles')).at(-1);
      return last;
    };

    const a = await consoleClient('Tauleta-3f2a');
    expect(await consolesAfter()).toMatchObject({ count: 1, ids: ['cloud:Tauleta-3f2a'] });
    const b = await consoleClient('Mobil_admin-x1y2', 'admin');
    expect(await consolesAfter()).toMatchObject({ count: 2, tablets: 1, ids: ['cloud:Tauleta-3f2a', 'cloud:Mobil_admin-x1y2'] });
    const odd = await consoleClient('Tauleta 3'); // not a plain id: listed by count, never by id, and stamps nothing
    const again3f2a = await consoleClient('Tauleta-3f2a'); // the same page on a new line: it takes its old socket's place
    expect(await consolesAfter(2)).toMatchObject({ count: 3, ids: ['cloud:Mobil_admin-x1y2', 'cloud:Tauleta-3f2a'] });

    const commandOf = async (c: Client, message: Record<string, unknown>) => {
      c.send(message);
      const got = (await link.next()) as CloudMessage;
      expect(got.type).toBe('cloud.command');
      return (got as Extract<CloudMessage, { type: 'cloud.command' }>).command;
    };
    const press = { atMs: Date.now(), revision: 7 };
    expect(await commandOf(again3f2a, { v, type: 'cmd', cmd: 'hold', reqId: 'a-1', press, on: true })).toMatchObject({ from: 'cloud:Tauleta-3f2a', press });
    expect((await commandOf(b, { v, type: 'cmd', cmd: 'hold', reqId: 'b-1', on: false, from: 'cloud:Tauleta-3f2a' })).from).toBe('cloud:Mobil_admin-x1y2');
    const unstamped = await commandOf(odd, { v, type: 'cmd', cmd: 'hold', reqId: 'odd-1', on: true, from: 'cloud:Tauleta-3f2a' });
    expect('from' in unstamped).toBe(false);

    // Hibernation: the list comes from the sockets' attachments, so a link reconnecting after it still hears it.
    await evictDurableObject(roomOf(env)); // memory gone, hibernated WebSockets kept
    const again = await laptop(null);
    expect(again.greeting[0]).toMatchObject({ type: 'cloud.consoles', count: 3, tablets: 2, ids: ['cloud:Mobil_admin-x1y2', 'cloud:Tauleta-3f2a'], tabletIds: ['cloud:Tauleta-3f2a'] });
    const order = (list: unknown) => (list as { ids: string[] }).ids;
    await hangUp(b);
    const afterClose = (await again.client.until(isType('cloud.consoles'), 'cloud.consoles after a close')).at(-1);
    expect(order(afterClose)).toEqual(['cloud:Tauleta-3f2a']);
    await a.closing();
    await Promise.all([odd, again3f2a].map(hangUp));
    const allClosed = await again.client.until((m) => isType('cloud.consoles')(m) && (m as { count: number }).count === 0, 'cloud.consoles with no console left');
    expect(allClosed.at(-1)).toMatchObject({ count: 0, ids: [] });
  });

  it("the test tools stay on the laptop: a cloud console's testReset is refused and never reaches the show", async () => {
    const { client: link } = await laptop(null);
    const c = await consoleClient('Tauleta-8');
    await Promise.all([link.until(isType('cloud.consoles'), 'cloud.consoles'), clientsUntil(c)]);
    c.send({ v, type: 'cmd', cmd: 'testReset', reqId: 'Tauleta-t-1' });
    expect(await c.next()).toMatchObject({ type: 'command.rejected', reqId: 'Tauleta-t-1', cmd: 'testReset', reason: 'invalid', detail: "test tools work only on the laptop's consoles" });
    // Then a command the cloud does relay: the first command the laptop gets is that one, not the testReset.
    c.send({ v, type: 'cmd', cmd: 'hold', reqId: 'Tauleta-t-2', on: true });
    const heard = await link.until(isType('cloud.command'), 'cloud.command');
    expect(heard.filter((m) => (m as CloudMessage).type === 'cloud.command').map((m) => (m as Extract<CloudMessage, { type: 'cloud.command' }>).command.reqId)).toEqual(['Tauleta-t-2']);
    await hangUp(c);
  });

  it("a cloud console's own cloud: id from the relay is listed once, as the cloud sees it", async () => {
    const { client: link } = await laptop(null);
    const c = await consoleClient('Tauleta-7');
    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'cloud', clientId: 'laptop-1' }, { role: 'console', clientId: 'cloud:Tauleta-7' }] } });
    const lists = await clientsUntil(c, (clients) => clients.some((x) => x.clientId === 'show-1')); // the laptop's list, merged
    expect(clientsIn(lists)?.clients).toEqual([{ role: 'show', clientId: 'show-1' }, { role: 'cloud', clientId: 'laptop-1' }, { role: 'tablet', clientId: 'Tauleta-7' }]);
    await hangUp(c);
  });

  it('the laptop going offline takes the show off every console', async () => {
    const { client: link } = await laptop(null);
    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }] } });
    const c = await consoleClient('Tauleta-5');
    // The console's hello and the laptop's list reach the cloud in either order: the list with the show in it.
    expect(clientsIn(await clientsUntil(c, (clients) => clients.some((x) => x.role === 'show')))?.clients.some((x) => x.role === 'show')).toBe(true);
    link.ws.close();
    expect(clientsIn(await clientsUntil(c))?.clients.some((x) => x.role === 'show')).toBe(false);
    await hangUp(c);
  });

  it("a console that asks whether the line lives is answered, with the laptop away too", async () => {
    const c = await connect('/ws/console');
    c.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-line' });
    c.send({ v, type: 'clock.ping', id: 7, sentMs: 7 });
    const answer = (await c.until(isType('clock.pong'), 'an answer')).at(-1);
    expect(answer).toMatchObject({ id: 7, sentMs: 7 });
    await hangUp(c);
  });

  it('a console back after its line died takes the place of its old socket, whose late presses do nothing', async () => {
    const { client } = await laptop(null);
    const hello = { v, type: 'hello', role: 'tablet', clientId: 'Tauleta-back' };
    const old = await connect('/ws/console');
    old.send(hello);
    await client.until((m) => isType('cloud.consoles')(m) && (m as { count: number }).count === 1, 'the console');
    const back = await connect('/ws/console');
    back.send(hello);
    await back.next(); // its hello is taken
    old.send({ v, type: 'cmd', cmd: 'next', reqId: 'late' });
    back.send({ v, type: 'cmd', cmd: 'next', reqId: 'now' });
    const heard = await client.until(isType('cloud.command'), 'a command');
    expect((heard.at(-1) as { command: { reqId: string } }).command.reqId).toBe('now');
    expect(heard.filter(isType('cloud.consoles')).every((m) => (m as { count: number }).count === 1)).toBe(true);
    await old.closing();
    await hangUp(back);
  });

  it('a console may not pretend to be the show, and must say hello first', async () => {
    const impostor = await consoleClient('evil', 'show');
    expect((await impostor.closing()).code).toBe(CLOSE.badHello);
    const rude = await connect('/ws/console');
    rude.send({ v, type: 'cmd', cmd: 'next', reqId: 'x' });
    expect((await rude.closing()).code).toBe(CLOSE.badHello);
  });
});

describe('the Game plan and its media (Admin)', () => {
  /** A save as Admin makes it: based on the version there now. */
  const put = async (body: unknown, url = `${BASE}/api/plan`) => {
    const { savedAtMs } = (await (await SELF.fetch(`${BASE}/api/plan`)).json()) as { savedAtMs: number | null };
    return putAt(body, savedAtMs === null ? 'none' : String(savedAtMs), url);
  };
  /** A save based on version `base` (a header value), or with no header at all. */
  const putAt = (body: unknown, base: string | null, url = `${BASE}/api/plan`) =>
    SELF.fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json', ...(base === null ? {} : { 'x-quina-plan-base': base }) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const savedAt = async () => ((await getJson('/api/plan')) as { savedAtMs: number | null }).savedAtMs;

  it('Admin saves a checked plan; phones and the laptop get it; Admin reads it back', async () => {
    const { client: link } = await laptop(null);
    const p = await phone();
    const bad = await put({ ...PLAN, rounds: 'many' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { errors: string[] }).errors.join()).toContain('plan.rounds');
    expect((await put({ ...PLAN, edition: '25' })).status).toBe(400);
    expect((await put('{not json')).status).toBe(400);

    const saved = await put(PLAN);
    expect(saved.status).toBe(200);
    expect(await getJson('/api/plan')).toEqual({ plan: PLAN, savedAtMs: expect.any(Number) });
    // Phones get only what they may see: at the doors no round's prizes (perRound: round 1's come with its intro, the
    // user, 7 Dec 2026), no cheat sheet.
    expect((await p.view()).state.plan).toEqual(publicPlan(PLAN, []));
    const messages = await link.until(isType('cloud.plan'), 'cloud.plan');
    expect(messages).toContainEqual(expect.objectContaining({ type: 'cloud.plan', plan: PLAN }));

    const { greeting } = await laptop(null); // a laptop connecting later gets it too
    expect(greeting[2]).toMatchObject({ type: 'cloud.plan', plan: PLAN });
  });

  it('a plan stored in an older shape is read as the current one after a restart: v2 card types become each round\'s', async () => {
    expect((await put(PLAN)).status).toBe(200);
    // As a cloud from before card type per round saved it: no round names its card type, `cardTypes` says where
    // each type plays (here the especial cards in every round).
    const older = {
      ...PLAN,
      v: 2,
      rounds: PLAN.rounds.map((r) => ({ number: r.number, kind: r.kind, line: r.line, bingo: r.bingo })),
      cardTypes: [{ type: 'especial', name: 'Cartró especial', color: '#ffd9e8', priceCents: null, rounds: ['normal', 'special'] }],
    };
    await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
      const body = JSON.parse(String(state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').one().body)) as object;
      state.storage.sql.exec('UPDATE snapshot SET body = ? WHERE id = 1', JSON.stringify({ ...body, plan: older }));
    });
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // a deploy, or the GameRoom waking up

    const { plan } = await getJson<{ plan: GamePlan }>('/api/plan');
    expect(plan.rounds.map((r) => r.cardType)).toEqual(['especial', 'especial']);
    const p = await phone(); // phones get the public plan derived again from it
    expect((await p.view()).state.plan?.rounds.map((r) => r.cardType)).toEqual(['especial', 'especial']);
    expect((await put(PLAN)).status).toBe(200); // leave the test plan for the next tests
  });

  it("an edit phones can't see (a locked round's prize, the cheat sheet) is saved too, and survives a restart", async () => {
    expect((await put(PLAN)).status).toBe(200);
    const edited: GamePlan = {
      ...PLAN,
      rounds: PLAN.rounds.map((r) => (r.number === 2 ? { ...r, bingo: [{ title: 'Una panera', detail: null, sponsorId: 'forn', image: null, headline: true }] } : r)),
      cheatSheet: { ...PLAN.cheatSheet, claimRules: ['Canteu fort'] },
    };
    expect((await put(edited)).status).toBe(200);
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // a deploy, or the GameRoom waking up
    expect((await getJson<{ plan: GamePlan }>('/api/plan')).plan).toEqual(edited);
    expect((await put(PLAN)).status).toBe(200); // leave the test plan for the next tests
  });

  it("a locked round's prizes never reach the public feed, until the show reveals them", async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const p = await phone();
    expect((await put(PLAN)).status).toBe(200);
    const { client: link } = await laptop('g-secret');
    const view = async () => (await p.view()).state.plan;
    // At the doors every round is locked, round 1 too: its prizes come with its intro (the user, 7 Dec 2026: "the first
    // round prizes should not show until the presenters start the introduction").
    expect((await view())?.rounds).toEqual([
      { number: 1, kind: 'normal', cardType: 'normal', revealed: false },
      { number: 2, kind: 'special', cardType: 'especial', revealed: false },
    ]);
    // A locked round shows its kind and card type (both printed on the cards), never its prizes.
    // Nothing of round 2 anywhere in what phones got: not its prize, not its count, nor the cheat sheet.
    const heard = JSON.stringify(p.seen);
    expect(heard).not.toContain(SECRET_PRIZE);
    expect(heard).not.toContain('El primer que canta guanya');
    const late = await phone(); // a phone joining now gets a snapshot: the same filter
    expect(JSON.stringify(late.seen)).not.toContain(SECRET_PRIZE);
    expect(JSON.stringify((await late.view()).state)).not.toContain(SECRET_PRIZE);

    // The show introduces round 1, then round 2: each round's prizes go public with its journal entry.
    const game = new JournalBuilder('g-secret').startRound().reveal(1, 'intro').land(3).reveal(2, 'intro');
    await upload(link, 'g-secret', game.entries);
    await expect.poll(async () => (await view())?.rounds[0]).toMatchObject({ number: 1, revealed: true, bingo: PLAN.rounds[0]?.bingo });
    await expect.poll(async () => (await view())?.rounds[1]).toMatchObject({ number: 2, revealed: true, bingo: PLAN.rounds[1]?.bingo });

    // allSecret: an intro reveals nothing, only the presenters do.
    expect((await put({ ...PLAN, prizeReveal: 'allSecret' })).status).toBe(200);
    await expect.poll(async () => (await view())?.rounds.map((r) => r.revealed)).toEqual([false, false]);
    expect(JSON.stringify((await late.view()).state)).not.toContain(SECRET_PRIZE); // locked again in what phones hold
    await link.until(isType('cloud.plan'), 'cloud.plan'); // the new plan, sent to the laptop
    await upload(link, 'g-secret', new JournalBuilder('g-secret').startRound().reveal(1, 'intro').land(3).reveal(2, 'intro').reveal(2, 'presenters').entries.slice(game.entries.length));
    await expect.poll(async () => (await view())?.rounds.map((r) => r.revealed)).toEqual([false, true]);

    // Admin and the laptop always have the whole plan.
    expect(((await getJson('/api/plan')) as { plan: { cheatSheet: unknown } }).plan.cheatSheet).toEqual(PLAN.cheatSheet);
  });

  it("consoles get the plan on hello and on every save; a laptop's newer plan wins, an older one doesn't", async () => {
    const plans = (messages: unknown[]) => messages.filter((m) => (m as { type?: string }).type === 'relay.plan') as { plan: { title: string } | null; savedAtMs: number | null }[];
    expect((await put(PLAN)).status).toBe(200);
    const c = await connect('/ws/console');
    c.send({ v, type: 'hello', role: 'admin', clientId: 'Admin-1' });
    const [hello] = plans(await c.until(isType('relay.clients'), 'relay.clients')); // the hello's answers end with the client list
    expect(hello).toMatchObject({ v, plan: PLAN });
    expect(hello?.savedAtMs).toBeTypeOf('number');

    // Admin saves again: the console hears it, never older than before.
    expect((await put({ ...PLAN, title: 'Quina 2' })).status).toBe(200);
    const [saved] = plans(await c.until(isType('relay.plan'), 'relay.plan'));
    expect(saved?.plan?.title).toBe('Quina 2');
    expect(saved?.savedAtMs).toBeGreaterThan(hello?.savedAtMs ?? Infinity);

    // A plan saved on the laptop while the cloud was away, and newer: everyone gets it.
    const { client: link } = await laptop(null);
    const p = await phone();
    link.send({ v, type: 'link.plan', plan: { ...PLAN, title: 'Desada al portàtil' }, savedAtMs: now(), sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.plan', plan: { title: 'Desada al portàtil' } });
    expect(plans(await c.until(isType('relay.plan'), 'relay.plan')).at(-1)?.plan?.title).toBe('Desada al portàtil');
    expect((await p.view()).state.plan?.title).toBe('Desada al portàtil');

    // An older one (or the cloud's own plan again) changes nothing: the laptop gets the cloud's back.
    link.send({ v, type: 'link.plan', plan: { ...PLAN, title: 'Antiga' }, savedAtMs: 1000, sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.plan', plan: { title: 'Desada al portàtil' } });
    // Then something the cloud does send the consoles (the laptop's client list): no plan came before it.
    link.send({ v, type: 'link.event', sentAtMs: now(), event: { v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }] } });
    expect(plans(await c.until(isType('relay.clients'), 'relay.clients'))).toEqual([]);
    expect(await getJson('/api/plan')).toMatchObject({ plan: { title: 'Desada al portàtil' } });

    // Another edition's plan is refused.
    link.send({ v, type: 'link.plan', plan: { ...PLAN, edition: '25' }, savedAtMs: now(), sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.refused' });
  });

  it('a save not based on the plan there now is refused (409), whatever it carries: never a blank plan over the real one (7.1)', async () => {
    expect((await put(PLAN)).status).toBe(200);
    const loaded = await savedAt();
    expect(loaded).toBeTypeOf('number');
    const blank: GamePlan = { ...PLAN, title: 'Quina Musical', rounds: PLAN.rounds.slice(0, 1), sponsors: [] };

    // Admin's page that never loaded the plan thinks there is none; another loaded it before a newer save.
    const never = await putAt(blank, 'none');
    expect(never.status).toBe(409);
    expect(await never.json()).toMatchObject({ ok: false, stale: true, savedAtMs: loaded });
    expect((await putAt(blank, String((loaded ?? 0) - 1))).status).toBe(409);
    // A save that doesn't say what it replaces, or says it badly, is refused before anything is read.
    expect((await putAt(blank, null)).status).toBe(400);
    expect((await putAt(blank, 'latest')).status).toBe(400);
    expect((await getJson<{ plan: GamePlan }>('/api/plan')).plan).toEqual(PLAN);

    // Based on the version it loaded: saved, with the new version in the answer, which the next save is based on.
    const edited = await putAt({ ...PLAN, title: 'Editada' }, String(loaded));
    expect(edited.status).toBe(200);
    const { savedAtMs: next } = (await edited.json()) as { savedAtMs: number };
    expect(next).toBeGreaterThan(loaded ?? Infinity);
    expect(await savedAt()).toBe(next);
    expect((await putAt(PLAN, String(loaded))).status).toBe(409); // the same base twice: the second is stale
    expect((await putAt(PLAN, String(next))).status).toBe(200);
  });

  it('a plan stored before versions were kept loads as version 0, and a save based on it goes through', async () => {
    expect((await put(PLAN)).status).toBe(200);
    await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
      const body = JSON.parse(String(state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').one().body)) as Record<string, unknown>;
      const { planSavedAtMs: _gone, ...older } = body;
      state.storage.sql.exec('UPDATE snapshot SET body = ? WHERE id = 1', JSON.stringify(older));
    });
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    expect(await getJson('/api/plan')).toEqual({ plan: PLAN, savedAtMs: 0 });
    expect((await putAt(PLAN, 'none')).status).toBe(409);
    expect((await putAt({ ...PLAN, title: 'Després' }, '0')).status).toBe(200);
    expect((await put(PLAN)).status).toBe(200);
  });

  /** Make the plan and the history's rows `ms` older: as if its editor had stopped that long ago (D631's bursts). */
  const age = (ms: number) =>
    runInDurableObject(roomOf(env), (room: GameRoom, state) => {
      const live = room as unknown as { room: { planSavedAtMs?: number | null } };
      live.room = { ...live.room, planSavedAtMs: (live.room.planSavedAtMs ?? 0) - ms };
      state.storage.sql.exec('UPDATE plan_history SET replaced_at_ms = replaced_at_ms - ?', ms);
    });
  type Item = { savedAtMs: number; replacedAtMs: number; by: string | null; bytes: number; title: string | null; rounds: number | null; prizes: number | null; sponsors: number | null };
  const history = async () => (await getJson<{ history: Item[] }>('/api/plan/history')).history;
  const MIN = 60_000;
  /** Earlier tests' saves share this storage: start the history afresh. */
  const clearHistory = () => runInDurableObject(roomOf(env), (_room: GameRoom, state) => void state.storage.sql.exec('DELETE FROM plan_history'));

  it('a save keeps the plan it replaced, one row per editing burst, with time, who and size; one comes back whole; a restore is kept too', async () => {
    expect((await put({ ...PLAN, title: 'Abans' })).status).toBe(200);
    await clearHistory();
    await age(6 * MIN);
    const before = await savedAt();
    expect((await put({ ...PLAN, title: 'Buit' })).status).toBe(200); // the bad save
    const prizes = PLAN.rounds.reduce((n, r) => n + r.line.length + r.bingo.length, 0);
    const [first] = await history();
    expect(first).toMatchObject({ savedAtMs: before, by: 'dev', title: 'Abans', rounds: PLAN.rounds.length, prizes, sponsors: PLAN.sponsors.length });
    expect(first?.bytes).toBe(new TextEncoder().encode(JSON.stringify({ ...PLAN, title: 'Abans' })).byteLength);
    expect(first?.replacedAtMs).toBeGreaterThanOrEqual(before ?? Infinity);
    // Shaped like the edition tool's backups: { savedAtMs, plan }, so `edition upload <file>` restores it.
    expect(await getJson(`/api/plan/history/${before}`)).toEqual({ savedAtMs: before, plan: { ...PLAN, title: 'Abans' } });
    expect((await SELF.fetch(`${BASE}/api/plan/history/12345`)).status).toBe(404);

    // The laptop's newer plan (link.plan) replaces it too, and is kept although it is a minute old: another saver.
    const { client: link } = await laptop(null);
    const buit = await savedAt();
    link.send({ v, type: 'link.plan', plan: { ...PLAN, title: 'Del portàtil' }, savedAtMs: now(), sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.plan', plan: { title: 'Del portàtil' } });
    expect((await history())[0]).toMatchObject({ savedAtMs: buit, title: 'Buit', by: 'dev' });

    // An editing burst (Admin saves 600 ms after each edit): 25 saves keep one row, the plan the burst started from.
    const rows = (await history()).length;
    for (let i = 0; i < 25; i++) expect((await put({ ...PLAN, title: `Versió ${i}` })).status).toBe(200);
    expect(await history()).toHaveLength(rows + 1);
    expect((await history())[0]).toMatchObject({ title: 'Del portàtil', by: 'link' });
    // Still editing 5 minutes later: a row again, so a long burst can't lose more than 5 minutes.
    await age(5 * MIN);
    expect((await put({ ...PLAN, title: 'Després' })).status).toBe(200);
    expect(await history()).toHaveLength(rows + 2);
    expect((await history()).map((h) => h.title)).toContain('Versió 24');

    // «Recupera»: the old version saved again on the current one, and the plan it replaces kept, however young.
    const current = await savedAt();
    const restore = await SELF.fetch(`${BASE}/api/plan`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-quina-plan-base': String(current), 'x-quina-plan-restore': String(before) },
      body: JSON.stringify({ ...PLAN, title: 'Abans' }),
    });
    expect(restore.status).toBe(200);
    expect((await getJson<{ plan: { title: string } }>('/api/plan')).plan.title).toBe('Abans');
    expect((await history())[0]).toMatchObject({ savedAtMs: current, title: 'Després' });
    const kept = await history();
    expect(kept.map((h) => h.savedAtMs)).toEqual([...kept.map((h) => h.savedAtMs)].sort((a, b) => b - a));
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // kept across a restart
    expect(await history()).toHaveLength(kept.length);
    expect((await SELF.fetch('https://quina.example/api/plan/history')).status).toBe(403); // organizers only
    expect((await put(PLAN)).status).toBe(200);
  });

  it('the hourly backup writes the GameRoom to R2 (backups/<edition>/<yyyy-mm-dd-hh>.json)', async () => {
    expect((await put({ ...PLAN, title: 'Abans' })).status).toBe(200);
    await clearHistory();
    await age(6 * MIN);
    expect((await put(PLAN)).status).toBe(200);
    const at = Date.UTC(2026, 11, 18, 9, 17);
    await worker.scheduled(createScheduledController({ scheduledTime: at, cron: '17 * * * *' }), env);
    const object = await (env as unknown as { MEDIA: R2Bucket }).MEDIA.get(`backups/${env.EDITION}/2026-12-18-09.json`);
    const body = (await object?.json()) as { edition: string; plan: { title: string }; planHistory: { body: string }[]; export: EditionExport; ordering: unknown[] };
    expect(body.edition).toBe(env.EDITION);
    expect(body.plan.title).toBe(PLAN.title);
    expect(JSON.parse(body.planHistory[0]?.body ?? 'null')).toMatchObject({ title: 'Abans' });
    expect(body.export.edition).toBe(env.EDITION);
    expect(Array.isArray(body.ordering)).toBe(true);
  });

  it('logos: a PNG or JPEG by content hash, its JPEG XL beside it, public and immutable; never WebP or SVG', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const jxl = new Uint8Array([0xff, 0x0a, 9, 8, 7, 6]);
    const upload = (bytes: Uint8Array, type: string, query = '') => SELF.fetch(`${BASE}/api/media${query}`, { method: 'POST', headers: { 'content-type': type }, body: bytes });
    const attach = (key: string, bytes: Uint8Array) => SELF.fetch(`${BASE}/api/media/${key}.jxl`, { method: 'PUT', headers: { 'content-type': 'image/jxl' }, body: bytes });
    const first = await upload(png, 'image/png', '?name=Croak');
    expect(first.status).toBe(201);
    const { path, key } = (await first.json()) as { path: string; key: string };
    expect(path).toBe(`/media/${key}.png`);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(((await (await upload(png, 'image/png')).json()) as { path: string }).path).toBe(path);

    // Before its JPEG XL, the .jxl answers with the PNG (so a <picture> never breaks), cached only briefly.
    const early = await SELF.fetch(`https://quina.example/media/${key}.jxl`);
    expect(early.status).toBe(200);
    expect(early.headers.get('content-type')).toBe('image/png');
    expect(early.headers.get('cache-control')).not.toContain('immutable');

    expect((await attach(key, new Uint8Array([1, 2, 3]))).status).toBe(415); // not a JPEG XL
    expect((await attach('0'.repeat(32), jxl)).status).toBe(404); // no fallback with that key
    const attached = await attach(key, jxl);
    expect(attached.status).toBe(201);
    expect(await attached.json()).toEqual({ ok: true, path: `/media/${key}.jxl`, key });

    for (const [ext, type, bytes] of [['png', 'image/png', png], ['jxl', 'image/jxl', jxl]] as const) {
      const served = await SELF.fetch(`https://quina.example/media/${key}.${ext}?v=after`); // public, from anywhere
      expect(served.status).toBe(200);
      expect(served.headers.get('content-type')).toBe(type);
      expect(served.headers.get('cache-control')).toContain('immutable');
      expect(served.headers.get('x-content-type-options')).toBe('nosniff');
      expect(new Uint8Array(await served.arrayBuffer())).toEqual(bytes);
    }

    // Admin's picker: every pair, with its name and both paths.
    const { media } = await getJson<{ media: { key: string; name: string | null; fallback: string; jxl: string; size: number; jxlSize: number | null }[] }>('/api/media');
    expect(media.find((m) => m.key === key)).toMatchObject({ name: 'Croak', fallback: path, jxl: `/media/${key}.jxl`, size: png.length, jxlSize: jxl.length });

    const webp = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4, 87, 69, 66, 80]);
    expect((await upload(webp, 'image/webp')).status).toBe(415);
    expect((await upload(new Uint8Array([1, 2, 3, 4]), 'image/png')).status).toBe(415); // claims PNG, isn't one
    expect((await upload(new TextEncoder().encode('<svg onload="alert(1)"/>'), 'image/svg+xml')).status).toBe(415);
    expect((await upload(new Uint8Array(0), 'image/png')).status).toBe(413);
    expect((await upload(new Uint8Array(400 * 1024), 'image/png')).status).toBe(413);
    expect((await SELF.fetch(`${BASE}/media/${'0'.repeat(32)}.png`)).status).toBe(404);
    expect((await SELF.fetch(`${BASE}/media/not-a-hash.png`)).status).toBe(404);
  });

  // Screens draw sponsor logos onto a canvas and read its pixels (the stickers, D287). A canvas that drew a
  // cross-origin image without CORS is tainted and can't be read, so /media/ must stay on the screens' own origin
  // (this Worker serves both; on the laptop the relay serves both), and nothing may forbid reading it from there.
  it('logos stay same-origin with the screens: the plan names them root-relative, served from the player page\'s origin (D287)', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2, 8, 7, 1]);
    const uploaded = await SELF.fetch(`${BASE}/api/media?name=Forn`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png });
    expect(uploaded.status).toBe(201);
    const { path } = (await uploaded.json()) as { path: string };
    // Admin's upload answers a root-relative path, and that is what the plan keeps and the screens get.
    expect(path).toMatch(/^\/media\/[0-9a-f]{32}\.png$/);
    expect((await put({ ...PLAN, sponsors: [{ ...PLAN.sponsors[0], logo: path }] })).status).toBe(200);
    const { plan } = await getJson<{ plan: GamePlan }>('/api/plan');
    const logo = plan.sponsors[0]?.logo as string;
    expect(logo).toBe(path);

    // The logo as a player page resolves it: on the page's own origin. (Here the Worker never sees the static pages;
    // test/node/static.e2e.test.ts fetches the page and the logo from one `wrangler dev` origin.)
    // A save naming a logo that isn't an upload here is refused (write mode), never silently dropped.
    const offSite = await put({ ...PLAN, sponsors: [{ ...PLAN.sponsors[0], logo: 'https://example.com/logo.png' }] });
    expect(offSite.status).toBe(400);
    expect(await offSite.text()).toMatch(/sponsors\[0\]\.logo/);

    const pageUrl = 'https://quina.example/26/123';
    const logoUrl = new URL(logo, pageUrl);
    expect(logoUrl.origin).toBe(new URL(pageUrl).origin);
    for (const url of [logoUrl.href, logoUrl.href.replace(/\.png$/, '.jxl')]) {
      const served = await SELF.fetch(url);
      expect(served.status, url).toBe(200);
      expect(served.headers.get('content-type'), url).toMatch(/^image\//);
      // No Cross-Origin-Resource-Policy, or one that still lets the screens' own origin read it.
      expect([null, 'same-origin', 'same-site', 'cross-origin'], url).toContain(served.headers.get('cross-origin-resource-policy'));
    }
  });

  it("the tablet's sliders fold into the plan's volumes, for the next fresh Game; a plan saved elsewhere, or an older Game, can't undo them (D139)", async () => {
    expect((await put(PLAN)).status).toBe(200);
    const { client: link } = await laptop('g-volumes-old');
    // A rehearsal: the presenters tune two sliders, journalled once still.
    const old = new JournalBuilder('g-volumes-old', now() - 60_000).settings().startRound().land(2).settings({ volumes: { master: 90 } });
    const rehearsal = new JournalBuilder('g-volumes', now()).settings().startRound().land(2).settings({ volumes: { master: 80, pausa: 60 } });
    link.send({ v, type: 'link.journal', gameId: 'g-volumes', entries: rehearsal.entries, sentAtMs: now() });
    const heard = await link.until(isType('cloud.ack'), 'cloud.ack'); // the folded plan comes before the ack
    expect(heard).toContainEqual(expect.objectContaining({ type: 'cloud.ack', ackSeq: rehearsal.entries.length }));
    expect(heard).toContainEqual(expect.objectContaining({ type: 'cloud.plan', plan: expect.objectContaining({ volumes: { master: 80, pausa: 60 } }) }));
    expect((await getJson<{ plan: GamePlan }>('/api/plan')).plan.volumes).toEqual({ master: 80, pausa: 60 });
    const p = await phone();
    expect(JSON.stringify((await p.view()).state.plan)).not.toContain('volumes'); // phones never get them

    // An older Game's journal, uploaded late (the spare laptop), doesn't undo them.
    link.send({ v, type: 'link.journal', gameId: 'g-volumes-old', entries: old.entries, sentAtMs: now() });
    expect(await link.until(isType('cloud.ack'), 'cloud.ack')).toContainEqual(expect.objectContaining({ type: 'cloud.ack', ackSeq: old.entries.length }));
    expect((await getJson<{ plan: GamePlan }>('/api/plan')).plan.volumes).toEqual({ master: 80, pausa: 60 });

    // Admin saves its copy, from before the sliders moved: the volumes stay; the answer says so.
    const saved = await put({ ...PLAN, title: 'Quina amb volums' });
    const answer = (await saved.json()) as { plan: GamePlan; savedAtMs: number };
    expect(answer.plan.volumes).toEqual({ master: 80, pausa: 60 });
    expect(await link.next()).toMatchObject({ type: 'cloud.plan', plan: { title: 'Quina amb volums' } });
    // Then a laptop's plan, newer than that save, with its own volumes: it wins, but the volumes stay.
    await pastMs(answer.savedAtMs);
    link.send({ v, type: 'link.plan', plan: { ...PLAN, volumes: { master: 5 } }, savedAtMs: now(), sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.plan', plan: { title: PLAN.title, volumes: { master: 80, pausa: 60 } } });
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // and they're saved
    expect((await getJson<{ plan: GamePlan }>('/api/plan')).plan).toMatchObject({ title: PLAN.title, volumes: { master: 80, pausa: 60 } });

    // Leave the test plan as it was for the next tests: without volumes.
    await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
      const body = JSON.parse(String(state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').one().body)) as { plan: GamePlan };
      const { volumes: _volumes, ...plan } = body.plan;
      state.storage.sql.exec('UPDATE snapshot SET body = ? WHERE id = 1', JSON.stringify({ ...body, plan, volumesAtMs: null }));
    });
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
  });

  it('only organizers may change the plan or upload; methods are checked', async () => {
    expect((await put(PLAN, 'https://quina.example/api/plan')).status).toBe(403);
    expect((await SELF.fetch('https://quina.example/api/media', { method: 'POST', body: 'x' })).status).toBe(403);
    expect((await SELF.fetch(`${BASE}/api/media`, { method: 'DELETE' })).status).toBe(405);
    expect((await SELF.fetch('https://quina.example/api/media')).status).toBe(403);
    expect((await SELF.fetch(`https://quina.example/api/media/${'0'.repeat(32)}.jxl`, { method: 'PUT', body: 'x' })).status).toBe(403);
    expect((await SELF.fetch(`${BASE}/api/plan`, { method: 'DELETE' })).status).toBe(405);
  });
});

describe('the online projector screens (D300, M6)', () => {
  /** A show state with every private field filled with something recognisable (what the stage reads stays plain). */
  const secretState = (atMs: number) => ({
    v, type: 'state', seq: 7, atMs, status: 'playing', pending: { kind: 'next' }, hold: null, holdMusic: false,
    current: { songId: 5, title: 'Ara sona', artist: 'X' }, beat: null, next: { songId: 900001, title: 'SECRET-NEXT-TITLE', artist: 'X' },
    queue: { length: 40, position: 3 }, round: { number: 1, kind: 'normal' }, game: { nextRecipe: 'SECRET-RECIPE' },
    phase: 'final', heat: 0.9, cards: { inPlay: '1-180', inPlayCount: 180, validCount: 170, phaseSource: 'cards', climbingTo: 'line', lastAdd: null, lastRemove: null },
    possibleWinners: { line: [{ cardId: 900003, lines: [0], completedBy: 900001 }], bingo: [] }, future: { lineAt: 4242 }, standing: { count: 4545, cardIds: [900005] },
    pace: { preset: 'normal', nudge: 1.3 }, schedule: { roundEndMs: 1, gameEndMs: 2, roundDriftSec: 3, gameDriftSec: 4 }, autoAtMs: 99,
    transition: null, suspense: null, landings: [], history: [{ recipe: 'R7', hookId: 'h-secret' }], scene: 'play', pause: null, shuffle: null, intro: null,
    claims: [], check: null, celebrationNext: null, celebration: null, interval: null,
    winners: [{ round: 1, kind: 'line', cardId: 12, claimId: 'cl-1', winningSongId: 5, position: 3, atMs, name: 'SECRET-WINNER-NAME', notes: 'SECRET-WINNER-NOTES' }],
    resume: { text: 'SECRET-RESUME', shuffleSeed: 987654321 }, intervalMusic: null, celebrationChoice: null, throwSong: null, throwSongs: [], chime: { sinceMs: atMs, durationMs: 6000 }, soundTest: null,
    padHold: null, twoLevelHeld: { button: 'hold', clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', sinceMs: atMs }, audioStalled: { sinceMs: atMs },
    musicAlert: { kind: 'silence', sinceMs: atMs, song: null }, checkParlem: true, lastRound: false, finale: null,
  });
  const SECRETS = ['SECRET-NEXT-TITLE', 'SECRET-RECIPE', 'SECRET-WINNER-NAME', 'SECRET-WINNER-NOTES', 'SECRET-RESUME', '987654321', '900001', '900003', '900005', 'h-secret', 'Tauleta-ab12', '1-180', 'R7', SECRET_PRIZE, PLAN.cheatSheet.claimRules[0]!, 'Productes locals', 'laptop-1'];
  const drum = (atMs: number) => ({ v, type: 'drum', cards: [5, 9, 12, 33], rest: 1, selectedId: 9, motion: null, atMs });
  const screens = { v, type: 'relay.screens', screens: [{ id: 'screen-1', name: 'Projector 1', delayMs: -13 }, { id: 'screen-2', name: 'Escenari', delayMs: 120 }] };
  const event = (link: Client, body: Record<string, unknown>) => link.send({ v, type: 'link.event', sentAtMs: now(), event: body });
  async function projector(clientId = 'screen-2') {
    const client = await connect('/ws/projector');
    client.send({ v, type: 'hello', role: 'drum', token: null, clientId });
    return client;
  }
  /** Every message a projector socket gets is already as a projector may hear it, and names no secret. */
  function assertProjectorSafe(messages: unknown[]): void {
    for (const m of messages) {
      const type = (m as { type: string }).type;
      if (type === 'relay.screens' || type === 'relay.identify' || type === 'clock.pong') continue;
      expect(projectorMessage(m as IncomingEvent), type).toEqual(m);
    }
    const all = JSON.stringify(messages);
    for (const secret of SECRETS) expect(all, secret).not.toContain(secret);
  }

  it('hears only what a projector draws: the state redacted, the plan as the stage needs it, whether the show is on, the drum and the screens; never a secret', async () => {
    await getJson('/api/stats'); // the GameRoom running, so it can be evicted: no laptop or page left over from other tests
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    expect((await SELF.fetch(`${BASE}/api/plan`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-quina-plan-base': String(((await getJson('/api/plan')) as { savedAtMs: number | null }).savedAtMs ?? 'none') }, body: JSON.stringify(PLAN) })).status).toBe(200);
    const { client: link } = await laptop(null);
    event(link, { v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'tablet', clientId: 'Tauleta-ab12' }, { role: 'cloud', clientId: 'laptop-1' }] });
    event(link, secretState(now()));
    event(link, drum(now()));
    event(link, screens);
    const p = await projector();
    const greeting = await p.until(isType('relay.clients'), 'relay.clients');
    expect(greeting.map((m) => (m as { type: string }).type)).toEqual(['state', 'drum', 'relay.screens', 'relay.plan', 'relay.clients']);
    expect((greeting[4] as { clients: unknown }).clients).toEqual([{ role: 'show', clientId: 'show' }]);
    const plan = (greeting[3] as { plan: GamePlan }).plan;
    expect(plan.sponsors).toEqual(PLAN.sponsors);
    expect(plan.rounds.map((r) => r.bingo.map((x) => x.sponsorId))).toEqual([[], ['forn']]);
    expect(greeting[2]).toEqual(screens);

    // Live: what the stage draws passes, the rest never.
    event(link, { v, type: 'claim.opened', claim: { claimId: 'cl-2', cardId: 900003 } });
    event(link, { v, type: 'upcoming', songs: [{ songId: 900001 }] });
    event(link, { v, type: 'transition.scheduled', id: 't', phase: 'final', recipe: 'R7', recipeName: 'SECRET-RECIPE', to: 5, drum: { targetId: 5, removeId: 9, minLaps: 1 }, spinStartAtMs: now(), landAtMs: now() + 4000 });
    event(link, { v, type: 'heat.sample', value: 0.5, fromMs: now(), toMs: now() + 1000 });
    event(link, { v, type: 'calibrate.tick', screenId: 'screen-2', atMs: now() });
    event(link, { v, type: 'relay.identify', screenId: 'screen-2', untilMs: now() + 5000 });
    event(link, { v, type: 'transition.landed', id: 't', songId: 5, position: 4, atMs: now() });
    const live = await p.until(isType('transition.landed'), 'transition.landed');
    expect(live.map((m) => (m as { type: string }).type)).toEqual(['transition.scheduled', 'heat.sample', 'calibrate.tick', 'relay.identify', 'transition.landed']);
    expect(live[0]).toMatchObject({ phase: 'early', recipe: 'FADE', recipeName: '', drum: { targetId: 5 } });

    // The clock (on the laptop's: every time it hears is), and its own getState answered here, never sent to the show.
    p.send({ v, type: 'clock.ping', id: 1, sentMs: 123.5 });
    const pong = (await p.next()) as { type: string; id: number; sentMs: number; relayMs: number };
    expect(pong).toMatchObject({ type: 'clock.pong', id: 1, sentMs: 123.5 });
    expect(Math.abs(pong.relayMs - now())).toBeLessThan(2000);
    p.send({ v, type: 'cmd', cmd: 'getState', reqId: 'r-1' });
    expect(await p.next()).toMatchObject({ type: 'state', phase: 'early', next: null });
    p.send({ v, type: 'cmd', cmd: 'next', reqId: 'r-2' }); // never a command for the show
    event(link, { v, type: 'relay.clients', clients: [{ role: 'cloud', clientId: 'laptop-1' }] }); // the show page went
    const after = await p.until(isType('relay.clients'), 'relay.clients');
    expect((after.at(-1) as { clients: unknown }).clients).toEqual([]);
    assertProjectorSafe([...greeting, ...live, pong, ...after]);
    // The link heard nothing from the projector but that it is on (cloud.screens): its next message is the answer to a
    // fetch of its own.
    expect(await link.next()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    link.send({ v, type: 'link.fetch', gameId: 'g-none', fromSeq: 1, sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.journal', gameId: 'g-none' });

    // The plan saved again: the projector gets it, redacted.
    expect((await SELF.fetch(`${BASE}/api/plan`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-quina-plan-base': String(((await getJson('/api/plan')) as { savedAtMs: number }).savedAtMs) }, body: JSON.stringify({ ...PLAN, title: 'Quina 2' }) })).status).toBe(200);
    const saved = await p.until(isType('relay.plan'), 'relay.plan');
    expect((saved.at(-1) as { plan: GamePlan }).plan.title).toBe('Quina 2');
    assertProjectorSafe(saved);
    await Promise.all([p, link].map(hangUp));
  });

  it('the laptop hears which online screens are on (the Mac app counts them, verify #3): on its hello, as each page says hello or goes, each number once', async () => {
    await getJson('/api/stats');
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const { client: link, greeting } = await laptop(null);
    expect(greeting[1]).toMatchObject({ type: 'cloud.screens', screens: [] });
    // The next cloud.screens the laptop hears (a page with no state to draw also asks the show for one).
    const screensNext = async () => (await link.until(isType('cloud.screens'), 'cloud.screens')).at(-1);
    const p2 = await projector('screen-2');
    expect(await screensNext()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    const again2 = await projector('screen-2'); // the page opened twice (it is public, D376): still one screen
    expect(await screensNext()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 2 }] });
    const p1 = await projector('screen-1');
    expect(await screensNext()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }, { screen: 2 }] });
    const silent = await connect('/ws/projector'); // no hello: not a screen
    await hangUp(p2);
    expect(await screensNext()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }, { screen: 2 }] });
    await hangUp(again2);
    expect(await screensNext()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }] });
    // A laptop that connects later hears them in its greeting.
    await hangUp(link);
    const { client: later, greeting: laterGreeting } = await laptop(null);
    expect(laterGreeting[1]).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }] });
    await Promise.all([p1, silent, later].map(hangUp));
  });

  it("a hello not a projector's is closed; before its hello a socket hears nothing", async () => {
    const odd = await connect('/ws/projector');
    odd.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-1' });
    expect((await odd.closing()).code).toBe(CLOSE.badHello);
    const silent = await connect('/ws/projector');
    silent.send({ v, type: 'clock.ping', id: 1, sentMs: 1 });
    await expect(silent.next(300)).rejects.toThrow();
    const bad = await connect('/ws/projector');
    bad.send({ v, type: 'hello', role: 'drum', clientId: 'show' });
    expect((await bad.closing()).code).toBe(CLOSE.badHello);
    await hangUp(silent);
  });

  it('after a hibernation the drum and the screens are still there; the state is asked of the show, once for many pages', async () => {
    const { client: link } = await laptop(null);
    event(link, drum(now()));
    event(link, screens);
    await hangUp(link);
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const { client: again } = await laptop(null);
    const p = await projector('screen-1');
    const greeting = await p.until(isType('relay.clients'), 'relay.clients');
    expect(greeting.map((m) => (m as { type: string }).type)).toEqual(['drum', 'relay.screens', 'relay.plan', 'relay.clients']);
    expect(await again.next()).toMatchObject({ type: 'cloud.command', command: { type: 'cmd', cmd: 'getState' } });
    expect(await again.next()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }] });
    const q = await projector('screen-3');
    await q.until(isType('relay.clients'), 'relay.clients');
    expect(await again.next()).toMatchObject({ type: 'cloud.screens', screens: [{ screen: 1 }, { screen: 3 }] });
    // A second page within CLOUD.projectorStateAskMs asks nothing more: the link's next message is its own fetch's answer.
    again.send({ v, type: 'link.fetch', gameId: 'g-none', fromSeq: 1, sentAtMs: now() });
    expect(await again.next()).toMatchObject({ type: 'cloud.journal' });
    // The show answers: both pages get the state.
    event(again, secretState(now()));
    for (const page of [p, q]) assertProjectorSafe(await page.until(isType('state'), 'state'));
    // No laptop: no clock (there is no show clock to give).
    await hangUp(again);
    p.send({ v, type: 'clock.ping', id: 2, sentMs: 1 });
    const left = await p.until(isType('relay.clients'), 'relay.clients after the link left');
    expect(left.some(isType('clock.pong'))).toBe(false);
    await Promise.all([p, q].map(hangUp));
  });
});

describe("a new laptop, and Admin's manual resume", () => {
  /** Three full rounds: more than one 200-entry chunk. */
  function longGame(gameId: string) {
    const b = new JournalBuilder(gameId);
    for (let r = 0; r < 3; r++) b.startRound().land(77);
    return b;
  }

  it("the welcome names the cloud's current Game, and a fetch sends it back in chunks", async () => {
    const game = longGame('g-long');
    const { client } = await laptop('g-long');
    for (let i = 0; i < game.entries.length; i += 200) await upload(client, 'g-long', game.entries.slice(i, i + 200));
    const fresh = await laptop(null);
    expect(fresh.welcome).toMatchObject({ gameId: null, ackSeq: 0, current: { gameId: 'g-long', seq: game.entries.length } });

    fresh.client.send({ v, type: 'link.fetch', gameId: 'g-long', fromSeq: 1, sentAtMs: now() });
    const chunks: Extract<CloudMessage, { type: 'cloud.journal' }>[] = [];
    while (!chunks.at(-1)?.done) chunks.push((await fresh.client.next()) as Extract<CloudMessage, { type: 'cloud.journal' }>);
    expect(chunks.length).toBe(2);
    expect(chunks.flatMap((c) => c.entries)).toEqual(game.entries);

    fresh.client.send({ v, type: 'link.fetch', gameId: 'g-nothing', fromSeq: 1, sentAtMs: now() });
    expect(await fresh.client.next()).toMatchObject({ type: 'cloud.journal', gameId: 'g-nothing', entries: [], done: true });
  });

  it("an accepted claim whose Check didn't pass is flagged in Admin's Games and the export, never refused", async () => {
    const b = new JournalBuilder('g-flagged').startRound().land(6);
    const ok = b.claim(12, 'line');
    b.decide(ok, 'valid', 'complete');
    const odd = b.claim(34, 'bingo');
    b.decide(odd, 'valid', 'incomplete').note(odd, null, null, '17');
    const { client } = await laptop('g-flagged');
    const ack = await upload(client, 'g-flagged', b.entries);
    expect(ack.ackSeq).toBe(b.entries.length); // taken whole: the cloud flags, it doesn't refuse
    const { games } = await getJson<{ games: { gameId: string; flaggedDecisions: { cardId: number; kind: string; outcome: string }[] }[] }>('/api/games');
    expect(games.find((g) => g.gameId === 'g-flagged')?.flaggedDecisions).toMatchObject([{ cardId: 34, kind: 'bingo', outcome: 'incomplete' }]);
    const exported = await getJson<EditionExport>('/api/export');
    expect(exported.games.find((g) => g.gameId === 'g-flagged')?.flaggedDecisions).toHaveLength(1);
    // A journal from before D388 noted a slip: it still replays, the winner without it, and nothing of it goes public.
    const winner = exported.games.find((g) => g.gameId === 'g-flagged')?.record?.winners.find((w) => w.cardId === 34);
    expect(winner).toMatchObject({ cardId: 34, name: null });
    expect(winner).not.toHaveProperty('slip');
    expect(JSON.stringify(exported.publicState)).not.toContain('"slip"');
  });

  it('Admin lists the Games and resumes one: it becomes current, and its journal goes to the laptop', async () => {
    const a = JournalBuilder.sampleGame('g-rehearsal');
    const b = new JournalBuilder('g-night').startRound('normal', undefined, 'groc', 2).land(4); // this year's own card type, its side 2 (D178)
    const { client } = await laptop('g-rehearsal');
    await upload(client, 'g-rehearsal', a.entries);
    await upload(client, 'g-night', b.entries);
    const { games } = await getJson<{ games: { gameId: string; seq: number; rounds: number; current: boolean }[] }>('/api/games');
    expect(games.find((g) => g.gameId === 'g-night')).toMatchObject({
      seq: b.entries.length,
      rounds: 1,
      current: true,
      resumePoint: { round: 1, kind: 'normal', cardType: 'groc', side: 2, shuffleSeed: 100, shuffleAttempts: 0, position: 3, lastSongId: b.queue[3], lineConfirmedFrom: null },
    });
    // The laptops' /api/ping says where it stands (the Mac app's «Continua la partida» names it).
    expect((await getJson<{ current: unknown }>('/api/ping')).current).toEqual({
      gameId: 'g-night', seq: b.entries.length, atMs: b.entries.at(-1)?.atMs, scene: 'play', round: { number: 1, kind: 'normal' }, intro: null, songsCounted: 4,
    });
    const night = games.find((g) => g.gameId === 'g-night') as unknown as { resumePoint: { text: string } };
    // The code carries the card type and the side, since the round's valid cards and its Queue depend on them.
    expect(parseResumeToken(night.resumePoint.text)).toMatchObject({ round: 1, cardType: 'groc', side: 2, position: 3, shuffleSeed: 100, lastSongId: b.queue[3] });
    expect(games.find((g) => g.gameId === 'g-rehearsal')).toMatchObject({ seq: a.entries.length, rounds: 2, current: false, resumePoint: null });

    const p = await phone();
    const missing = await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-nope' }) });
    expect(missing.status).toBe(404);
    expect((await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: '{}' })).status).toBe(400);

    const resumed = await SELF.fetch(`${BASE}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-rehearsal' }) });
    expect(await resumed.json()).toEqual({ ok: true, gameId: 'g-rehearsal', seq: a.entries.length, laptopOnline: true });
    const told = await client.until((m) => isType('cloud.journal')(m) && (m as { done: boolean }).done, 'the last cloud.journal chunk');
    expect(told[0]).toMatchObject({ type: 'cloud.resume', gameId: 'g-rehearsal', seq: a.entries.length, by: 'dev' });
    expect(told.filter((m) => (m as { type: string }).type === 'cloud.journal').flatMap((m) => (m as { entries: unknown[] }).entries)).toEqual(a.entries);
    expect((await p.view()).state.gameId).toBe('g-rehearsal');
    expect((await SELF.fetch('https://quina.example/api/resume', { method: 'POST', body: '{"gameId":"g-night"}' })).status).toBe(403);
  });

  it("Admin's resume code is the round in play's: none in a Break or at the next round's intro, then the next round's (Q36)", async () => {
    const b = new JournalBuilder('g-break').cards('1-180').settings().startRound().land(5);
    const bingo = b.claim(150, 'bingo');
    b.scene('check').decide(bingo, 'valid').scene('celebration');
    const { client } = await laptop('g-break');
    const codeOf = async () => (await getJson<{ games: { gameId: string; resumePoint: { round: number } | null }[] }>('/api/games')).games.find((g) => g.gameId === 'g-break')?.resumePoint ?? null;
    await upload(client, 'g-break', b.entries);
    expect(await codeOf()).toMatchObject({ round: 1 }); // its Celebration: still in play
    b.scene('interval');
    await upload(client, 'g-break', b.entries);
    expect(await codeOf()).toBeNull(); // the Break: round 1 is over, its code would bring it back
    b.scene('roundStart', 2, 'special');
    await upload(client, 'g-break', b.entries);
    expect(await codeOf()).toBeNull(); // round 2's intro, before its Shuffle
    b.startRound('special').land(2);
    await upload(client, 'g-break', b.entries);
    expect(await codeOf()).toMatchObject({ round: 2 });
  });
});

describe('the media sync (R2, content-addressed: D248)', () => {
  const enc = (text: string) => new TextEncoder().encode(text);
  const sha = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const putBlob = (sha256: string, bytes: Uint8Array, url = BASE) => SELF.fetch(`${url}/api/sync/blobs/${sha256}`, { method: 'PUT', headers: { 'content-length': String(bytes.length) }, body: bytes });
  const putManifest = (repertoire: string, body: unknown, url = BASE) => SELF.fetch(`${url}/api/sync/manifests/${repertoire}`, { method: 'PUT', body: JSON.stringify(body) });
  const manifestOf = (repertoire: string, files: Record<string, { size: number; sha256: string }>) => ({ v: 3, repertoire, files, updatedAtMs: 5 });
  const prune = (hashes: unknown) => SELF.fetch(`${BASE}/api/sync/prune`, { method: 'POST', body: JSON.stringify({ sha256: hashes }) });
  /** Every blob the bucket lists, paging with the cursor. */
  const listed = async () => {
    const all = new Map<string, number>();
    let cursor: string | null = null;
    do {
      const page: { blobs: { sha256: string; size: number }[]; cursor: string | null } = await getJson(`/api/sync/blobs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
      for (const b of page.blobs) all.set(b.sha256, b.size);
      cursor = page.cursor;
    } while (cursor);
    return all;
  };

  it('stores a blob only under its own SHA-256, and gives it back, never cached', async () => {
    const bytes = enc('fLaC pretend audio');
    const digest = await sha(bytes);
    expect((await putBlob(digest, bytes)).status).toBe(200);
    const back = await SELF.fetch(`${BASE}/api/sync/blobs/${digest}`);
    expect(back.status).toBe(200);
    expect(back.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(bytes);
    expect((await listed()).get(digest)).toBe(bytes.length);
    // Other bytes under that hash, or these under another: R2 refuses them, so a key never holds other bytes.
    expect((await putBlob(digest, enc('something else'))).status).toBe(400);
    expect((await putBlob('0'.repeat(64), bytes)).status).toBe(400);
    expect(new Uint8Array(await (await SELF.fetch(`${BASE}/api/sync/blobs/${digest}`)).arrayBuffer())).toEqual(bytes);
    expect((await SELF.fetch(`${BASE}/api/sync/blobs/${'1'.repeat(64)}`)).status).toBe(404);
  });

  it("answers R2's other failures 503, so the laptop retries them: only a checksum mismatch is a 400", async () => {
    // The Worker with a bucket whose put fails as R2 did on a real push (2026-11-27, after 874 of 2,785 blobs).
    const failing = (message: string) => ({ put: async () => { throw new Error(message); } }) as unknown as R2Bucket;
    const putWith = async (message: string) => {
      const bytes = enc('fLaC pretend audio');
      const request = new Request(`${BASE}/api/sync/blobs/${await sha(bytes)}`, { method: 'PUT', headers: { 'content-length': String(bytes.length) }, body: bytes });
      return worker.fetch!(request as Parameters<NonNullable<typeof worker.fetch>>[0], { ...env, MEDIA: failing(message) } as never, createExecutionContext());
    };
    const internal = await putWith('put: We encountered an internal error. Please try again. (10001)');
    expect(internal.status).toBe(503);
    expect(await internal.text()).toContain('We encountered an internal error. Please try again. (10001)');
    expect((await putWith('put: something new')).status).toBe(503);
    expect((await putWith('put: The SHA-256 checksum you specified did not match what we received. (10037)')).status).toBe(400);
    // The wording R2 (here miniflare) really throws for the wrong body is recognised, and nothing else.
    expect(isDigestMismatch('put: We encountered an internal error. Please try again. (10001)')).toBe(false);
    const wrong = await putBlob('0'.repeat(64), enc('other bytes'));
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).toMatch(/checksum you specified did not match/);
  });

  it('refuses odd hashes, odd repertoire names, wrong methods and anyone but the laptop', async () => {
    for (const path of ['/api/sync/blobs/ABC', `/api/sync/blobs/${'a'.repeat(63)}`, `/api/sync/blobs/${'a'.repeat(64)}/x`, '/api/sync/manifests/Bad%20Pool', '/api/sync/manifests/x.json', '/api/sync/default/manifest', '/api/sync/x']) {
      expect((await SELF.fetch(`${BASE}${path}`)).status, path).toBe(404);
    }
    expect((await SELF.fetch(`${BASE}/api/sync`, { method: 'PUT', body: '{}' })).status).toBe(405);
    expect((await SELF.fetch(`${BASE}/api/sync/blobs/${'a'.repeat(64)}`, { method: 'DELETE' })).status).toBe(405);
    expect((await SELF.fetch(`${BASE}/api/sync/prune`)).status).toBe(405);
    expect((await SELF.fetch('https://quina.example/api/sync/manifests/default')).status).toBe(403);
  });

  it('keeps one manifest per repertoire: v3, checked, and only once every blob it names is in the bucket', async () => {
    expect((await SELF.fetch(`${BASE}/api/sync/manifests/m-test`)).status).toBe(404);
    const bytes = enc('cover for the manifest test');
    const digest = await sha(bytes);
    const file = { size: bytes.length, sha256: digest };
    const manifest = manifestOf('m-test', { 'covers/1.jpg': file, 'cache/12/mix.flac': file });
    const missing = await putManifest('m-test', manifest);
    expect(missing.status).toBe(409);
    expect(((await missing.json()) as { missing: string[] }).missing).toEqual([digest]);
    expect((await SELF.fetch(`${BASE}/api/sync/manifests/m-test`)).status).toBe(404);
    expect((await putBlob(digest, bytes)).status).toBe(200);
    const saved = await putManifest('m-test', manifest);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ ok: true, files: 2, blobs: 1 });
    expect(await getJson('/api/sync/manifests/m-test')).toEqual(manifest);
    for (const bad of [
      { ...manifest, v: 2 },
      { ...manifest, repertoire: 'default' },
      manifestOf('m-test', { '../x': file }),
      manifestOf('m-test', { 'covers/1.jpg': { size: 1, sha256: 'A'.repeat(64) } }),
      manifestOf('m-test', { 'covers/1.jpg': file, 'covers/2.jpg': { ...file, size: file.size + 1 } }),
    ]) {
      expect((await putManifest('m-test', bad)).status).toBe(400);
    }
    expect((await SELF.fetch(`${BASE}/api/sync/manifests/m-test`, { method: 'PUT', body: 'not json' })).status).toBe(400);
  });

  it('lists the repertoires and the bucket’s real size; prunes only blobs no manifest names', async () => {
    const shared = enc('the Hold music, in every repertoire');
    const own = enc('a song only p-one has');
    const loose = enc('a replaced placeholder');
    const [s, o, l] = await Promise.all([shared, own, loose].map(sha)) as [string, string, string];
    for (const [digest, bytes] of [[s, shared], [o, own], [l, loose]] as const) expect((await putBlob(digest, bytes)).status).toBe(200);
    expect((await putManifest('p-one', manifestOf('p-one', { 'hold-cache/a.flac': { size: shared.length, sha256: s }, 'cache/1/mix.flac': { size: own.length, sha256: o } }))).status).toBe(200);
    expect((await putManifest('p-two', manifestOf('p-two', { 'hold-cache/a.flac': { size: shared.length, sha256: s } }))).status).toBe(200);

    type Overview = { repertoires: { name: string; files: number; bytes: number; blobs: number }[]; blobs: { count: number; bytes: number }; unnamed: { count: number; bytes: number }; totalBytes: number; freeTierBytes: number };
    const overview = await getJson<Overview>('/api/sync');
    expect(overview.repertoires.filter((r) => r.name.startsWith('p-'))).toEqual([
      { name: 'p-one', files: 2, bytes: shared.length + own.length, blobs: 2, updatedAtMs: 5 },
      { name: 'p-two', files: 1, bytes: shared.length, blobs: 1, updatedAtMs: 5 },
    ]);
    const all = await listed();
    expect(overview.blobs).toEqual({ count: all.size, bytes: [...all.values()].reduce((a, b) => a + b, 0) });
    expect(overview.totalBytes).toBe(overview.blobs.bytes);
    expect(overview.freeTierBytes).toBe(10e9);

    // A blob a manifest names is never deleted, not even in a batch with others.
    const refused = await prune([l, s]);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { named: string[] }).named).toEqual([s]);
    expect(all.has(l) && (await listed()).has(l)).toBe(true);
    expect((await prune([])).status).toBe(400);
    expect((await prune(['nope'])).status).toBe(400);
    expect((await prune(Array.from({ length: 1001 }, () => l))).status).toBe(400);
    expect(await (await prune([l])).json()).toEqual({ ok: true, deleted: 1 });
    expect((await listed()).has(l)).toBe(false);

    // Dropping a repertoire (named twice) leaves its blobs for a prune; the shared one stays named by p-two.
    expect((await SELF.fetch(`${BASE}/api/sync/manifests/p-one`, { method: 'DELETE' })).status).toBe(400);
    const dropped = await SELF.fetch(`${BASE}/api/sync/manifests/p-one`, { method: 'DELETE', headers: { 'x-confirm-repertoire': 'p-one' } });
    expect(await dropped.json()).toEqual({ ok: true, existed: true });
    expect((await listed()).has(o)).toBe(true);
    expect((await prune([s])).status).toBe(409);
    expect((await prune([o])).status).toBe(200);
  });

  it('never serves a blob or a manifest publicly: every sync route needs the laptop token, and no public path reads the bucket', async () => {
    const bytes = enc('PRIVATE copyrighted song bytes');
    const digest = await sha(bytes);
    expect((await putBlob(digest, bytes)).status).toBe(200);
    expect((await putManifest('privacy', manifestOf('privacy', { 'cache/1/mix.flac': { size: bytes.length, sha256: digest } }))).status).toBe(200);
    for (const host of ['https://quina.barrakudesbegur.org']) {
      // Without the Access service token (here: not the localhost dev bypass), every sync route is refused.
      for (const [method, path] of [
        ['GET', '/api/sync'],
        ['GET', '/api/sync/blobs'],
        ['GET', `/api/sync/blobs/${digest}`],
        ['PUT', `/api/sync/blobs/${digest}`],
        ['GET', '/api/sync/manifests/privacy'],
        ['PUT', '/api/sync/manifests/privacy'],
        ['DELETE', '/api/sync/manifests/privacy'],
        ['POST', '/api/sync/prune'],
      ] as const) {
        const response = await SELF.fetch(`${host}${path}`, { method, headers: { 'x-confirm-repertoire': 'privacy' }, body: method === 'GET' ? undefined : JSON.stringify({ sha256: [digest] }) });
        expect(response.status, `${method} ${host}${path}`).toBe(403);
        expect(await response.text()).not.toContain('PRIVATE');
      }
      // Paths a public reader might try: the bucket's keys, the public /media/ route (Admin's images, not R2), the player's pages.
      for (const path of [`/blobs/${digest}`, '/manifests/privacy.json', `/media/${digest}`, `/media/${digest.slice(0, 32)}.png`, `/media/${digest.slice(0, 32)}.jxl`, `/26/blobs/${digest}`, `/api/sync/blobs/${digest}.flac`, `/covers/${digest}.jpg`]) {
        const response = await SELF.fetch(`${host}${path}`);
        const body = new Uint8Array(await response.arrayBuffer());
        expect(new TextDecoder().decode(body), `${host}${path}`).not.toContain('PRIVATE');
        expect(body.length === bytes.length && body.every((b, i) => b === bytes[i]), `${host}${path}`).toBe(false);
      }
    }
    // Still there, for the laptop.
    expect(new TextDecoder().decode(await (await SELF.fetch(`${BASE}/api/sync/blobs/${digest}`)).arrayBuffer())).toContain('PRIVATE');
  });
});

describe("Admin and the phones", () => {
  it('Admin sees which cards are open on phones (anonymous), and sends a banner and the sound default', async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const a = await phone('12,33');
    const b = await phone('33');
    expect(await getJson('/api/phones')).toEqual({ phones: 2, cards: [{ card: 12, phones: 1 }, { card: 33, phones: 2 }] });

    const send = (path: string, body: unknown) => SELF.fetch(`${BASE}${path}`, { method: 'PUT', body: JSON.stringify(body) });
    expect((await send('/api/notice', { notice: '  Tornem en 5 minuts  ' })).status).toBe(200);
    expect((await a.view()).state.notice).toBe('Tornem en 5 minuts');
    expect((await send('/api/notice', { notice: 'x'.repeat(201) })).status).toBe(400);
    expect((await send('/api/notice', { notice: null })).status).toBe(200);
    expect((await b.view()).state.notice).toBeNull();
    expect((await send('/api/sounds', { soundsDefault: false })).status).toBe(200);
    expect((await b.view()).state.soundsDefault).toBe(false);
    expect((await send('/api/sounds', { soundsDefault: 'no' })).status).toBe(400);
    // Admin reads them back as the phones have them (its form starts from these, not from its own last send).
    expect((await send('/api/notice', { notice: 'Bar obert' })).status).toBe(200);
    expect(await getJson('/api/notice')).toEqual({ notice: 'Bar obert' });
    expect(await getJson('/api/sounds')).toEqual({ soundsDefault: false });
    expect((await SELF.fetch('https://quina.example/api/notice')).status).toBe(403);
    expect((await SELF.fetch('https://quina.example/api/phones')).status).toBe(403);
    expect((await SELF.fetch('https://quina.example/api/notice', { method: 'PUT', body: '{"notice":"hack"}' })).status).toBe(403);
  });
});

describe("the phones' «Avís» from a console's menu (protocol notice.ts)", () => {
  it('updates the player sound default both ways without touching the published notice', async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const { client: link } = await laptop(null);
    const p = await phone();
    const tablet = await connect('/ws/console');
    tablet.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-sons' });
    await tablet.until(isType('relay.clients'), 'greeting');
    await link.until(isType('cloud.consoles'), 'console joins');
    const { soundsDefault, notice } = (await p.view()).state;
    tablet.send({ v, type: 'sounds.set', soundsDefault: !soundsDefault });
    expect(await link.until(isType('cloud.notice'), 'changes')).toContainEqual(expect.objectContaining({ notice, soundsDefault: !soundsDefault }));
    await tablet.until(isType('notice.now'), 'ack');
    expect((await p.view()).state.soundsDefault).toBe(!soundsDefault);
    link.send({ v, type: 'link.sounds', soundsDefault, sentAtMs: now() });
    expect(await tablet.until(isType('notice.now'), 'restored')).toContainEqual(expect.objectContaining({ notice, soundsDefault }));
    expect((await p.view()).state.soundsDefault).toBe(soundsDefault);
    tablet.ws.close();
    link.ws.close();
    p.client.ws.close();
  });

  const notices = (messages: unknown[]) => messages.filter(isType('notice.now')) as { notice: string | null }[];
  /** None up to start with (Admin's test before leaves one). */
  const clearNotice = async () => expect((await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: null }) })).status).toBe(200);

  it("a console through the cloud sets it as Admin does; every console and the laptop hear it, and a console's hello says it", async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    await clearNotice();
    const { client: link } = await laptop(null);
    const p = await phone();
    const tablet = await connect('/ws/console');
    tablet.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-3f2a' });
    const greeting = await tablet.until(isType('relay.clients'), 'the greeting');
    expect(notices(greeting)).toEqual([expect.objectContaining({ notice: null })]);
    expect((await p.view()).state.notice).toBeNull();
    await link.until(isType('cloud.consoles'), 'the console joins');

    tablet.send({ v, type: 'notice.set', notice: '  El bar tanca a les 00:30  ' });
    expect(notices(await tablet.until(isType('notice.now'), 'notice.now'))).toEqual([expect.objectContaining({ notice: 'El bar tanca a les 00:30' })]);
    expect((await p.view()).state.notice).toBe('El bar tanca a les 00:30');
    expect(await link.until(isType('cloud.notice'), 'cloud.notice')).toContainEqual(expect.objectContaining({ type: 'cloud.notice', notice: 'El bar tanca a les 00:30' }));
    expect(await getJson('/api/notice')).toEqual({ notice: 'El bar tanca a les 00:30' });

    // The same again: nothing changes for the phones, but the console still gets its answer.
    tablet.send({ v, type: 'notice.set', notice: 'El bar tanca a les 00:30' });
    expect(notices(await tablet.until(isType('notice.now'), 'the answer'))).toEqual([expect.objectContaining({ notice: 'El bar tanca a les 00:30' })]);
    // Too long: dropped, no answer, nothing changes.
    tablet.send({ v, type: 'notice.set', notice: 'x'.repeat(201) });
    // Admin's PUT reaches the console too.
    expect((await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: null }) })).status).toBe(200);
    expect(notices(await tablet.until(isType('notice.now'), "Admin's"))).toEqual([expect.objectContaining({ notice: null })]);
    expect((await p.view()).state.notice).toBeNull();

    const later = await connect('/ws/console');
    later.send({ v, type: 'hello', role: 'admin', clientId: 'Mobil-admin-1' });
    expect(notices(await later.until(isType('relay.clients'), 'its greeting'))).toEqual([expect.objectContaining({ notice: null })]);
    await Promise.all([tablet, later, link].map(hangUp));
  });

  it("a console on the laptop's relay sets it through the link (link.notice), answered with cloud.notice; a bad one is refused", async () => {
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    await clearNotice();
    const { client: link, greeting } = await laptop(null);
    expect(greeting[3]).toMatchObject({ type: 'cloud.notice', notice: null });
    const p = await phone();
    link.send({ v, type: 'link.notice', notice: ' Tornem en 5 minuts ', sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.notice', notice: 'Tornem en 5 minuts' });
    expect((await p.view()).state.notice).toBe('Tornem en 5 minuts');
    link.send({ v, type: 'link.notice', notice: 'x'.repeat(201), sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.refused', detail: expect.stringContaining('link.notice') });
    link.send({ v, type: 'link.notice', notice: 42, sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.refused', detail: 'notice must be null or a text' });
    link.send({ v, type: 'link.notice', notice: null, sentAtMs: now() });
    expect(await link.next()).toMatchObject({ type: 'cloud.notice', notice: null });
    expect((await p.view()).state.notice).toBeNull();
    // A laptop connecting later hears it in its greeting.
    link.send({ v, type: 'link.notice', notice: 'Bar obert', sentAtMs: now() });
    await link.until(isType('cloud.notice'), 'cloud.notice');
    const again = await laptop(null);
    expect(again.greeting[3]).toMatchObject({ type: 'cloud.notice', notice: 'Bar obert' });
    await hangUp(again.client);
  });
});

describe('the Worker', () => {
  it('serves the export: every Game, replayed with the protocol reducer', async () => {
    const game = JournalBuilder.sampleGame('g-export');
    const { client } = await laptop('g-export');
    await upload(client, 'g-export', game.entries);
    const exported = await getJson<EditionExport>('/api/export');
    expect(exported.edition).toBe('26');
    expect(exported.currentGameId).toBe('g-export');
    const mine = exported.games.find((g) => g.gameId === 'g-export');
    expect(mine?.entries).toEqual(game.entries);
    expect(mine?.record).toEqual(replayJournal(game.entries));
  });

  it('refuses what it should', async () => {
    expect((await SELF.fetch(`${BASE}/feed`)).status).toBe(426);
    expect((await SELF.fetch(`${BASE}/feed?cards=0`, { headers: { upgrade: 'websocket' } })).status).toBe(400);
    // No route and no file: 404 under the Worker's own prefixes and for a file name; a page path gets the player's page (static-miss.test.ts).
    expect((await SELF.fetch(`${BASE}/api/nope`)).status).toBe(404);
    expect((await SELF.fetch(`${BASE}/nope.txt`)).status).toBe(404);
    expect((await SELF.fetch(`${BASE}/api/export`, { method: 'POST' })).status).toBe(405);
    // The dev bypass only works on localhost: anywhere else, the admin routes are closed.
    expect((await SELF.fetch('https://quina.example/api/export')).status).toBe(403);
    expect((await SELF.fetch('https://quina.example/ws/show', { headers: { upgrade: 'websocket' } })).status).toBe(403);
    expect((await SELF.fetch('https://quina.example/ws/console', { headers: { upgrade: 'websocket' } })).status).toBe(403);
    expect(await getJson('/api/health')).toEqual({ ok: true, edition: '26' });
  });

  it('a phone that sends something is ignored, and costs only a counter', async () => {
    const p = await phone();
    p.client.ws.send('hello?');
    await expect.poll(async () => (await getJson<RoomStats>('/api/stats')).phoneMessagesIn).toBeGreaterThanOrEqual(1);
    expect(p.client.closed).toBeNull();
  });
});

describe("show-night health: today's usage against the free plan", () => {
  it('counts requests, incoming messages, rows and the phones peak, and reports the link', async () => {
    type Health = RoomStats & {
      today: { day: string; requests: number; wsMessagesIn: number; rowsWritten: number; phonesPeak: number; billedRequests: number; level: string; resetAtMs: number; shares: { requests: number } };
      link: { online: boolean; lastSeenAgoMs: number | null; journalDelayMs: number | null };
    };
    const before = await getJson<Health>('/api/stats');
    const { client: link } = await laptop('g-health');
    const p1 = await phone();
    const p2 = await phone();
    await upload(link, 'g-health', new JournalBuilder('g-health', Date.now() - 2_000).startRound().land(2).entries);
    const after = await getJson<Health>('/api/stats');
    expect(after.today.day).toBe(new Date().toISOString().slice(0, 10));
    expect(after.today.requests).toBeGreaterThan(before.today.requests);
    expect(after.today.wsMessagesIn).toBeGreaterThan(before.today.wsMessagesIn);
    expect(after.today.rowsWritten).toBeGreaterThan(0);
    expect(after.today.phonesPeak).toBeGreaterThanOrEqual(2);
    expect(after.today.billedRequests).toBe(after.today.requests + Math.ceil(after.today.wsMessagesIn / 20));
    expect(after.today.level).toBe('ok');
    expect(after.today.resetAtMs).toBeGreaterThan(Date.now());
    expect(after.link.online).toBe(true);
    expect(after.link.journalDelayMs).toBeTypeOf('number');
    // Saved now and then (every 200 counts or a minute, never for a read of /api/stats: write-budget.test.ts): a GameRoom
    // that wakes again carries on from that row.
    await runInDurableObject(roomOf(env), (room: GameRoom) => (room as unknown as { usage: { flush(nowMs: number): void } }).usage.flush(Date.now()));
    const saved = await runInDurableObject(roomOf(env), async (_room: GameRoom, state) => state.storage.sql.exec('SELECT body FROM usage WHERE day = ?', after.today.day).toArray());
    expect(JSON.parse(String(saved[0]?.body)).requests).toBeGreaterThanOrEqual(after.today.requests - 1);
    void p1;
    void p2;
  }, 20_000);
});

describe("the Mac app's stable links (D379)", () => {
  it('redirect to the versioned release, briefly cached, with no login: the dev bypass is off away from localhost', async () => {
    for (const file of ['QuinaMusical.dmg', 'appcast.xml']) {
      const response = await SELF.fetch(`https://quina.barrakudesbegur.org/mac/${file}`, { redirect: 'manual' });
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe(`https://github.com/barrakudesbegur/quina-musical/releases/download/${MAC_RELEASE_TAG}/${file}`);
      expect(response.headers.get('cache-control')).toBe('public, max-age=300');
      expect((await SELF.fetch(`https://quina.barrakudesbegur.org/mac/${file}`, { method: 'HEAD', redirect: 'manual' })).status).toBe(302);
    }
    // The same request's neighbours are still closed or unknown.
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/api/stats')).status).toBe(403);
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/mac/')).status).toBe(404);
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/mac/QuinaMusical.zip')).status).toBe(404);
    expect((await SELF.fetch('https://quina.barrakudesbegur.org/mac/appcast.xml', { method: 'POST' })).status).toBe(405);
  });
});
