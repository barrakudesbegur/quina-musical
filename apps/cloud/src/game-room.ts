// The GameRoom: one Durable Object per edition, the cloud's source of truth for the Game (ADR 0003). It keeps
// every Game's journal in SQLite plus ONE snapshot row (the current Game's record and the public state), takes
// the show laptop's uploads, and feeds the players' phones. I/O only: what to accept and what phones may see
// is decided by the pure modules in domain/ and feed/.
//
// WebSockets use the Hibernation API, so idle phones cost nothing. Phones confirm the Game they follow and send a `phone.qrOpened` when one opens a
// printed QR (protocol phone.ts: one activity row each, U303); the laptop sends its
// journal, a few live events and a keepalive. An alarm notices a laptop that went silent. Consoles (C2) speak the
// relay protocol on /ws/console: their commands go to the laptop link, the show's events come back to them. The online
// projector screens (D300, the plan's M6) speak it on /ws/projector as role `drum`, public, and hear only what a projector
// draws (protocol projectorMessage, the relay's too); they send nothing but their hello and their clock's pings.
//
// SQLite: `journal` (game_id, seq) → canonical entry JSON, `snapshot` (one row), and `projector` (the latest drum
// snapshot and screens, for a projector page that arrives after a hibernation). On wake the GameRoom reads
// the snapshot only; it reads a Game's history back only to switch to another Game or to export. `activity` keeps the
// activity log (tools/activity/README.md, domain/activity.ts): the laptop's uploaded rows and the cloud's own, never read
// by the night, given back by GET /api/activity.
import { DurableObject } from 'cloudflare:workers';
import {
  checkActivityRow,
  type ReviewHookRow,
  type ReviewState,
  DEFAULT_SIDE,
  type ActivityRow,
  NOTICE_SET_TYPE,
  PHONE_MESSAGES,
  PROTOCOL_VERSION,
  noticeNowMessage,
  readNoticeSet,
  readSoundsSet,
  checkCommand,
  checkGamePlan,
  isScreenClientId,
  makeCommand,
  projectorMessage,
  readClockPing,
  publicPlan,
  revealedRounds,
  formatResumeToken,
  recordInPlay,
  emptyRecord,
  extendJournal,
  gameStand,
  replayJournal,
  type ClockPong,
  type CommandRejected,
  type GamePlan,
  type PublicPlan,
  type GameRecord,
  type GameStand,
  type IncomingEvent,
  type JournalEntry,
  type RelayClients,
  type RelayPlan,
  type ResumeToken,
} from '@quina/protocol';
import { hookRowOf, reviewStateOf, reviewHookWrite, reviewNoteWrite, type ReviewAnswer } from './domain/review.ts';
import type { AccessEnv } from './access.ts';
import type { EditionExport, GameSummary, MediaItem, MediaSave, PhonesNow, PlanHistoryItem, PlanSave, ResumeResult, RoomStats, SettingSave } from './api.ts';
import type { RoomBackup } from './domain/backups.ts';
import { historyItem, keepsReplaced, planSaver, thinnedHistory, type PlanVersion } from './domain/plan-versions.ts';
import { CLOUD } from './config.ts';
import { clockEstimate, feedClock, finishProbe, startProbe, type FeedClock } from '../../../packages/rules/feed-clock.ts';
import { nextClockOffset, toCloudMs } from './domain/clock.ts';
import { flaggedDecisions } from './domain/flags.ts';
import { journalledVolumes, keepingVolumes, refreshFactoryMix, withVolumes } from './domain/volumes.ts';
import { readSpotifyControl } from '@quina/protocol';
import { cloudConsoleIds, isConsoleRole, isLaptopOnlyCommand, mergedClients, onlineScreens, stampCloudCommand, type ConsoleRole } from './domain/consoles.ts';
import { UsageCounter, usageReport, type DailyUsage, type UsageReport } from './domain/usage.ts';
import { WRITE_GUARD, WriteGuard, statementOf, type Statement, type WriteGuardState } from './domain/write-guard.ts';
import { FLOOD_CLOSE, MessageRate, floodReason, type CappedRole } from './domain/rate-cap.ts';
import { TRY_AGAIN_CLOSE } from './domain/close-codes.ts';
import { ingest } from './domain/ingest.ts';
import {
  ACTIVITY_INSERT,
  activityColumns,
  activityPageSql,
  actorOf,
  CloudActivityLog,
  consoleLabel,
  formatActivityCursor,
  newActivitySessionId,
  PhoneGauge,
  qrOpenedFields,
  readActivityBatch,
  readPhoneMessage,
  type ActivityActor,
  type ActivityPage,
  type ActivityQuery,
  type CloudActivityFields,
} from './domain/activity.ts';
import { ServedBuild } from './domain/served-build.ts';
import { breakOfRecord, projectEntry, projectEvent, type ProjectionContext } from './domain/projection.ts';
import {
  applyPublic,
  emptyPublicState,
  newGamePublicState,
  parseCardsParam,
  type PublicChange,
  type PublicDelta,
  type PublicSnapshot,
  type PublicState,
} from '@quina/protocol';
import { CLOSE, checkLinkMessage, LINK_ATTEMPT_HEADER, readLinkAttempt, type CloudConsoles, type CloudMessage, type CloudScreens, type ForwardableEvent, type LinkActivity, type LinkAttempt, type LinkEvent, type LinkFetch, type LinkHello, type LinkJournal, type LinkNotice, type LinkPlan } from './link-protocol.ts';
import type { LinkAnswer, LinkSave, OrderingStatus } from './ordering/api.ts';
import { devHostsOf } from './ordering/link.ts';
import { PublicConfigStore } from './ordering/public-config-store.ts';
import { OrderingRoom, type OrderingEnv } from './ordering/room.ts';
import { vapidSigner } from './ordering/hooks-route.ts';
import { queuedLandings, sendSongPush, siteOrigin, SongPushRoom } from './ordering/song-pushes.ts';
import { SongLinkStore } from './ordering/song-links.ts';
import { comandesSecret } from './ordering/secrets.ts';

/** The header the Worker sets to tell the GameRoom who connected (after Access); never taken from a client. */
export const IDENTITY_HEADER = 'x-quina-identity';

const SCHEMA_VERSION = 1;

/**
 * One step of the SQLite schema: a table, or a column added to one later, and the DDL that makes it. Every step is
 * idempotent, and whether it is there is read (sqlite_master, PRAGMA table_info), never assumed: a wake whose schema is
 * current runs no DDL and writes nothing, so on a day when Cloudflare refuses writes the GameRoom still wakes, and
 * phones, /api/ping and the plan's reads still work. A new step goes at the end.
 */
interface SchemaStep {
  table: string;
  /** A column added to `table` after it was made; absent for the table itself. */
  column?: string;
  sql: string;
}

const SCHEMA_STEPS: readonly SchemaStep[] = [
  {
    table: 'journal',
    sql: `CREATE TABLE IF NOT EXISTS journal (
      game_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      at_ms REAL NOT NULL,
      kind TEXT NOT NULL,
      entry TEXT NOT NULL,
      PRIMARY KEY (game_id, seq)
    ) WITHOUT ROWID`,
  },
  { table: 'snapshot', sql: 'CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL)' },
  { table: 'media', sql: 'CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, bytes BLOB NOT NULL, at_ms REAL NOT NULL) WITHOUT ROWID' },
  // Added with the JPEG XL pairs: a name for Admin's picker, and each fallback's JXL.
  { table: 'media', column: 'name', sql: 'ALTER TABLE media ADD COLUMN name TEXT' },
  { table: 'media_jxl', sql: 'CREATE TABLE IF NOT EXISTS media_jxl (id TEXT PRIMARY KEY, bytes BLOB NOT NULL, at_ms REAL NOT NULL) WITHOUT ROWID' },
  // Today's usage against the free plan's limits (domain/usage.ts): one row a day, saved now and then.
  { table: 'usage', sql: 'CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID' },
  // The plans saves replaced (setPlan), by their version, thinned by CLOUD.planHistory; rows of at most maxPlanBytes.
  { table: 'plan_history', sql: 'CREATE TABLE IF NOT EXISTS plan_history (saved_at_ms REAL PRIMARY KEY, replaced_at_ms REAL NOT NULL, body TEXT NOT NULL) WITHOUT ROWID' },
  // Added with Admin's «Historial» (D631): who saved it (plan-versions.ts planSaver), null before.
  { table: 'plan_history', column: 'saved_by', sql: 'ALTER TABLE plan_history ADD COLUMN saved_by TEXT' },
  // The projector pages' latest drum snapshot and screens (keepForProjectors): two rows, `drum` and `screens`.
  { table: 'projector', sql: 'CREATE TABLE IF NOT EXISTS projector (key TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID' },
  // Ordering through comandes (ordering/room.ts): each Game's link (`link:<gameId>`) and the card entries' sync (`sync`).
  { table: 'ordering', sql: 'CREATE TABLE IF NOT EXISTS ordering (key TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID' },
  // The song pushes still to send (ordering/song-pushes.ts): one row per fresh landing, written with its journal entry,
  // its cursor the last phone pushed, deleted once every phone has had it.
  {
    table: 'song_push_queue',
    sql: `CREATE TABLE IF NOT EXISTS song_push_queue (
      game_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      card_type TEXT NOT NULL,
      side INTEGER NOT NULL,
      song_id INTEGER NOT NULL,
      at_ms REAL NOT NULL,
      cursor TEXT NOT NULL,
      PRIMARY KEY (game_id, seq)
    ) WITHOUT ROWID`,
  },
  // The activity log (domain/activity.ts): one row per (src, session_id, seq), the row's JSON as it came. No other index
  // (each would be one more row written per row); GET /api/activity pages through it in key order.
  {
    table: 'activity',
    sql: `CREATE TABLE IF NOT EXISTS activity (
      src TEXT NOT NULL,
      session_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      at_ms REAL NOT NULL,
      kind TEXT NOT NULL,
      game_id TEXT,
      row TEXT NOT NULL,
      PRIMARY KEY (src, session_id, seq)
    ) WITHOUT ROWID`,
  },  // The hooks' review and the transition notes (D630, domain/review.ts): append-only, one row per save, never updated or
  // deleted; a song's decision now is its newest row.
  {
    table: 'review_hooks',
    sql: `CREATE TABLE IF NOT EXISTS review_hooks (
      repertoire TEXT NOT NULL,
      id TEXT NOT NULL,
      song_id INTEGER NOT NULL,
      at_ms REAL NOT NULL,
      saved_ms REAL NOT NULL,
      body TEXT NOT NULL,
      restored_from TEXT,
      saved_by TEXT NOT NULL,
      device TEXT NOT NULL,
      version TEXT NOT NULL,
      PRIMARY KEY (repertoire, id)
    ) WITHOUT ROWID`,
  },
  {
    table: 'review_notes',
    sql: `CREATE TABLE IF NOT EXISTS review_notes (
      repertoire TEXT NOT NULL,
      id TEXT NOT NULL,
      saved_ms REAL NOT NULL,
      body TEXT NOT NULL,
      saved_by TEXT NOT NULL,
      device TEXT NOT NULL,
      version TEXT NOT NULL,
      PRIMARY KEY (repertoire, id)
    ) WITHOUT ROWID`,
  },
];

/**
 * The sync KV key holding how many SCHEMA_STEPS this GameRoom's SQLite has: a wake that finds it current reads nothing
 * else. Only a shortcut: without it (the live GameRoom before it, a write of it refused) the schema is read.
 */
export const SCHEMA_STEPS_KEY = 'schemaSteps';

const USAGE_SAVE = 'INSERT INTO usage (day, body) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET body = excluded.body';
const SNAPSHOT_SAVE = 'INSERT INTO snapshot (id, body) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body';
/** Writes the breaker sees that aren't SQL statements: Cloudflare bills each as a row written. */
const ALARM_WRITE: Statement = { key: 'setAlarm', kind: 'essential' };
const SCHEMA_WRITE: Statement = { key: 'KV schemaSteps', kind: 'essential' };
/** A failure of the same kind is logged at most this often (logEvery). */
const LOG_EVERY_MS = 60_000;

interface RoomSnapshot {
  schema: typeof SCHEMA_VERSION;
  /** The current Game's record, or null before the laptop's first Game. */
  game: GameRecord | null;
  /** Distinct numbers seen during detection in this Game. Kept apart from the public feed and the game's own journal
   * so phones can leave before the laptop comes back. Only the laptop can put a card in play. */
  followed?: number[];
  /** The public state and its feed position. */
  feed: { seq: number; state: PublicState };
  /**
   * The edition's whole Game plan, as Admin saved it (the public state carries only what phones may see of it:
   * publicPlan, with the locked rounds' prizes left out). Absent in snapshots from before prize secrecy.
   */
  plan?: GamePlan | null;
  /** When `plan` was saved (cloud clock); absent in snapshots from before it was kept. */
  planSavedAtMs?: number | null;
  /** Who saved `plan` (plan-versions.ts planSaver); absent before D631. */
  planSavedBy?: string | null;
  /** When the volumes last folded into the plan were journalled (cloud clock): an older Game's upload can't undo them. */
  volumesAtMs?: number | null;
}

interface ShowAttachment {
  role: 'show';
  identity: string;
  clientId: string | null;
  connectedAtMs: number;
  lastSeenMs: number;
  clock?: FeedClock;
  /** Cloud − laptop clock, ms (domain/clock.ts). */
  offsetMs: number | null;
  /** Who is on the laptop's relay, as it last said (kept here so it survives hibernation). */
  relayClients: RelayClients['clients'] | null;
  /** Which attempt of which running link this socket is; absent from an older laptop. */
  attempt?: LinkAttempt | null;
}

interface ConsoleAttachment {
  role: 'console';
  identity: string;
  /** From its hello: 'tablet' or 'admin', and its clientId ('Tauleta-3f2a'); null before the hello. */
  consoleRole: ConsoleRole | null;
  clientId: string | null;
  connectedAtMs: number;
}

interface PhoneAttachment {
  role: 'phone';
  followingGame?: string;
  cards: number[];
  connectedAtMs: number;
  /** Its `phone.qrOpened` messages so far (at most PHONE_MESSAGES.qrOpenedPerConnection are kept). */
  qrOpened: number;
}

/** An online projector screen (`/ws/projector`, role `drum`). */
interface ProjectorAttachment {
  role: 'projector';
  /** Its hello's clientId, `screen-N`; null before the hello (it hears nothing until then). */
  screenId: string | null;
  connectedAtMs: number;
}

type Attachment = ShowAttachment | PhoneAttachment | ConsoleAttachment | ProjectorAttachment;
type SocketTag = Attachment['role'];

type RoomEnv = Env & AccessEnv & OrderingEnv;

/**
 * The stored plan as this code reads plans. The snapshot keeps the plan as it was saved, so it goes through
 * checkGamePlan again, which reads every older plan version as the current one (v2's `cardTypes` pick each
 * round's `cardType`), and phones' public plan is derived from it again. That only changes anything after a
 * deploy, which drops every WebSocket anyway, so phones reconnect to the new snapshot. Snapshots from before
 * prize secrecy kept the whole plan in the public state: it's taken from there.
 */
function withCurrentPlan(stored: RoomSnapshot): RoomSnapshot {
  const beforeSecrecy = stored.plan === undefined;
  const saved: unknown = beforeSecrecy ? stored.feed.state.plan : stored.plan;
  const check = saved ? checkGamePlan(saved) : null;
  if (check && !check.ok && !beforeSecrecy) {
    // Never lose Admin's plan to a stricter check: keep it as saved until Admin saves it again.
    console.error(`the stored Game plan no longer passes checkGamePlan, kept as saved: ${check.errors.join('; ')}`);
    return stored;
  }
  const plan = check?.ok ? check.plan : null;
  const revealed = plan ? revealedRounds(plan, stored.game?.prizesRevealed ?? []) : [];
  return { ...stored, plan, feed: { ...stored.feed, state: { ...stored.feed.state, plan: plan ? publicPlan(plan, revealed) : null } } };
}

/** Whether the bytes start like the image type they claim (PNG, JPEG, or JPEG XL as a codestream or a container). */
function isImage(bytes: ArrayBuffer, contentType: string): boolean {
  const b = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  switch (contentType) {
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'image/jxl':
      return starts(0xff, 0x0a) || starts(0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a);
    default:
      return false;
  }
}

export class GameRoom extends DurableObject<RoomEnv> {
  private readonly sql: SqlStorage;
  private room: RoomSnapshot;
  private readonly stats: RoomStats;
  /** The latest drum snapshot and screens for the projector pages, as read from or written to SQLite (keepForProjectors). */
  private readonly projectorKept = new Map<'drum' | 'screens', string | null>();
  /** The show's last `state`, for a console that connects (memory only: after hibernation, its getState asks again). */
  private lastState: string | null = null;
  /** The same state as a projector page has it (protocol projectorMessage), or null with no state. Memory only too. */
  private lastProjectorState: string | null = null;
  /** When a projector page last made the GameRoom ask the show for its state (CLOUD.projectorStateAskMs). */
  private projectorAskedAtMs = Number.NEGATIVE_INFINITY;
  /** When phones last got Horari's timetable (a `schedule` change), cloud clock; memory only (null after hibernation). */
  private scheduleSentAtMs: number | null = null;

  /** Today's usage against the free plan's daily limits (domain/usage.ts), saved now and then. */
  private readonly usage: UsageCounter;
  /** How late the laptop's last journal entry reached the cloud (cloud clock), or null before any. */
  private journalDelayMs: number | null = null;

  /** The write circuit breaker (domain/write-guard.ts): its counts live in memory only, never in SQLite. */
  private readonly writes = new WriteGuard(Date.now(), {
    error: (line) => console.error(line),
    info: (line) => console.log(line),
    // The trip's row, after the statement that tripped it (never inside its transaction), written whatever the breaker says.
    tripped: ({ counted, top }) => queueMicrotask(() => void this.cloudRow({ kind: 'breaker.tripped', counted, top }, true)),
  });
  /** When this GameRoom woke (the cloud's activity rows' monoMs). */
  private readonly wokeAtMs = Date.now();
  /** The cloud's own activity log rows (src 'cloud'): a session per wake. */
  private readonly activityLog = new CloudActivityLog(newActivitySessionId(), this.wokeAtMs);
  /** The phones' gauge, written once a minute while anything is connected (`phones.sampled`). */
  private readonly gauge = new PhoneGauge(Date.now());
  /** Each SQL text as the breaker sees it, parsed once. */
  private readonly statements = new Map<string, Statement>();
  /** The usage counter's saves waiting to be written, by day (saveUsage): never inside a transaction. */
  private readonly unsavedUsage = new Map<string, DailyUsage>();
  private usageSaveQueued = false;
  /** While the usage row is written, nothing counts back into the usage counter (the 30 Nov loop). */
  private savingUsage = false;
  /** The room in memory is newer than its snapshot row: a feed save put off while the breaker is tripped. */
  private snapshotPending = false;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  /** Each socket's incoming messages (domain/rate-cap.ts), memory only. */
  private readonly rates = new WeakMap<WebSocket, MessageRate>();
  /** When each kind of failure was last logged (logEvery). */
  private readonly loggedAtMs = new Map<string, number>();
  /** Ordering through comandes (D401, D403, D404): the Games' links and the card sale windows sent to comandes. */
  private readonly ordering: OrderingRoom;
  /** The song pushes (the user, 4 Dec 2026): a fresh landing pushes to the phones with it on a card in play. */
  private readonly songPushes: SongPushRoom;
  /** The player page's build this deploy serves, for the phones' snapshots (domain/served-build.ts). */
  private readonly served: ServedBuild;
  /** While the alarm runs, the earliest alarm asked for meanwhile (scheduleAlarm): the alarm sets it once at its end. */
  private alarmWanted: number | null = null;
  private inAlarm = false;

  constructor(ctx: DurableObjectState, env: RoomEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.stats = newStats(Date.now());
    this.migrate();
    this.room = this.load();
    const saved = this.rows('SELECT body FROM usage ORDER BY day DESC LIMIT 1')[0];
    this.usage = new UsageCounter(saved ? (JSON.parse(String(saved.body)) as DailyUsage) : null, Date.now(), (u) => this.queueUsageSave(u));
    const configStore = new PublicConfigStore(env.ORDERING_DB);
    this.ordering = new OrderingRoom({
      store: {
        read: (key) => {
          const row = this.rows('SELECT body FROM ordering WHERE key = ?', key)[0];
          return row ? String(row.body) : null;
        },
        write: (key, body) => void this.rows('INSERT INTO ordering (key, body) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET body = excluded.body', key, body),
      },
      game: () => this.room.game,
      plan: () => this.room.plan ?? null,
      fetchAsset: (path) => this.env.ASSETS.fetch(new URL(path, 'https://assets.local')),
      fetch: (input, init) => fetch(input, init),
      secret: (environment, kind) => comandesSecret(this.env, environment, kind),
      devHosts: () => devHostsOf(this.env),
      publishConfig: async (json) => void (await configStore.put(json, Date.now())),
      scheduleAlarm: (atMs) => this.scheduleAlarm(atMs),
      waitUntil: (promise) => this.ctx.waitUntil(promise),
      now: () => Date.now(),
      random: () => Math.random(),
      log: (kind, line) => this.logEvery(kind, line),
    });
    this.songPushes = new SongPushRoom({
      store: new SongLinkStore(env.ORDERING_DB),
      edition: env.EDITION,
      origin: siteOrigin(env.VAPID_SUBJECT),
      fetchAsset: (path) => this.env.ASSETS.fetch(new URL(path, 'https://assets.local')),
      signer: () => vapidSigner(this.env),
      send: sendSongPush,
      queue: {
        pending: () =>
          this.rows('SELECT game_id, seq, card_type, side, song_id, at_ms, cursor FROM song_push_queue ORDER BY at_ms, seq').map((r) => ({
            gameId: String(r.game_id),
            seq: Number(r.seq),
            cardType: String(r.card_type),
            side: Number(r.side),
            songId: Number(r.song_id),
            atMs: Number(r.at_ms),
            cursor: String(r.cursor),
          })),
        advance: (landing, cursor) => void this.rows('UPDATE song_push_queue SET cursor = ? WHERE game_id = ? AND seq = ?', cursor, landing.gameId, landing.seq),
        done: (landing) => void this.rows('DELETE FROM song_push_queue WHERE game_id = ? AND seq = ?', landing.gameId, landing.seq),
      },
      later: () => void this.scheduleAlarm(Date.now()),
      now: () => Date.now(),
      log: (kind, line) => this.logEvery(kind, line),
    });
    this.served = new ServedBuild((path) => this.env.ASSETS.fetch(new URL(path, 'https://assets.local')), () => Date.now());
    const updated = refreshFactoryMix(env.EDITION, this.planSavedAtMs(), this.room.plan);
    if (updated) this.adoptPlan(updated, Date.now(), { keepReplaced: true, by: null });
    // A wake: the phones' /ordering.json goes to D1 if the row is behind (one statement, no row written when it isn't).
    this.ordering.called();
  }

  /** One request into the GameRoom (a WebSocket upgrade, a call from the Worker, an alarm), for today's usage. */
  private counted(): void {
    this.usage?.count('requests', 1, Date.now());
    this.sampleActivity(Date.now());
    // The phones' /ordering.json in D1, again once due after D1 refused it (ordering/room.ts).
    this.ordering.called();
  }

  // ---- connections -------------------------------------------------------------------------------------
  override async fetch(request: Request): Promise<Response> {
    this.counted();
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return text(426, 'expected a WebSocket');
    const url = new URL(request.url);
    if (url.pathname === '/feed') return this.acceptPhone(url);
    if (url.pathname === '/ws/projector') return this.acceptProjector();
    const identity = request.headers.get(IDENTITY_HEADER) ?? 'unknown';
    if (url.pathname === '/ws/show') return this.acceptShow(identity, readLinkAttempt(request.headers.get(LINK_ATTEMPT_HEADER)));
    if (url.pathname === '/ws/console') return this.acceptConsole(identity);
    return text(404, 'not found');
  }

  private async acceptPhone(url: URL): Promise<Response> {
    const cards = parseCardsParam(url.searchParams.get('cards'));
    if (!cards) return text(400, 'cards must be up to 30 card numbers, comma-separated');
    // The snapshot names the player's build this deploy serves: read once per wake (the assets binding, no request).
    await this.served.ensure();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, ['phone']);
    server.serializeAttachment({ role: 'phone', cards, connectedAtMs: Date.now(), qrOpened: 0 } satisfies PhoneAttachment);
    this.send(server, this.snapshotMessage());
    this.stats.phonesAccepted += 1;
    this.gauge.connected();
    this.usage.phones(this.sockets('phone').length, Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * The laptop's socket, accepted only once what watches it is in place: first the silence alarm, then its «online»
   * published. If either fails (writes refused), nothing is accepted and the laptop retries with its backoff; the old
   * laptop stays until then. An «online» published for a socket that then never comes is put right by that alarm.
   */
  private async acceptShow(identity: string, attempt: LinkAttempt | null): Promise<Response> {
    const now = Date.now();
    try {
      if ((await this.ctx.storage.getAlarm()) === null) await this.setAlarm(now + CLOUD.showSilenceMs);
      // After the last wait, so nothing is accepted between this look and the closes below.
      if (attempt && this.sockets('show').some((ws) => this.isLaterAttempt(ws, attempt))) return text(409, 'a later attempt of this link is already connected');
      this.publish([{ kind: 'link', link: { online: true, sinceMs: now } }]);
    } catch (error) {
      this.logEvery('show accept', `a laptop's connection refused, nothing changed (it retries): ${errorText(error)}`);
      return text(503, 'the cloud could not take the laptop now: try again');
    }
    // One laptop at a time: the newest wins (an old socket may be half-open after a network change). A link's own late
    // request is not the newest (LINK_ATTEMPT_HEADER): refused above.
    for (const old of this.sockets('show')) old.close(CLOSE.replaced, 'another laptop connected');
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, ['show']);
    server.serializeAttachment({ role: 'show', identity, clientId: null, connectedAtMs: now, lastSeenMs: now, offsetMs: null, relayClients: null, attempt } satisfies ShowAttachment);
    this.stats.showsAccepted += 1;
    return new Response(null, { status: 101, webSocket: client });
  }

  private isLaterAttempt(ws: WebSocket, attempt: LinkAttempt): boolean {
    const held = (ws.deserializeAttachment() as ShowAttachment).attempt;
    return held?.run === attempt.run && held.n > attempt.n;
  }

  private acceptConsole(identity: string): Response {
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, ['console']);
    server.serializeAttachment({ role: 'console', identity, consoleRole: null, clientId: null, connectedAtMs: Date.now() } satisfies ConsoleAttachment);
    this.stats.consolesAccepted += 1;
    return new Response(null, { status: 101, webSocket: client });
  }

  private acceptProjector(): Response {
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, ['projector']);
    server.serializeAttachment({ role: 'projector', screenId: null, connectedAtMs: Date.now() } satisfies ProjectorAttachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    this.stats.messagesIn += 1;
    this.usage.count('wsMessagesIn', 1, now);
    const attachment = ws.deserializeAttachment() as Attachment;
    if (!this.withinCap(ws, attachment.role, now)) return;
    this.sampleActivity(now);
    try {
      if (attachment.role === 'phone') {
        this.stats.phoneMessagesIn += 1;
        return this.onPhoneMessage(ws, attachment, message, now);
      }
      if (attachment.role === 'console') return this.onConsoleMessage(ws, attachment, message);
      if (attachment.role === 'projector') return this.onProjectorMessage(ws, attachment, message);
      return this.onShowMessage(ws, attachment, message, now);
    } catch (error) {
      // A write refused (the day's quota), or a bug: logged, and the GameRoom carries on for every other socket.
      this.logEvery(`message ${attachment.role}`, `a ${attachment.role}'s message failed: ${errorText(error)}`);
    }
  }

  /**
   * The last net for a runaway client (domain/rate-cap.ts): a socket over its role's cap is closed, once, with a 4429 and
   * the reason, and what it still sends is dropped. Memory only: a socket that floods keeps the GameRoom awake anyway.
   */
  private withinCap(ws: WebSocket, role: CappedRole, now: number): boolean {
    let rate = this.rates.get(ws);
    if (!rate) {
      rate = MessageRate.forRole(role);
      this.rates.set(ws, rate);
    }
    const wasOver = rate.over;
    if (rate.take(now)) return true;
    if (!wasOver) {
      const reason = floodReason(role, rate.inWindow(now));
      this.stats.floodsClosed += 1;
      console.error(`closed a ${role} socket: ${reason}`);
      try {
        ws.close(FLOOD_CLOSE, reason);
      } catch {
        // already closing
      }
    }
    return false;
  }

  private onShowMessage(ws: WebSocket, attachment: ShowAttachment, message: string | ArrayBuffer, now: number): void {
    if (typeof message !== 'string' || message.length > CLOUD.maxLinkMessageBytes) return this.refuse(ws, 'messages must be JSON text of at most 1 MB', null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      return this.refuse(ws, 'not JSON', null);
    }
    const check = checkLinkMessage(parsed);
    if (!check.ok) return this.refuse(ws, check.error, null);
    const link = check.message;
    const show: ShowAttachment = { ...attachment, lastSeenMs: now, offsetMs: nextClockOffset(attachment.offsetMs, now, link.sentAtMs) };
    const firstHello = link.type === 'link.hello' && attachment.clientId === null;
    if (link.type === 'link.hello') show.clientId = link.clientId;
    else if (show.clientId === null) return ws.close(CLOSE.badHello, 'say link.hello first');
    if (firstHello && link.clockSync === true) show.clock = feedClock();
    let probe = false;
    if (show.clock) {
      if (link.type === 'link.ping' && link.echoMs !== undefined) finishProbe(show.clock, link.echoMs, link.sentAtMs, now);
      const laptopMinusCloud = clockEstimate(show.clock, now);
      if (laptopMinusCloud !== null) show.offsetMs = -laptopMinusCloud;
      probe = startProbe(show.clock, now);
    }
    ws.serializeAttachment(show);
    const askClock = () => this.send(ws, JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.ping', id: now, sentMs: now }));
    if (probe && link.type !== 'link.hello') askClock();

    const ctx: ProjectionContext = { toCloudMs: (ms) => toCloudMs(ms, show.offsetMs), nowMs: now, scheduleSentAtMs: this.scheduleSentAtMs };
    switch (link.type) {
      case 'link.hello':
        this.onHello(ws, link);
        if (probe) askClock();
        if (firstHello) this.cloudRow({ kind: 'link.online', clientId: link.clientId, helloGameId: link.gameId, lastSeq: link.lastSeq, offsetMs: show.offsetMs });
        return;
      case 'link.journal':
        return this.onJournal(ws, link, ctx);
      case 'link.event':
        return this.onEvent(ws, link, ctx);
      case 'link.fetch':
        return this.onFetch(ws, link);
      case 'link.plan':
        return this.onLinkPlan(ws, link, ctx, now);
      case 'link.spotify': {
        if (ws !== this.sockets('show')[0]) return;
        const text = JSON.stringify({ v: PROTOCOL_VERSION, type: 'spotify.view', view: link.view, ack: link.ack });
        for (const console of this.consoles()) {
          if ((console.deserializeAttachment() as ConsoleAttachment).consoleRole === 'tablet') this.send(console, text);
        }
        return;
      }
      case 'link.sounds':
        this.setSoundsDefault(link.soundsDefault, 'link');
        return;
      case 'link.notice':
        return this.onLinkNotice(ws, link);
      case 'link.activity':
        return this.onActivity(ws, link);
      case 'link.ping':
        return;
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // already closed
    }
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (attachment?.role === 'show' && this.sockets('show').every((other) => other === ws)) this.markOffline(Date.now(), `closed ${code}`);
    if (attachment?.role === 'phone') this.gauge.disconnected();
    if (attachment?.role === 'console') {
      if (attachment.clientId !== null) {
        this.cloudRow({ kind: 'console.left', label: consoleLabel(attachment.clientId), role: attachment.consoleRole, msConnected: Date.now() - attachment.connectedAtMs });
        this.consolesChanged(ws);
      }
    }
    if (attachment?.role === 'projector' && attachment.screenId !== null) this.screensChanged(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011, 'error');
  }

  /**
   * The silence check: a laptop that said nothing for CLOUD.showSilenceMs is gone. The alarm is shared with ordering's
   * retries (ordering/room.ts): each run does both, then sets the alarm once, for whichever is due first.
   */
  override async alarm(): Promise<void> {
    this.counted();
    const now = Date.now();
    this.inAlarm = true;
    this.alarmWanted = null;
    let next = Number.POSITIVE_INFINITY;
    try {
      let latest = 0;
      for (const ws of this.sockets('show')) {
        const { lastSeenMs } = ws.deserializeAttachment() as ShowAttachment;
        if (now - lastSeenMs >= CLOUD.showSilenceMs) ws.close(CLOSE.silent, 'silent for too long');
        else latest = Math.max(latest, lastSeenMs);
      }
      if (latest > 0) next = latest + CLOUD.showSilenceMs;
      else this.markOffline(now, 'silent');
      try {
        next = Math.min(next, (await this.ordering.alarm(now)) ?? Number.POSITIVE_INFINITY);
      } catch (error) {
        this.logEvery('ordering alarm', `ordering's retry failed in the alarm: ${errorText(error)}`);
      }
      // Song pushes a drain left for want of subrequests (it asked for this alarm), or a wake after a restart.
      await this.songPushes.drain();
    } finally {
      this.inAlarm = false;
      next = Math.min(next, this.alarmWanted ?? Number.POSITIVE_INFINITY);
      this.alarmWanted = null;
    }
    if (Number.isFinite(next)) await this.setAlarm(next);
  }

  /**
   * The alarm at `atMs` unless one is set sooner: ordering's retries share the alarm with the laptop's silence check. While
   * the alarm runs, it is noted and set once at its end.
   */
  private async scheduleAlarm(atMs: number): Promise<void> {
    if (this.inAlarm) {
      this.alarmWanted = Math.min(this.alarmWanted ?? Number.POSITIVE_INFINITY, atMs);
      return;
    }
    const current = await this.ctx.storage.getAlarm();
    if (current !== null && current <= atMs) return;
    await this.setAlarm(atMs);
  }

  /** setAlarm, counted: Cloudflare bills each as a row written, though no SQL cursor says so. */
  private async setAlarm(atMs: number): Promise<void> {
    await this.ctx.storage.setAlarm(atMs);
    this.countRows(ALARM_WRITE, 0, 1, Date.now());
  }

  // ---- the laptop's messages ---------------------------------------------------------------------------
  private onHello(ws: WebSocket, hello: LinkHello): void {
    const current = this.room.game && this.room.game.seq > 0 ? { gameId: this.room.game.gameId, seq: this.room.game.seq } : null;
    if (hello.gameId !== null && hello.gameId !== this.room.game?.gameId) {
      try {
        this.switchGame(hello.gameId);
      } catch (error) {
        // No welcome without the switch, and the link says hello only on a new connection (or a new Game): close this
        // one so it reconnects with its backoff and says hello again, rather than wait for a welcome forever.
        this.logEvery('hello switch', `a laptop's hello for Game ${hello.gameId} couldn't switch to it (closed, it reconnects): ${errorText(error)}`);
        return ws.close(TRY_AGAIN_CLOSE, 'the cloud could not switch to this Game now: reconnect and say hello again');
      }
    }
    const ackSeq = hello.gameId !== null && this.room.game?.gameId === hello.gameId ? this.room.game.seq : 0;
    this.reply(ws, { type: 'cloud.welcome', edition: this.env.EDITION, gameId: hello.gameId, ackSeq, current });
    this.reply(ws, this.consolesMessage(null));
    this.reply(ws, this.screensMessage(null));
    this.reply(ws, { type: 'cloud.plan', plan: this.room.plan ?? null, savedAtMs: this.planSavedAtMs() });
    this.reply(ws, { type: 'cloud.notice', ...this.playerSettings() });
    if (hello.gameId === this.room.game?.gameId) this.sendFollowed(ws);
  }

  /** The phones' «Avís» from a console on the laptop's relay: as Admin's PUT; setNotice answers it (cloud.notice). */
  private onLinkNotice(ws: WebSocket, link: LinkNotice): void {
    const saved = this.setNotice(link.notice, 'link');
    if (!saved.ok) this.refuse(ws, `link.notice: ${saved.error}`, null);
  }

  private onJournal(ws: WebSocket, upload: LinkJournal, ctx: ProjectionContext): void {
    this.stats.uploads += 1;
    if (upload.entries.length > CLOUD.maxEntriesPerUpload) return this.refuse(ws, `at most ${CLOUD.maxEntriesPerUpload} entries per upload`, null);
    if (upload.gameId !== this.room.game?.gameId) this.switchGame(upload.gameId);
    const game = this.room.game ?? emptyRecord(upload.gameId);
    const result = ingest(game, upload.entries, (seq) => this.storedEntry(upload.gameId, seq));
    this.stats.duplicates += result.duplicates;

    if (result.accepted.length > 0) {
      const entries = result.accepted.map(({ entry }) => entry);
      let state = this.room.feed.state;
      const changes: PublicChange[] = [];
      for (const { entry, record } of result.accepted) {
        const made = projectEntry(state, entry, record, ctx);
        state = applyPublic(state, made);
        changes.push(...made);
      }
      // The volumes the upload's slider moves fold into the plan, and a round's prizes revealed (prizes.revealed) give
      // phones that round's bundles: both in the same snapshot as the entries, so they are stored with them or not at all.
      const folded = this.foldedVolumes(entries, ctx);
      const plan = folded?.plan ?? this.room.plan ?? null;
      if (folded?.plan || entries.some((e) => e.kind === 'prizes.revealed')) {
        const publicNow = this.publicPlanFor(plan, result.record);
        if (JSON.stringify(publicNow) !== JSON.stringify(state.plan)) {
          const change: PublicChange = { kind: 'plan', plan: publicNow };
          state = applyPublic(state, [change]);
          changes.push(change);
        }
      }
      const next: RoomSnapshot = { ...this.room, ...folded, game: result.record, feed: changes.length > 0 ? { seq: this.room.feed.seq + 1, state } : this.room.feed };
      const live = result.record.liveCards;
      if ((game.liveCards && live?.edition !== game.liveCards.edition) ||
          result.accepted.some(({ entry }) => entry.kind === 'cards.set' && entry.recovered)) delete next.followed;
      if (live?.enabled && live.since !== game.liveCards?.since && live.edition === this.env.EDITION && result.record.scene !== 'after') {
        // A pause does not discard a disconnected phone's observation, even if the laptop missed it.
        const ids = new Set(next.followed);
        for (const phone of this.sockets('phone')) {
          const attached = phone.deserializeAttachment() as PhoneAttachment;
          if (attached.followingGame === game.gameId) for (const id of attached.cards) ids.add(id);
        }
        next.followed = [...ids];
      }
      // Memory follows SQLite: the room changes only once the entries and its snapshot are committed. When the commit
      // fails (writes refused), both roll back and the cloud still stands where it last acked, so there is no ack: the
      // link sends the same upload again after its ack timeout, and it is taken then (never an ack from memory followed
      // by a conflict with SQLite, which stopped the link's uploads for the night).
      try {
        this.ctx.storage.transactionSync(() => {
          for (const { entry, json } of result.accepted) {
            this.rows('INSERT INTO journal (game_id, seq, at_ms, kind, entry) VALUES (?, ?, ?, ?, ?)', entry.gameId, entry.seq, entry.atMs, entry.kind, json);
          }
          // The song pushes of its fresh landings, kept with them (a crash never loses one).
          for (const q of queuedLandings(entries, state, (ms) => ctx.toCloudMs(ms), Date.now())) {
            this.rows('INSERT OR IGNORE INTO song_push_queue (game_id, seq, card_type, side, song_id, at_ms, cursor) VALUES (?, ?, ?, ?, ?, ?, ?)', q.gameId, q.seq, q.cardType, q.side, q.songId, q.atMs, q.cursor);
          }
          this.saveSnapshot(next);
        });
      } catch (error) {
        this.logEvery('journal', `an upload of game ${upload.gameId} wasn't stored (not acked; the link sends it again): ${errorText(error)}`);
        return;
      }
      this.room = next;
      this.snapshotSaved();
      this.stats.entriesStored += result.accepted.length;
      const last = entries.at(-1);
      if (last) this.journalDelayMs = Math.max(0, Date.now() - ctx.toCloudMs(last.atMs));
      if (changes.length > 0) this.broadcast(this.deltaMessage(changes));
      if (folded?.plan) this.announcePlan();
      this.ordering.journalled(entries);
      if (entries.some((e) => e.kind === 'song.landed')) this.ctx.waitUntil(this.songPushes.drain());
    }

    const gameId = upload.gameId;
    this.reply(ws, { type: 'cloud.ack', gameId, ackSeq: result.record.seq });
    if (result.record.liveCards?.since !== game.liveCards?.since) this.sendFollowed(ws);
    const stop = result.stop;
    if (!stop) return;
    switch (stop.kind) {
      case 'gap':
        this.stats.gaps += 1;
        return this.reply(ws, { type: 'cloud.need', gameId, fromSeq: stop.fromSeq });
      case 'conflict':
        this.stats.conflicts += 1;
        console.error(`journal conflict in game ${gameId} at entry ${stop.seq}: ${stop.detail}`);
        return this.reply(ws, { type: 'cloud.conflict', gameId, seq: stop.seq, detail: stop.detail });
      case 'invalid':
        return this.refuse(ws, stop.detail, stop.seq);
    }
  }

  /** The link's copy is behind: send it a Game's entries from `fromSeq`, in chunks. */
  private onFetch(ws: WebSocket, fetch: LinkFetch): void {
    this.sendJournal(ws, fetch.gameId, fetch.fromSeq);
  }

  private sendJournal(ws: WebSocket, gameId: string, fromSeq: number): void {
    const entries = this.entriesOf(gameId).filter((e) => e.seq >= fromSeq);
    const size = CLOUD.maxEntriesPerUpload;
    for (let i = 0; i === 0 || i < entries.length; i += size) {
      this.reply(ws, { type: 'cloud.journal', gameId, entries: entries.slice(i, i + size), done: i + size >= entries.length });
    }
  }

  private onEvent(ws: WebSocket, link: LinkEvent, ctx: ProjectionContext): void {
    const event = link.event;
    if (event.type === 'relay.clients') {
      const show = ws.deserializeAttachment() as ShowAttachment;
      ws.serializeAttachment({ ...show, relayClients: event.clients } satisfies ShowAttachment);
      return this.sendClients();
    }
    // The supervisor's screens and «Identifica»: for the projector pages only, as on the relay.
    if (event.type === 'relay.screens' || event.type === 'relay.identify') {
      const text = JSON.stringify(event);
      if (event.type === 'relay.screens') this.keepForProjectors('screens', text);
      for (const projector of this.projectors()) this.send(projector, text);
      return;
    }
    // Consoles get the show's events raw, as the relay would hand them over, and projector pages what they draw: first,
    // and whatever the feed's save does (they keep nothing), so on a day when writes are refused they still follow.
    const text = JSON.stringify(event);
    if (event.type === 'state') this.lastState = text;
    for (const consoleWs of this.consoles()) this.send(consoleWs, text);
    try {
      this.toProjectors(event, text);
    } catch (error) {
      this.logEvery('event projectors', `a ${event.type} didn't reach the projector pages: ${errorText(error)}`);
    }
    try {
      const changes = projectEvent(this.room.feed.state, event, ctx);
      this.publish(changes);
      if (ctx.nowMs !== undefined && changes.some((c) => c.kind === 'schedule')) this.scheduleSentAtMs = ctx.nowMs;
    } catch (error) {
      this.logEvery('event publish', `a ${event.type}'s change to the public feed wasn't saved (phones didn't get it): ${errorText(error)}`);
    }
  }

  // ---- the online projector screens (D300, M6) ----------------------------------------------------------------
  /**
   * A projector page's message: its hello (role `drum`, clientId `screen-N`), then only `clock.ping`s and its own
   * `getState`s. Never a command for the show: whatever else it sends is ignored.
   */
  private onProjectorMessage(ws: WebSocket, attachment: ProjectorAttachment, message: string | ArrayBuffer): void {
    if (typeof message !== 'string' || message.length > 4096) return;
    let m: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(message);
      if (!parsed || typeof parsed !== 'object') return;
      m = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    if (m.v !== PROTOCOL_VERSION) return;
    if (m.type === 'hello') {
      if (m.role !== 'drum' || !isScreenClientId(m.clientId)) return ws.close(CLOSE.badHello, 'a projector says hello as drum, with a screen-N clientId');
      ws.serializeAttachment({ ...attachment, screenId: m.clientId } satisfies ProjectorAttachment);
      this.projectorHello(ws);
      return this.screensChanged(null);
    }
    if (attachment.screenId === null) return;
    if (m.type === 'clock.ping') return this.clockPong(ws, m);
    if (m.type === 'cmd' && m.cmd === 'getState') return this.sendProjectorState(ws);
  }

  /** A projector page said hello: what it needs to draw now, as the relay gives it on a hello. */
  private projectorHello(ws: WebSocket): void {
    this.sendProjectorState(ws);
    const texts = [this.keptForProjectors('drum'), this.keptForProjectors('screens'), this.projectorText(this.planMessage()), this.projectorText(this.clientsMessage())];
    for (const text of texts) if (text) this.send(ws, text);
  }

  /**
   * The show's state for a projector page. After a hibernation the GameRoom has none, so it asks the show for it through
   * the link, at most every CLOUD.projectorStateAskMs whoever asks; the answer reaches every page as the show's next state.
   */
  private sendProjectorState(ws: WebSocket): void {
    if (this.lastProjectorState === null && this.lastState !== null) this.lastProjectorState = this.projectorText(JSON.parse(this.lastState) as IncomingEvent);
    if (this.lastProjectorState) return this.send(ws, this.lastProjectorState);
    const show = this.sockets('show')[0];
    const now = Date.now();
    if (!show || now - this.projectorAskedAtMs < CLOUD.projectorStateAskMs) return;
    this.projectorAskedAtMs = now;
    this.reply(show, { type: 'cloud.command', command: makeCommand('getState') });
  }

  /**
   * A projector page's clock against the show's (its round trips, D277): the cloud's clock turned into the laptop's with
   * the link's offset (domain/clock.ts), since every time a projector hears is on the laptop's clock. The room measures that offset
   * by round trips where supported. No answer while the link is away: there is no show clock.
   */
  private clockPong(ws: WebSocket, message: Record<string, unknown>): void {
    const ping = readClockPing(message);
    const show = this.sockets('show')[0];
    const offsetMs = show ? (show.deserializeAttachment() as ShowAttachment).offsetMs : null;
    if (!ping || offsetMs === null) return;
    const pong: ClockPong = { v: PROTOCOL_VERSION, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs: Math.round(Date.now() - offsetMs) };
    this.send(ws, JSON.stringify(pong));
  }

  /** One show event to every projector page, as a projector may hear it; the latest drum snapshot is kept for later ones. */
  private toProjectors(event: Exclude<ForwardableEvent, { type: 'relay.screens' | 'relay.identify' }>, text: string): void {
    const out = this.projectorText(event, text);
    if (event.type === 'state') this.lastProjectorState = out;
    if (event.type === 'drum' && out) this.keepForProjectors('drum', out);
    if (!out) return;
    for (const projector of this.projectors()) this.send(projector, out);
  }

  /** What a projector page hears of a message (protocol projectorMessage), as text; `text` is the message's own. */
  private projectorText(message: IncomingEvent, text?: string): string | null {
    const out = projectorMessage(message);
    if (!out) return null;
    return out === message && text !== undefined ? text : JSON.stringify(out);
  }

  /** Projector pages that said hello (but `closing`, a socket going). */
  private projectors(closing: WebSocket | null = null): WebSocket[] {
    return this.sockets('projector').filter((ws) => ws !== closing && (ws.deserializeAttachment() as ProjectorAttachment).screenId !== null);
  }

  /** A projector page came or went: the laptop hears which screens are online (the Mac app's Pantalles, D349). */
  private screensChanged(closing: WebSocket | null): void {
    const message = this.screensMessage(closing);
    for (const show of this.sockets('show')) this.reply(show, message);
  }

  /** The online screens, for the link: from the live sockets' attachments, so it survives hibernation. */
  private screensMessage(closing: WebSocket | null): Omit<CloudScreens, 'v' | 'nowMs'> {
    return { type: 'cloud.screens', screens: onlineScreens(this.projectors(closing).map((ws) => (ws.deserializeAttachment() as ProjectorAttachment).screenId)) };
  }

  /** Keep the latest drum snapshot or screens list (SQLite, a row each: it outlives a hibernation). */
  private keepForProjectors(key: 'drum' | 'screens', text: string): void {
    this.projectorKept.set(key, text);
    this.rows('INSERT INTO projector (key, body) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET body = excluded.body', key, text);
  }

  private keptForProjectors(key: 'drum' | 'screens'): string | null {
    if (!this.projectorKept.has(key)) this.projectorKept.set(key, (this.rows('SELECT body FROM projector WHERE key = ?', key)[0]?.body as string | undefined) ?? null);
    return this.projectorKept.get(key) ?? null;
  }

  /** The client list a projector page gets: whether the show is on (the laptop's link online, its relay listing it). */
  private clientsMessage(): RelayClients {
    const show = this.sockets('show')[0];
    const relayClients = show ? (show.deserializeAttachment() as ShowAttachment).relayClients : null;
    return { v: PROTOCOL_VERSION, type: 'relay.clients', clients: mergedClients(relayClients, Boolean(show), []) };
  }

  /** Who is on, to every projector page (when the relay's list changed, or the link went). */
  private sendProjectorClients(): void {
    const text = this.projectorText(this.clientsMessage());
    if (text) for (const projector of this.projectors()) this.send(projector, text);
  }

  // ---- consoles ----------------------------------------------------------------------------------------------
  private onConsoleMessage(ws: WebSocket, attachment: ConsoleAttachment, message: string | ArrayBuffer): void {
    if (typeof message !== 'string' || message.length > 64 * 1024) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }
    const m = parsed as Record<string, unknown> | null;
    if (!m || typeof m !== 'object' || m.v !== PROTOCOL_VERSION) return;
    if (m.type === 'hello') {
      const clientId = typeof m.clientId === 'string' && m.clientId.length > 0 && m.clientId.length <= 60 ? m.clientId : null;
      if (!isConsoleRole(m.role) || !clientId) return ws.close(CLOSE.badHello, 'a console says hello as tablet or admin, with a clientId');
      // The same page back after its line died: a press its old socket still holds must not act now (as on the relay).
      for (const old of this.consoles(ws)) {
        const left = old.deserializeAttachment() as ConsoleAttachment;
        if (left.clientId !== clientId) continue;
        this.cloudRow({ kind: 'console.left', label: consoleLabel(clientId), role: left.consoleRole, msConnected: Date.now() - left.connectedAtMs });
        old.serializeAttachment({ ...left, clientId: null } satisfies ConsoleAttachment);
        old.close(1001, 'this console connected again');
      }
      ws.serializeAttachment({ ...attachment, consoleRole: m.role, clientId } satisfies ConsoleAttachment);
      // Its label and role only: never its Access identity.
      if (attachment.clientId === null) this.cloudRow({ kind: 'console.connected', label: consoleLabel(clientId), role: m.role });
      if (this.lastState) this.send(ws, this.lastState);
      this.send(ws, JSON.stringify(this.planMessage()));
      this.send(ws, JSON.stringify(noticeNowMessage(this.room.feed.state.notice, this.room.feed.state.soundsDefault)));
      return this.consolesChanged(null);
    }
    // «Are you there?» from a console that has heard nothing for a while (protocol line-watch.ts): answered whether the
    // laptop is here or not.
    const ping = attachment.clientId === null ? null : readClockPing(m);
    if (ping) return this.send(ws, JSON.stringify({ v: PROTOCOL_VERSION, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs: Date.now() } satisfies ClockPong));
    if (m.type === 'spotify.control') {
      if (attachment.consoleRole !== 'tablet' || attachment.clientId === null) return;
      const control = readSpotifyControl(m.control);
      if (!control) return;
      const show = this.sockets('show')[0];
      if (!show) return this.send(ws, JSON.stringify({ v: PROTOCOL_VERSION, type: 'spotify.view', view: null, ack: control.id }));
      this.reply(show, { type: 'cloud.spotify', control });
      return;
    }
    if (m.type !== 'cmd' && m.type !== NOTICE_SET_TYPE && m.type !== 'sounds.set') return;
    if (attachment.clientId === null) return ws.close(CLOSE.badHello, 'say hello first');
    // The phones' «Avís» from the console's menu (protocol notice.ts): as Admin's PUT /api/notice. One the cloud wouldn't
    // take (too long) is dropped; the console's field never sends one.
    if (m.type === 'sounds.set') {
      const sounds = readSoundsSet(parsed);
      if (sounds !== null) this.setSoundsDefault(sounds, 'console');
      return;
    }
    if (m.type === NOTICE_SET_TYPE) {
      const notice = readNoticeSet(parsed);
      if (notice) this.setNotice(notice.text, 'console');
      return;
    }
    // The test tools stay on the laptop: refused here, so they never reach the show laptop.
    if (isLaptopOnlyCommand(parsed)) {
      return this.rejectCommand(ws, typeof m.reqId === 'string' ? m.reqId : null, m.cmd as string, 'invalid', "test tools work only on the laptop's consoles");
    }
    const check = checkCommand(parsed);
    if (!check.ok) return this.rejectCommand(ws, check.reqId, check.cmd, 'invalid', check.error);
    const show = this.sockets('show')[0];
    if (!show) return this.rejectCommand(ws, check.command.reqId, check.command.cmd, 'notReady', 'the show laptop is offline');
    // Stamped with this console's own cloud id (D234's lock tells consoles apart by it); a browser's `from` is dropped.
    this.reply(show, { type: 'cloud.command', command: stampCloudCommand(check.command, attachment.clientId) });
    this.stats.commandsRelayed += 1;
  }

  private rejectCommand(ws: WebSocket, reqId: string | null, cmd: string | null, reason: CommandRejected['reason'], detail: string): void {
    const rejected: CommandRejected = { v: PROTOCOL_VERSION, type: 'command.rejected', reqId, cmd, reason, detail };
    this.send(ws, JSON.stringify(rejected));
  }

  /** Consoles that said hello. */
  private consoles(except: WebSocket | null = null): WebSocket[] {
    return this.sockets('console').filter((ws) => ws !== except && (ws.deserializeAttachment() as ConsoleAttachment).clientId !== null);
  }

  /** A console came or went: tell the consoles who is here, and the laptop how many listen and which. */
  private consolesChanged(closing: WebSocket | null): void {
    this.sendClients(closing);
    const message = this.consolesMessage(closing);
    for (const show of this.sockets('show')) this.reply(show, message);
  }

  /** The consoles through the cloud, for the link: from the live sockets' attachments, so it survives hibernation. */
  private consolesMessage(closing: WebSocket | null): Omit<CloudConsoles, 'v' | 'nowMs'> {
    const consoles = this.consoles(closing).map(ws => ws.deserializeAttachment() as ConsoleAttachment);
    return {
      type: 'cloud.consoles', count: consoles.length, spotify: true,
      tablets: consoles.filter(c => c.consoleRole === 'tablet').length,
      ids: cloudConsoleIds(consoles.map(c => c.clientId)),
      tabletIds: cloudConsoleIds(consoles.filter(c => c.consoleRole === 'tablet').map(c => c.clientId)),
    };
  }

  /** The merged client list (the laptop's relay plus the cloud's consoles) to every console. */
  private sendClients(closing: WebSocket | null = null): void {
    const show = this.sockets('show')[0];
    const relayClients = show ? (show.deserializeAttachment() as ShowAttachment).relayClients : null;
    const consoles = this.consoles(closing).map((ws) => {
      const a = ws.deserializeAttachment() as ConsoleAttachment;
      return { role: a.consoleRole ?? ('tablet' as const), clientId: a.clientId ?? '' };
    });
    const list: RelayClients = { v: PROTOCOL_VERSION, type: 'relay.clients', clients: mergedClients(relayClients, Boolean(show), consoles) };
    const text = JSON.stringify(list);
    for (const ws of this.consoles(closing)) this.send(ws, text);
    this.sendProjectorClients();
  }

  // ---- the Game ------------------------------------------------------------------------------------------
  /** Make `gameId` the current Game: rebuild its record and public state from its stored entries, if any. */
  private switchGame(gameId: string): void {
    const from = this.room.game?.gameId ?? null;
    const entries = this.entriesOf(gameId);
    let record = emptyRecord(gameId);
    let state = newGamePublicState(this.room.feed.state, gameId);
    const ctx: ProjectionContext = { toCloudMs: (ms) => toCloudMs(ms, null) };
    try {
      for (const entry of entries) {
        record = extendJournal(record, [entry]);
        state = applyPublic(state, projectEntry(state, entry, record, ctx));
      }
    } catch (error) {
      // The stored journal was checked on the way in, so this should never happen; keep the GameRoom usable.
      console.error(`game ${gameId}: its stored journal does not replay`, error);
    }
    // A Game in a Break (L11): its countdown is rebuilt from the record, as the engine works it out.
    const interval = breakOfRecord(record, this.room.plan ?? null, ctx);
    if (interval) state = applyPublic(state, [{ kind: 'interval', interval }]);
    // Another Game reveals its own rounds: phones see only what this Game revealed.
    state = { ...state, plan: this.publicPlanFor(this.room.plan ?? null, record) };
    this.commit({ ...this.room, game: record, followed: [], feed: { seq: this.room.feed.seq + 1, state } });
    this.broadcast(this.snapshotMessage());
    this.ordering.gameSwitched(from, gameId);
  }

  /**
   * Apply public changes, store them, and send them to every phone. A live feed change (the show's events, the link
   * coming and going): while the breaker is tripped its snapshot may wait a few seconds (commitFeed), and the phones get
   * it now either way. A change someone is told was saved (Admin's notice and sounds) uses publishSaved.
   */
  private publish(changes: PublicChange[]): void {
    if (changes.length === 0) return;
    this.commitFeed(this.withChanges(changes));
    this.broadcast(this.deltaMessage(changes));
  }

  /** As publish, but committed now, whatever the breaker says: the caller answers 200 only once it is in SQLite. */
  private publishSaved(changes: PublicChange[]): void {
    if (changes.length === 0) return;
    this.commit(this.withChanges(changes));
    this.broadcast(this.deltaMessage(changes));
  }

  private withChanges(changes: PublicChange[]): RoomSnapshot {
    return { ...this.room, feed: { seq: this.room.feed.seq + 1, state: applyPublic(this.room.feed.state, changes) } };
  }

  private markOffline(now: number, why: string): void {
    try {
      const link = this.room.feed.state.link;
      if (link.online) {
        this.publish([{ kind: 'link', link: { online: false, sinceMs: now } }]);
        this.cloudRow({ kind: 'link.offline', why, msOnline: now - link.sinceMs });
      }
    } catch (error) {
      this.logEvery('link offline', `the laptop's «offline» wasn't saved: ${errorText(error)}`);
    }
    this.lastState = null;
    this.lastProjectorState = null;
    this.sendClients();
  }

  // ---- RPC for the Worker ------------------------------------------------------------------------------
  /** Every Game of the edition, replayed with the protocol's own reducer as a check. */
  exportEdition(): EditionExport {
    this.counted();
    const rows = this.rows('SELECT game_id, entry FROM journal ORDER BY game_id, seq');
    const byGame = new Map<string, JournalEntry[]>();
    for (const row of rows) {
      const gameId = String(row.game_id);
      const list = byGame.get(gameId) ?? [];
      list.push(JSON.parse(String(row.entry)) as JournalEntry);
      byGame.set(gameId, list);
    }
    const games = [...byGame].map(([gameId, entries]) => {
      try {
        return { gameId, entries, record: replayJournal(entries, gameId), error: null, flaggedDecisions: flaggedDecisions(entries) };
      } catch (error) {
        return { gameId, entries, record: null, error: String(error), flaggedDecisions: flaggedDecisions(entries) };
      }
    });
    return { edition: this.env.EDITION, exportedAtMs: Date.now(), currentGameId: this.room.game?.gameId ?? null, games, publicState: this.room.feed.state };
  }

  /**
   * The hourly backup's body (D631, domain/backups.ts): the edition's export, the plan, the plan history and the
   * ordering rows, all as stored, so a restore needs nothing else from this Durable Object.
   */
  backup(): RoomBackup {
    return {
      export: this.exportEdition(),
      plan: this.room.plan ?? null,
      planSavedAtMs: this.planSavedAtMs(),
      planSavedBy: this.room.planSavedBy ?? null,
      planHistory: this.rows('SELECT saved_at_ms, replaced_at_ms, saved_by, body FROM plan_history ORDER BY saved_at_ms DESC').map((r) => ({
        savedAtMs: Number(r.saved_at_ms),
        replacedAtMs: Number(r.replaced_at_ms),
        savedBy: typeof r.saved_by === 'string' ? r.saved_by : null,
        body: String(r.body),
      })),
      ordering: this.rows('SELECT key, body FROM ordering ORDER BY key').map((r) => ({ key: String(r.key), body: String(r.body) })),
    };
  }

  // ---- the Game plan and its media (Admin) -------------------------------------------------------------
  /** The edition's Game plan. It is all public (prizes, sponsors, schedule), so it lives in the public state. */
  getPlan(): GamePlan | null {
    this.counted();
    return this.room.plan ?? null;
  }

  /** When the plan was saved (cloud clock), or null without one. */
  getPlanSavedAtMs(): number | null {
    return this.planSavedAtMs();
  }

  /**
   * Save the whole plan, based on version `base` (the savedAtMs it was loaded at; null: there was none): refused
   * when the plan here is another version, so a page that never loaded it, or loaded an older one, can't replace
   * it. Checked with the protocol's checkGamePlan, for this edition only. Everyone gets it; the plan it replaces
   * goes to the history.
   */
  setPlan(json: unknown, base: PlanVersion, identity: string | null = null, restoredFrom: number | null = null): PlanSave {
    this.counted();
    const saved = this.savePlan(json, base, identity === null ? null : planSaver(identity), restoredFrom !== null);
    const by = identity === null ? null : actorOf(identity);
    if (saved.ok) this.adminRow('plan.saved', by, { ok: true, title: saved.plan.title, savedAtMs: saved.savedAtMs, ...(restoredFrom !== null ? { restoredFrom } : {}) });
    else this.adminRow('plan.saved', by, { ok: false, stale: saved.stale === true, errors: saved.errors.length });
    return saved;
  }

  private savePlan(json: unknown, base: PlanVersion, by: string | null, restore: boolean): PlanSave {
    const own = this.planSavedAtMs();
    if (base !== own) {
      return { ok: false, stale: true, savedAtMs: own, errors: [`plan: changed since this save's version (${base ?? 'none'}); it is ${own ?? 'none'} now: load it again`] };
    }
    const check = this.checkPlan(json);
    if (!check.ok) return check;
    // The volumes stay the cloud's: only the tablet's sliders change them, through the journal (domain/volumes.ts).
    const plan = keepingVolumes(check.plan, this.room.plan ?? null);
    // Never older than the plan it replaces, so a laptop's copy saved a moment ago can't win over it.
    const savedAtMs = Math.max(Date.now(), (own ?? 0) + 1);
    this.adoptPlan(plan, savedAtMs, { keepReplaced: true, by, restore });
    return { ok: true, plan, savedAtMs };
  }

  /** The plans saves replaced, newest first. */
  planHistory(): PlanHistoryItem[] {
    this.counted();
    return this.rows('SELECT saved_at_ms, replaced_at_ms, body, saved_by FROM plan_history ORDER BY saved_at_ms DESC').map((r) =>
      historyItem(Number(r.saved_at_ms), Number(r.replaced_at_ms), String(r.body), typeof r.saved_by === 'string' ? r.saved_by : null),
    );
  }

  /** One replaced plan, as it was saved, or null. */
  planVersion(savedAtMs: number): unknown {
    this.counted();
    const row = this.rows('SELECT body FROM plan_history WHERE saved_at_ms = ?', savedAtMs)[0];
    return row ? (JSON.parse(String(row.body)) as unknown) : null;
  }

  /**
   * Before a save (Admin's, the edition tool's, the laptop's link.plan) replaces the plan: keep it, unless it is the
   * same person's editing burst (keepsReplaced), and thin the rest by age (thinnedHistory, D631). In the save's
   * transaction (adoptPlan). The volumes folding in (foldedVolumes) aren't saves and keep nothing.
   */
  private keepReplacedPlan(by: string | null, restore: boolean): void {
    const plan = this.room.plan;
    if (!plan) return;
    const now = Date.now();
    const savedAtMs = this.planSavedAtMs() ?? 0;
    const rows = this.rows('SELECT saved_at_ms, replaced_at_ms FROM plan_history').map((r) => ({ savedAtMs: Number(r.saved_at_ms), replacedAtMs: Number(r.replaced_at_ms) }));
    const newestRowAtMs = rows.length ? Math.max(...rows.map((r) => r.replacedAtMs)) : null;
    if (!keepsReplaced(CLOUD.planHistory, { nowMs: now, replacedSavedAtMs: savedAtMs, replacedBy: this.room.planSavedBy ?? null, by, newestRowAtMs, restore })) return;
    this.rows('INSERT INTO plan_history (saved_at_ms, replaced_at_ms, body, saved_by) VALUES (?, ?, ?, ?) ON CONFLICT (saved_at_ms) DO NOTHING', savedAtMs, now, JSON.stringify(plan), this.room.planSavedBy ?? null);
    const keep = thinnedHistory(CLOUD.planHistory, [...rows, { savedAtMs, replacedAtMs: now }], now);
    for (const row of rows) if (!keep.has(row.savedAtMs)) this.rows('DELETE FROM plan_history WHERE saved_at_ms = ?', row.savedAtMs);
  }

  /**
   * The newest slider moves of an upload, folded into the plan's volumes (D139), so the next fresh Game starts with
   * them: what the room's snapshot gets (onJournal stores it with the entries), or null for no change. Only when they
   * were journalled after the volumes already folded, so an older Game's late upload can't undo newer ones. Without a
   * plan there is nothing to fold into.
   */
  private foldedVolumes(entries: readonly JournalEntry[], ctx: ProjectionContext): Pick<RoomSnapshot, 'plan' | 'planSavedAtMs' | 'volumesAtMs'> | null {
    const found = journalledVolumes(entries);
    const plan = this.room.plan ?? null;
    if (!found || !plan) return null;
    const atMs = ctx.toCloudMs(found.atMs);
    if (atMs <= (this.room.volumesAtMs ?? -Infinity)) return null;
    const next = withVolumes(plan, found.volumes);
    return next ? { plan: next, planSavedAtMs: Math.max(Date.now(), (this.planSavedAtMs() ?? 0) + 1), volumesAtMs: atMs } : { volumesAtMs: atMs };
  }

  /**
   * checkGamePlan for a plan being saved (PUT /api/plan, link.plan), for this edition only: in write mode, so a
   * sponsor logo that isn't an upload here (`LOGO_PATH_RE`) is refused, never silently dropped. A stored plan reads
   * leniently (on load), so it always loads.
   */
  private checkPlan(json: unknown): ReturnType<typeof checkGamePlan> {
    const check = checkGamePlan(json, { write: true });
    if (!check.ok) return check;
    if (check.plan.edition !== this.env.EDITION) return { ok: false, errors: [`plan.edition: this cloud serves edition ${this.env.EDITION}`] };
    return check;
  }

  private planSavedAtMs(): number | null {
    return this.room.plan ? (this.room.planSavedAtMs ?? 0) : null;
  }

  /**
   * A saved plan, all or nothing: the plan, what phones see of it (only the revealed rounds' prizes) and the plan it
   * replaces in the history are one transaction. Then the phones (a public delta, if what they see changed), the laptop
   * (cloud.plan) and the consoles and projector pages (relay.plan) get it. Nothing changes in memory unless it is saved.
   * An edit to a locked round's prizes or the cheat sheet changes nothing public, and is saved all the same.
   */
  private adoptPlan(plan: GamePlan, savedAtMs: number, { keepReplaced, by, restore = false }: { keepReplaced: boolean; by: string | null; restore?: boolean }): void {
    const publicNow = this.publicPlanFor(plan, this.room.game);
    const change: PublicChange | null = JSON.stringify(publicNow) !== JSON.stringify(this.room.feed.state.plan) ? { kind: 'plan', plan: publicNow } : null;
    const feed = change ? { seq: this.room.feed.seq + 1, state: applyPublic(this.room.feed.state, [change]) } : this.room.feed;
    const next: RoomSnapshot = { ...this.room, plan, planSavedAtMs: savedAtMs, planSavedBy: by, feed };
    this.ctx.storage.transactionSync(() => {
      if (keepReplaced) this.keepReplacedPlan(by, restore);
      this.saveSnapshot(next);
    });
    this.room = next;
    this.snapshotSaved();
    if (change) this.broadcast(this.deltaMessage([change]));
    this.announcePlan();
    this.ordering.planChanged();
  }

  /** The room's plan to the laptop (cloud.plan), the consoles and the projector pages (relay.plan). */
  private announcePlan(): void {
    const plan = this.room.plan ?? null;
    const savedAtMs = this.planSavedAtMs();
    for (const show of this.sockets('show')) this.reply(show, { type: 'cloud.plan', plan, savedAtMs });
    const text = JSON.stringify(this.planMessage());
    for (const consoleWs of this.consoles()) this.send(consoleWs, text);
    const projectorText = this.projectorText(this.planMessage());
    if (projectorText) for (const projector of this.projectors()) this.send(projector, projectorText);
  }

  /** The plan for a console, as the relay pushes it to the laptop's screens (protocol RelayPlan). */
  private planMessage(): RelayPlan {
    return { v: PROTOCOL_VERSION, type: 'relay.plan', plan: this.room.plan ?? null, savedAtMs: this.planSavedAtMs() };
  }

  /** What phones may see of `plan` for this Game: only the revealed rounds' prizes (plan.ts revealedRounds). */
  private publicPlanFor(plan: GamePlan | null, record: GameRecord | null): PublicPlan | null {
    return plan ? publicPlan(plan, revealedRounds(plan, record?.prizesRevealed ?? [])) : null;
  }

  /**
   * A plan Admin saved on the laptop's network while the cloud was away. The newest wins: the cloud takes it if
   * it is newer than its own and differs, and otherwise answers with its own, so the laptop's copy follows.
   */
  private onLinkPlan(ws: WebSocket, link: LinkPlan, ctx: ProjectionContext, now: number): void {
    const check = this.checkPlan(link.plan);
    if (!check.ok) return this.refuse(ws, `link.plan: ${check.errors.slice(0, 5).join('; ')}`, null);
    const plan = keepingVolumes(check.plan, this.room.plan ?? null);
    // On the cloud's clock, and never in the future (a laptop with a wrong clock can't pin its plan forever).
    const savedAtMs = Math.min(ctx.toCloudMs(link.savedAtMs), now);
    const own = this.planSavedAtMs();
    const same = JSON.stringify(plan) === JSON.stringify(this.room.plan ?? null);
    if (!same && (own === null || savedAtMs > own)) {
      this.adoptPlan(plan, savedAtMs, { keepReplaced: true, by: 'link' });
      this.adminRow('plan.saved', 'link', { ok: true, title: plan.title, savedAtMs });
      return;
    }
    this.reply(ws, { type: 'cloud.plan', plan: this.room.plan ?? null, savedAtMs: own });
  }

  /**
   * Keep an uploaded fallback (PNG or JPEG) under its content hash; the same file twice is stored once (a new
   * name replaces the old). Its JPEG XL comes separately (putMediaJxl).
   */
  async putMedia(bytes: ArrayBuffer, contentType: string, name: string | null = null): Promise<MediaSave> {
    this.counted();
    const ext = CLOUD.media.types[contentType];
    const only = `only ${Object.keys(CLOUD.media.types).join(', ')} (a JPEG XL goes to PUT /api/media/<key>.jxl)`;
    if (!ext) return { ok: false, status: 415, error: only };
    if (bytes.byteLength === 0 || bytes.byteLength > CLOUD.media.maxBytes) return { ok: false, status: 413, error: `files of 1 byte to ${CLOUD.media.maxBytes / 1024} KB` };
    if (!isImage(bytes, contentType)) return { ok: false, status: 415, error: `${only}: these bytes aren't a ${ext.toUpperCase()}` };
    const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    const known = this.rows('SELECT id FROM media WHERE id = ?', id).length > 0;
    if (!known) {
      const count = Number(this.rows('SELECT COUNT(*) AS n FROM media')[0]?.n ?? 0);
      if (count >= CLOUD.media.maxFiles) return { ok: false, status: 507, error: `at most ${CLOUD.media.maxFiles} files` };
      this.rows('INSERT INTO media (id, content_type, bytes, at_ms, name) VALUES (?, ?, ?, ?, ?)', id, contentType, bytes, Date.now(), name);
    } else if (name !== null) {
      this.rows('UPDATE media SET name = ? WHERE id = ?', name, id);
    }
    return { ok: true, path: `/media/${id}.${ext}`, key: id };
  }

  /** Attach the JPEG XL to an uploaded fallback (replacing an earlier one). */
  putMediaJxl(id: string, bytes: ArrayBuffer): MediaSave {
    this.counted();
    if (this.rows('SELECT id FROM media WHERE id = ?', id).length === 0) return { ok: false, status: 404, error: 'upload the PNG or JPEG first (POST /api/media)' };
    if (bytes.byteLength === 0 || bytes.byteLength > CLOUD.media.maxBytes) return { ok: false, status: 413, error: `files of 1 byte to ${CLOUD.media.maxBytes / 1024} KB` };
    if (!isImage(bytes, 'image/jxl')) return { ok: false, status: 415, error: 'only image/jxl' };
    this.rows('INSERT INTO media_jxl (id, bytes, at_ms) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET bytes = excluded.bytes, at_ms = excluded.at_ms', id, bytes, Date.now());
    return { ok: true, path: `/media/${id}.jxl`, key: id };
  }

  /** A stored file: the fallback, or for `jxl` the JPEG XL (`isFallback` when there is none, so the fallback answers). */
  getMedia(id: string, jxl = false): { bytes: ArrayBuffer; contentType: string; isFallback: boolean } | null {
    this.counted();
    if (jxl) {
      const row = this.rows('SELECT bytes FROM media_jxl WHERE id = ?', id)[0];
      if (row) return { bytes: row.bytes as ArrayBuffer, contentType: 'image/jxl', isFallback: false };
    }
    const row = this.rows('SELECT content_type, bytes FROM media WHERE id = ?', id)[0];
    return row ? { bytes: row.bytes as ArrayBuffer, contentType: String(row.content_type), isFallback: jxl } : null;
  }

  /** Every uploaded pair, newest first: Admin's picker. */
  listMedia(): MediaItem[] {
    this.counted();
    const rows = this.rows(
      'SELECT m.id, m.name, m.content_type, length(m.bytes) AS size, m.at_ms, length(j.bytes) AS jxl_size FROM media m LEFT JOIN media_jxl j ON j.id = m.id ORDER BY m.at_ms DESC',
    );
    const exts: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
    return rows.map((r) => {
      const key = String(r.id);
      const contentType = String(r.content_type);
      return {
        key,
        name: r.name === null || r.name === undefined ? null : String(r.name),
        fallback: `/media/${key}.${exts[contentType] ?? 'png'}`,
        jxl: `/media/${key}.jxl`,
        contentType,
        size: Number(r.size),
        jxlSize: r.jxl_size === null || r.jxl_size === undefined ? null : Number(r.jxl_size),
        uploadedAtMs: Number(r.at_ms),
      };
    });
  }

  // ---- Games and Admin's manual resume ---------------------------------------------------------------------
  /** Every Game of the edition, newest first (Admin's resume picker). */
  listGames(): GameSummary[] {
    this.counted();
    const rows = this.rows(
      `SELECT game_id, MAX(seq) AS seq, MIN(at_ms) AS first_at, MAX(at_ms) AS last_at,
              COUNT(DISTINCT CASE WHEN kind IN ('round.started', 'round.resumed') THEN json_extract(entry, '$.round') END) AS rounds
       FROM journal GROUP BY game_id ORDER BY last_at DESC`,
    );
    // The current Game's resume code only while its round is in play (Q36): none at the doors, in a Break, at an intro or
    // after the night.
    const round = this.room.game && recordInPlay(this.room.game) ? this.room.game.round : null;
    // Reconstruct the list at each decision, including late arrivals. Being listed does not establish a sale.
    const claims = new Map<string, JournalEntry[]>();
    for (const row of this.rows("SELECT game_id, entry FROM journal WHERE kind IN ('cards.set', 'cards.followed', 'claim.opened', 'claim.decided') ORDER BY game_id, seq")) {
      const list = claims.get(String(row.game_id)) ?? [];
      list.push(JSON.parse(String(row.entry)) as JournalEntry);
      claims.set(String(row.game_id), list);
    }
    return rows.map((r) => {
      const current = String(r.game_id) === this.room.game?.gameId;
      return {
        gameId: String(r.game_id),
        seq: Number(r.seq),
        firstAtMs: Number(r.first_at),
        lastAtMs: Number(r.last_at),
        rounds: Number(r.rounds),
        current,
        resumePoint: current && round ? resumeToken(round) : null,
        flaggedDecisions: flaggedDecisions(claims.get(String(r.game_id)) ?? []),
      };
    });
  }

  /**
   * Admin's manual resume: make `gameId` the current Game and hand its whole journal to the laptop, which keeps
   * it for the show page to resume from. History is never rewritten; to go back in a Game, the show uses Back.
   */
  resumeGame(gameId: string, by: string, identity: string | null = null): ResumeResult {
    this.counted();
    const resumed = this.resume(gameId, by);
    this.adminRow('game.resumed', identity === null ? null : actorOf(identity), resumed.ok ? { ok: true, resumedGameId: gameId, seq: resumed.seq, laptopOnline: resumed.laptopOnline } : { ok: false, resumedGameId: gameId });
    return resumed;
  }

  private resume(gameId: string, by: string): ResumeResult {
    const seq = Number(this.rows('SELECT MAX(seq) AS seq FROM journal WHERE game_id = ?', gameId)[0]?.seq ?? 0);
    if (!seq) return { ok: false, error: `no Game ${gameId} in edition ${this.env.EDITION}` };
    if (this.room.game?.gameId !== gameId) this.switchGame(gameId);
    const show = this.sockets('show')[0];
    if (show) {
      this.reply(show, { type: 'cloud.resume', gameId, seq, by });
      this.sendJournal(show, gameId, 1);
    }
    return { ok: true, gameId, seq, laptopOnline: Boolean(show) };
  }

  /** The set belongs to this Game. Use the current activation to reject delayed messages. */
  private sendFollowed(ws: WebSocket): void {
    const { game, followed } = this.room;
    const live = game?.liveCards;
    if (!game || !live?.enabled || game.scene === 'after' || live.edition !== this.env.EDITION || !followed?.length) return;
    this.reply(ws, { type: 'cloud.followed', gameId: game.gameId, edition: live.edition, since: live.since, cards: followed });
  }

  private following(ws: WebSocket, attachment: PhoneAttachment, body: unknown): void {
    const game = this.room.game;
    if (!game || game.scene === 'after' || !attachment.cards.length || attachment.followingGame === game.gameId) return;
    const m = body as Record<string, unknown> | null;
    if (m?.v !== PROTOCOL_VERSION || m.type !== 'phone.following' || m.edition !== this.env.EDITION || m.gameId !== game.gameId) return;
    ws.serializeAttachment({ ...attachment, followingGame: game.gameId } satisfies PhoneAttachment);
    if (!game.liveCards?.enabled || game.liveCards.edition !== this.env.EDITION) return;
    // Trust only the bounded, parsed subscription on this socket. A message cannot add its own IDs.
    const ids = new Set(this.room.followed);
    const before = ids.size;
    for (const id of attachment.cards) ids.add(id);
    if (ids.size === before) return;
    try {
      this.commitFeed({ ...this.room, followed: [...ids] });
    } catch (error) {
      this.logEvery('phone cards', `could not save phone cards: ${errorText(error)}`);
      // A fresh subscription will retry. Failure must not stop other phones or the show.
      ws.close(TRY_AGAIN_CLOSE, 'retry the feed');
      return;
    }
    for (const show of this.sockets('show')) this.sendFollowed(show);
  }

  // ---- what Admin sees of the phones, and says to them ------------------------------------------------------
  phonesNow(): PhonesNow {
    this.counted();
    const counts = new Map<number, number>();
    const phones = this.sockets('phone');
    for (const ws of phones) for (const card of (ws.deserializeAttachment() as PhoneAttachment).cards) counts.set(card, (counts.get(card) ?? 0) + 1);
    return { phones: phones.length, cards: [...counts].sort((a, b) => a[0] - b[0]).map(([card, n]) => ({ card, phones: n })) };
  }

  /** The banner and the sounds default as every phone has them (the public state). */
  playerSettings(): { notice: string | null; soundsDefault: boolean } {
    this.counted();
    return { notice: this.room.feed.state.notice, soundsDefault: this.room.feed.state.soundsDefault };
  }

  /** The phones' «Avís»: from Admin (`identity`, the Worker's), a console through the cloud, or the laptop's link. */
  setNotice(notice: unknown, from: string | 'console' | 'link' | null = null): SettingSave {
    this.counted();
    const by: ActivityActor | null = from === 'console' || from === 'link' ? from : from === null ? null : actorOf(from);
    if (notice !== null && (typeof notice !== 'string' || notice.trim().length > CLOUD.maxNoticeLength)) {
      this.adminRow('notice.set', by, { ok: false });
      return { ok: false, error: `notice must be null or a text of at most ${CLOUD.maxNoticeLength} characters` };
    }
    const text = typeof notice === 'string' && notice.trim() ? notice.trim() : null;
    const changed = text !== this.room.feed.state.notice;
    if (changed) this.publishSaved([{ kind: 'notice', notice: text }]);
    this.tellNotice();
    // The text is public (every phone shows it).
    this.adminRow('notice.set', by, { ok: true, changed, notice: text });
    return { ok: true };
  }

  /**
   * The phones' «Avís» as it is now, to the consoles here (notice.now) and the laptop's link (cloud.notice, for the
   * relay's consoles): after every save, changed or not, so the console that set it sees it land.
   */
  private tellNotice(): void {
    const notice = this.room.feed.state.notice;
    const text = JSON.stringify(noticeNowMessage(notice, this.room.feed.state.soundsDefault));
    for (const consoleWs of this.consoles()) this.send(consoleWs, text);
    for (const show of this.sockets('show')) this.reply(show, { type: 'cloud.notice', notice, soundsDefault: this.room.feed.state.soundsDefault });
  }

  setSoundsDefault(soundsDefault: unknown, identity: string | null = null): SettingSave {
    this.counted();
    if (typeof soundsDefault !== 'boolean') return { ok: false, error: 'soundsDefault must be true or false' };
    const changed = soundsDefault !== this.room.feed.state.soundsDefault;
    if (changed) this.publishSaved([{ kind: 'sounds', soundsDefault }]);
    this.tellNotice();
    const by = identity === 'console' || identity === 'link' ? identity : identity === null ? null : actorOf(identity);
    this.adminRow('sounds.set', by, { ok: true, changed, soundsDefault });
    return { ok: true };
  }

  // ---- the hooks' review (D630) ---------------------------------------------------------------------------
  /** Each song's newest decision and every note of a repertoire, with how many rows it keeps. */
  reviewState(repertoire: string): ReviewState {
    this.counted();
    const hooks = this.rows('SELECT * FROM review_hooks WHERE repertoire = ?', repertoire);
    const notes = this.rows('SELECT * FROM review_notes WHERE repertoire = ? ORDER BY saved_ms', repertoire);
    return reviewStateOf(repertoire, hooks, notes);
  }

  /** A song's rows, newest first: its history, to restore one. */
  reviewHistory(repertoire: string, songId: number): ReviewHookRow[] {
    this.counted();
    return this.rows('SELECT * FROM review_hooks WHERE repertoire = ? AND song_id = ?', repertoire, songId).map(hookRowOf)
      .sort((a, b) => b.atMs - a.atMs || b.savedAtMs - a.savedAtMs);
  }

  /** One hook decision, or a restore of one of the song's rows: a new row, never an update. */
  addReviewHook(repertoire: string, songId: number, write: unknown, identity: string): ReviewAnswer {
    this.counted();
    const now = Date.now();
    const result = reviewHookWrite(write, {
      repertoire, songId, by: identity, nowMs: now,
      row: (id) => this.rows('SELECT * FROM review_hooks WHERE repertoire = ? AND id = ?', repertoire, id)[0] ?? null,
    });
    if (result.insert) {
      const r = result.insert;
      this.rows('INSERT INTO review_hooks (repertoire, id, song_id, at_ms, saved_ms, body, restored_from, saved_by, device, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        repertoire, r.id, songId, r.atMs, now, JSON.stringify(r.override), r.restoredFrom, identity, r.device, r.version);
    }
    return result.answer;
  }

  /** One transition note: a new row (a resend of one it has is a duplicate). */
  addReviewNote(repertoire: string, write: unknown, identity: string): ReviewAnswer {
    this.counted();
    const now = Date.now();
    const result = reviewNoteWrite(write, {
      repertoire, nowMs: now,
      has: (id) => this.rows('SELECT id FROM review_notes WHERE repertoire = ? AND id = ?', repertoire, id).length > 0,
    });
    if (result.insert) {
      const r = result.insert;
      this.rows('INSERT INTO review_notes (repertoire, id, saved_ms, body, saved_by, device, version) VALUES (?, ?, ?, ?, ?, ?, ?)',
        repertoire, r.id, now, JSON.stringify(r.note), identity, r.device, r.version);
    }
    return result.answer;
  }

  /** The cloud's clock, edition and current Game (the laptop's preflight), with where it stands: the Mac app names it
   * before a start that continues it. One row read, the Game's last entry's time; without it, the Game alone. */
  ping(): { nowMs: number; edition: string; current: { gameId: string; seq: number } | GameStand | null } {
    this.counted();
    const game = this.room.game;
    let current: { gameId: string; seq: number } | GameStand | null = null;
    if (game && game.seq > 0) {
      current = { gameId: game.gameId, seq: game.seq };
      try {
        const [last] = this.rows('SELECT at_ms FROM journal WHERE game_id = ? AND seq = ?', game.gameId, game.seq);
        if (last) current = gameStand(game, Number(last.at_ms));
      } catch (error) {
        this.logEvery('ping', `the current Game's last entry wasn't read (its place isn't said): ${errorText(error)}`);
      }
    }
    return { nowMs: Date.now(), edition: this.env.EDITION, current };
  }

  // ---- ordering through comandes (D401, D403, D404): Admin's «Comandes» panel (/ordering.json is D1's) ----
  orderingLink(): LinkAnswer {
    this.counted();
    return this.ordering.linkNow();
  }

  async setOrderingLink(body: unknown): Promise<LinkSave> {
    this.counted();
    const saved = await this.ordering.saveLink(body);
    this.adminRow('ordering.linkSaved', null, saved.ok ? { ok: true } : { ok: false, issues: saved.issues.length });
    return saved;
  }

  orderingStatus(): Promise<OrderingStatus> {
    this.counted();
    return this.ordering.status();
  }

  async syncOrdering(): Promise<OrderingStatus> {
    this.counted();
    const status = await this.ordering.syncNow();
    this.adminRow('ordering.synced', null, {});
    return status;
  }

  getStats(): RoomStats & { today: UsageReport; writes: WriteGuardState; link: { online: boolean; lastSeenAgoMs: number | null; journalDelayMs: number | null } } {
    // Read from memory: the usage row is saved by the counter's own rule (every 200 counts or a minute), never for a
    // read. The Mac app reads this every 10 s and the link every 30 s: a save for each was about 2,000 rows in a
    // four-hour night (write-budget.test.ts), and 11,500 in a day with both running.
    this.counted();
    const now = Date.now();
    const show = this.sockets('show')[0];
    const lastSeenMs = show ? (show.deserializeAttachment() as ShowAttachment).lastSeenMs : null;
    const writes = this.writes.state(now);
    const today = usageReport(this.usage.read(now), now);
    return {
      ...this.stats,
      phonesConnected: this.sockets('phone').length,
      consolesConnected: this.consoles().length,
      // The day's usage as it is: a tripped write breaker is no quota problem (its advice, Workers Paid, would be wrong
      // for a write loop), so it shows in `writes` only (tripped, trippedAtMs, top), which the preflight reads.
      today,
      writes,
      link: { online: Boolean(show), lastSeenAgoMs: lastSeenMs === null ? null : now - lastSeenMs, journalDelayMs: this.journalDelayMs },
    };
  }

  // ---- the activity log (tools/activity/README.md, domain/activity.ts) ---------------------------------------
  /**
   * The laptop's rows: each checked (a bad one skipped and counted, never the batch), stored once by their id, and the
   * highest seq of each session acked. Nothing is stored while the write breaker is tripped, past the activity budget or
   * once the day's usage reaches its warning share: then `later`, and the link sends them again.
   */
  private onActivity(ws: WebSocket, upload: LinkActivity): void {
    const batch = readActivityBatch(upload.rows);
    if (batch.bad > 0) {
      this.stats.activityBad += batch.bad;
      this.logEvery('activity bad', `link.activity: ${batch.bad} row(s) skipped (${batch.firstError ?? 'bad'})`);
    }
    if (batch.rows.length > 0 && !this.storeActivity(batch.rows, false)) {
      this.stats.activityLater += 1;
      return this.reply(ws, { type: 'cloud.activityAck', acked: [], skipped: batch.bad, later: true });
    }
    this.stats.activityStored += batch.rows.length;
    this.reply(ws, { type: 'cloud.activityAck', acked: batch.acked, skipped: batch.bad, later: false });
  }

  /**
   * A phone's message (protocol phone.ts): a clock ping gets only the current time. A QR report becomes one row (U303). Other input is
   * counted. At most PHONE_MESSAGES.qrOpenedPerConnection a connection (its attachment counts them, through hibernation),
   * so a client in a loop adds no more; the rows go through the write guard's `activity` kind like the cloud's others
   * (none while tripped, at most its rows a minute in all, none past the day's warning share). QR reports get no answer.
   */
  private onPhoneMessage(ws: WebSocket, attachment: PhoneAttachment, message: string | ArrayBuffer, now: number): void {
    if (typeof message === 'string' && message.length <= PHONE_MESSAGES.maxBytes && message.includes('phone.following')) {
      let body: unknown;
      try {
        body = JSON.parse(message);
      } catch {
        return;
      }
      return this.following(ws, attachment, body);
    }
    // A public clock reply names only the cloud time. It neither discloses a laptop clock nor advances the feed.
    if (typeof message === 'string' && message.length <= PHONE_MESSAGES.maxBytes && message.includes('clock.ping')) {
      let ping;
      try {
        ping = readClockPing(JSON.parse(message));
      } catch {
        return;
      }
      if (ping) {
        const pong: ClockPong = { v: PROTOCOL_VERSION, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs: now };
        this.send(ws, JSON.stringify(pong));
        return;
      }
    }
    const read = readPhoneMessage(message);
    if (!read.ok) return;
    if (attachment.qrOpened >= PHONE_MESSAGES.qrOpenedPerConnection) {
      this.stats.qrOpenedDropped += 1;
      return;
    }
    ws.serializeAttachment({ ...attachment, qrOpened: attachment.qrOpened + 1 } satisfies PhoneAttachment);
    if (this.cloudRow(qrOpenedFields(read.message, now, this.room.feed.state))) this.stats.qrOpenedStored += 1;
    else this.stats.qrOpenedDropped += 1;
  }

  /** Store rows (INSERT OR IGNORE, one transaction). False when they weren't: refused for now, or SQLite failed. Never throws. */
  private storeActivity(rows: readonly { row: ActivityRow; json: string }[], force: boolean): boolean {
    const now = Date.now();
    try {
      if (!force) {
        // The night's own writes come first: past the day's warning share the activity log waits for the next day.
        if (usageReport(this.usage.read(now), now).level !== 'ok') return false;
        if (!this.writes.mayWriteActivity(rows.length, now)) return false;
      }
      this.ctx.storage.transactionSync(() => {
        for (const { row, json } of rows) this.rows(ACTIVITY_INSERT, ...activityColumns(row, json));
      });
      return true;
    } catch (error) {
      this.logEvery('activity', `activity rows weren't stored (the link sends them again): ${errorText(error)}`);
      return false;
    }
  }

  /**
   * One of the cloud's own rows (src 'cloud'); whether it was written. `force`: even while the breaker is tripped (its own
   * trip's row). Never throws.
   */
  private cloudRow(fields: CloudActivityFields, force = false): boolean {
    try {
      const row = this.activityLog.next(fields, Date.now(), this.room.game?.gameId ?? null);
      const check = checkActivityRow(row);
      if (!check.ok) {
        this.logEvery('activity row', `a cloud ${fields.kind} row wasn't written: ${check.error}`);
        return false;
      }
      if (!this.storeActivity([{ row, json: JSON.stringify(row) }], force)) return false;
      this.activityLog.wrote(row);
      return true;
    } catch (error) {
      this.logEvery('activity row', `a cloud ${fields.kind} row wasn't written: ${errorText(error)}`);
      return false;
    }
  }

  /** An Admin action (or a console's or the link's «Avís», the link's plan): who as a role only, never an email. */
  private adminRow(action: string, by: ActivityActor | null, fields: Record<string, unknown>): void {
    this.cloudRow({ kind: 'admin.action', action, by, ...fields });
  }

  /**
   * The phones' gauge, once a minute while anything is connected: tried on the first request, message or close of each
   * minute (the GameRoom has no timer of its own, so with only phones connected it samples as they come and go). Its row
   * is keyed by the minute (domain/activity.ts PHONE_GAUGE_SESSION), so a wake in a minute already sampled writes nothing.
   */
  private sampleActivity(now: number): void {
    try {
      if (!this.gauge.newMinute(now)) return;
      const phones = this.sockets('phone');
      const consoles = this.consoles().length;
      const projectors = this.projectors().length;
      const linkOnline = this.sockets('show').length > 0;
      if (phones.length === 0 && consoles === 0 && projectors === 0 && !linkOnline) return;
      const cards = phones.map((ws) => (ws.deserializeAttachment() as PhoneAttachment).cards);
      const row = this.gauge.row(this.gauge.sample(now, cards, { consoles, projectors, linkOnline }), now, this.wokeAtMs, this.room.game?.gameId ?? null);
      // Not written (the breaker, the budget): the counts go on, into the next minute's.
      if (this.storeActivity([{ row, json: JSON.stringify(row) }], false)) this.gauge.taken(now);
    } catch (error) {
      this.logEvery('activity gauge', `the phones' gauge wasn't sampled: ${errorText(error)}`);
    }
  }

  /** GET /api/activity: a page of rows in key order (domain/activity.ts activityPageSql). */
  activityPage(query: ActivityQuery): ActivityPage {
    this.counted();
    const { sql, bindings } = activityPageSql(query);
    const found = this.rows(sql, ...bindings);
    const page = found.slice(0, query.limit);
    const last = page.at(-1);
    const next = found.length > query.limit && last ? formatActivityCursor({ src: String(last.src), sessionId: String(last.session_id), seq: Number(last.seq) }) : null;
    return { rows: page.map((r) => String(r.row)), next };
  }

  // ---- storage ---------------------------------------------------------------------------------------------
  /**
   * The schema, made current with writes only where reads say a step is missing (SCHEMA_STEPS). A wake whose schema is
   * current writes nothing; the KV key that lets the next wake skip the reads is written in a try, so a refused write
   * never takes the constructor (and every request with it) down.
   * This does not keep the room up once the Free plan's rows written are spent: Cloudflare then refuses reads too (seen
   * live on 30 Nov at c9be04f8: the `SELECT name FROM sqlite_master` below threw «Exceeded allowed rows written in
   * Durable Objects free tier»), so the constructor still throws and the Worker answers 503 until 00:00 UTC. workerd's
   * tests only simulate refused writes. Workers Paid has no such daily stop.
   */
  private migrate(): void {
    const kv = this.ctx.storage.kv;
    const applied = kv.get<number>(SCHEMA_STEPS_KEY);
    this.countRows({ key: 'KV schemaSteps', kind: null }, 1, 0, Date.now());
    if (applied === SCHEMA_STEPS.length) return;
    const tables = new Set(this.rows("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => String(r.name)));
    for (const step of SCHEMA_STEPS) {
      const present = step.column === undefined ? tables.has(step.table) : this.rows(`PRAGMA table_info(${step.table})`).some((c) => c.name === step.column);
      if (present) continue;
      this.rows(step.sql);
      tables.add(step.table);
    }
    try {
      kv.put(SCHEMA_STEPS_KEY, SCHEMA_STEPS.length);
      this.countRows(SCHEMA_WRITE, 0, 1, Date.now());
    } catch (error) {
      this.logEvery('schema key', `the schema is current, but its KV key wasn't written (the next wake reads the schema again): ${errorText(error)}`);
    }
  }

  private load(): RoomSnapshot {
    const row = this.rows('SELECT body FROM snapshot WHERE id = 1')[0];
    if (row) {
      const stored = JSON.parse(String(row.body)) as RoomSnapshot;
      if (stored.schema === SCHEMA_VERSION) return withCurrentPlan(stored);
      console.error(`snapshot schema ${String(stored.schema)} is not ${SCHEMA_VERSION}: starting from an empty snapshot`);
    }
    return { schema: SCHEMA_VERSION, game: null, feed: { seq: 0, state: emptyPublicState(this.env.EDITION) } };
  }

  /** Write `room` as the snapshot row. Throws when SQLite refuses, and then nothing else changed. */
  private saveSnapshot(room: RoomSnapshot): void {
    this.rows(SNAPSHOT_SAVE, JSON.stringify(room));
  }

  /** `next` becomes the room once its snapshot is saved: if the save throws, memory stays as SQLite has it. */
  private commit(next: RoomSnapshot): void {
    this.saveSnapshot(next);
    this.room = next;
    this.snapshotSaved();
  }

  /** The room in memory is the snapshot row again: nothing left to save later. */
  private snapshotSaved(): void {
    this.snapshotPending = false;
    if (this.snapshotTimer !== null) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
  }

  /**
   * A live change to the public feed only (publish). Committed, unless the write breaker is tripped and a snapshot was
   * saved less than WRITE_GUARD.snapshotEveryMs ago: then it is the room in memory now, and the latest is saved when that
   * time is up (savePendingSnapshot, again until it is written), or with the next save that can't wait. Never for a
   * change someone is told was saved (publishSaved).
   */
  private commitFeed(next: RoomSnapshot): void {
    if (this.writes.maySaveFeedSnapshot(Date.now())) return this.commit(next);
    this.room = next;
    this.snapshotPending = true;
    this.scheduleSnapshotSave();
  }

  private scheduleSnapshotSave(): void {
    if (this.snapshotTimer !== null) return;
    this.snapshotTimer = setTimeout(() => {
      this.snapshotTimer = null;
      this.savePendingSnapshot();
    }, WRITE_GUARD.snapshotEveryMs);
  }

  /**
   * The room's latest snapshot, put off by commitFeed, once the breaker allows it. If SQLite refuses it, it is tried again
   * every WRITE_GUARD.snapshotEveryMs until it is written (or a save that can't wait writes the whole room): the timer
   * keeps the GameRoom awake meanwhile, so memory never stays ahead of SQLite into a hibernation.
   */
  private savePendingSnapshot(): void {
    if (!this.snapshotPending) return;
    if (!this.writes.maySaveFeedSnapshot(Date.now())) return this.scheduleSnapshotSave();
    try {
      this.saveSnapshot(this.room);
      this.snapshotSaved();
    } catch (error) {
      this.logEvery('snapshot', `the room's snapshot wasn't saved (kept in memory, tried again in ${WRITE_GUARD.snapshotEveryMs / 1000} s): ${errorText(error)}`);
      this.scheduleSnapshotSave();
    }
  }

  private storedEntry(gameId: string, seq: number): string | null {
    const row = this.rows('SELECT entry FROM journal WHERE game_id = ? AND seq = ?', gameId, seq)[0];
    return row ? String(row.entry) : null;
  }

  private entriesOf(gameId: string): JournalEntry[] {
    return this.rows('SELECT entry FROM journal WHERE game_id = ? ORDER BY seq', gameId).map((row) => JSON.parse(String(row.entry)) as JournalEntry);
  }

  /**
   * Run SQL, count the rows it read and wrote (the free plan's units, and the write breaker's), and return its result
   * rows. Every statement goes through here but the usage row's (saveUsage). An optional write (domain/write-guard.ts)
   * is skipped while the breaker is tripped, and never throws: it is logged and skipped.
   */
  private rows(query: string, ...bindings: (string | number | null | ArrayBuffer)[]): Record<string, SqlStorageValue>[] {
    const statement = this.statementOf(query);
    const now = Date.now();
    if (statement.kind !== 'optional') return this.run(statement, query, bindings, now);
    if (!this.writes.mayWriteOptional(statement, now)) return [];
    try {
      return this.run(statement, query, bindings, now);
    } catch (error) {
      this.logEvery(`optional ${statement.key}`, `${statement.key} failed, skipped (an optional write): ${errorText(error)}`);
      return [];
    }
  }

  private run(statement: Statement, query: string, bindings: (string | number | null | ArrayBuffer)[], now: number): Record<string, SqlStorageValue>[] {
    const cursor = this.sql.exec(query, ...bindings);
    const rows = cursor.toArray();
    this.countRows(statement, cursor.rowsRead, cursor.rowsWritten, now);
    return rows;
  }

  private statementOf(query: string): Statement {
    let statement = this.statements.get(query);
    if (!statement) {
      statement = statementOf(query);
      this.statements.set(query, statement);
    }
    return statement;
  }

  /** Rows read and written: the stats since waking, the breaker, and today's usage (but while the usage row is saved). */
  private countRows(statement: Statement, rowsRead: number, rowsWritten: number, now: number): void {
    this.stats.rowsRead += rowsRead;
    this.stats.rowsWritten += rowsWritten;
    this.writes.wrote(statement, rowsWritten, now);
    if (!this.usage || this.savingUsage) return;
    this.usage.count('rowsRead', rowsRead, now);
    this.usage.count('rowsWritten', rowsWritten, now);
  }

  /**
   * The usage counter wants a day saved: written in a microtask, so after the handler's synchronous part and never inside
   * its transactionSync (a usage write that failed there would roll back the journal's entries with it).
   */
  private queueUsageSave(usage: DailyUsage): void {
    this.unsavedUsage.set(usage.day, usage);
    if (this.usageSaveQueued) return;
    this.usageSaveQueued = true;
    queueMicrotask(() => {
      this.usageSaveQueued = false;
      this.saveUsage();
    });
  }

  /**
   * Write the usage rows waiting. Outside rows(): the row it writes is counted by hand (countOwnSave), never through the
   * counter's own count, so a save can't call for another (the 30 Nov loop), and nothing written meanwhile is counted
   * back into it. An optional write: skipped while the breaker is tripped, and a failure never breaks a request; either
   * way the day stays waiting, saved with the counter's next save.
   */
  private saveUsage(): void {
    if (this.savingUsage || this.unsavedUsage.size === 0) return;
    const statement = this.statementOf(USAGE_SAVE);
    this.savingUsage = true;
    try {
      for (const [day, usage] of [...this.unsavedUsage]) {
        const now = Date.now();
        if (!this.writes.mayWriteOptional(statement, now)) return;
        const cursor = this.sql.exec(USAGE_SAVE, day, JSON.stringify(usage));
        cursor.toArray();
        this.unsavedUsage.delete(day);
        this.countRows(statement, cursor.rowsRead, cursor.rowsWritten, now);
        this.usage.countOwnSave(cursor.rowsRead, cursor.rowsWritten, now);
      }
    } catch (error) {
      this.logEvery('usage', `today's usage wasn't saved (kept in memory, saved with its next save): ${errorText(error)}`);
    } finally {
      this.savingUsage = false;
    }
  }

  /** console.error, at most once a LOG_EVERY_MS for each kind of failure, so a failing write can't flood the log. */
  private logEvery(kind: string, line: string): void {
    const now = Date.now();
    if (now - (this.loggedAtMs.get(kind) ?? Number.NEGATIVE_INFINITY) < LOG_EVERY_MS) return;
    this.loggedAtMs.set(kind, now);
    console.error(line);
  }

  // ---- sending -----------------------------------------------------------------------------------------
  private sockets(tag: SocketTag): WebSocket[] {
    return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  private snapshotMessage(): string {
    const build = this.served.player;
    const message: PublicSnapshot = { v: PROTOCOL_VERSION, type: 'public.state', seq: this.room.feed.seq, nowMs: Date.now(), state: this.room.feed.state, ...(build ? { build } : {}) };
    return JSON.stringify(message);
  }

  private deltaMessage(changes: PublicChange[]): string {
    const message: PublicDelta = { v: PROTOCOL_VERSION, type: 'public.delta', seq: this.room.feed.seq, nowMs: Date.now(), changes };
    return JSON.stringify(message);
  }

  private broadcast(text: string): void {
    this.stats.broadcasts += 1;
    for (const ws of this.sockets('phone')) this.send(ws, text);
  }

  private send(ws: WebSocket, text: string): void {
    try {
      ws.send(text);
      this.stats.messagesOut += 1;
    } catch {
      // closing: its webSocketClose cleans up
    }
  }

  private reply(ws: WebSocket, body: DistributiveOmit<CloudMessage, 'v' | 'nowMs'>): void {
    this.send(ws, JSON.stringify({ v: PROTOCOL_VERSION, ...body, nowMs: Date.now() }));
  }

  private refuse(ws: WebSocket, detail: string, seq: number | null): void {
    this.stats.refused += 1;
    this.reply(ws, { type: 'cloud.refused', detail, seq });
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Where a round stands, as the engine's `resumeAt` takes it, with its short code. */
function resumeToken(round: NonNullable<GameRecord['round']>): ResumeToken {
  const point = {
    round: round.number,
    kind: round.kind,
    // The round's valid cards, and so its Queue, depend on its card type (formatResumeToken writes it only when
    // it isn't the kind's default).
    cardType: round.cardType,
    // And on its side (D178): the side's pool is the Queue's songs (the code's C<n>, written only when it isn't 1).
    ...(round.side && round.side !== DEFAULT_SIDE ? { side: round.side } : {}),
    shuffleSeed: round.shuffleSeed,
    shuffleAttempts: round.shuffleAttempts,
    position: round.position,
    lastSongId: round.position >= 0 ? (round.queue[round.position] ?? null) : null,
    lineConfirmedFrom: round.climbingTo === 'bingo' ? round.climbFrom : null,
  };
  return { ...point, text: formatResumeToken(point) };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function text(status: number, body: string): Response {
  return new Response(`${body}\n`, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

function newStats(sinceMs: number): RoomStats {
  return {
    sinceMs,
    phonesConnected: 0,
    phonesAccepted: 0,
    consolesConnected: 0,
    consolesAccepted: 0,
    commandsRelayed: 0,
    showsAccepted: 0,
    messagesIn: 0,
    phoneMessagesIn: 0,
    messagesOut: 0,
    broadcasts: 0,
    uploads: 0,
    entriesStored: 0,
    duplicates: 0,
    gaps: 0,
    conflicts: 0,
    refused: 0,
    rowsRead: 0,
    rowsWritten: 0,
    floodsClosed: 0,
    activityStored: 0,
    activityBad: 0,
    activityLater: 0,
    qrOpenedStored: 0,
    qrOpenedDropped: 0,
  };
}
