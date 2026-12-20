// The GameRoom when SQLite refuses a write (a quota day on the Free plan, a full row, a bug), in workerd: memory changes
// only after a commit, a wake runs no DDL once the schema is current, a laptop's socket is accepted only with its alarm
// set, a failed usage save breaks nothing, and a socket that floods is closed.
import { env, evictDurableObject, runInDurableObject, SELF } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import type { CloudMessage } from '../../src/link-protocol.ts';
import { CLOSE } from '../../src/link-protocol.ts';
import type { RoomStats } from '../../src/api.ts';
import { SCHEMA_STEPS_KEY, type GameRoom } from '../../src/game-room.ts';
import { TRY_AGAIN_CLOSE } from '../../src/domain/close-codes.ts';
import { FLOOD_CLOSE, MESSAGE_CAPS } from '../../src/domain/rate-cap.ts';
import { roomOf } from '../../src/worker.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { PLAN } from '../support/plan.ts';
import { BASE, connect, getJson, hangUp, laptop, now, phone, showState, upload, v } from './clients.ts';

/** What SQLite says when the day's rows written are spent (Workers Free). */
const REFUSED = 'Exceeded allowed rows written in Durable Objects free tier.';
const WRITE_SQL = /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP)\b/i;

/** The GameRoom's insides a test reaches into. */
interface Insides {
  room: { game: { gameId: string; seq: number } | null; feed: { seq: number }; plan?: { title: string } | null };
  saveSnapshot: (room: unknown) => void;
  setAlarm: (atMs: number) => Promise<void>;
  usage: { pending: number };
}

/**
 * Make one of the GameRoom's next snapshot saves throw, as SQLite does when it refuses a write: the next one, or with
 * `after` the one after that many more succeed. Returns whether it has thrown yet.
 */
async function failNextSnapshotSave(after = 0): Promise<() => Promise<boolean>> {
  await runInDurableObject(roomOf(env), (room: GameRoom) => {
    const r = room as unknown as Insides & { injected?: boolean };
    const save = r.saveSnapshot.bind(room);
    let skip = after;
    r.injected = false;
    r.saveSnapshot = (next: unknown) => {
      if (skip-- > 0) return save(next);
      delete (r as Partial<Insides>).saveSnapshot;
      r.injected = true;
      throw new Error(`injected: ${REFUSED}`);
    };
  });
  return () => runInDurableObject(roomOf(env), (room: GameRoom) => Boolean((room as unknown as { injected?: boolean }).injected));
}

/** The snapshot row as SQLite has it. */
async function savedSnapshot(): Promise<{ feed: { seq: number; state: { notice: string | null; plan: { title?: string; rounds: { revealed: boolean }[] } | null } }; plan?: { title: string } | null }> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, state) => JSON.parse(String(state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').toArray()[0]?.body)));
}

/** Evict the GameRoom (a deploy, or Cloudflare evicting it): its memory, the breaker's counts among it, goes. */
async function evict(): Promise<void> {
  expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200); // it must be running to be evicted
  await evictDurableObject(roomOf(env), { webSockets: 'close' });
}

/** Trip the write breaker: a loop of optional writes in the GameRoom's own code (write-budget.test.ts has the whole story). */
async function tripBreaker(): Promise<void> {
  await runInDurableObject(roomOf(env), (room: GameRoom) => {
    const r = room as unknown as { keepForProjectors(key: 'drum', text: string): void };
    for (let i = 0; i < 1_100; i++) r.keepForProjectors('drum', `{"i":${i}}`);
  });
  expect((await getJson<{ writes: { tripped: boolean } }>('/api/stats')).writes.tripped).toBe(true);
}

/** Where memory and SQLite stand for a Game: the room's seq, the snapshot's, and the journal's last entry. */
async function standing(gameId: string) {
  return runInDurableObject(roomOf(env), (room: GameRoom, state) => {
    const r = room as unknown as Insides;
    const snapshot = JSON.parse(String(state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').toArray()[0]?.body)) as Insides['room'];
    const journal = Number(state.storage.sql.exec('SELECT MAX(seq) AS s FROM journal WHERE game_id = ?', gameId).toArray()[0]?.s ?? 0);
    return { memory: r.room.game?.seq ?? 0, snapshot: snapshot.game?.seq ?? 0, journal, memoryFeed: r.room.feed.seq, snapshotFeed: snapshot.feed.seq };
  });
}

/** A laptop's connection attempt, answered: its status (the body read, so the request is over). */
async function connectShow(): Promise<number> {
  const response = await SELF.fetch(`${BASE}/ws/show`, { headers: { upgrade: 'websocket' } });
  if (response.webSocket) {
    response.webSocket.accept();
    response.webSocket.close();
  } else await response.text();
  return response.status;
}

/** The laptop sockets still open (a closed one stays listed for a moment). */
async function openShows(): Promise<number> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.getWebSockets('show').filter((ws) => ws.readyState === WebSocket.OPEN).length);
}

/** No message arrives on this client for a while (what a refused write answers: nothing; the link resends). */
async function silent(client: { next(ms?: number): Promise<unknown> }, ms = 300): Promise<void> {
  const message = await client.next(ms).catch(() => null);
  expect(message).toBeNull();
}

/**
 * Refuse every write from here, in every GameRoom of this isolate, as Cloudflare does once the day's rows written are
 * spent: SQLite's writes and the sync KV's puts throw, reads go on. Returns the undo.
 */
async function refuseWrites(only: RegExp = WRITE_SQL): Promise<() => Promise<void>> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
    const sqlProto = Object.getPrototypeOf(state.storage.sql) as { exec: (query: string, ...b: unknown[]) => unknown };
    const kvProto = Object.getPrototypeOf(state.storage.kv) as { put: (...a: unknown[]) => unknown };
    const exec = sqlProto.exec;
    const put = kvProto.put;
    sqlProto.exec = function (this: unknown, query: string, ...bindings: unknown[]) {
      if (only.test(query)) throw new Error(REFUSED);
      return exec.call(this, query, ...bindings);
    };
    kvProto.put = () => {
      throw new Error(REFUSED);
    };
    return async () => {
      await runInDurableObject(roomOf(env), () => {
        sqlProto.exec = exec;
        kvProto.put = put;
      });
    };
  });
}

describe('memory only after a commit (review #5)', () => {
  it('a journal upload whose save fails is not acked; the resend is taken, and no conflict follows', async () => {
    const game = JournalBuilder.sampleGame('g-fault');
    const { client } = await laptop('g-fault');
    await upload(client, 'g-fault', game.entries.slice(0, 5));
    const p = await phone();
    const before = await p.view();

    await failNextSnapshotSave();
    client.send({ v, type: 'link.journal', gameId: 'g-fault', entries: game.entries.slice(5, 10), sentAtMs: now() });
    await silent(client);
    // SQLite rolled the entries back, and memory never took them.
    expect(await standing('g-fault')).toMatchObject({ memory: 5, snapshot: 5, journal: 5, memoryFeed: before.seq, snapshotFeed: before.seq });

    // The link sends the same upload again after its ack timeout: taken, with nothing after the ack.
    const ack = await upload(client, 'g-fault', game.entries.slice(5, 10));
    expect(ack.ackSeq).toBe(10);
    await silent(client);
    expect(await standing('g-fault')).toMatchObject({ memory: 10, snapshot: 10, journal: 10 });
    // The phone carries on without a gap (followFeed throws on one).
    expect((await p.view()).state.rounds[0]?.landings.length).toBeGreaterThan(before.state.rounds[0]?.landings.length ?? 0);
    expect((await upload(client, 'g-fault', game.entries.slice(10))).ackSeq).toBe(game.entries.length);
  });

  it("a hello whose Game switch fails leaves the current Game and closes the laptop's socket: it reconnects and is welcomed", async () => {
    const { client } = await laptop('g-before-switch');
    await upload(client, 'g-before-switch', new JournalBuilder('g-before-switch').startRound().entries);
    await failNextSnapshotSave();
    // The link's hello for the show's new Game (it says one on each connection's open, and on a new Game only).
    client.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId: 'g-after-switch', lastSeq: 0, sentAtMs: now() });
    const closed = await client.closing();
    expect(closed.code).toBe(TRY_AGAIN_CLOSE);
    expect(closed.code).not.toBe(CLOSE.replaced); // the link reconnects on any other code, with its backoff
    expect(closed.reason).toMatch(/reconnect/);
    expect((await runInDurableObject(roomOf(env), (room: GameRoom) => (room as unknown as Insides).room.game?.gameId))).toBe('g-before-switch');
    // The link's next connection says hello on its open, as every connection does: the switch goes through and it is welcomed.
    const again = await laptop('g-after-switch');
    expect(again.welcome).toMatchObject({ type: 'cloud.welcome', gameId: 'g-after-switch', ackSeq: 0 });
    expect((await getJson<{ current: unknown }>('/api/ping')).current).toBeNull(); // the new Game has no entries yet
  });

  it('a notice or a plan whose save fails is refused (503, try again), and changes nothing anyone sees', async () => {
    const p = await phone();
    const before = await p.view();
    await failNextSnapshotSave();
    const put = (notice: string) => SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice }) });
    expect((await put('Hola a tothom')).status).toBe(503);
    expect((await getJson<{ notice: string | null }>('/api/notice')).notice).toBe(before.state.notice);
    expect((await put('Hola a tothom')).status).toBe(200);
    const after = await p.view(); // the next seq: nothing was sent for the failed one
    expect(after.seq).toBe(before.seq + 1);
    expect(after.state.notice).toBe('Hola a tothom');

    const { savedAtMs } = await getJson<{ savedAtMs: number | null }>('/api/plan');
    const putPlan = (title: string) =>
      SELF.fetch(`${BASE}/api/plan`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-quina-plan-base': String(savedAtMs ?? 'none') }, body: JSON.stringify({ ...PLAN, title }) });
    await failNextSnapshotSave();
    expect((await putPlan('Pla que no es desa')).status).toBe(503);
    const kept = await getJson<{ plan: { title: string } | null; savedAtMs: number | null }>('/api/plan');
    expect(kept.savedAtMs).toBe(savedAtMs);
    expect(kept.plan?.title).not.toBe('Pla que no es desa');
    expect((await putPlan('Pla desat')).status).toBe(200);
  });
});

describe('while the breaker is tripped, memory never stays ahead of SQLite for long (review 2 #5)', () => {
  it("Admin's notice and sounds are saved before their 200, and survive an eviction", async () => {
    await evict(); // a fresh breaker
    await laptop('g-tripped-notice');
    try {
      await tripBreaker();
      const put = await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: 'Desat ja' }) });
      expect(put.status).toBe(200);
      expect((await savedSnapshot()).feed.state.notice).toBe('Desat ja'); // in SQLite at once, not 5 s later
      const sounds = await SELF.fetch(`${BASE}/api/sounds`, { method: 'PUT', body: JSON.stringify({ soundsDefault: false }) });
      expect(sounds.status).toBe(200);
      await evict(); // a deploy, or the GameRoom evicted
      const view = await (await phone()).view();
      expect(view.state.notice).toBe('Desat ja');
      expect(view.state.soundsDefault).toBe(false);
    } finally {
      await evict();
      expect((await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: null }) })).status).toBe(200);
      expect((await SELF.fetch(`${BASE}/api/sounds`, { method: 'PUT', body: JSON.stringify({ soundsDefault: true }) })).status).toBe(200);
    }
  });

  it('a live feed change put off is saved by its own timer, which tries again after a refused save until it is written', async () => {
    await evict();
    await laptop('g-tripped-timer');
    try {
      await tripBreaker();
      // A live change (as a link event's or the link coming and going): phones get it now, its snapshot waits.
      await runInDurableObject(roomOf(env), (room: GameRoom) => (room as unknown as { publish(c: unknown[]): void }).publish([{ kind: 'notice', notice: 'Ajornat' }]));
      expect((await savedSnapshot()).feed.state.notice).not.toBe('Ajornat');
      // The timer's first try is refused: it tries again, and writes it (real time: about 5 s, then 5 s more).
      const thrown = await failNextSnapshotSave();
      await expect.poll(thrown, { timeout: 8_000, interval: 250 }).toBe(true);
      expect((await savedSnapshot()).feed.state.notice).not.toBe('Ajornat');
      await expect.poll(async () => (await savedSnapshot()).feed.state.notice, { timeout: 8_000, interval: 250 }).toBe('Ajornat');
      const memory = await runInDurableObject(roomOf(env), (room: GameRoom) => (room as unknown as Insides).room.feed.seq);
      expect((await savedSnapshot()).feed.seq).toBe(memory);
      await evict();
      expect((await (await phone()).view()).state.notice).toBe('Ajornat');
    } finally {
      await evict();
      expect((await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: null }) })).status).toBe(200);
    }
  }, 30_000);
});

describe("the show's events reach consoles and projectors on a day when writes are refused (review 2 #6)", () => {
  it('a state that changes the feed: consoles and projector pages get it, and a console that says hello later has it', async () => {
    const { client: link } = await laptop('g-no-writes-event');
    const tablet = await connect('/ws/console');
    tablet.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-ev01' });
    await tablet.until((m) => (m as { type?: string }).type === 'relay.clients', 'relay.clients');
    const projector = await connect('/ws/projector');
    projector.send({ v, type: 'hello', role: 'drum', clientId: 'screen-1' });
    await projector.until((m) => (m as { type?: string }).type === 'relay.clients', 'relay.clients');
    const p = await phone();
    const before = await p.view();
    const undo = await refuseWrites();
    try {
      // A new Game end and a beat: a change phones would see, so its save is tried, and refused.
      const state = showState(now(), 7, { beat: { bpm: 120, beatsPerBar: 4, downbeatAtMs: now() }, gameEndMs: Date.parse('2026-12-27T23:45:00.000Z') });
      link.send({ v, type: 'link.event', event: state, sentAtMs: now() });
      expect((await tablet.until((m) => (m as { type?: string }).type === 'state', 'state')).at(-1)).toMatchObject({ type: 'state', current: { songId: 7 } });
      expect((await projector.until((m) => (m as { type?: string }).type === 'state', 'state')).at(-1)).toMatchObject({ type: 'state' });
      const late = await connect('/ws/console');
      late.send({ v, type: 'hello', role: 'admin', clientId: 'Admin-ev01' });
      expect((await late.until((m) => (m as { type?: string }).type === 'state', 'state')).at(-1)).toMatchObject({ current: { songId: 7 } });
      await silent(p.client); // phones got nothing: nothing could be saved
      await hangUp(late);
    } finally {
      await undo();
    }
    expect((await p.view()).seq).toBe(before.seq);
    await hangUp(tablet);
    projector.ws.close();
  });
});

describe('a plan save is all or nothing (review 2 #7)', () => {
  const putPlan = async (plan: unknown) => {
    const { savedAtMs } = await getJson<{ savedAtMs: number | null }>('/api/plan');
    return SELF.fetch(`${BASE}/api/plan`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-quina-plan-base': String(savedAtMs ?? 'none') }, body: JSON.stringify(plan) });
  };
  const historyCount = () => runInDurableObject(roomOf(env), (_room: GameRoom, state) => Number(state.storage.sql.exec('SELECT COUNT(*) AS n FROM plan_history').toArray()[0]?.n));

  it('a save whose snapshot is refused keeps no history row; one that goes through has the plan, the history and what phones see together', async () => {
    expect((await putPlan(PLAN)).status).toBe(200);
    const p = await phone();
    const history = await historyCount();
    const undo = await refuseWrites(/^\s*INSERT INTO snapshot/);
    try {
      expect((await putPlan({ ...PLAN, title: 'Mai desat' })).status).toBe(503);
    } finally {
      await undo();
    }
    expect(await historyCount()).toBe(history); // the replaced plan's history row rolled back with it
    expect((await getJson<{ plan: { title: string } }>('/api/plan')).plan.title).toBe(PLAN.title);

    // Any snapshot save after the plan's (the old code's second commit, for what phones see) fails: nothing is lost.
    await failNextSnapshotSave(1);
    // An editing burst keeps one row (D631): this save comes long after the last one, so it keeps the plan it replaces.
    await runInDurableObject(roomOf(env), (room: GameRoom, state) => {
      const live = room as unknown as { room: { planSavedAtMs?: number | null } };
      live.room = { ...live.room, planSavedAtMs: (live.room.planSavedAtMs ?? 0) - 600_000 };
      state.storage.sql.exec('UPDATE plan_history SET replaced_at_ms = replaced_at_ms - 600000');
    });
    expect((await putPlan({ ...PLAN, title: 'Desat tot junt' })).status).toBe(200);
    expect(await historyCount()).toBe(history + 1);
    const saved = await savedSnapshot();
    expect(saved.plan?.title).toBe('Desat tot junt');
    expect(saved.feed.state.plan?.title).toBe('Desat tot junt');
    expect((await p.view()).state.plan?.title).toBe('Desat tot junt');
    await runInDurableObject(roomOf(env), (room: GameRoom) => void delete (room as unknown as Partial<Insides>).saveSnapshot);
    expect((await putPlan(PLAN)).status).toBe(200); // leave the test plan for the next tests
  });

  it("a round's prizes revealed are stored with the upload's entries: a failing save after them loses no reveal", async () => {
    expect((await putPlan(PLAN)).status).toBe(200);
    const { client: link } = await laptop('g-reveal-once');
    const p = await phone();
    const game = new JournalBuilder('g-reveal-once').startRound().land(2);
    await upload(link, 'g-reveal-once', game.entries);
    expect((await p.view()).state.plan?.rounds[1]?.revealed).toBe(false);
    await failNextSnapshotSave(1);
    game.reveal(2, 'intro');
    expect((await upload(link, 'g-reveal-once', game.entries.slice(-1))).ackSeq).toBe(game.entries.length);
    expect((await savedSnapshot()).feed.state.plan?.rounds[0]?.revealed).toBe(true);
    expect((await savedSnapshot()).feed.state.plan?.rounds[1]?.revealed).toBe(true);
    expect((await p.view()).state.plan?.rounds[0]?.revealed).toBe(true);
    expect((await p.view()).state.plan?.rounds[1]?.revealed).toBe(true);
    await runInDurableObject(roomOf(env), (room: GameRoom) => void delete (room as unknown as Partial<Insides>).saveSnapshot);
  });
});

describe('the usage row never takes a request with it (review #6)', () => {
  it('a usage save that fails during an upload: the upload is stored and acked, the usage saved later', async () => {
    const game = new JournalBuilder('g-usage-fails').startRound().land(3);
    const { client } = await laptop('g-usage-fails');
    // The next count saves the usage row, inside the upload's handling.
    await runInDurableObject(roomOf(env), (room: GameRoom) => {
      (room as unknown as Insides).usage.pending = 1_000_000;
    });
    const undo = await refuseWrites(/^\s*INSERT INTO usage/);
    try {
      expect((await upload(client, 'g-usage-fails', game.entries)).ackSeq).toBe(game.entries.length);
      expect(await standing('g-usage-fails')).toMatchObject({ memory: game.entries.length, journal: game.entries.length });
      expect((await SELF.fetch(`${BASE}/api/stats`)).status).toBe(200);
    } finally {
      await undo();
    }
    // Once writes work again, the counter's next save writes the day that waited.
    await runInDurableObject(roomOf(env), (room: GameRoom) => {
      (room as unknown as Insides).usage.pending = 1_000_000;
    });
    expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200);
    const stats = await getJson<RoomStats & { today: { day: string; requests: number } }>('/api/stats');
    const saved = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.sql.exec('SELECT body FROM usage WHERE day = ?', stats.today.day).toArray());
    expect(JSON.parse(String(saved[0]?.body)).requests).toBeGreaterThanOrEqual(stats.today.requests - 1);
  });
});

describe('a wake with the schema current writes nothing (review #1)', () => {
  it('on a day when writes are refused, the GameRoom still wakes: phones, /api/ping, the plan and /api/stats answer', async () => {
    const { client } = await laptop('g-quota-day');
    await upload(client, 'g-quota-day', new JournalBuilder('g-quota-day').startRound().land(2).entries);
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const undo = await refuseWrites();
    try {
      await evictDurableObject(roomOf(env), { webSockets: 'close' }); // the next request wakes it with writes refused
      expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200);
      const ping = await getJson<{ current: { gameId: string; seq: number } | null }>('/api/ping');
      expect(ping.current?.gameId).toBe('g-quota-day');
      const view = await (await phone('12')).view();
      expect(view.state.gameId).toBe('g-quota-day');
      expect(view.state.rounds[0]?.landings).toHaveLength(2);
      expect((await SELF.fetch(`${BASE}/api/plan`)).status).toBe(200);
      expect((await SELF.fetch(`${BASE}/api/stats`)).status).toBe(200);
      // A laptop can't connect today (its alarm, a write, is refused), and nothing is left half-open.
      expect(await connectShow()).toBe(503);
      expect(await openShows()).toBe(0);
    } finally {
      await undo();
    }
  });

  it('a GameRoom without the schema key (the live one, from before it) reads that its schema is current: it wakes with writes refused', async () => {
    const steps = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
      const applied = state.storage.kv.get<number>(SCHEMA_STEPS_KEY);
      state.storage.kv.delete(SCHEMA_STEPS_KEY);
      return applied;
    });
    expect(steps).toBeGreaterThan(0);
    const undo = await refuseWrites();
    try {
      await evictDurableObject(roomOf(env));
      expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200); // no DDL ran; the key's refused write was only logged
      expect((await SELF.fetch(`${BASE}/api/stats`)).status).toBe(200);
      expect(await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.kv.get<number>(SCHEMA_STEPS_KEY))).toBeUndefined();
    } finally {
      await undo();
    }
    // With writes back, the next wake writes the key (and nothing else: the schema is there).
    await evictDurableObject(roomOf(env));
    expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200);
    expect(await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.kv.get<number>(SCHEMA_STEPS_KEY))).toBe(steps);
  });

  it('a GameRoom with a table missing (a step added later) makes only that one', async () => {
    await runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
      state.storage.sql.exec('DROP TABLE projector');
      state.storage.kv.delete(SCHEMA_STEPS_KEY);
    });
    await evictDurableObject(roomOf(env));
    expect((await SELF.fetch(`${BASE}/api/ping`)).status).toBe(200);
    const tables = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'").toArray().map((r) => String(r.name)));
    expect(tables).toEqual(expect.arrayContaining(['journal', 'snapshot', 'media', 'media_jxl', 'usage', 'plan_history', 'projector']));
  });
});

describe("a laptop's socket and its alarm (review #13)", () => {
  it("a laptop whose alarm can't be set is refused before anything changes: the old laptop stays, with no ghost socket", async () => {
    const old = await laptop(null);
    await runInDurableObject(roomOf(env), async (room: GameRoom, state) => {
      await state.storage.deleteAlarm();
      (room as unknown as Insides).setAlarm = () => Promise.reject(new Error(`injected: ${REFUSED}`));
    });
    expect(await connectShow()).toBe(503);
    const alarm = await runInDurableObject(roomOf(env), async (room: GameRoom, state) => {
      delete (room as unknown as Partial<Insides>).setAlarm;
      return state.storage.getAlarm();
    });
    expect(alarm).toBeNull();
    expect(await openShows()).toBe(1);
    expect(old.client.closed).toBeNull();
    // With the alarm working, the next laptop replaces it, and its alarm is set.
    await laptop(null);
    expect((await old.client.closing()).code).toBe(CLOSE.replaced);
    expect(await runInDurableObject(roomOf(env), async (_room: GameRoom, state) => state.storage.getAlarm())).toBeTypeOf('number');
  });
});

describe('a socket that floods is closed (the last net for a runaway client)', () => {
  // A flood is handled in about 2 s here, but in the gate, beside every other suite and the e2e, it once took longer
  // than the cap's 10 s window, so its messages never all counted in one window and the socket stayed open (4 Dec).
  // The floods below happen at one moment of the GameRoom's clock: what a runaway client does in an instant.
  const atOneMoment = () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-27T21:00:00.000Z'));
  };

  it('a projector page over its cap is closed with 4429 and why; one in its clock burst never is', async () => {
    atOneMoment();
    try {
      const before = await getJson<RoomStats>('/api/stats');
      const calm = await connect('/ws/projector');
      calm.send({ v, type: 'hello', role: 'drum', clientId: 'screen-1' });
      for (let id = 1; id <= 20; id++) calm.send({ v, type: 'clock.ping', id, sentMs: Date.now() });

      const runaway = await connect('/ws/projector');
      runaway.send({ v, type: 'hello', role: 'drum', clientId: 'screen-2' });
      for (let id = 1; id <= MESSAGE_CAPS.perWindow.projector + 20; id++) runaway.send({ v, type: 'clock.ping', id, sentMs: Date.now() });
      const closed = await runaway.closing(10_000); // a few hundred messages to handle first
      expect(closed.code).toBe(FLOOD_CLOSE);
      expect(closed.reason).toMatch(new RegExp(`too many messages: \\d+ in 10 s, at most ${MESSAGE_CAPS.perWindow.projector} for a projector`));
      expect(calm.closed).toBeNull();
      expect((await getJson<RoomStats>('/api/stats')).floodsClosed).toBe(before.floodsClosed + 1);
      calm.ws.close();
    } finally {
      vi.useRealTimers();
    }
  }, 20_000);

  it('a console dragging a volume slider for 10 s, 120 setVolume a second, stays connected; every command reaches the laptop', async () => {
    // The rate of a slider sending setVolume on every 1 % step, one a frame while dragged: VolumeSlider.svelte did, before
    // it sent at most one every 100 ms (VOLUME_SEND_EVERY_MS). Twelve times today's, so the cap's margin stays tested.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      let clock = Date.parse('2026-12-27T21:00:00.000Z');
      vi.setSystemTime(clock);
      const before = await getJson<RoomStats>('/api/stats');
      const { client: link } = await laptop('g-slider');
      const tablet = await connect('/ws/console');
      tablet.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-ab12' });
      await link.until((m) => (m as CloudMessage).type === 'cloud.consoles', 'cloud.consoles');
      let sent = 0;
      // 12 s, so the cap's whole 10 s window is full of the drag: 12 commands every 100 ms, each handed to the laptop
      // before the clock moves on (so the GameRoom counts them at the times they were sent).
      for (let step = 0; step < 120; step++) {
        for (let k = 0; k < 12; k++) {
          sent += 1;
          tablet.send({ v, type: 'cmd', cmd: 'setVolume', key: 'master', percent: sent % 150, reqId: `Tauleta-r${sent}` });
        }
        let relayed = 0;
        await link.until((m) => (m as CloudMessage).type === 'cloud.command' && ++relayed === 12, `the 12 setVolume of step ${step}`);
        clock += 100;
        vi.setSystemTime(clock);
      }
      expect(sent).toBe(1_440);
      expect(tablet.closed).toBeNull();
      expect((await getJson<RoomStats>('/api/stats')).floodsClosed).toBe(before.floodsClosed);
      await hangUp(tablet);
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);

  it("a phone that sends is closed far sooner; the laptop's link gets room for its bursts", async () => {
    atOneMoment();
    try {
      const p = await phone();
      for (let i = 0; i <= MESSAGE_CAPS.perWindow.phone; i++) p.client.ws.send('hello?');
      expect((await p.client.closing()).code).toBe(FLOOD_CLOSE);

      const { client } = await laptop('g-burst');
      const game = JournalBuilder.sampleGame('g-burst');
      // A whole Game, an entry per upload, as fast as the link can: far under its cap.
      for (let i = 0; i < game.entries.length; i++) expect((await upload(client, 'g-burst', [game.entries[i]])).ackSeq).toBe(i + 1);
      expect(client.closed).toBeNull();
      // A link stuck in a loop is closed (it reconnects with its backoff, never `replaced`).
      for (let i = 0; i <= MESSAGE_CAPS.perWindow.show; i++) client.send({ v, type: 'link.ping', sentAtMs: now() });
      const closed = await client.closing(20_000); // some thousands of messages to handle first
      expect(closed.code).toBe(FLOOD_CLOSE);
      expect(closed.code).not.toBe(CLOSE.replaced);
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);
});
