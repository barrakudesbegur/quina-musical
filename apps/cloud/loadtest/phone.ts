// One player's phone, as apps/player behaves towards the cloud: it opens the card's page, follows the feed with the
// app's own reducer and backoff, asks for the prices through a Break, and keeps the covers and the sponsors' logos at the
// app's own pace. It never calls comandes: the load test's cloud has no ordering link, so /ordering.json says
// ordering is off (run.ts checks it before the first phone opens).
import WebSocket from 'ws';
import { followFeed, type PublicChange, type PublicView } from '@quina/protocol';
import { Backoff, resumeDelayMs } from '../../player/feed/backoff.ts';
import { pricesAskAt } from '../../../packages/ui/data/card-prices.ts';
import { PLAYER_CONFIG } from '../../player/config.ts';
import { failureSource, PhoneHttp, type Answer, type FailureSource, type HttpLog } from './net.ts';
import { nightImages, trickle, type NightImageList } from '../../player/logic/precache.ts';
import { pageFiles, type PageFiles } from './page.ts';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What the whole room saw, filled by every phone. */
export class RoomLog {
  /** The QR opened → the page and the feed's snapshot here. */
  readonly doorsMs: number[] = [];
  /** The network gone → the next snapshot here. */
  readonly backMs: number[] = [];
  /** The page loaded again → its snapshot here. */
  readonly reloadMs: number[] = [];
  /** Socket asked for → its snapshot here. */
  readonly connectMs: number[] = [];
  connects = 0;
  readonly connectFailures: { status: number; source: FailureSource; detail: string }[] = [];
  /** Sockets the phone didn't close itself, by close code. */
  readonly dropped = new Map<number, number>();
  resyncs = 0;
  feedBytes = 0;
  snapshots = 0;
  deltas = 0;
  /** When the show sent each live landing and Spin (this machine's clock), by `land <round>:<position>`, `spin <seed>`. */
  readonly sentAtMs = new Map<string, number>();
  /** How long after it each phone had it. */
  readonly heardMs = new Map<string, number[]>();

  sent(key: string): void {
    this.sentAtMs.set(key, performance.now());
  }

  heard(key: string): void {
    const at = this.sentAtMs.get(key);
    if (at === undefined) return; // a fast-forwarded landing: not timed
    const list = this.heardMs.get(key) ?? [];
    list.push(performance.now() - at);
    this.heardMs.set(key, list);
  }

  latencies(prefix: 'land' | 'spin'): number[] {
    return [...this.heardMs].flatMap(([key, ms]) => (key.startsWith(prefix) ? ms : []));
  }

  /** For each live landing, the first phone to the last. */
  spreads(): number[] {
    return [...this.heardMs].flatMap(([key, ms]) => (key.startsWith('land') ? [Math.max(...ms) - Math.min(...ms)] : []));
  }
}

export interface PhoneOptions {
  origin: string;
  cards: readonly number[];
  room: RoomLog;
  http: HttpLog;
  /** This run's mark on the logos' addresses, so the edge's cache starts without them. */
  run: string;
  /** Fetches the static files too (the edge's, never our Worker): only a few phones do, one line can't carry 400. */
  full: boolean;
  /** Shows JPEG XL (Safari 17+, Chrome 155+); else the PNG and JPEG. */
  jxl: boolean;
}

/** The page's files, read once from the first page any phone got. */
let files: Promise<PageFiles> | null = null;
let known: PageFiles | null = null;

/** The songs round 1 plays: the normal cards' side 1. */
const firstRoundSongs = ({ catalog }: PageFiles): number[] => [...new Set([...catalog.cards.values()].flatMap((c) => (c.type === 'normal' ? (c.sides[0]?.lines.flat() ?? []) : [])))];

export class Phone {
  view: PublicView | null = null;
  private readonly o: PhoneOptions;
  private readonly http: PhoneHttp;
  private readonly backoff = new Backoff();
  private socket: WebSocket | null = null;
  private retry: NodeJS.Timeout | null = null;
  private running = false;
  private orderingAskedAtMs = Number.NEGATIVE_INFINITY;
  private pricesAskAtMs: number | null = null;
  private openedAtMs = 0;
  /** Bytes of files by second since the QR was opened (the whole first visit, for a full phone). */
  readonly bytesBySecond: number[] = [];
  /** What the next snapshot ends: since when, and the list its time goes to. */
  private timing: { sinceMs: number; into: number[] } | null = null;
  private timers: NodeJS.Timeout[] = [];
  private readonly kept = new Set<string>();
  private readonly stopped = new AbortController();
  private list: { plan: unknown; images: NightImageList } | null = null;

  constructor(options: PhoneOptions) {
    this.o = options;
    this.http = new PhoneHttp(options.origin);
  }

  get full(): boolean {
    return this.o.full;
  }

  /** Every cover and logo is here: kept by the phone, never asked for again. */
  get imagesKept(): boolean {
    return this.view?.state.plan != null && this.images()?.rest.every((path) => this.kept.has(path)) === true;
  }

  get online(): boolean {
    return this.socket?.readyState === WebSocket.OPEN && this.view !== null;
  }

  /** The QR scanned: the page for the first time. Resolves once the page and the feed's snapshot are here. */
  async open(): Promise<void> {
    this.running = true;
    this.openedAtMs = performance.now();
    this.timing = { sinceMs: performance.now(), into: this.o.room.doorsMs };
    await this.loadPage();
    void this.keepImages();
    if (this.o.full) this.timers.push(setInterval(() => void this.get('/version.json'), 60_000));
    this.timers.push(setInterval(() => this.stepPrices(), 250 + Math.random() * 10));
  }

  /** The page loaded again (the browser had dropped it): its files come from the phone's cache, not the rest. */
  async reload(): Promise<void> {
    this.close();
    this.view = null;
    this.timing = { sinceMs: performance.now(), into: this.o.room.reloadMs };
    await this.loadPage();
  }

  /** The screen locked and unlocked: the socket is gone, the page isn't (device/updates, cloud-feed's onVisibility). */
  async glance(awayMs: number): Promise<void> {
    this.close();
    await sleep(awayMs + resumeDelayMs());
    if (!this.running || this.socket) return;
    void this.askOrdering();
    this.connect();
  }

  /**
   * The network goes. `silent`: as a phone whose signal died, the old socket stays half open for the cloud (nothing
   * reads it, no close comes) while the phone connects again; otherwise the connection is reset.
   */
  drop(silent: boolean): void {
    const old = this.socket;
    this.socket = null;
    this.view = null;
    if (old) {
      old.removeAllListeners();
      old.on('error', () => {});
      if (silent) {
        old.pause();
        setTimeout(() => old.terminate(), 60_000).unref();
      } else old.terminate();
    }
    this.backoff.ended(Date.now());
    this.timing = { sinceMs: performance.now(), into: this.o.room.backMs };
    this.later(this.backoff.next());
  }

  stop(): void {
    this.running = false;
    this.stopped.abort();
    for (const timer of this.timers) clearInterval(timer);
    this.close();
    this.http.close();
  }

  private close(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const old = this.socket;
    this.socket = null;
    if (!old) return;
    old.removeAllListeners();
    old.on('error', () => {});
    this.backoff.ended(Date.now());
    if (old.readyState === WebSocket.CONNECTING) old.terminate();
    else old.close();
  }

  private async get(path: string, keep = false): Promise<Answer> {
    const answer = await this.http.get(path, { keep });
    this.o.http.add(path, answer);
    const second = Math.floor((performance.now() - this.openedAtMs) / 1_000);
    this.bytesBySecond[second] = (this.bytesBySecond[second] ?? 0) + answer.bytes;
    return answer;
  }

  /** Both the page and everything it asks for at once; the feed doesn't wait for the rest. */
  private async loadPage(): Promise<void> {
    const page = await this.get(`/26/${String(this.o.cards[0])}`, true);
    if (!this.running) return;
    const first = this.kept.size === 0;
    if (page.status === 200) {
      files ??= Promise.all([this.get('/player-sw.js', true), this.get('/cards/cards.json', true)]).then(([sw, cards]) => {
        known = pageFiles(page.body.toString('utf8'), sw.body.toString('utf8'), JSON.parse(cards.body.toString('utf8')));
        return known;
      });
    }
    const part = this.o.full && files ? await files : null;
    if (part && first) await Promise.all(part.first.map((path) => this.get(path)));
    this.connect();
    const more: Promise<unknown>[] = [this.askOrdering()];
    if (part) more.push(...part.app.map((path) => this.get(path)));
    await Promise.all(more);
    if (part && first) void Promise.all(part.worker.map((path) => this.get(path)));
  }

  private async askOrdering(): Promise<void> {
    if (performance.now() - this.orderingAskedAtMs < 60_000) return;
    this.orderingAskedAtMs = performance.now();
    await this.get('/ordering.json');
  }

  /** What the app would keep now (apps/player/main.ts precacheWhenIdle); null before the cards and the first state. */
  private images(): NightImageList | null {
    const plan = this.view?.state.plan ?? null;
    if (known === null || (plan === null && this.list === null)) return null;
    if (plan !== null && this.list?.plan !== plan) {
      const covers = { base: '/covers/', jxl: true, keyed: known.covers };
      this.list = { plan, images: nightImages({ catalog: known.catalog, plan, ownCards: this.o.cards, roundSongs: firstRoundSongs(known), covers, jxl: this.o.jxl }) };
    }
    return this.list?.images ?? null;
  }

  /** The app's own trickle. A phone that isn't full skips the covers' requests (the edge's files), never their turns. */
  private async keepImages(): Promise<void> {
    await trickle(
      {
        wanted: () => this.images(),
        kept: async () => [],
        keep: async (path) => {
          const logo = path.startsWith('/media/');
          if (logo || this.o.full) {
            const answer = await this.get(logo ? `${path}?run=${this.o.run}` : path);
            if (answer.status === 0 || answer.status >= 500) return 'failed';
          }
          this.kept.add(path);
          return 'kept';
        },
        savingData: () => false,
        now: () => performance.now(),
        random: Math.random,
        sleep,
      },
      this.stopped.signal,
    );
  }

  /** apps/player/model.svelte.ts stepPrices: as the Break page shows, spread as the Break begins, and every 15 s after. */
  private stepPrices(): void {
    const state = this.view?.state;
    if (!state) return;
    const { refreshMs, spreadMs } = PLAYER_CONFIG.cardPrices;
    const now = Date.now();
    const sinceMs = state.interval?.sinceMs;
    // apps/player/logic/break.ts breakPage: the Break, and the Intro after it (never the night's first) until its Shuffle.
    const shown = state.scene === 'interval' || (state.scene === 'roundStart' && state.shuffle === null && (state.intro?.round ?? 1) > 1);
    this.pricesAskAtMs = pricesAskAt({ shown, askAtMs: this.pricesAskAtMs, nowMs: now, roomMs: sinceMs === undefined ? null : now - sinceMs, spreadMs, random: Math.random() });
    if (this.pricesAskAtMs === null || now < this.pricesAskAtMs) return;
    this.pricesAskAtMs = now + refreshMs;
    void this.get('/card-prices.json');
  }

  private later(ms: number): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.retry = null;
      if (this.running) this.connect();
    }, ms);
  }

  private connect(): void {
    const { room, origin, cards } = this.o;
    const startedAt = performance.now();
    const ws = new WebSocket(`${origin.replace(/^http/, 'ws')}/feed?cards=${[...cards].sort((a, b) => a - b).join(',')}`, { handshakeTimeout: 20_000 });
    this.socket = ws;
    let refused = false;
    let connected = false;
    ws.on('unexpected-response', (_request, response) => {
      refused = true;
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      response.on('end', () => {
        const status = response.statusCode ?? 0;
        room.connectFailures.push({ status, source: failureSource(status, response.headers as Record<string, string>, body), detail: body.replace(/\s+/g, ' ').slice(0, 120) });
        this.ended(ws, 1006);
      });
      response.on('error', () => this.ended(ws, 1006));
    });
    ws.on('error', (error) => {
      if (refused || ws !== this.socket || ws.readyState === WebSocket.OPEN) return;
      refused = true;
      room.connectFailures.push({ status: 0, source: 'network', detail: error.message.slice(0, 120) });
    });
    ws.on('message', (data) => {
      const text = String(data);
      room.feedBytes += text.length;
      const message = JSON.parse(text) as { type?: string; changes?: PublicChange[] };
      const result = followFeed(this.view, message);
      if (result.kind === 'resync') {
        room.resyncs += 1;
        this.close();
        this.view = null;
        this.later(this.backoff.next());
        return;
      }
      if (result.kind !== 'ok') return;
      this.backoff.up(Date.now());
      this.view = result.view;
      if (message.type === 'public.state') {
        room.snapshots += 1;
        if (connected) return; // the whole state again: another Game
        connected = true;
        room.connects += 1;
        room.connectMs.push(performance.now() - startedAt);
        this.timing?.into.push(performance.now() - this.timing.sinceMs);
        this.timing = null;
        return;
      }
      room.deltas += 1;
      for (const change of message.changes ?? []) {
        if (change.kind === 'landed') room.heard(`land ${String(change.round)}:${String(change.landing.position)}`);
        else if (change.kind === 'spin' && change.spin?.spinSeed !== undefined) room.heard(`spin ${String(change.spin.spinSeed)}`);
      }
    });
    ws.on('close', (code) => {
      if (ws === this.socket && !refused) room.dropped.set(code, (room.dropped.get(code) ?? 0) + 1);
      this.ended(ws, code);
    });
  }

  private ended(ws: WebSocket, code: number): void {
    if (ws !== this.socket || !this.running) return;
    this.socket = null;
    this.backoff.ended(Date.now(), code);
    this.later(this.backoff.next());
  }
}

/** The app shows its «connecting again» pill once a phone has been away this long. */
export const PILL_AFTER_MS = PLAYER_CONFIG.reconnectPillAfterMs;
