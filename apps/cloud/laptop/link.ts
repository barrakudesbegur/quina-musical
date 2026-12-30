// The show laptop's cloud link: a Node process next to the relay (ADR 0003). It follows the relay like a remote,
// keeps its own copy of the Game journal on disk, uploads it to the edition's GameRoom, and forwards live events
// (domain/consoles.ts `shouldForward`: what phones and the cloud's projector pages need, and everything but the journal
// while a console listens through the cloud; `state` at most every LINK.stateEveryMs), and the supervisor's messages for
// the projector screens (`relay.screens`, `relay.identify`), which the relay hands it for the online screens. It sends the
// latest state, client list, drum snapshot and screens again on each cloud connection. Towards the show it sends only `getJournal` and
// the consoles' commands, which the cloud has already checked, so a cloud problem can't touch playback, and the
// list of consoles connected through the cloud (`cloud.consoles`, D234's lock: their `cloud:<id>`s, the `from` on
// their commands), so the engine lets go of a two-level button a cloud console held when it goes. It also tells the relay
// whether it is online, how many phones follow the feed and which online projector screens are on (`link.cloud`, the
// consoles' Núvol and Mòbils chips and the Mac app's Pantalles), the count read from the cloud's /api/stats every
// `phonesEveryMs` while online, the screens as the cloud says them (`cloud.screens`), and the phones' «Avís» as the cloud
// says it (`cloud.notice`). A console's «Avís» from the relay (protocol `notice.set`) goes up as `link.notice`.
//
// To the cloud it authenticates with an Access service token (headers, which a browser WebSocket can't set).
// Offline, it keeps journalling to disk; on reconnect the cloud's ackSeq says where to resume. It also keeps the
// edition's Game plan from Admin in `<dataDir>/cloud-plan.json`, so the laptop has it with no internet (the relay
// serves the newest plan to the laptop's screens: relay/plan.ts), and the images it names in `<dataDir>/media/`
// (plan-media.ts; one that couldn't be fetched is tried again every minute while online). A plan Admin saved on the laptop's network
// with no cloud (`local-plan.json`) goes up once the cloud is back; the cloud keeps the newest. A new laptop
// (or a copy behind the cloud's) fetches the cloud's current Game into its copy, and Admin's manual resume
// writes `<dataDir>/resume.json` next to the Game's journal: the show page resumes from those files. On the Mac app a
// start that continues a Game fetches it first (fetchCloudGame), since the engine reads those files once, as it boots.
//
// Nothing the relay or the cloud sends can stop the process: a handler that throws is logged (once a minute per kind)
// and the link carries on, since a supervisor restarting it would only meet the same message again. A journal copy the
// disk refuses is kept in memory and still uploaded (journal-copy.ts), and said loudly until the disk takes it.
//
// With a `home`, it also uploads the laptop's activity log (`<home>/activity/`, activity-upload.ts), after the journal and
// never in its way, and writes its own rows there (src 'link': cloud.connected, cloud.dropped, upload.lagged and
// upload.caughtUp; tools/activity/README.md).
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { cloudConsolesMessage, isEvent, linkCloudMessage, newReqId, PROTOCOL_VERSION, readClockPing, readSoundsSet, readNoticeSet, readOnlineScreens, type JournalEntry, type OnlineScreen, type PhonesNotice } from '@quina/protocol';
import { LINK } from '../src/config.ts';
import { SpotifyLink } from './spotify.ts';
import { shouldForward } from '../src/domain/consoles.ts';
import { FLOOD_CLOSE, reconnectDelayMs } from '@quina/protocol';
import { CLOSE, isCloudMessage, LINK_ATTEMPT_HEADER, readScreensMessage, type CloudMessage, type ForwardableEvent, type LinkEvent, type LinkMessage, type LinkPlan } from '../src/link-protocol.ts';
import { CLOUD_PLAN_FILE, LOCAL_PLAN_FILE, readStoredPlan, type StoredPlan } from '../../show/relay/plan.ts';

/** Where a laptop's plan save the cloud didn't take goes (D631): local-plan.dropped-2026-12-18T17-50-30-123Z.json. */
export const droppedPlanFile = (nowMs: number): string => LOCAL_PLAN_FILE.replace(/\.json$/, `.dropped-${new Date(nowMs).toISOString().replace(/[:.]/g, '-')}.json`);
import { fetchPlanMedia } from './plan-media.ts';
import { JournalCopy } from './journal-copy.ts';
import { Uploader, type UploaderState } from './uploader.ts';
import { ActivityLog } from '../../show/night/activity-log.ts';
import { ACTIVITY_ACKS_FILE, ActivityUpload } from './activity-upload.ts';

export interface LinkOptions {
  /** The relay's WebSocket, for example ws://localhost:5174/ws. */
  relayUrl: string;
  /** The GameRoom's laptop endpoint, for example wss://quina.barrakudesbegur.org/ws/show. */
  cloudUrl: string;
  /** The Access service token headers (CF-Access-Client-Id, CF-Access-Client-Secret); none for wrangler dev. */
  cloudHeaders: Record<string, string>;
  /** Where the journal copy lives. */
  dataDir: string;
  clientId: string;
  log?: (line: string) => void;
  now?: () => number;
  random?: () => number;
  /** Reconnect backoff to the cloud (tests shorten it). */
  reconnectFirstMs?: number;
  reconnectCapMs?: number;
  /** How long a dead line to the cloud is believed (LINK.handshakeTimeoutMs, pingEveryMs, pongTimeoutMs; tests shorten them). */
  handshakeTimeoutMs?: number;
  pingEveryMs?: number;
  pongTimeoutMs?: number;
  /** How often the phones on the feed are read (GET /api/stats) while online, for the consoles' Mòbils chip. */
  phonesEveryMs?: number;
  /** How often the plan's images are fetched again while one is still missing and the cloud is online. */
  mediaRetryMs?: number;
  /**
   * The Quina home whose `activity/` folder holds the laptop's activity log (main.ts: `--home`, by default the data
   * root, `<home>/data/link` being the link's folder): uploaded, and this link's own rows written there. Null: no
   * activity log (the tests' links).
   */
  home?: string | null;
  /** The activity uploads' pace (tests shorten it): LINK.activityEveryMs. */
  activityEveryMs?: number;
}

/** The phones on the feed are read this often while the cloud is online: a glance on a chip, one request each. */
export const PHONES_EVERY_MS = 30_000;

/** An image of the plan that couldn't be fetched is asked for again this often while online: a request per image still
 * missing (none once they're all here), so the projector has them all before the cloud goes. */
export const MEDIA_RETRY_MS = 60_000;

export interface LinkStatus {
  relay: boolean;
  cloud: 'connecting' | 'online' | 'offline' | 'replaced';
  gameId: string | null;
  /** Entries 1..n on disk. */
  journalled: number;
  /** The cloud has entries 1..ackSeq. */
  ackSeq: number;
  /** Consoles listening through the cloud. */
  consoles: number;
  /** Console commands handed to the relay. */
  commands: number;
  /** The Game plan's title and when the cloud last sent it, or null before it did. */
  plan: { title: string; receivedAtMs: number } | null;
  /** The last manual resume Admin asked for. */
  resume: { gameId: string; seq: number } | null;
  pending: number;
  uploader: UploaderState;
  /** The cloud this link connects to (its https origin, plain http for a local one): the relay forwards the screens'
   * `/card-prices.json` to it (apps/show/relay/card-prices.ts). */
  cloudOrigin: string;
}

export class CloudLink {
  readonly journal: JournalCopy;
  readonly uploader: Uploader;
  private readonly options: Required<LinkOptions>;
  private relay: WebSocket | null = null;
  private cloud: WebSocket | null = null;
  /** Latest cumulative set, also delivered if the show reconnects while the cloud socket stays up. */
  private followed: Extract<CloudMessage, { type: 'cloud.followed' }> | null = null;
  private cloudState: LinkStatus['cloud'] = 'offline';
  private cloudAttempt = 0;
  /** This link's connections to the cloud, counted, so that one it gave up on can't replace a later one (LINK_ATTEMPT_HEADER). */
  private readonly run = randomBytes(8).toString('hex');
  private connections = 0;
  private cloudOpenedAtMs = 0;
  /** When the cloud's open socket last said anything (a message, a pong), and the ping it hasn't answered yet. */
  private cloudHeardAtMs = 0;
  private cloudPingedAtMs: number | null = null;
  private lastSentAtMs = 0;
  private latestState: ForwardableEvent | null = null;
  /** The latest of what a projector page or console needs on arrival, sent again on each cloud connection (resendLatest). */
  private latest: { clients: ForwardableEvent | null; drum: ForwardableEvent | null; screens: ForwardableEvent | null } = { clients: null, drum: null, screens: null };
  private consoles = 0;
  private tablets?: number;
  /** The cloud's last list of its consoles' ids, as given to the relay; sent again whenever the relay socket reconnects. */
  private consoleIds: string[] = [];
  private tabletIds: string[] = [];
  private commands = 0;
  private plan: LinkStatus['plan'] = null;
  /** The cloud's plan as it last sent it on this connection (null until it does). */
  private cloudPlan: StoredPlan | null = null;
  /** The local plan sent up and not answered yet (its savedAtMs): one at a time. */
  private offeredPlanAtMs: number | null = null;
  /**
   * Every local plan (its savedAtMs) offered on this connection: each at most once. If the local file can't be removed
   * once the cloud answered (settleLocalPlan), offering it again on each cloud.plan was a link.plan ↔ cloud.plan loop.
   */
  private readonly plansOffered = new Set<number>();
  /** Handler failures by kind: when last logged, and how many since (guarded). */
  private readonly failures = new Map<string, { loggedAtMs: number; since: number }>();
  /** The journal copy is failing to reach the disk: since when it was last said (reportJournalCopy). */
  private journalCopyFailingSaidAtMs: number | null = null;
  private resume: LinkStatus['resume'] = null;
  /** A fetch from the cloud in progress (not asked again until it is done). */
  private fetching: string | null = null;
  private lastStateSentAtMs = 0;
  private stateTimer: NodeJS.Timeout | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private relayTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private lastJournalRequestMs = 0;
  /** The `fromSeq` of the last journal request sent. */
  private lastJournalFrom = 0;
  private lastStatusWriteMs = 0;
  private showConnected = false;
  private spotifyWanted = false;
  private readonly spotify: SpotifyLink;
  private running = false;
  /** Phones following the feed, as the cloud last said (null: not known since the cloud came online). */
  private phones: number | null = null;
  private phonesReadAtMs = 0;
  private readingPhones = false;
  /** The online projector screens, as the cloud last said (none since the cloud went). */
  private screens: OnlineScreen[] = [];
  /** The phones' «Avís» as the cloud last said it (`cloud.notice`); null until it does, and while offline. */
  private notice: PhonesNotice | null = null;
  /** The `link.cloud` last sent on the relay socket. */
  private sentLinkCloud = '';
  /** The plan's images: a fetch under way, one more asked for meanwhile (a new plan), and when the last one ended
   * with images still missing (null: none missing), to try those again after mediaRetryMs. */
  private fetchingMedia = false;
  private mediaAgain = false;
  private mediaMissingSinceMs: number | null = null;
  /** The activity log: its uploads and this link's own rows (null without a home). */
  private readonly activity: ActivityUpload | null;
  private readonly activityLog: ActivityLog | null;
  /** fetchGame: this link only copies the cloud's current Game, and these are the Game's entries so far. */
  private copying: { entries: unknown[]; end: (copied: boolean) => void } | null = null;
  /** When the cloud's socket last closed after being open (for cloud.connected's msOffline). */
  private cloudDroppedAtMs: number | null = null;
  /** Journal entries waiting for the cloud since (upload.lagged), and whether that was written. */
  private laggingSinceMs: number | null = null;
  private lagWritten = false;

  constructor(options: LinkOptions) {
    this.options = {
      log: (line) => console.log(line),
      now: Date.now,
      random: Math.random,
      reconnectFirstMs: LINK.reconnectFirstMs,
      reconnectCapMs: LINK.reconnectCapMs,
      handshakeTimeoutMs: LINK.handshakeTimeoutMs,
      pingEveryMs: LINK.pingEveryMs,
      pongTimeoutMs: LINK.pongTimeoutMs,
      phonesEveryMs: PHONES_EVERY_MS,
      mediaRetryMs: MEDIA_RETRY_MS,
      home: null,
      activityEveryMs: LINK.activityEveryMs,
      ...options,
    };
    this.spotify = new SpotifyLink(options.relayUrl, (view, ack) => {
      this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.spotify', view, ack, sentAtMs: this.options.now() });
    });
    this.journal = new JournalCopy(options.dataDir);
    this.uploader = new Uploader(this.journal);
    const home = this.options.home;
    this.activityLog = home ? new ActivityLog({ home, src: 'link', log: (line) => this.log(line) }) : null;
    this.activity = home
      ? new ActivityUpload({ dir: path.join(home, 'activity'), acksFile: path.join(options.dataDir, ACTIVITY_ACKS_FILE), log: (line) => this.log(line), everyMs: this.options.activityEveryMs })
      : null;
  }

  start(): void {
    this.running = true;
    this.connectRelay();
    this.connectCloud();
    this.tickTimer = setInterval(() => this.guarded('tick', () => this.tick()), 1000);
  }

  stop(): void {
    this.running = false;
    this.spotify.listen(false);
    for (const timer of [this.stateTimer, this.retryTimer, this.relayTimer]) if (timer) clearTimeout(timer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.relay?.close();
    this.cloud?.close();
  }

  /**
   * Copy the cloud's current Game into this laptop's copy and go, without the relay (the show isn't up yet): true once the
   * copy has it. Its hello names no Game, so the cloud stays on its own; nothing is uploaded.
   */
  async fetchGame(timeoutMs: number): Promise<boolean> {
    const copied = new Promise<boolean>((end) => (this.copying = { entries: [], end }));
    const timer = setTimeout(() => this.copying?.end(false), timeoutMs);
    this.running = true;
    this.connectCloud();
    try {
      return await copied;
    } finally {
      clearTimeout(timer);
      this.stop();
    }
  }

  /** The cloud's answers to fetchGame: the Game's name, then (if this copy has fewer entries) all of it. */
  private onCopyMessage(copying: NonNullable<CloudLink['copying']>, message: CloudMessage): void {
    let gameId: string;
    if (message.type === 'cloud.welcome') {
      if (!message.current) return copying.end(false);
      gameId = message.current.gameId;
      copying.entries = [];
      if (this.journal.contiguous(gameId) < message.current.seq) return this.askForGame(gameId, 1);
    } else if (message.type === 'cloud.journal') {
      gameId = message.gameId;
      copying.entries.push(...message.entries);
      if (!message.done) return;
    } else return;
    try {
      this.journal.adopt(gameId, copying.entries);
      this.log(`cloud: Game ${gameId} copied before the show starts, ${this.journal.contiguous(gameId)} entries; this laptop's is ${this.journal.currentGameId ?? '-'}`);
      copying.end(this.journal.contiguous(gameId) > 0);
    } catch (error) {
      this.log(`cloud: Game ${gameId} couldn't be copied: ${String(error)}`);
      copying.end(false);
    }
  }

  status(): LinkStatus {
    const gameId = this.journal.currentGameId;
    return {
      relay: this.relay?.readyState === WebSocket.OPEN,
      cloud: this.cloudState,
      gameId,
      journalled: gameId ? this.journal.contiguous(gameId) : 0,
      ackSeq: this.uploader.ackSeq,
      consoles: this.consoles,
      commands: this.commands,
      plan: this.plan,
      resume: this.resume,
      pending: this.uploader.pending(),
      uploader: this.uploader.state,
      cloudOrigin: new URL(this.options.cloudUrl.replace(/^ws/, 'http')).origin,
    };
  }

  // ---- the relay -----------------------------------------------------------------------------------------
  private connectRelay(): void {
    if (!this.running) return;
    const ws = new WebSocket(this.options.relayUrl);
    this.relay = ws;
    ws.on('open', () =>
      this.guarded('relay open', () => {
        this.log('relay: connected');
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'hello', role: 'cloud', clientId: this.options.clientId }));
        this.requestJournal(this.nextWanted());
        // The relay dropped the cloud's consoles with the old socket.
        if (this.consoleIds.length > 0) this.sendConsoleIds();
        this.sendLinkCloud(true);
      }),
    );
    ws.on('message', (data) => {
      let message: unknown;
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      this.guarded(`relay ${typeOf(message)}`, () => this.onRelayMessage(message));
    });
    ws.on('close', () => {
      if (this.relay === ws) {
        this.relay = null;
        this.showConnected = false;
        this.spotify.listen(false);
        // Keep the board readable, but withdraw command availability immediately.
        this.latest.clients = { v: PROTOCOL_VERSION, type: 'relay.clients', clients: [] };
        if (this.running) this.forward(this.latest.clients);
      }
      if (!this.running) return;
      this.relayTimer = setTimeout(() => this.connectRelay(), LINK.relayRetryMs);
    });
    ws.on('error', () => ws.close());
  }

  private onRelayMessage(message: unknown): void {
    // The relay's plan changed (maybe Admin saved one on the laptop): the cloud may need it.
    if (message && typeof message === 'object' && (message as { type?: unknown }).type === 'relay.plan') {
      // A restoring show may have had no edition yet when it first received this set.
      this.sendFollowed();
      return this.offerLocalPlan();
    }
    // A console's «Avís» (the relay hands it only to this socket): up to the cloud, which answers with cloud.notice.
    const sounds = readSoundsSet(message);
    if (sounds !== null) return this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.sounds', soundsDefault: sounds, sentAtMs: this.options.now() });
    const notice = readNoticeSet(message);
    if (notice) return this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.notice', notice: notice.text, sentAtMs: this.options.now() });
    // The supervisor's screens and «Identifica», for the cloud's projector pages (the online screens).
    const screens = readScreensMessage(message);
    if (screens) {
      if (screens.type === 'relay.screens') this.latest.screens = screens;
      return this.forward(screens);
    }
    if (!isEvent(message)) return;
    switch (message.type) {
      case 'journal.entry':
        return this.addEntries([message.entry]);
      case 'journal.entries':
        // A show on another Game than this copy's (the show process restarted with --fresh for a new Game: a testReset,
        // «Partida nova») has none of it from where this copy stands, so the answer is empty: ask that Game from 1, once.
        if (message.gameId && message.gameId !== this.journal.currentGameId && message.entries.length === 0 && this.lastJournalFrom !== 1) {
          this.lastJournalRequestMs = 0;
          return this.requestJournal(1);
        }
        return this.addEntries(message.entries);
      case 'relay.clients': {
        // The show page (re)connected: it may have journalled while this link wasn't listening.
        const show = message.clients.some((c) => c.role === 'show');
        if (show && !this.showConnected) {
          this.requestJournal(this.nextWanted());
          this.sendFollowed();
        }
        if (show !== this.showConnected) this.spotify.listen(show && this.spotifyWanted);
        this.showConnected = show;
        this.latest.clients = message;
        break;
      }
      case 'drum':
        this.latest.drum = message;
        break;
    }
    if (shouldForward(message.type, this.consoles)) this.forward(message as ForwardableEvent);
  }

  private addEntries(entries: readonly unknown[]): void {
    const before = this.journal.currentGameId;
    for (const entry of entries) {
      const result = this.journal.add(entry);
      if (result === 'conflict') this.log(`journal: a different entry ${String((entry as JournalEntry).seq)} for the same Game arrived; kept the first`);
      if (result === 'invalid') this.log('journal: ignored an entry that fails its check');
    }
    this.reportJournalCopy();
    const gameId = this.journal.currentGameId;
    if (gameId && gameId !== before) {
      this.log(`journal: Game ${gameId}`);
      this.sendHello(); // the cloud switches to it and says how much it has
    }
    const missing = gameId ? this.journal.firstMissing(gameId) : null;
    if (missing !== null) this.requestJournal(missing);
    this.pump();
  }

  /**
   * The first entry this copy lacks of its current Game. The answer travels to every relay client, so ask only
   * for what is missing; a show page on another Game answers from there, and the hole that leaves is asked for
   * again from 1.
   */
  private nextWanted(): number {
    const gameId = this.journal.currentGameId;
    return gameId ? this.journal.contiguous(gameId) + 1 : 1;
  }

  /** Ask the show for its journal from `fromSeq` (at most every 5 s). */
  private requestJournal(fromSeq: number): void {
    const now = this.options.now();
    if (this.relay?.readyState !== WebSocket.OPEN || now - this.lastJournalRequestMs < 5000) return;
    this.lastJournalRequestMs = now;
    this.lastJournalFrom = fromSeq;
    this.relay.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'cmd', cmd: 'getJournal', reqId: newReqId('link'), fromSeq }));
  }

  // ---- the cloud -----------------------------------------------------------------------------------------
  private connectCloud(): void {
    if (!this.running || this.cloudState === 'replaced') return;
    this.cloudState = 'connecting';
    const ws = new WebSocket(this.options.cloudUrl, { headers: { ...this.options.cloudHeaders, [LINK_ATTEMPT_HEADER]: `${this.run}.${++this.connections}` }, handshakeTimeout: this.options.handshakeTimeoutMs });
    this.cloud = ws;
    ws.on('open', () =>
      this.guarded('cloud open', () => {
        this.cloudOpenedAtMs = this.options.now();
        this.heardCloud(ws);
        this.cloudState = 'online';
        this.log('cloud: connected');
        this.row({ kind: 'cloud.connected', attempt: this.cloudAttempt, msOffline: this.cloudDroppedAtMs === null ? null : this.cloudOpenedAtMs - this.cloudDroppedAtMs });
        this.sendHello();
        if (this.copying) return;
        this.sendLinkCloud();
        void this.readPhones();
      }),
    );
    ws.on('pong', () => this.heardCloud(ws));
    ws.on('message', (data) => {
      this.heardCloud(ws);
      let message: unknown;
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      const ping = readClockPing(message);
      if (ping && ws === this.cloud) {
        this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.ping', echoMs: ping.sentMs, sentAtMs: this.options.now() });
        return;
      }
      if (isCloudMessage(message)) this.guarded(`cloud ${message.type}`, () => this.onCloudMessage(message));
    });
    ws.on('unexpected-response', (_request, response) => {
      // 503: the cloud couldn't take the laptop now (its alarm or «online» wasn't saved: a day its writes are refused, or a
      // GameRoom call that failed); nothing changed there. Anything else is Access's answer.
      this.log(
        response.statusCode === 503
          ? 'cloud: refused for now with HTTP 503 (the cloud could not take the laptop: maybe its writes are refused today); retrying'
          : `cloud: refused with HTTP ${response.statusCode} (check the Access service token)`,
      );
      ws.terminate();
    });
    ws.on('close', (code, reason) => {
      this.guarded('cloud close', () => {
        if (this.cloudOpenedAtMs) {
          this.cloudDroppedAtMs = this.options.now();
          this.row({ kind: 'cloud.dropped', code, msOnline: this.cloudDroppedAtMs - this.cloudOpenedAtMs });
        }
        this.forgetCloud(ws, code);
      });
      this.retryCloud(code, reason);
    });
    ws.on('error', () => {
      // 'close' follows
    });
  }

  private heardCloud(ws: WebSocket): void {
    if (ws !== this.cloud) return;
    this.cloudHeardAtMs = this.options.now();
    this.cloudPingedAtMs = null;
  }

  /** An open socket on a line that died says nothing, not even that it closed: ask, and give it up when no answer comes. */
  private checkCloudLine(now: number): void {
    const ws = this.cloud;
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (this.cloudPingedAtMs === null) {
      if (now - this.cloudHeardAtMs < this.options.pingEveryMs) return;
      this.cloudPingedAtMs = now;
      ws.ping();
    } else if (now - this.cloudPingedAtMs >= this.options.pongTimeoutMs) {
      this.log(`cloud: no answer for ${((now - this.cloudHeardAtMs) / 1000).toFixed(0)} s: the line is dead, connecting again`);
      ws.terminate(); // 'close' follows
    }
  }

  /** The cloud's socket closed: what the cloud told this connection is gone with it. */
  private forgetCloud(ws: WebSocket, code: number): void {
    if (this.cloud === ws) this.cloud = null;
    this.uploader.disconnected();
    this.activity?.disconnected();
    // Those consoles are gone until the cloud says otherwise (its next cloud.consoles, after the welcome).
    this.tablets = undefined;
    this.spotifyWanted = false;
    this.spotify.listen(false);
    if (this.consoleIds.length > 0) this.keepConsoleIds([]);
    this.cloudPlan = null;
    this.offeredPlanAtMs = null;
    this.plansOffered.clear();
    this.fetching = null; // a fetch cut off is asked again after the next welcome
    this.phones = null;
    this.screens = [];
    this.notice = null;
    this.cloudState = code === CLOSE.replaced ? 'replaced' : 'offline';
    this.sendLinkCloud();
  }

  /**
   * Connect again with the backoff, unless another laptop took over (or the link stopped). Never skipped by a failure
   * above. A connection up LINK.stableAfterMs or more starts the waits again, except one the cloud cut for flooding
   * (FLOOD_CLOSE: this link sent far more than it ever does, a loop): that one waits at least attempt
   * FLOOD_MIN_ATTEMPT's backoff, however long it was up, since back within a second the loop would only be cut again.
   * Any other code (TRY_AGAIN_CLOSE among them) keeps the normal quick retry.
   */
  private retryCloud(code: number, reason: Buffer): void {
    if (code === CLOSE.replaced) {
      this.cloudState = 'replaced';
      this.log('cloud: another laptop took over; this link stops uploading (restart it to take over again)');
      this.copying?.end(false);
      return;
    }
    this.cloudState = 'offline';
    if (!this.running) return;
    if (code === FLOOD_CLOSE) this.cloudAttempt = Math.max(this.cloudAttempt, FLOOD_MIN_ATTEMPT);
    else if (this.cloudOpenedAtMs && this.options.now() - this.cloudOpenedAtMs >= LINK.stableAfterMs) this.cloudAttempt = 0;
    this.cloudOpenedAtMs = 0;
    const delay = reconnectDelayMs(this.cloudAttempt++, this.options.random, this.options.reconnectFirstMs, this.options.reconnectCapMs);
    this.retryTimer = setTimeout(() => this.connectCloud(), delay);
    this.log(`cloud: closed (${code}${reason.length ? ` ${String(reason)}` : ''}); retrying in ${(delay / 1000).toFixed(1)} s`);
  }

  private onCloudMessage(message: CloudMessage): void {
    if (this.copying) return this.onCopyMessage(this.copying, message);
    const now = this.options.now();
    switch (message.type) {
      case 'cloud.followed':
        this.followed = message;
        return this.sendFollowed();
      case 'cloud.welcome':
        this.followed = null;
        this.log(`cloud: edition ${message.edition}, Game ${message.gameId ?? '(none)'} at entry ${message.ackSeq}`);
        this.sendUpload(this.uploader.welcome(message.gameId, message.ackSeq, now));
        this.fetchIfBehind(message.gameId, message.current);
        return this.resendLatest(now);
      case 'cloud.ack':
        return this.sendUpload(this.uploader.ack(message.gameId, message.ackSeq, now));
      case 'cloud.need':
        return this.sendUpload(this.uploader.need(message.gameId, message.fromSeq, now));
      case 'cloud.conflict':
        this.uploader.stop(`the cloud has a different entry ${message.seq} for Game ${message.gameId}`);
        this.log(`cloud: CONFLICT at entry ${message.seq}: ${message.detail}. Uploads stopped; resume this Game by hand (docs/deploy-plan.md)`);
        return;
      case 'cloud.refused':
        // An older cloud that doesn't know link.activity: the activity upload says so once and stops for this connection.
        if (message.seq === null && this.activity?.refused(message.detail)) return;
        this.log(`cloud: refused: ${message.detail}`);
        if (message.seq !== null) this.uploader.stop(`the cloud refused entry ${message.seq}: ${message.detail}`);
        return;
      case 'cloud.spotify':
        void this.spotify.control(message.control);
        return;
      case 'cloud.command':
        // A console's command, checked by the cloud: the relay hands it to the show, which checks it again.
        if (this.relay?.readyState === WebSocket.OPEN) {
          this.relay.send(JSON.stringify(message.command));
          this.commands += 1;
        }
        return;
      case 'cloud.plan':
        return this.keepPlan(message.plan, message.savedAtMs, now);
      case 'cloud.journal':
        this.addEntries(message.entries);
        if (message.done) {
          if (this.fetching === message.gameId) this.fetching = null;
          this.log(`cloud: Game ${message.gameId} copied from the cloud up to entry ${this.journal.contiguous(message.gameId)}`);
        }
        return;
      case 'cloud.resume':
        this.resume = { gameId: message.gameId, seq: message.seq };
        this.fetching = message.gameId; // its journal follows
        this.writeFile('resume.json', { gameId: message.gameId, seq: message.seq, by: message.by, atMs: message.nowMs });
        this.log(`cloud: MANUAL RESUME of Game ${message.gameId} at entry ${message.seq} (asked by ${message.by})`);
        return;
      case 'cloud.screens':
        this.screens = readOnlineScreens(message.screens);
        return this.sendLinkCloud();
      case 'cloud.notice':
        this.notice = { text: typeof message.notice === 'string' ? message.notice : null, ...(typeof message.soundsDefault === 'boolean' ? { soundsDefault: message.soundsDefault } : {}) };
        return this.sendLinkCloud();
      case 'cloud.activityAck':
        this.activity?.ack(message, now);
        return this.pumpActivity();
      case 'cloud.consoles': {
        const before = this.consoles;
        this.consoles = message.count;
        this.tablets = message.tablets;
        this.spotifyWanted = message.spotify === true && (message.tablets ?? 0) > 0;
        this.spotify.listen(this.showConnected && this.spotifyWanted);
        this.sendLinkCloud();
        if (before === 0 && message.count > 0 && this.latestState) this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.event', event: this.latestState, sentAtMs: now } as LinkEvent);
        if (before !== message.count) this.log(`cloud: ${message.count} console(s) through the cloud`);
        if (Array.isArray(message.ids)) this.keepConsoleIds(message.ids, Array.isArray(message.tabletIds) ? message.tabletIds : []);
        return;
      }
    }
  }

  /** A new cloud connection: the latest state, client list, drum snapshot and screens, so its pages need not wait for the next. */
  private resendLatest(now: number): void {
    for (const event of [this.latestState, this.latest.clients, this.latest.drum, this.latest.screens]) {
      if (event) this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.event', event, sentAtMs: now } as LinkEvent);
    }
  }

  /** The cloud's consoles changed: keep the list and hand it to the relay (protocol `cloud.consoles`; it checks the ids). */
  private keepConsoleIds(ids: readonly string[], tablets: readonly string[] = []): void {
    const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
    if (same(ids, this.consoleIds) && same(tablets, this.tabletIds)) return;
    this.consoleIds = [...ids];
    this.tabletIds = [...tablets];
    this.sendConsoleIds();
  }

  private sendFollowed(): void {
    if (this.followed && this.relay?.readyState === WebSocket.OPEN) this.relay.send(JSON.stringify(this.followed));
  }

  private sendConsoleIds(): void {
    if (this.relay?.readyState === WebSocket.OPEN) this.relay.send(JSON.stringify(cloudConsolesMessage(this.consoleIds, this.tabletIds)));
  }

  /** Online, the phones on the feed, the online screens and the phones' «Avís», to the relay for its consoles and the supervisor (protocol
   * `link.cloud`): on a change, or `again`. */
  private sendLinkCloud(again = false): void {
    if (this.relay?.readyState !== WebSocket.OPEN) return;
    const text = JSON.stringify(linkCloudMessage({ online: this.cloudState === 'online', phones: this.phones, tablets: this.tablets, screens: this.screens, ...(this.notice ? { notice: this.notice } : {}) }));
    if (!again && text === this.sentLinkCloud) return;
    this.sentLinkCloud = text;
    this.relay.send(text);
  }

  /** The phones following the feed now, from the cloud's /api/stats (the laptop's token may read it). A failed read keeps
   * the last count; it goes with the connection. */
  private async readPhones(): Promise<void> {
    if (this.readingPhones || this.cloudState !== 'online') return;
    this.readingPhones = true;
    this.phonesReadAtMs = this.options.now();
    try {
      const base = this.options.cloudUrl.replace(/^ws/, 'http').replace(/\/ws\/show$/, '');
      const res = await fetch(`${base}/api/stats`, { headers: this.options.cloudHeaders, signal: AbortSignal.timeout(LINK.mediaFetchTimeoutMs) });
      const stats: unknown = res.ok ? await res.json() : null;
      const phones = stats && typeof stats === 'object' ? (stats as { phonesConnected?: unknown }).phonesConnected : undefined;
      if (this.cloudState === 'online' && Number.isInteger(phones) && (phones as number) >= 0) {
        this.phones = phones as number;
        this.sendLinkCloud();
      }
    } catch {
      // Unreachable for a moment: the next read tries again.
    } finally {
      this.readingPhones = false;
    }
  }

  /** Keep the cloud's plan on disk, for the laptop's screens with no internet; then settle a local plan. */
  private keepPlan(plan: StoredPlan['plan'], savedAtMs: number | null, now: number): void {
    const stored: StoredPlan = { savedAtMs: savedAtMs ?? 0, plan };
    this.cloudPlan = stored;
    if (this.writeFile(CLOUD_PLAN_FILE, stored)) {
      const title = plan ? plan.title : '(none)';
      if (this.plan?.title !== title) this.log(`cloud: Game plan "${title}" kept in ${path.join(this.options.dataDir, CLOUD_PLAN_FILE)}`);
      this.plan = { title, receivedAtMs: now };
    }
    this.settleLocalPlan();
    this.offerLocalPlan();
    if (plan) void this.fetchPlanMedia();
  }

  /**
   * Admin's images the cloud's plan uses, copied for the relay (plan-media.ts): on every cloud.plan, and again every
   * mediaRetryMs while one couldn't be fetched (tick). One fetch at a time; a plan that comes meanwhile is fetched next.
   */
  private async fetchPlanMedia(): Promise<void> {
    if (this.fetchingMedia) {
      this.mediaAgain = true;
      return;
    }
    this.fetchingMedia = true;
    try {
      do {
        this.mediaAgain = false;
        this.mediaMissingSinceMs = null;
        const plan = this.cloudPlan?.plan;
        if (!plan) return;
        const base = this.options.cloudUrl.replace(/^ws/, 'http').replace(/\/ws\/show$/, '');
        const { failed } = await fetchPlanMedia(plan, { base, headers: this.options.cloudHeaders, dataDir: this.options.dataDir, log: (line) => this.log(line) });
        this.mediaMissingSinceMs = failed > 0 ? this.options.now() : null;
      } while (this.mediaAgain);
    } catch (error) {
      this.log(`cloud: the plan's images weren't copied: ${String(error)}`);
      this.mediaMissingSinceMs = this.options.now();
    } finally {
      this.fetchingMedia = false;
    }
  }

  /**
   * After the cloud answered a local plan sent up: it kept it (the same plan comes back) or kept a newer one of
   * its own. Either way the cloud's copy now stands for that save and the laptop's screens follow it. Kept: the local
   * file goes. Not kept: it is moved aside as local-plan.dropped-<time>.json (D631), never deleted, so an offline
   * evening's edits can still be brought back by hand. A newer local save made meanwhile stays, and goes up next.
   */
  private settleLocalPlan(): void {
    if (this.offeredPlanAtMs === null) return;
    const offered = this.offeredPlanAtMs;
    this.offeredPlanAtMs = null;
    const file = path.join(this.options.dataDir, LOCAL_PLAN_FILE);
    const local = readStoredPlan(file);
    if (!local || local.savedAtMs !== offered) return;
    const kept = JSON.stringify(local.plan) === JSON.stringify(this.cloudPlan?.plan ?? null);
    if (kept) {
      this.log('cloud: took the Game plan saved on this laptop');
      try {
        fs.rmSync(file, { force: true });
      } catch (error) {
        this.log(`could not remove ${file}: ${String(error)}`);
      }
      return;
    }
    const aside = path.join(this.options.dataDir, droppedPlanFile(this.options.now()));
    try {
      fs.renameSync(file, aside);
      this.log(`cloud: kept its newer Game plan; this laptop's save "${local.plan?.title ?? ''}" is kept aside as ${aside}`);
    } catch (error) {
      this.log(`cloud: kept its newer Game plan; could not move ${file} aside: ${String(error)}`);
    }
  }

  /** Send up a plan saved on the laptop's network, if it differs from the cloud's and may be newer (the cloud decides). */
  private offerLocalPlan(): void {
    if (this.cloud?.readyState !== WebSocket.OPEN || !this.cloudPlan || this.offeredPlanAtMs !== null) return;
    const local = readStoredPlan(path.join(this.options.dataDir, LOCAL_PLAN_FILE));
    if (!local?.plan || JSON.stringify(local.plan) === JSON.stringify(this.cloudPlan.plan)) return;
    // Answered once on this connection already: the cloud's answer stands (the next connection may offer it again).
    if (this.plansOffered.has(local.savedAtMs)) return;
    this.plansOffered.add(local.savedAtMs);
    this.offeredPlanAtMs = local.savedAtMs;
    this.log(`cloud: sending up the Game plan "${local.plan.title}" saved on this laptop`);
    this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.plan', plan: local.plan, savedAtMs: local.savedAtMs, sentAtMs: this.options.now() } satisfies LinkPlan);
  }

  /** Write a JSON file in the data folder whole, then rename it, so a reader never sees half a file. */
  private writeFile(name: string, value: unknown): boolean {
    const file = path.join(this.options.dataDir, name);
    try {
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`, { flush: true });
      fs.renameSync(`${file}.tmp`, file);
      return true;
    } catch (error) {
      this.log(`could not write ${file}: ${String(error)}`);
      return false;
    }
  }

  /**
   * After a welcome: if the cloud's current Game is ahead of this copy (a new laptop, or entries another laptop
   * wrote), fetch the rest. Only for the Game this link is on, or when it has none yet, never over another Game.
   */
  private fetchIfBehind(helloGameId: string | null, current: { gameId: string; seq: number } | null): void {
    if (!current || this.fetching === current.gameId) return;
    if (helloGameId !== null && helloGameId !== current.gameId) return;
    const have = this.journal.contiguous(current.gameId);
    if (current.seq <= have) return;
    this.fetching = current.gameId;
    this.log(`cloud: the cloud has Game ${current.gameId} up to entry ${current.seq}, this laptop up to ${have}: fetching`);
    this.askForGame(current.gameId, have + 1);
  }

  private askForGame(gameId: string, fromSeq: number): void {
    this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.fetch', gameId, fromSeq, sentAtMs: this.options.now() });
  }

  private sendHello(): void {
    const gameId = this.copying ? null : this.journal.currentGameId;
    this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.hello', clockSync: true, clientId: this.options.clientId, gameId, lastSeq: gameId ? this.journal.contiguous(gameId) : 0, sentAtMs: this.options.now() });
  }

  private pump(): void {
    this.sendUpload(this.uploader.next(this.options.now()));
  }

  private sendUpload(upload: { gameId: string; entries: JournalEntry[] } | null): void {
    if (upload) this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.journal', gameId: upload.gameId, entries: upload.entries, sentAtMs: this.options.now() });
  }

  /** A live event: sent now, except `state`, which goes at most every LINK.stateEveryMs (the latest wins). */
  private forward(event: ForwardableEvent): void {
    if (event.type !== 'state') {
      this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.event', event, sentAtMs: this.options.now() } as LinkEvent);
      return;
    }
    this.latestState = event;
    if (this.stateTimer) return;
    const wait = Math.max(0, this.lastStateSentAtMs + LINK.stateEveryMs - this.options.now());
    this.stateTimer = setTimeout(() => {
      this.stateTimer = null;
      this.lastStateSentAtMs = this.options.now();
      if (this.latestState) this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.event', event: this.latestState, sentAtMs: this.lastStateSentAtMs } as LinkEvent);
    }, wait);
  }

  private sendCloud(message: LinkMessage): void {
    if (this.cloud?.readyState !== WebSocket.OPEN) return; // offline: the journal waits on disk, live events are stale anyway
    this.cloud.send(JSON.stringify(message));
    this.lastSentAtMs = this.options.now();
  }

  /**
   * The next batch of the activity log, if any is due: only while the cloud is online and no journal upload waits (the
   * journal always goes first; activity-upload.ts paces the rest).
   */
  private pumpActivity(): void {
    if (!this.activity || this.cloud?.readyState !== WebSocket.OPEN) return;
    const rows = this.activity.next(this.options.now(), this.uploader.busy());
    if (rows) this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.activity', rows, sentAtMs: this.options.now() });
  }

  /** One of this link's own activity rows (never throws; nothing without a home). */
  private row(fields: { kind: string } & Record<string, unknown>): void {
    this.activityLog?.write({ ...fields, gameId: this.journal.currentGameId });
  }

  /** upload.lagged once journal entries waited LINK.uploadLaggedMs for the cloud, and upload.caughtUp when none wait again. */
  private watchLag(now: number): void {
    const pending = this.uploader.pending();
    if (pending === 0) {
      if (this.lagWritten && this.laggingSinceMs !== null) this.row({ kind: 'upload.caughtUp', msLagged: now - this.laggingSinceMs });
      this.laggingSinceMs = null;
      this.lagWritten = false;
      return;
    }
    this.laggingSinceMs ??= now;
    if (this.lagWritten || now - this.laggingSinceMs < LINK.uploadLaggedMs) return;
    this.lagWritten = true;
    this.row({ kind: 'upload.lagged', pending, waitingMs: now - this.laggingSinceMs, cloud: this.cloudState, uploader: this.uploader.state.kind });
  }

  /** Every second: resend an unanswered upload, keep the connection known to be alive, and (every 5 s) write
   * `<dataDir>/status.json` for the preflight, which must not connect as a second laptop to find out. */
  private tick(): void {
    this.checkCloudLine(this.options.now());
    this.spotify.poll();
    this.pump();
    this.pumpActivity();
    const now = this.options.now();
    this.watchLag(now);
    // A hole in the journal copy (the show page wrote entries before this link heard them) is asked for again
    // until it's filled: a request skipped by the 5-second limit isn't lost, so the cloud never waits for the
    // next entry to catch up (it used to miss a round's intro at the start of a Game).
    const gameId = this.journal.currentGameId;
    const missing = gameId ? this.journal.firstMissing(gameId) : null;
    if (missing !== null) this.requestJournal(missing);
    if (now - this.lastStatusWriteMs >= 5000) {
      this.lastStatusWriteMs = now;
      this.writeFile('status.json', { ...this.status(), updatedAtMs: now });
    }
    if (this.cloud?.readyState === WebSocket.OPEN && now - this.lastSentAtMs >= LINK.keepaliveMs) {
      this.sendCloud({ v: PROTOCOL_VERSION, type: 'link.ping', sentAtMs: now });
    }
    if (this.cloudState === 'online' && now - this.phonesReadAtMs >= this.options.phonesEveryMs) void this.readPhones();
    if (this.cloudState === 'online' && this.mediaMissingSinceMs !== null && now - this.mediaMissingSinceMs >= this.options.mediaRetryMs) void this.fetchPlanMedia();
  }

  /**
   * Run a handler so that nothing it throws ends the process (a supervisor restarting the link would meet the same message
   * again, forever): the first failure of each kind is logged with its stack, then at most once a minute with a count.
   */
  private guarded(kind: string, run: () => void): void {
    try {
      run();
    } catch (error) {
      const now = this.options.now();
      const seen = this.failures.get(kind);
      if (!seen) {
        this.failures.set(kind, { loggedAtMs: now, since: 0 });
        this.log(`ERROR in ${kind} (the link carries on): ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
        return;
      }
      seen.since += 1;
      if (now - seen.loggedAtMs < FAILURE_LOG_EVERY_MS) return;
      this.log(`ERROR in ${kind} again, ${seen.since} times in the last ${Math.round((now - seen.loggedAtMs) / 1000)} s: ${error instanceof Error ? error.message : String(error)}`);
      seen.loggedAtMs = now;
      seen.since = 0;
    }
  }

  /**
   * The journal copy on disk (journal-copy.ts): while the disk refuses it, said loudly at once and then every minute
   * (the uploads go on from memory, and each new entry tries the disk again), and said again once it is back.
   */
  private reportJournalCopy(): void {
    const error = this.journal.writeError;
    const now = this.options.now();
    if (error === null) {
      if (this.journalCopyFailingSaidAtMs !== null) this.log('journal: the copy on disk is complete again');
      this.journalCopyFailingSaidAtMs = null;
      return;
    }
    if (this.journalCopyFailingSaidAtMs !== null && now - this.journalCopyFailingSaidAtMs < FAILURE_LOG_EVERY_MS) return;
    this.journalCopyFailingSaidAtMs = now;
    this.log(
      `JOURNAL COPY NOT ON DISK (${error}): ${this.journal.unwrittenCount} entries kept in memory only, still uploaded to the cloud. ` +
        `Free some disk space or fix the folder's permissions (${path.join(this.options.dataDir, 'journal')}); every new entry tries again`,
    );
  }

  private log(line: string): void {
    this.options.log(`[cloud-link] ${line}`);
  }
}

/** A handler failure of the same kind is logged at most this often. */
/**
 * The attempt a FLOOD_CLOSE puts the cloud's backoff at, at least: with LINK's 1 s doubling, a wait of up to 30 s (the
 * cap, 15 s on average), so a looping link comes back a few times a minute, not every second.
 */
export const FLOOD_MIN_ATTEMPT = 5;

const FAILURE_LOG_EVERY_MS = 60_000;

/** A message's type, for naming a failure. */
function typeOf(message: unknown): string {
  const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
  return typeof type === 'string' ? type.slice(0, 40) : 'message';
}

/**
 * Before a show that continues a Game boots («Continua la partida», apps/mac/supervisor): the cloud's current Game in
 * `dataDir`, where the engine looks for it. The engine picks its Game once, as it boots, and the link only starts after it,
 * so on a spare laptop the Game wouldn't be there: an empty one started, and its link made it the cloud's. False when the
 * cloud didn't answer within `timeoutMs`, or has no Game.
 */
export function fetchCloudGame(options: Pick<LinkOptions, 'cloudUrl' | 'cloudHeaders' | 'dataDir' | 'clientId' | 'log'>, timeoutMs: number): Promise<boolean> {
  return new CloudLink({ ...options, relayUrl: '' }).fetchGame(timeoutMs);
}
