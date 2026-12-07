// The activity log in workerd, through the real GameRoom (tools/activity/README.md): the laptop's link.activity stored
// once by row id, bad rows skipped and acked around, nothing stored while the write breaker is tripped; the cloud's own
// rows (the link, consoles, Admin, the phones' gauge once a minute); and GET /api/activity's NDJSON pages.
import { env, evictDurableObject, runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActivityRow } from '@quina/protocol';
import type { CloudMessage } from '../../src/link-protocol.ts';
import type { GameRoom } from '../../src/game-room.ts';
import { roomOf } from '../../src/worker.ts';
import { BASE, connect, getJson, hangUp, laptop, now, phone, v, type Client } from './clients.ts';

type Ack = Extract<CloudMessage, { type: 'cloud.activityAck' }>;

const row = (src: string, sessionId: string, seq: number, extra: Record<string, unknown> = {}) => ({ v: 1, src, sessionId, seq, atMs: now() + seq, monoMs: seq, kind: 'song.landed', ...extra });

async function sendActivity(link: Client, rows: unknown[]): Promise<Ack> {
  link.send({ v, type: 'link.activity', rows, sentAtMs: now() });
  const got = await link.until((m) => (m as CloudMessage).type === 'cloud.activityAck', 'cloud.activityAck');
  return got.at(-1) as Ack;
}

/** A fresh GameRoom: woken (an eviction needs it running), then evicted with its sockets. */
async function freshRoom(): Promise<void> {
  await getJson('/api/stats');
  await evictDurableObject(roomOf(env), { webSockets: 'close' });
}

/** The stored rows, parsed, in key order. */
async function stored(where = '1 = 1'): Promise<ActivityRow[]> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, state) =>
    state.storage.sql.exec(`SELECT row FROM activity WHERE ${where} ORDER BY src, session_id, seq`).toArray().map((r) => JSON.parse(String(r.row)) as ActivityRow),
  );
}

async function ndjson(path: string): Promise<{ rows: ActivityRow[]; next: string | null; status: number }> {
  const response = await SELF.fetch(`${BASE}${path}`);
  const text = new TextDecoder().decode(await response.arrayBuffer());
  return { status: response.status, next: response.headers.get('x-activity-next'), rows: response.ok ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as ActivityRow) : [] };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the laptop's uploads", () => {
  it('stored once by (src, sessionId, seq); a bad row is skipped and counted, never the batch; the highest seq per session acked', async () => {
    const { client } = await laptop(null);
    const rows = [row('engine', 'up-a', 1, { gameId: 'g-act' }), row('engine', 'up-a', 2, { gameId: 'g-act' }), { ...row('engine', 'up-a', 3), kind: 'Bad' }, row('relay', 'up-b', 5)];
    const ack = await sendActivity(client, rows);
    expect(ack).toMatchObject({ acked: [{ src: 'engine', sessionId: 'up-a', seq: 2 }, { src: 'relay', sessionId: 'up-b', seq: 5 }], skipped: 1, later: false });
    // Sent again (no ack reached the link): stored once.
    expect(await sendActivity(client, rows)).toMatchObject({ later: false });
    const kept = await stored("session_id IN ('up-a', 'up-b')");
    expect(kept.map((r) => `${r.src}/${r.seq}`)).toEqual(['engine/1', 'engine/2', 'relay/5']);
    expect(kept[0]).toEqual(rows[0]);
    const columns = await runInDurableObject(roomOf(env), (_room: GameRoom, state) => state.storage.sql.exec("SELECT kind, game_id FROM activity WHERE session_id = 'up-a' AND seq = 1").one());
    expect(columns).toEqual({ kind: 'song.landed', game_id: 'g-act' });
    // More than a batch is refused whole, as the link never sends.
    client.send({ v, type: 'link.activity', rows: Array.from({ length: 201 }, (_, i) => row('engine', 'up-c', i + 1)), sentAtMs: now() });
    expect(await client.next()).toMatchObject({ type: 'cloud.refused', detail: 'at most 200 rows per link.activity', seq: null });
  });

  it('nothing is stored while the write breaker is tripped: `later`, and the link sends them again', async () => {
    const { client } = await laptop(null);
    await runInDurableObject(roomOf(env), (room: GameRoom) => {
      // Trip it as a loop would: a thousand optional rows in a minute.
      const writes = (room as unknown as { writes: { wrote: (s: { key: string; kind: string }, n: number, t: number) => void } }).writes;
      writes.wrote({ key: 'INSERT projector', kind: 'optional' }, 1_000, Date.now());
    });
    const ack = await sendActivity(client, [row('engine', 'up-tripped', 1)]);
    expect(ack).toMatchObject({ acked: [], later: true });
    expect(await stored("session_id = 'up-tripped'")).toEqual([]);
    await evictDurableObject(roomOf(env), { webSockets: 'close' }); // the breaker lives in memory: a fresh room for the next test
  });
});

describe("the cloud's own rows", () => {
  it('the link online and offline, consoles by label (never their identity), Admin actions by role', async () => {
    await freshRoom();
    const since = now();
    const { client } = await laptop(null);
    const tablet = await connect('/ws/console');
    tablet.send({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-3f2a' });
    await tablet.until((m) => (m as { type?: string }).type === 'relay.clients', 'relay.clients');
    const put = await SELF.fetch(`${BASE}/api/notice`, { method: 'PUT', body: JSON.stringify({ notice: 'El bar tanca a les 00:30' }) });
    expect(put.status).toBe(200);
    await hangUp(tablet);
    client.ws.close();
    await client.closing();

    const mine = (await stored("src = 'cloud'")).filter((r) => r.atMs >= since);
    const kinds = mine.map((r) => r.kind);
    expect(kinds).toEqual(expect.arrayContaining(['link.online', 'console.connected', 'admin.action', 'console.left', 'link.offline']));
    expect(mine.find((r) => r.kind === 'link.online')).toMatchObject({ clientId: 'test-laptop' });
    expect(mine.find((r) => r.kind === 'console.connected')).toMatchObject({ label: 'Tauleta', role: 'tablet' });
    expect(mine.find((r) => r.kind === 'console.left')).toMatchObject({ label: 'Tauleta', role: 'tablet' });
    expect(mine.find((r) => r.kind === 'admin.action')).toMatchObject({ action: 'notice.set', by: 'dev', ok: true, changed: true, notice: 'El bar tanca a les 00:30' });
    expect(mine.find((r) => r.kind === 'link.offline')).toMatchObject({ why: expect.stringMatching(/^closed/) });
    // One session for the wake, numbered with no gaps.
    const session = mine[0]?.sessionId;
    const ofSession = mine.filter((r) => r.sessionId === session).map((r) => r.seq);
    expect(ofSession).toEqual(ofSession.map((_, i) => (ofSession[0] ?? 1) + i));
    expect(JSON.stringify(mine)).not.toMatch(/@|person:|service:/);
  });

  it("the phones' gauge: one row a minute while anything is connected, counts only", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let clock = Date.parse('2026-12-27T20:00:00.000Z');
    vi.setSystemTime(clock);
    await freshRoom();
    const { client } = await laptop(null);
    const p1 = await phone('12,33');
    const p2 = await phone('33');
    const gauges = async () => (await stored("src = 'cloud' AND kind = 'phones.sampled'")).filter((r) => r.atMs >= Date.parse('2026-12-27T20:00:00.000Z'));
    const before = (await gauges()).length;
    for (let s = 0; s < 3; s++) {
      clock += 20_000;
      vi.setSystemTime(clock);
      client.send({ v, type: 'link.ping', sentAtMs: clock });
    }
    // Wait for the pings to be handled.
    await phone('150');
    const after = await gauges();
    expect(after.length - before).toBeGreaterThanOrEqual(1);
    expect(after.length - before).toBeLessThanOrEqual(2);
    const last = after.at(-1);
    expect(last).toMatchObject({ kind: 'phones.sampled', linkOnline: true });
    expect(Number(last?.phones)).toBeGreaterThanOrEqual(2);
    expect(Object.keys(last ?? {})).not.toContain('cards');
    expect(last?.sessionId).toBe('gauge');
    expect(last?.seq).toBe(Math.floor(Number(last?.atMs) / 60_000));
    // Many messages within the next minute: no more rows.
    const count = after.length;
    for (let s = 0; s < 10; s++) {
      clock += 3_000;
      vi.setSystemTime(clock);
      client.send({ v, type: 'link.ping', sentAtMs: clock });
    }
    await phone('151');
    expect((await gauges()).length).toBe(count);
    // The GameRoom sleeps and wakes within the same minute: that minute's row is there already, nothing is written.
    await evictDurableObject(roomOf(env));
    client.send({ v, type: 'link.ping', sentAtMs: clock });
    await phone('152');
    expect((await gauges()).length).toBe(count);
    // The next minute: its own row.
    clock += 60_000;
    vi.setSystemTime(clock);
    client.send({ v, type: 'link.ping', sentAtMs: clock });
    await phone('153');
    expect((await gauges()).length).toBe(count + 1);
    for (const c of [p1.client, p2.client]) c.ws.close();
  });
});

describe('GET /api/activity', () => {
  it('NDJSON in pages, filtered by time, Game and writer; a bad query is a 400', async () => {
    const { client } = await laptop(null);
    const t0 = now();
    const rows = [1, 2, 3, 4, 5].map((seq) => row('engine', 'pg-a', seq, { gameId: seq <= 3 ? 'g-pages' : 'g-other' }));
    await sendActivity(client, [...rows, row('mac', 'pg-m', 1, { gameId: 'g-pages' })]);

    const first = await ndjson(`/api/activity?src=engine&since=${t0}&limit=2`);
    expect(first.status).toBe(200);
    expect(first.rows.map((r) => r.seq)).toEqual([1, 2]);
    expect(first.next).toBe('engine.pg-a.2');
    const rest = await ndjson(`/api/activity?src=engine&since=${t0}&limit=2&cursor=${first.next}`);
    expect(rest.rows.map((r) => r.seq)).toEqual([3, 4]);
    const last = await ndjson(`/api/activity?src=engine&since=${t0}&limit=2&cursor=${rest.next}`);
    expect(last.rows.map((r) => r.seq)).toEqual([5]);
    expect(last.next).toBeNull();

    const game = await ndjson('/api/activity?game=g-pages');
    expect(game.rows.map((r) => `${r.src}/${r.seq}`).filter((id) => id !== 'cloud/1')).toEqual(expect.arrayContaining(['engine/1', 'engine/2', 'engine/3', 'mac/1']));
    expect(game.rows.every((r) => r.gameId === 'g-pages')).toBe(true);

    for (const bad of ['?since=soon', '?src=phone', '?limit=0', '?cursor=x']) expect((await ndjson(`/api/activity${bad}`)).status, bad).toBe(400);
    const post = await SELF.fetch(`${BASE}/api/activity`, { method: 'POST' });
    expect(post.status).toBe(405);
  });
});
