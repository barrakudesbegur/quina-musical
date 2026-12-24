// The workerd tests' clients of the GameRoom: a WebSocket with a message queue, a phone following the feed with the
// shared reducer, the laptop's link saying hello and uploading, and the Worker's JSON routes. Shared by the test files in
// this folder (not a test file itself: vitest runs *.test.ts only).
import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { expect } from 'vitest';
import { PROTOCOL_VERSION, followFeed, type PublicView } from '@quina/protocol';
import type { CloudMessage, LinkMessage } from '../../src/link-protocol.ts';
import type { GameRoom } from '../../src/game-room.ts';
import { roomOf } from '../../src/worker.ts';

export const BASE = 'http://localhost';
/** How long a test waits for a message it expects. */
export const WAIT_MS = 2000;

/** A WebSocket client with a message queue. */
export async function connect(path: string, headers: Record<string, string> = {}) {
  const response = await SELF.fetch(`${BASE}${path}`, { headers: { ...headers, upgrade: 'websocket' } });
  const ws = response.webSocket;
  if (!ws) throw new Error(`no WebSocket for ${path}: ${response.status} ${await response.text()}`);
  ws.accept();
  const queue: unknown[] = [];
  const waiting: ((message: unknown) => void)[] = [];
  let closed: { code: number; reason: string } | null = null;
  const next = (timeoutMs = WAIT_MS): Promise<unknown> => {
    const queued = queue.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const waiter = (message: unknown) => {
        clearTimeout(timer);
        resolve(message);
      };
      const timer = setTimeout(() => {
        waiting.splice(waiting.indexOf(waiter), 1);
        reject(new Error(`no message on ${path}`));
      }, Math.max(0, timeoutMs));
      waiting.push(waiter);
    });
  };
  ws.addEventListener('message', (event) => {
    const message: unknown = JSON.parse(String(event.data));
    const waiter = waiting.shift();
    if (waiter) waiter(message);
    else queue.push(message);
  });
  ws.addEventListener('close', (event) => {
    closed = { code: event.code, reason: event.reason };
  });
  return {
    ws,
    get closed() {
      return closed;
    },
    /** The next message (waits up to 2 s). */
    next,
    /**
     * The messages up to and including the first one `match` accepts (waits up to 2 s in all); later ones stay
     * queued. Tests wait for the message they expect, never a fixed time: on a busy machine it can come late.
     */
    async until(match: (message: unknown) => boolean, what: string): Promise<unknown[]> {
      const got: unknown[] = [];
      const deadline = Date.now() + WAIT_MS;
      for (;;) {
        const message = await next(deadline - Date.now()).catch(() => {
          throw new Error(`no ${what} on ${path}; got ${JSON.stringify(got.map((m) => (m as { type?: string }).type))}`);
        });
        got.push(message);
        if (match(message)) return got;
      }
    },
    /** The close, once the server closed the socket (waits up to 2 s, or `timeoutMs`). */
    async closing(timeoutMs = WAIT_MS): Promise<{ code: number; reason: string }> {
      const deadline = Date.now() + timeoutMs;
      while (!closed && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
      if (!closed) throw new Error(`${path} was not closed`);
      return closed;
    },
    send(message: LinkMessage | Record<string, unknown>): void {
      ws.send(JSON.stringify(message));
    },
  };
}

export type Client = Awaited<ReturnType<typeof connect>>;

/**
 * Close a console and wait for the cloud's close back: by then the GameRoom has handled the close (and told the
 * laptop), so the next test's laptop never hears this console leave before its welcome. Wait for each console:
 * consoles closed together can all be gone from the count at the first close handled, so «count 0» alone doesn't
 * mean the other closes were handled.
 */
export async function hangUp(c: Client): Promise<void> {
  c.ws.close();
  await c.closing();
}

/** The public feed's seq now: the GameRoom saves its state (and the seq) before it sends each feed message. */
export async function feedSeq(): Promise<number> {
  return runInDurableObject(roomOf(env), (_room: GameRoom, state) => {
    const row = state.storage.sql.exec('SELECT body FROM snapshot WHERE id = 1').toArray()[0];
    return row ? (JSON.parse(String(row.body)) as { feed: { seq: number } }).feed.seq : 0;
  });
}

/** A phone following the feed with the shared reducer. */
export async function phone(cards = '12,33') {
  const client = await connect(`/feed?cards=${cards}`);
  let view: PublicView | null = null;
  const seen: unknown[] = [];
  const follow = (message: unknown) => {
    seen.push(message);
    const result = followFeed(view, message);
    if (result.kind === 'resync') throw new Error('the phone saw a gap');
    if (result.kind === 'ok') view = result.view;
  };
  follow(await client.next());
  return {
    client,
    /** Every message this phone got. */
    seen,
    /** The view with everything the GameRoom published so far: waits for the feed's messages up to its seq. */
    async view(): Promise<PublicView> {
      const seq = await feedSeq();
      while (!view || view.seq < seq) follow(await client.next());
      return view;
    },
    /** The view after the next message (one the test expects, from a link message the cloud doesn't answer). */
    async next(): Promise<PublicView> {
      follow(await client.next());
      if (!view) throw new Error('no snapshot');
      return view;
    },
  };
}

export const v = PROTOCOL_VERSION;
export const now = () => Date.now();

/**
 * A show `state` as the engine sends it and the link forwards it, as far as the cloud checks it (link-protocol.ts
 * checkLinkMessage) and phones and projectors read it (domain/projection.ts, protocol projectorMessage): its schedule,
 * its beat, whether a Spin is in flight. The rest of the engine's state rides along unread.
 */
export function showState(
  atMs: number,
  songId: number,
  { beat = null, inSpin = false, gameEndMs = Date.parse('2026-12-27T23:00:00.000Z') }: { beat?: { bpm: number; beatsPerBar: number; downbeatAtMs: number } | null; inSpin?: boolean; gameEndMs?: number } = {},
) {
  return {
    v, type: 'state', seq: 1, atMs, status: 'playing', pending: 'next', hold: null, holdMusic: false,
    current: { songId, title: 'Cançó', artist: 'Artista' }, beat, next: null, queue: { length: 45, position: 1 },
    round: { number: 1, kind: 'normal' }, phase: 'early', heat: 0.4, scene: 'play', pause: null, transition: inSpin ? { id: `t-${songId}` } : null, suspense: null,
    schedule: { gameEndMs }, landings: [], winners: [], claims: [], check: null, intro: null, shuffle: null, interval: null, celebration: null,
    // What a projector page's copy reads (protocol projectorState).
    game: {}, cards: { climbingTo: null }, pace: {}, throwSong: null, throwSongs: [], celebrationNext: null, lastRound: false, finale: null,
  };
}

export async function laptop(gameId: string | null, lastSeq = 0) {
  const client = await connect('/ws/show');
  client.send({ v, type: 'link.hello', clientId: 'test-laptop', gameId, lastSeq, sentAtMs: now() });
  const welcome = (await client.next()) as CloudMessage;
  expect(welcome.type).toBe('cloud.welcome');
  // The rest of the greeting: how many consoles listen, which online projector screens are on, the Game plan and the
  // phones' «Avís».
  const greeting: CloudMessage[] = [];
  for (let i = 0; i < 4; i++) greeting.push((await client.next()) as CloudMessage);
  expect(greeting.map((m) => m.type)).toEqual(['cloud.consoles', 'cloud.screens', 'cloud.plan', 'cloud.notice']);
  return { client, welcome, greeting };
}

export async function upload(client: Client, gameId: string, entries: readonly unknown[]) {
  client.send({ v, type: 'link.journal', gameId, entries: [...entries], sentAtMs: now() });
  const ack = (await client.next()) as CloudMessage;
  expect(ack.type).toBe('cloud.ack');
  return ack as Extract<CloudMessage, { type: 'cloud.ack' }>;
}

export async function getJson<T>(path: string): Promise<T> {
  const response = await SELF.fetch(`${BASE}${path}`);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}
