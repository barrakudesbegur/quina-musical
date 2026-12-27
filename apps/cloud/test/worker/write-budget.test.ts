// The cloud's write budget, in workerd through the real GameRoom: a whole night compressed in time (the clock faked),
// across 00:00 UTC, against the rows it may write; and a runaway, which the write breaker stops while the room keeps
// serving the night. 30 Nov: a loop in the usage counter wrote 514,324 rows in 15 minutes at midnight UTC.
import { env, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoomStats } from '../../src/api.ts';
import type { GameRoom } from '../../src/game-room.ts';
import { roomOf } from '../../src/worker.ts';
import { WRITE_GUARD } from '../../src/domain/write-guard.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import type { CloudMessage } from '../../src/link-protocol.ts';
import { connect, getJson, laptop, now, phone, showState, upload, v, type Client } from './clients.ts';

/** What /api/stats answers, as far as these tests read it. */
type Stats = RoomStats & {
  today: { day: string; rowsWritten: number; level: string };
  writes?: { tripped: boolean; trips: number; lastMinute: { rowsWritten: number; counted: number }; top: { statement: string; rows: number; skipped: number }[] };
};

/**
 * The night's rows written, at most. Measured with this test on 30 Nov: 4,548 rows for 12 rounds of 45 songs (722
 * journal entries) over 4 h 10 min, with the Mac app reading /api/ping and /api/stats every 10 s, the link /api/stats
 * every 30 s, the alarm every 50 s, and per Spin its schedule, two drum snapshots, the Heat, the landing and six states
 * that pass the link's check (the Game's end, and the beat as the engine sends it: a new one at each Spin's exit). By
 * table: the snapshot 2,198 (each upload and each live event phones see), the projector's drum 1,080, the journal 722,
 * the alarms 299, the usage row 249 (once a minute); the busiest minute wrote 26. The budget is that plus a quarter,
 * 5,700, so a change that writes a few more rows a Spin fails here, as any loop does. On 7 Dec the Heat started reaching
 * the phones (the user: "on the player app the light bulbs show always blue"): each `heat.sample` is now a public change,
 * so one more snapshot row a Spin, 540 a night; measured then, 6,168 rows (5,628 or so before it). The budget is that
 * plus a quarter again, 7,700; the Free plan's 100,000 a day is some 16 such nights. A refused upload or event fails the
 * test (it would write nothing, and hide from the budget). On 730bb9de's parent this test fails at 00:00 UTC (the usage
 * counter's loop).
 * The activity log (tools/activity/README.md) adds the cloud's own rows: the phones' gauge, one row a minute (some 249
 * here), inside the budget; the laptop's uploaded activity rows aren't played here (some 5,000–10,000 a night, at most
 * WRITE_GUARD.activityRowsPerMin, never counted towards the breaker's trip).
 */
const NIGHT_BUDGET_ROWS = 7_700;

// Vitest moves Date inside the room, but workerd also schedules alarms against the real clock.
// Keep the simulated night ahead of it so only the test fires alarms, including across UTC midnight.
const year = new Date().getUTCFullYear() + 1;
const nightDay = `${year}-12-27`;
const nextDay = `${year}-12-28`;

const drum = (atMs: number, rest: number) => ({ v, type: 'drum', cards: [5, 9, 12, 33], rest, selectedId: 9, motion: null, atMs });

const event = (link: Client, body: Record<string, unknown>) => link.send({ v, type: 'link.event', sentAtMs: now(), event: body });

async function statsNow(): Promise<Stats> {
  return getJson<Stats>('/api/stats');
}

/** The usage rows SQLite has, by day. */
async function usageRows(): Promise<{ day: string; rowsWritten: number; requests: number }[]> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, s) =>
    s.storage.sql.exec('SELECT day, body FROM usage ORDER BY day').toArray().map((r) => {
      const body = JSON.parse(String(r.body)) as { rowsWritten: number; requests: number };
      return { day: String(r.day), rowsWritten: body.rowsWritten, requests: body.requests };
    }),
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the write budget of a show night', () => {
  it('a whole night, across 00:00 UTC, stays within its budget; each UTC day gets its own usage row', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let clock = Date.parse(`${nightDay}T20:30:00.000Z`);
    vi.setSystemTime(clock);
    // The GameRoom woken on this clock, with no laptop or page left over from other tests.
    await getJson('/api/stats');
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    expect(await runInDurableObject(roomOf(env), () => Date.now())).toBe(clock); // the GameRoom runs on the faked clock

    const { client: link } = await laptop('g-night');
    const phones = [await phone('12'), await phone('33,77'), await phone('150')];
    const projector = await connect('/ws/projector');
    projector.send({ v, type: 'hello', role: 'drum', clientId: 'screen-1' });
    const start = await statsNow();
    const night = new JournalBuilder('g-night', clock, () => Date.now());
    let sent = 0;
    let busiestMinute = 0;
    let pingId = 0;
    const alarmsAt: number[] = [];

    /** Time passes in 5 s steps: the Mac app's and the link's reads, the alarm, the projector's clock pings. */
    const pass = async (ms: number) => {
      for (let step = 0; step < ms; step += 5_000) {
        clock += 5_000;
        vi.setSystemTime(clock);
        if (clock % 10_000 === 0) {
          await getJson('/api/ping'); // the Mac app's supervisor, every 10 s
          const s = await statsNow();
          busiestMinute = Math.max(busiestMinute, s.writes?.lastMinute.rowsWritten ?? 0);
        }
        if (clock % 30_000 === 0) await statsNow(); // the link's phone count, every 30 s
        if (clock % 50_000 === 0) {
          await runDurableObjectAlarm(roomOf(env)); // its silence check, every 50 s while the laptop is on
          alarmsAt.push(clock);
        }
        projector.send({ v, type: 'clock.ping', id: ++pingId, sentMs: clock });
        projector.send({ v, type: 'clock.ping', id: ++pingId, sentMs: clock + 2_000 });
        if (clock % 20_000 === 0) link.send({ v, type: 'link.ping', sentAtMs: clock });
      }
    };
    /** Whatever the link heard: never a refusal or a conflict (a refused event writes nothing, and would hide from the budget). */
    const noRefusals = (got: unknown[]) => {
      const refused = got.filter((m) => ['cloud.refused', 'cloud.conflict'].includes((m as CloudMessage).type));
      expect(refused, JSON.stringify(refused[0])).toEqual([]);
    };
    /** What the show journalled since the last upload goes up, as the link sends it, and is acked (the link hears other things meanwhile). */
    const flush = async () => {
      if (sent === night.entries.length) return;
      link.send({ v, type: 'link.journal', gameId: 'g-night', entries: night.entries.slice(sent), sentAtMs: now() });
      const got = await link.until((m) => (m as CloudMessage).type === 'cloud.ack', 'cloud.ack');
      expect(got.at(-1)).toMatchObject({ type: 'cloud.ack', ackSeq: night.entries.length });
      noRefusals(got);
      sent = night.entries.length;
    };

    night.cards('1-180, 200-215').settings();
    await flush();
    // The beat the room hears, as the engine sends it (protocol BeatInfo): the outgoing song's until its Spin's exit, then
    // the incoming song's from the landing on (downbeatAtMs = landAtMs), the same object until the next Spin.
    let beat = { bpm: 96, beatsPerBar: 4, downbeatAtMs: now() };
    for (let round = 1; round <= 12; round++) {
      night.startRound();
      night.scene('play');
      await flush();
      if (round % 4 === 1) await phone(String(round)); // phones keep arriving through the night
      for (let song = 1; song <= 45; song++) {
        // One Spin: its schedule, the drum at the start and at rest, the Heat, the states with its beat, the landing.
        const landAtMs = now() + 10_000;
        event(link, { v, type: 'transition.scheduled', id: `t-${round}-${song}`, to: song, drum: { removeId: 7, targetId: song, minLaps: 1 }, spinStartAtMs: now(), landAtMs });
        event(link, drum(now(), 0));
        event(link, { v, type: 'heat.sample', value: 0.5, fromMs: now(), toMs: now() + 1_000 });
        event(link, showState(now(), song - 1, { beat, inSpin: true }));
        await pass(5_000);
        beat = { bpm: 90 + ((round * 45 + song) % 40), beatsPerBar: song % 9 === 0 ? 3 : 4, downbeatAtMs: landAtMs }; // the exit: the incoming song's
        event(link, showState(now(), song - 1, { beat, inSpin: true }));
        await pass(5_000);
        event(link, { v, type: 'transition.landed', id: `t-${round}-${song}`, songId: song, position: song - 1, atMs: now() });
        night.land();
        await flush();
        event(link, drum(now(), 1));
        for (let k = 0; k < 3; k++) event(link, showState(now(), song, { beat }));
        await pass(15_000);
        if (song === 20) {
          const line = night.claim(33, 'line');
          night.scene('check').decide(line, 'valid').confirmLine().scene('celebration').scene('play');
          await flush();
          await pass(60_000);
        }
      }
      const bingo = night.claim(150, 'bingo');
      night.scene('check').decide(bingo, 'valid').scene('celebration').scene('interval');
      await flush();
      await pass(60_000);
    }
    await pass(30_000);
    // Everything the link heard after the last ack: no refusal there either.
    const rest: unknown[] = [];
    for (;;) {
      const m = await link.next(300).catch(() => null);
      if (m === null) break;
      rest.push(m);
    }
    noRefusals(rest);
    const end = await statsNow();
    expect(end.refused - start.refused).toBe(0); // every event and upload passed checkLinkMessage
    const rows = end.rowsWritten - start.rowsWritten;
    const days = await usageRows();
    console.log(
      `the night: ${night.entries.length} entries, ${rows} rows written from ${new Date(start.sinceMs).toISOString()} to ${new Date(clock).toISOString()}, ` +
        `the busiest minute ${busiestMinute}, ${alarmsAt.length} alarms; usage rows ${JSON.stringify(days)}`,
    );

    expect(clock).toBeGreaterThan(Date.parse(`${nextDay}T00:30:00.000Z`)); // it crossed 00:00 UTC
    expect(rows).toBeLessThan(NIGHT_BUDGET_ROWS);
    // Each UTC day its own row, the second day's from 00:00.
    expect(days.map((d) => d.day)).toEqual([nightDay, nextDay]);
    expect(end.today.day).toBe(nextDay);
    // Far from the breaker all night, and no socket over its cap.
    expect(busiestMinute).toBeLessThan(WRITE_GUARD.tripRows / 10);
    expect(end.writes?.trips).toBe(0);
    expect(end.floodsClosed).toBe(0);
    expect(link.closed).toBeNull();
    expect(projector.closed).toBeNull();
    for (const p of phones) await p.view();
  }, 180_000);

  it('a read of /api/stats writes nothing, an alarm writes its one row, and a phone connects with none', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const clock = Date.parse(`${nightDay}T19:00:00.000Z`);
    vi.setSystemTime(clock);
    await getJson('/api/stats');
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    await laptop('g-reads');
    const a = await statsNow();
    const b = await statsNow();
    expect(b.rowsWritten - a.rowsWritten).toBe(0);
    await phone();
    expect((await statsNow()).rowsWritten - b.rowsWritten).toBe(0);
    const before = await statsNow();
    await runDurableObjectAlarm(roomOf(env));
    expect((await statsNow()).rowsWritten - before.rowsWritten).toBe(1); // its setAlarm, billed as a row written
  });
});

describe('a runaway, and the write breaker', () => {
  it('a loop of optional writes trips it within its threshold; phones and journal uploads carry on while it is tripped', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let clock = Date.parse(`${nightDay}T19:00:00.000Z`);
    vi.setSystemTime(clock);
    await getJson('/api/stats');
    await evictDurableObject(roomOf(env), { webSockets: 'close' });
    const { client: link } = await laptop('g-runaway');
    const game = new JournalBuilder('g-runaway', clock).startRound().land(2);
    await upload(link, 'g-runaway', game.entries);
    const p = await phone();
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(' ')));
    try {
      const before = await statsNow();
      // A loop in the GameRoom's own code, as the usage counter's was: an optional row written again and again.
      await runInDurableObject(roomOf(env), (room: GameRoom) => {
        const r = room as unknown as { keepForProjectors(key: 'drum', text: string): void };
        for (let i = 0; i < 5_000; i++) r.keepForProjectors('drum', JSON.stringify(drum(clock, i % 2)));
      });
      const tripped = await statsNow();
      expect(tripped.rowsWritten - before.rowsWritten).toBeLessThanOrEqual(WRITE_GUARD.tripRows);
      expect(tripped.writes).toMatchObject({ tripped: true, trips: 1 });
      expect(tripped.writes?.top[0]).toMatchObject({ statement: 'INSERT projector' });
      expect(tripped.today.level).toBe('ok'); // the day's usage as it is: the breaker shows in `writes`, not as a quota
      expect(errors.filter((e) => e.includes('write breaker TRIPPED'))).toHaveLength(1);
      expect(errors[0]).toMatch(/Top: INSERT projector ×\d+/);

      // While tripped: a phone connects and gets the snapshot; the journal lands, phones get each landing.
      const late = await phone('150');
      expect((await late.view()).state.rounds[0]?.landings).toHaveLength(2);
      game.land(3);
      expect((await upload(link, 'g-runaway', game.entries.slice(-3))).ackSeq).toBe(game.entries.length);
      expect((await p.view()).state.rounds[0]?.landings).toHaveLength(5);
      const journal = await runInDurableObject(roomOf(env), (_r: GameRoom, s) => Number(s.storage.sql.exec("SELECT COUNT(*) AS n FROM journal WHERE game_id = 'g-runaway'").toArray()[0]?.n));
      expect(journal).toBe(game.entries.length);

      // A loop of feed changes: every phone gets every one, the snapshot is saved at most every few seconds.
      const rowsBefore = (await statsNow()).rowsWritten;
      await runInDurableObject(roomOf(env), (room: GameRoom) => {
        const r = room as unknown as { publish(changes: unknown[]): void };
        for (let i = 0; i < 2_000; i++) r.publish([{ kind: 'notice', notice: `Avís ${i}` }]);
      });
      // (p.view() reads the feed's seq from the snapshot row, which lags now: follow the messages themselves.)
      let view = await p.next(); // followFeed throws on a gap: none
      while (view.state.notice !== 'Avís 1999') view = await p.next();
      expect(view.seq).toBeGreaterThanOrEqual(2_000);
      expect((await statsNow()).rowsWritten - rowsBefore).toBeLessThanOrEqual(1);
      const lagging = await runInDurableObject(roomOf(env), (room: GameRoom, s) => ({
        memory: (room as unknown as { room: { feed: { seq: number } } }).room.feed.seq,
        saved: (JSON.parse(String(s.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').toArray()[0]?.body)) as { feed: { seq: number } }).feed.seq,
      }));
      expect(lagging.saved).toBeLessThan(lagging.memory);
      // Reading /api/stats while tripped writes nothing either (the usage row is optional).
      const s1 = await statsNow();
      expect((await statsNow()).rowsWritten).toBe(s1.rowsWritten);

      // A few seconds later the latest snapshot is saved; a quiet minute later the breaker clears.
      clock += WRITE_GUARD.snapshotEveryMs;
      vi.setSystemTime(clock);
      await runInDurableObject(roomOf(env), (room: GameRoom) => (room as unknown as { savePendingSnapshot(): void }).savePendingSnapshot());
      const saved = await runInDurableObject(roomOf(env), (room: GameRoom, s) => ({
        memory: (room as unknown as { room: { feed: { seq: number } } }).room.feed.seq,
        saved: (JSON.parse(String(s.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').toArray()[0]?.body)) as { feed: { seq: number } }).feed.seq,
      }));
      expect(saved.saved).toBe(saved.memory);
      expect((await statsNow()).writes?.tripped).toBe(true);
      clock += WRITE_GUARD.quietMs + 1_000;
      vi.setSystemTime(clock);
      const cleared = await statsNow();
      expect(cleared.writes).toMatchObject({ tripped: false, trips: 1 });
      expect(cleared.today.level).toBe('ok');
      expect(errors.filter((e) => e.includes('write breaker')).length).toBeLessThanOrEqual(2); // the trip, at most one reminder
    } finally {
      spy.mockRestore();
      await evictDurableObject(roomOf(env), { webSockets: 'close' }); // the breaker's memory goes with it
    }
  }, 30_000);
});
