// What the Worker's HTTP API answers (/api/export, /api/stats). Types only, so Node code (the load test, the
// tests, a future Admin) can use them without the Workers runtime.
import type { GamePlan, GameRecord, JournalEntry, ResumeToken } from '@quina/protocol';
import type { FlaggedDecision } from './domain/flags.ts';
import type { PublicState } from '@quina/protocol';

/** Counters since the GameRoom last woke (hibernation and restarts reset them). */
export interface RoomStats {
  sinceMs: number;
  phonesConnected: number;
  phonesAccepted: number;
  consolesConnected: number;
  consolesAccepted: number;
  /** Console commands handed to the laptop link. */
  commandsRelayed: number;
  showsAccepted: number;
  messagesIn: number;
  phoneMessagesIn: number;
  messagesOut: number;
  broadcasts: number;
  uploads: number;
  entriesStored: number;
  duplicates: number;
  gaps: number;
  conflicts: number;
  refused: number;
  rowsRead: number;
  rowsWritten: number;
  /** Sockets closed for sending far too much (domain/rate-cap.ts). */
  floodsClosed: number;
  /** The activity log's uploads (link.activity): rows taken, rows skipped for failing their check, uploads answered `later`. */
  activityStored: number;
  activityBad: number;
  activityLater: number;
  /** The phones' `phone.qrOpened` (U303): rows written, and messages not kept (over a connection's share, or the write guard's). */
  qrOpenedStored: number;
  qrOpenedDropped: number;
}

/**
 * The answer to PUT /api/plan, and to the GameRoom's setPlan. `stale` (HTTP 409): the save was based on another
 * version than the plan there now (`savedAtMs`); Admin tells the person to reload.
 */
export type PlanSave =
  | { ok: true; plan: GamePlan; savedAtMs: number }
  | { ok: false; errors: string[]; stale?: false }
  | { ok: false; errors: string[]; stale: true; savedAtMs: number | null };

export type { PlanHistoryItem } from './domain/plan-versions.ts';

/** The answer to POST /api/media (the fallback) and PUT /api/media/<key>.jxl: where it is served, and its key. */
export type MediaSave = { ok: true; path: string; key: string } | { ok: false; status: 404 | 413 | 415 | 507; error: string };

/** One uploaded image pair, for Admin's picker (GET /api/media), newest first. */
export interface MediaItem {
  key: string;
  name: string | null;
  /** The PNG or JPEG (or a WebP from before JXL), at /media/<key>.<ext>. */
  fallback: string;
  /** /media/<key>.jxl: the JPEG XL, or the fallback's bytes while there is none (so a <picture> never breaks). */
  jxl: string;
  contentType: string;
  size: number;
  /** The JPEG XL's size, or null when there is none yet. */
  jxlSize: number | null;
  uploadedAtMs: number;
}

/** One Game of the edition, for Admin's resume picker (GET /api/games). */
export interface GameSummary {
  gameId: string;
  /** Its last entry. */
  seq: number;
  firstAtMs: number;
  lastAtMs: number;
  /** The rounds it reached. */
  rounds: number;
  current: boolean;
  /**
   * For the current Game, while its round is in play (null between rounds, Q36: that round is over): where its round
   * stands, as the engine's `resumeAt` takes it, with `text` the same short code the laptop shows (protocol/resume.ts). SECRET: the seed, with the Pool and the cards in play,
   * gives the whole Queue; organizers only, never on a screen by default.
   */
  resumePoint: ResumeToken | null;
  /** Accepted claims to look at: their Check didn't pass (a win by hand, D121) or their card was outside the list in play (domain/flags.ts). Usually empty. */
  flaggedDecisions: FlaggedDecision[];
}

/** The answer to POST /api/resume. */
export type ResumeResult = { ok: true; gameId: string; seq: number; laptopOnline: boolean } | { ok: false; error: string };

/** Phones following the feed now (GET /api/phones). Anonymous: card numbers only, never who. */
export interface PhonesNow {
  phones: number;
  /** Each card number followed, and on how many phones, by card number. */
  cards: { card: number; phones: number }[];
}

/** The answer to PUT /api/notice and PUT /api/sounds. */
export type SettingSave = { ok: true } | { ok: false; error: string };

/** The whole edition as JSON (Admin's export). */
export interface EditionExport {
  edition: string;
  exportedAtMs: number;
  currentGameId: string | null;
  games: { gameId: string; entries: JournalEntry[]; record: GameRecord | null; error: string | null; flaggedDecisions: FlaggedDecision[] }[];
  publicState: PublicState;
}
