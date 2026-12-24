// Every tunable of the cloud and the laptop's cloud link. The phones' own tunables (reconnect, offline notice,
// card cap) live in the public feed contract (protocol/public.ts `PUBLIC_FEED`), because the player app shares them.
import { PUBLIC_FEED } from '@quina/protocol';

export const CLOUD = Object.freeze({
  /** The most entries one `link.journal` upload may carry. The link sends bigger backlogs in several. */
  maxEntriesPerUpload: 200,
  /** The largest message the Durable Object accepts from the laptop (bytes of JSON text). */
  maxLinkMessageBytes: 1 << 20,
  /** One journal entry may not be bigger than this (a `round.started` with a 500-song Queue is about 4 KB). */
  maxEntryBytes: 64 * 1024,
  /**
   * The laptop counts as offline when nothing has arrived from it for this long. The link sends a keepalive
   * every `linkKeepaliveMs` when it has nothing else to say, so a silence means the connection is gone.
   */
  showSilenceMs: 50_000,
  /** The longest «Avís» (Admin's banner, a console's) every phone may get: the public feed's. */
  maxNoticeLength: PUBLIC_FEED.maxNoticeLength,
  /** The largest Game plan Admin may save (bytes of JSON). Logos are files, never inside it. */
  maxPlanBytes: 256 * 1024,
  /**
   * The replaced plans the GameRoom keeps, to restore a bad save (D631, domain/plan-versions.ts keepsReplaced and
   * thinnedHistory): one row per editing burst (Admin autosaves 600 ms after each edit), the newest 20, then the oldest
   * of each hour for 14 days, then the oldest of each day for 60 days. At most ~420 rows of at most maxPlanBytes.
   */
  planHistory: Object.freeze({ burstMs: 5 * 60_000, newest: 20, hourlyMs: 14 * 86_400_000, dailyMs: 60 * 86_400_000 }),
  /**
   * The hourly backup (D631, domain/backups.ts): the edition's export, plan, plan history and ordering rows, as
   * JSON in the MEDIA bucket at backups/<edition>/<yyyy-mm-dd-hh>.json (UTC), deleted after this long.
   */
  backupKeepMs: 30 * 86_400_000,
  /**
   * Media Admin uploads (sponsor logos, prize pictures), kept in the GameRoom. Each is a pair, keyed by the
   * fallback's content hash: the PNG or JPEG at /media/<key>.png|.jpg and its JPEG XL at /media/<key>.jxl (the
   * user's choice: JXL, never WebP; Admin encodes it in the browser). Each file at most maxBytes.
   */
  media: {
    maxBytes: 300 * 1024,
    maxFiles: 200,
    /** The fallbacks: raster images only (an SVG served from this origin could run script). */
    types: { 'image/png': 'png', 'image/jpeg': 'jpg' } as Readonly<Record<string, string>>,
    maxNameLength: 100,
    /** How long a .jxl URL that answered with the fallback (no JXL yet) may be cached. */
    fallbackForJxlMaxAgeS: 300,
  },
  /**
   * A time phones get from the engine's state, on the cloud's clock, is sent again for the same thing only when it moved
   * this many ms or more from the one last sent: the beat's downbeat (PublicState.beat), the Pausa's start
   * (`pause.sinceMs`) and the Break's guide end (`interval.guideEndMs`). The engine keeps each fixed on the laptop's
   * clock, but the clock offset (domain/clock.ts) only steps down, to a new smallest (received − sent) sample: by a few
   * ms once settled, and 1 ms at a time while NTP slews the laptop's clock (at NTP's 500 ppm limit, a step every 2 s).
   * Each change is a stored row and a message to every phone: sent at every step, a Pausa or a Break with states
   * flowing would be up to 1,800 of them an hour; 180 with this. The engine's own changes always pass: the beat's
   * re-anchors (drift beyond about 30 ms, a landing, a loop re-cue, a Pausa resume), a new Pausa, the presenters moving
   * the Break's end by minutes (F31). Phones stay within this of the projector, and a slow drift corrects itself once
   * it passes it, since the comparison is with the last value sent. A Pausa or a Break starting or ending, a new next
   * round, bpm or metre always go.
   */
  timeResendMs: 10,
  /**
   * A projector page (`/ws/projector`) that arrives while the GameRoom has no state to give it (it woke from hibernation,
   * which keeps none) asks the show for one through the link, at most this often: a public page can't make it ask more.
   */
  projectorStateAskMs: 5_000,
  /** The GameRoom is placed near the venue (Begur, Catalonia). */
  locationHint: 'weur' as DurableObjectLocationHintName,
});

/** The laptop's cloud link (laptop/). */
export const LINK = Object.freeze({
  /** How long the link waits for one of the plan's images from the cloud (/media/…). */
  mediaFetchTimeoutMs: 15_000,
  /** A keepalive when nothing else was sent for this long: one client, about 1 request an hour (20 messages = 1). */
  keepaliveMs: 20_000,
  /** Reconnect to the cloud: full jitter, the first retry within 1 s, doubling up to 30 s. */
  reconnectFirstMs: 1_000,
  reconnectCapMs: 30_000,
  /** A connection that stayed up this long resets the backoff. */
  stableAfterMs: 60_000,
  /**
   * A line that dies without a goodbye (the hotspot out of range) closes nothing: a connection the cloud hasn't taken in
   * this long is tried again, and an open one that has said nothing for pingEveryMs is asked (a WebSocket ping, which
   * Cloudflare answers without waking the GameRoom) and given up pongTimeoutMs later. Without them a link that lost its
   * line while reconnecting waited for ever, the phones frozen until the show was stopped and started.
   */
  handshakeTimeoutMs: 10_000,
  pingEveryMs: 10_000,
  pongTimeoutMs: 10_000,
  /** Reconnect to the local relay: it is on the same machine, so retry quickly. */
  relayRetryMs: 1_000,
  /** At most one forwarded `state` per this many ms (the latest wins), for the consoles connected through the cloud. */
  stateEveryMs: 250,
  /** Wait this long for an ack before sending the same upload again. */
  ackTimeoutMs: 10_000,
  /**
   * The activity log's uploads (laptop/activity-upload.ts, `link.activity`): one batch (at most ACTIVITY_BATCH_MAX rows,
   * `activityBatchBytes` of JSON) at most this often, and only while no journal upload waits. A backlog of a night's
   * 10,000 rows goes up in some 12 minutes, under the GameRoom's activity budget (WRITE_GUARD.activityRowsPerMin).
   */
  activityEveryMs: 15_000,
  activityBatchBytes: 512 * 1024,
  /** The cloud answered `later` (its breaker, its budget, a busy day): the next batch waits this long. */
  activityLaterMs: 60_000,
  /** The link's `upload.lagged` row: journal entries waiting for the cloud this long. */
  uploadLaggedMs: 30_000,
});

/** The media sync (laptop/media-sync.ts, `npm run media -- push|pull`). */
export const MEDIA_SYNC = Object.freeze({
  /** Blobs going up at once (a push, from the main laptop). */
  concurrency: 4,
  /**
   * Blobs coming down at once (a pull, «Prepara aquest portàtil»'s media step). Each blob streams through the Worker
   * from R2 (WEUR) at only about 1–1.5 MB/s on its own far from the bucket (measured 29 Nov from Larnaca: one stream
   * 0.8 MB/s, 4 at once about 1 MB/s in all, 12 at once 17 MB/s on a 30 MB/s line), so a pull runs many at once: 8 GB
   * in minutes, not hours.
   */
  downloadConcurrency: 16,
  /**
   * Tries per request (each blob's upload or download, a page of the bucket's list, a manifest's GET and PUT, a prune) when the failure may pass: a
   * network error (an HTTP/2 stream reset killed a 2,796-file push once), HTTP 5xx or 429, or a download cut off.
   */
  attempts: 5,
  /** The wait before each retry, as the link's reconnect: full jitter, the first within 1 s, doubling up to 30 s. */
  retryFirstMs: 1_000,
  retryCapMs: 30_000,
});

/** Durable Object location hints (Cloudflare's names). */
type DurableObjectLocationHintName = 'wnam' | 'enam' | 'sam' | 'weur' | 'eeur' | 'apac' | 'oc' | 'afr' | 'me';
