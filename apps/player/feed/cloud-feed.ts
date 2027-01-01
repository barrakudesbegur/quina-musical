// The public feed. During a live show, occasional clock probes on this socket correct for network travel time.
// They follow incoming state. A connection gone quiet is asked once, and given up without an answer (line-watch.ts).
// QR reports wait for the connection's snapshot.
// A seq gap reconnects for a fresh snapshot. Reconnects use full-jitter backoff (1 s doubling to 30 s, up
// to 3 min after 10 failures in a row, so a cloud that stays down isn't flooded); a connection that ends within a
// minute of its snapshot is one more failure, so a room that accepts and drops isn't flooded either, and one the cloud
// cut for flooding (FLOOD_CLOSE) waits the 30 s ceiling. Coming back to the foreground reconnects after 0–2 s of
// jitter whatever the backoff has reached.
//
// UNTESTED AGAINST THE REAL CLOUD until it is deployed; tests/ui/player/cloud-feed.test.ts drives it with a
// fake socket, and `npx wrangler dev` in cloud/ serves the real endpoint locally (ws://localhost:8787/feed).
import { clockEstimate, feedClock, finishProbe, startProbe, type FeedClock } from '../../../packages/rules/feed-clock.ts';
import { LINE_TIMES, LineWatch, PROTOCOL_VERSION, readClockPong, PHONE_MESSAGES, type PhoneMessage, type PhoneReport } from '@quina/protocol';
import { PLAYER_CONFIG } from '../config.ts';
import { Backoff, resumeDelayMs } from './backoff.ts';
import { ConnectionTracker, type FeedUpdate, type PlayerFeed } from './feed.ts';
import { FeedFollower } from './follow.ts';
import { cardsParam, type PageBuild } from './public.ts';

/** The part of a WebSocket the feed uses (a fake one in tests). */
export interface SocketLike {
  readonly readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}

/** Where page visibility comes from (the document, or a fake). */
export interface VisibilitySource {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface CloudFeedOptions {
  /** The feed's base URL, for example wss://quina.barrakudesbegur.org/feed. */
  url: string;
  /** The edition these saved cards belong to. */
  edition?: string;
  cards?: readonly number[];
  createSocket?: (url: string) => SocketLike;
  random?: () => number;
  timers?: Timers;
  /** The line watch's own (protocol line-watch.ts). */
  lineTimers?: Timers;
  visibility?: VisibilitySource | null;
  clock?: () => number;
  /** Every snapshot that names the player build the cloud serves (packages/protocol/site-version.ts). */
  onBuild?: (build: PageBuild) => void;
}

const OPEN = 1;

/** The feed URL for these cards: `?cards=` unique and sorted (the contract's `cardsParam`), at most maxCards. */
export function cloudFeedUrl(base: string, cards: readonly number[]): string {
  const ids = cards.filter((id) => Number.isInteger(id) && id >= PLAYER_CONFIG.cardIdMin && id <= PLAYER_CONFIG.cardIdMax).slice(0, PLAYER_CONFIG.maxCards);
  if (!ids.length) return base;
  return `${base}${base.includes('?') ? '&' : '?'}cards=${cardsParam(ids)}`;
}

/** The feed's default base URL: /feed on the page's own host. */
export function defaultFeedBase(loc: { protocol: string; host: string }): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/feed`;
}

const browserTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class CloudFeed implements PlayerFeed {
  readonly kind = 'cloud' as const;
  private readonly base: string;
  private readonly edition?: string;
  private followedGame: string | null = null;
  private cards: readonly number[];
  private readonly createSocket: (url: string) => SocketLike;
  private readonly timers: Timers;
  private readonly visibility: VisibilitySource | null;
  private readonly clockNow: () => number;
  private readonly random: () => number;
  private readonly backoff: Backoff;
  private readonly follower = new FeedFollower();
  private sync: FeedClock = feedClock();
  private readonly connection: ConnectionTracker;
  private readonly line: LineWatch;
  private readonly listeners = new Set<(update: FeedUpdate) => void>();
  private socket: SocketLike | null = null;
  private retry: unknown = null;
  private retryAtMs = 0;
  private hiddenAtMs: number | null = null;
  private started = false;
  private readonly onBuild: (build: PageBuild) => void;
  /** Reports waiting for a connection, with when each happened (local clock). */
  private outbox: { report: PhoneReport; atMs: number }[] = [];

  constructor({ url, edition, cards = [], createSocket, random = Math.random, timers = browserTimers, lineTimers = browserTimers, visibility = null, clock = Date.now, onBuild = () => {} }: CloudFeedOptions) {
    this.onBuild = onBuild;
    this.base = url;
    this.edition = edition;
    this.cards = [...cards];
    this.createSocket = createSocket ?? ((u) => new WebSocket(u) as unknown as SocketLike);
    this.random = random;
    this.timers = timers;
    this.visibility = visibility;
    this.clockNow = clock;
    this.backoff = new Backoff(random);
    this.connection = new ConnectionTracker(clock);
    this.line = new LineWatch({ times: LINE_TIMES.cloud, timers: lineTimers, random, hidden: () => this.visibility?.hidden === true, ask: () => this.askCloud(), dead: () => this.lineDied() });
  }

  /** The URL the next connection uses. */
  get url(): string {
    return cloudFeedUrl(this.base, this.cards);
  }

  /** Failed attempts in a row (for tests and diagnostics): tries that failed, and connections that ended within
   * PUBLIC_FEED.reconnectStableMs of their snapshot. */
  get attempts(): number {
    return this.backoff.attempt;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.visibility?.addEventListener('visibilitychange', this.onVisibility);
    this.connect();
  }

  stop(): void {
    this.started = false;
    this.visibility?.removeEventListener('visibilitychange', this.onVisibility);
    this.cancelRetry();
    this.drop();
  }

  now(): number {
    const now = this.clockNow();
    const offset = clockEstimate(this.sync, now);
    return offset === null ? this.follower.now(now) : now + offset;
  }

  setCards(ids: readonly number[]): void {
    const next = [...ids];
    if (cardsParam(next) === cardsParam(this.cards)) return;
    this.cards = next;
    if (this.started) this.connect();
  }

  /**
   * Send this once connected: at once when the feed is online, else with the next connection's snapshot. Kept in memory
   * only: a page closed before it connects loses it (the activity log is for analysis; a lost row never matters). At
   * most PHONE_MESSAGES.qrOpenedPerConnection wait, as the cloud takes no more from one connection.
   */
  report(report: PhoneReport, atMs: number): void {
    if (this.outbox.length >= PHONE_MESSAGES.qrOpenedPerConnection) return;
    this.outbox.push({ report, atMs });
    this.flush();
  }

  subscribe(listener: (update: FeedUpdate) => void): () => void {
    this.listeners.add(listener);
    listener(this.update());
    return () => void this.listeners.delete(listener);
  }

  private update(): FeedUpdate {
    return { state: this.follower.state, connection: this.connection.value };
  }

  private emit(): void {
    const update = this.update();
    for (const listener of this.listeners) listener(update);
  }

  /** Open a fresh socket, replacing any current one. The last state stays on screen until the new snapshot. */
  private connect(): void {
    this.cancelRetry();
    this.drop();
    const socket = this.createSocket(this.url);
    this.socket = socket;
    this.followedGame = null;
    this.sync = feedClock();
    this.line.opening();
    socket.onmessage = (event) => {
      if (socket === this.socket) this.receive(String(event.data));
    };
    socket.onclose = (event) => {
      if (socket !== this.socket) return;
      this.socket = null;
      this.line.stop();
      this.backoff.ended(this.clockNow(), event.code);
      if (this.connection.set(false)) this.emit();
      if (this.started) this.scheduleRetry(this.backoff.next());
    };
    socket.onerror = () => socket.close();
  }

  private receive(text: string): void {
    const now = this.clockNow();
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    this.line.heard();
    const pong = readClockPong(message);
    if (pong) {
      if (pong.id === pong.sentMs && finishProbe(this.sync, pong.sentMs, pong.relayMs, now)) this.emit();
      return;
    }
    const result = this.follower.receive(message, now);
    if (result === 'resync') {
      // A missed message (or a delta before any snapshot): reconnect for a fresh snapshot, with jitter in
      // case the whole room saw the same gap.
      this.drop();
      this.scheduleRetry(this.backoff.next());
      return;
    }
    if (result !== 'ok') return;
    this.backoff.up(this.clockNow());
    this.connection.set(true);
    // Name the Game only after seeing it, including a phone already waiting when the Game starts.
    // Confirm each new Game on this connection. A card edit or reconnect starts a fresh subscription.
    const state = this.follower.state;
    if (this.cards.length && state?.gameId && state.gameId !== this.followedGame && state.scene !== 'after' &&
        state.edition === this.edition && this.socket?.readyState === OPEN) {
      try {
        this.socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'phone.following', edition: this.edition, gameId: state.gameId }));
        this.followedGame = state.gameId;
      } catch {
        // A reconnect gets a fresh snapshot and tries again.
      }
    }
    this.flush();
    const sentMs = this.clockNow();
    if (this.follower.state?.link.online && this.socket?.readyState === OPEN && !this.visibility?.hidden && startProbe(this.sync, sentMs)) {
      try {
        this.socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.ping', id: sentMs, sentMs }));
      } catch {
        // A socket closing here retains the one-way estimate until reconnect.
      }
    }
    this.emit();
    const build = this.follower.build;
    if (build !== null) this.onBuild(build);
  }

  /** Asks for the clock, which the cloud answers at any time: the answer, or anything else that comes, says the line lives. */
  private askCloud(): boolean {
    const socket = this.socket;
    if (socket?.readyState !== OPEN) return false;
    const sentMs = this.clockNow();
    startProbe(this.sync, sentMs); // when it's due, its answer measures the clock too
    try {
      socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.ping', id: sentMs, sentMs }));
      return true;
    } catch {
      return false;
    }
  }

  /** Nothing came back: a new connection, after the backoff's wait as when the cloud closes one. */
  private lineDied(): void {
    this.drop();
    if (this.started) this.scheduleRetry(this.backoff.next());
  }

  /** The waiting reports, on a connection that has had its snapshot; each goes once, with how long ago it happened. */
  private flush(): void {
    const socket = this.socket;
    if (this.outbox.length === 0 || socket === null || socket.readyState !== OPEN || !this.connection.value.online) return;
    const now = this.clockNow();
    for (const { report, atMs } of this.outbox.splice(0)) {
      const message: PhoneMessage = { ...report, agoMs: Math.max(0, Math.round(now - atMs)) };
      try {
        socket.send(JSON.stringify(message));
      } catch {
        // The socket closed under it: lost, as one sent just before a close would be.
      }
    }
  }

  private readonly onVisibility = (): void => {
    if (!this.visibility || !this.started) return;
    const now = this.clockNow();
    if (this.visibility.hidden) {
      this.hiddenAtMs = now;
      return;
    }
    const hiddenFor = this.hiddenAtMs === null ? 0 : now - this.hiddenAtMs;
    this.hiddenAtMs = null;
    const healthy = this.socket?.readyState === OPEN && this.connection.value.online;
    if (healthy && hiddenFor < PLAYER_CONFIG.visibleStaleAfterMs) return;
    const delay = resumeDelayMs(this.random);
    // Only bring a pending retry forward, never push it back.
    if (this.retry !== null && this.retryAtMs <= now + delay) return;
    this.scheduleRetry(delay);
  };

  private scheduleRetry(ms: number): void {
    this.cancelRetry();
    this.retryAtMs = this.clockNow() + ms;
    this.retry = this.timers.set(() => {
      this.retry = null;
      if (this.started) this.connect();
    }, ms);
  }

  private cancelRetry(): void {
    if (this.retry !== null) this.timers.clear(this.retry);
    this.retry = null;
  }

  /** Close the current socket without triggering its retry. */
  private drop(): void {
    const socket = this.socket;
    this.socket = null;
    this.line.stop();
    if (socket) {
      this.backoff.ended(this.clockNow());
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      try {
        socket.close();
      } catch {
        // already closed
      }
    }
    if (this.connection.set(false)) this.emit();
  }
}
