// The wire protocol between the show laptop's cloud link (laptop/) and the GameRoom (src/game-room.ts), over
// the WebSocket at /ws/show. Both ends are Platform's; the shared contracts (commands, events, the journal, the
// public feed) stay in @quina/protocol. Every message carries `v` (the protocol version) and the sender's clock.
//
//   link → cloud   link.hello    once per connection: which Game the laptop is playing and how far its journal goes
//                  link.journal  journal entries, in seq order (idempotent: resending is always safe)
//                  link.event    one live show event (domain/consoles.ts says which: what phones and the projector
//                                pages need, plus everything but the journal while a console listens in the cloud), or
//                                one of the supervisor's messages for the projector screens (relay.screens, relay.identify)
//                  link.ping     a keepalive when nothing else was sent for a while (laptop only; phones never)
//                  link.fetch    send me a Game's entries from fromSeq (a new laptop, or a copy behind the cloud's)
//                  link.plan     a Game plan saved on the laptop's network with no cloud (the relay's PUT /api/plan),
//                                newer than the cloud's: the cloud takes it if it passes checkGamePlan for its edition
//                  link.notice   the phones' «Avís» from a console on the laptop's relay (protocol notice.ts), or null
//                                to clear it: the cloud takes it as Admin's PUT /api/notice, and answers cloud.notice
//                  link.activity the laptop's activity log rows (tools/activity/README.md), at most ACTIVITY_BATCH_MAX;
//                                the cloud stores them (skipping a row that fails checkActivityRow) and answers
//                                cloud.activityAck. An older cloud refuses it (cloud.refused, seq null): the link only logs it
//   cloud → link   cloud.welcome the cloud's edition, and the last entry it has for the hello's Game
//                  cloud.ack     the last entry it has after an upload (send from ackSeq + 1)
//                  cloud.need    entries are missing: send again from fromSeq
//                  cloud.conflict the cloud has a different entry `seq` for this Game: stop uploading, a person decides
//                  cloud.refused a message it could not take (bad shape, broken entry)
//                  cloud.followed private card observations since activation, including catch-up on hello
//                  cloud.command a console's command (checked), for the show: the link hands it to the relay
//                  cloud.consoles how many consoles listen through the cloud (the link forwards more while > 0), and
//                                their ids (`cloud:<hello clientId>`, D234's lock): on the link's hello and whenever a
//                                console comes or goes; the link hands the ids to the relay as protocol `cloud.consoles`.
//                                An older link reads only `count` and ignores `ids`
//                  cloud.screens the online projector screens on /ws/projector (D300, D349), by number: on the link's
//                                hello and whenever one says hello or goes; the link hands them to the relay in its
//                                protocol `link.cloud`, for the Mac app's Pantalles. An older link ignores it
//                  cloud.plan    the Game plan and when it was saved, on hello and on every change (the laptop keeps
//                                a copy: cloud-plan.json, which the relay pushes to the laptop's screens)
//                  cloud.journal entries the link asked for, or Admin's resume pushed, in chunks (`done` on the last)
//                  cloud.resume  Admin's manual resume: the show page should resume this Game (then cloud.journal)
//                  cloud.activityAck the highest seq stored for each session of a link.activity, or `later` when the cloud
//                                kept none of it for now (its write breaker, its activity budget): the link sends it again
//                                later. An older link never sends link.activity, so never hears it
//                  cloud.notice  the phones' «Avís» (null: none): on the link's hello, after every change (Admin's, a
//                                console's), and in answer to each link.notice; the link hands it to the relay in its
//                                protocol `link.cloud`, for the consoles' menu. An older link ignores it
// Close codes: 4001 another laptop connected (this one stops reconnecting), 4002 silent for too long,
// 4400 a malformed hello.
import {
  readSpotifyControl, readSpotifyView, spotifyId, type SpotifyControl, type SpotifyView,
  ACTIVITY_BATCH_MAX,
  ACTIVITY_SOURCES,
  PROTOCOL_VERSION,
  WIN_KINDS,
  isEvent,
  isScreenClientId,
  readRelayIdentify,
  readRelayScreens,
  type Command,
  type GamePlan,
  type IncomingEvent,
  type JournalEntry,
  type OnlineScreen,
  type ProtocolVersion,
  type RelayIdentify,
  type RelayScreens,
} from '@quina/protocol';
import { NEVER_FORWARDED } from './domain/consoles.ts';

export interface LinkHello {
  v: ProtocolVersion;
  type: 'link.hello';
  /** Identifies this link process (log lines, the console's connection list). */
  clientId: string;
  /** Can echo the room’s clock probes. Old links use passive timing. */
  clockSync?: boolean;
  /** The Game the laptop's journal is for, or null before its first entry. */
  gameId: string | null;
  /** The last `seq` in the laptop's journal for that Game (0 if none). */
  lastSeq: number;
  sentAtMs: number;
}

export interface LinkJournal {
  v: ProtocolVersion;
  type: 'link.journal';
  gameId: string;
  /** JournalEntry values; the cloud checks each one (src/domain/journal-check.ts). */
  entries: unknown[];
  sentAtMs: number;
}

/** A message for the projector screens that the link forwards (domain/consoles.ts SCREENS_MESSAGE_TYPES). */
export type ScreensMessage = RelayScreens | RelayIdentify;

/** An event the link may forward: any show event or the relay's client list, but never the journal; or a screens message. */
export type ForwardableEvent = Exclude<IncomingEvent, { type: (typeof NEVER_FORWARDED)[number] }> | ScreensMessage;

/** One of the supervisor's messages for the projector screens, checked as the relay checks it; null for anything else. */
export function readScreensMessage(value: unknown): ScreensMessage | null {
  const screens = readRelayScreens(value);
  if (screens) return { v: PROTOCOL_VERSION, type: 'relay.screens', screens };
  return readRelayIdentify(value);
}

export interface LinkEvent {
  v: ProtocolVersion;
  type: 'link.event';
  event: ForwardableEvent;
  sentAtMs: number;
}

export interface LinkPing {
  v: ProtocolVersion;
  type: 'link.ping';
  echoMs?: number;
  sentAtMs: number;
}

export interface LinkFetch {
  v: ProtocolVersion;
  type: 'link.fetch';
  gameId: string;
  fromSeq: number;
  sentAtMs: number;
}

/** A plan saved on the laptop while the cloud was away, newer than the cloud's (relay/plan.ts, local-plan.json). */
export interface LinkPlan {
  v: ProtocolVersion;
  type: 'link.plan';
  /** A GamePlan; the cloud checks it with checkGamePlan. */
  plan: unknown;
  /** When it was saved, on the laptop's clock (the cloud converts it with the clock offset it keeps). */
  savedAtMs: number;
  sentAtMs: number;
}

/** The phones' «Avís» from a console on the laptop's relay (protocol notice.ts): the text, or null to clear it. */
export interface LinkNotice {
  v: ProtocolVersion;
  type: 'link.notice';
  notice: string | null;
  sentAtMs: number;
}

/** Rows of the laptop's activity log (protocol activity.ts), in each session's seq order; the cloud checks each one. */
export interface LinkActivity {
  v: ProtocolVersion;
  type: 'link.activity';
  rows: unknown[];
  sentAtMs: number;
}

export interface LinkSounds {
  v: ProtocolVersion;
  type: 'link.sounds';
  soundsDefault: boolean;
  sentAtMs: number;
}

/** Private ephemeral playback update. Never an event on the phone or projector feeds. */
export interface LinkSpotify {
  v: ProtocolVersion;
  type: 'link.spotify';
  sentAtMs: number;
  view: SpotifyView | null;
  ack?: string;
}

export type LinkMessage = LinkSpotify | LinkSounds | LinkHello | LinkJournal | LinkEvent | LinkPing | LinkFetch | LinkPlan | LinkNotice | LinkActivity;

export interface CloudWelcome {
  v: ProtocolVersion;
  type: 'cloud.welcome';
  edition: string;
  /** The hello's Game, which is now the cloud's current Game (null when the hello had none). */
  gameId: string | null;
  /** The last entry the cloud has for that Game: upload from ackSeq + 1. */
  ackSeq: number;
  /** The cloud's current Game before this hello, and its last entry (a new laptop may fetch it). */
  current: { gameId: string; seq: number } | null;
  nowMs: number;
}

export interface CloudAck {
  v: ProtocolVersion;
  type: 'cloud.ack';
  gameId: string;
  ackSeq: number;
  nowMs: number;
}

export interface CloudNeed {
  v: ProtocolVersion;
  type: 'cloud.need';
  gameId: string;
  fromSeq: number;
  nowMs: number;
}

export interface CloudConflict {
  v: ProtocolVersion;
  type: 'cloud.conflict';
  gameId: string;
  seq: number;
  detail: string;
  nowMs: number;
}

export interface CloudRefused {
  v: ProtocolVersion;
  type: 'cloud.refused';
  detail: string;
  /** The entry that broke an upload, when one did. */
  seq: number | null;
  nowMs: number;
}

/** A console's command, already checked with `checkCommand`, its `from` the console's `cloud:<clientId>` (or none). */
export interface CloudCommand {
  v: ProtocolVersion;
  type: 'cloud.command';
  command: Command;
  nowMs: number;
}

export interface CloudSpotify {
  v: ProtocolVersion;
  type: 'cloud.spotify';
  control: SpotifyControl;
  nowMs: number;
}

export interface CloudConsoles {
  /** Only a Worker with a private playback path advertises this. */
  spotify?: boolean;
  v: ProtocolVersion;
  type: 'cloud.consoles';
  /** Presenter consoles only. The total also includes Admin. */
  tablets?: number;
  /** Which consoles can show the presenter's claim pad. */
  tabletIds?: string[];
  /** Consoles that said hello. */
  count: number;
  /**
   * Their senders' ids, `cloud:<hello clientId>` (protocol `isCloudConsoleId`), each once, at most `CLOUD_CONSOLES_MAX`:
   * the `from` the cloud stamps on their commands (a console whose clientId isn't a plain id has none and isn't listed).
   * Added with D234's lock; a cloud from before it sends none.
   */
  ids?: string[];
  nowMs: number;
}

/** The online projector screens: every `/ws/projector` page that said hello, each number once (protocol readOnlineScreens). */
export interface CloudScreens {
  v: ProtocolVersion;
  type: 'cloud.screens';
  screens: OnlineScreen[];
  nowMs: number;
}

/** The edition's Game plan (null before Admin saves one), and when it was saved (cloud clock; null without a plan). */
export interface CloudPlan {
  v: ProtocolVersion;
  type: 'cloud.plan';
  plan: GamePlan | null;
  savedAtMs: number | null;
  nowMs: number;
}

/** Journal entries for the link's copy, in `seq` order. */
export interface CloudJournal {
  v: ProtocolVersion;
  type: 'cloud.journal';
  gameId: string;
  entries: JournalEntry[];
  /** The last chunk of this answer. */
  done: boolean;
  nowMs: number;
}

/** Admin's manual resume: the show page should resume `gameId` (its journal follows as cloud.journal). */
export interface CloudResume {
  v: ProtocolVersion;
  type: 'cloud.resume';
  gameId: string;
  /** The last entry of that Game. */
  seq: number;
  /** Who asked, as a role ('an organizer'), never an email: it is written to a file on the laptop. */
  by: string;
  nowMs: number;
}

/** The phones' «Avís» as the GameRoom has it (null: none). */
export interface CloudNotice {
  v: ProtocolVersion;
  type: 'cloud.notice';
  soundsDefault?: boolean;
  notice: string | null;
  nowMs: number;
}

/** What the cloud stored of a link.activity: the highest seq per session (stored now or before). */
export interface CloudActivityAck {
  v: ProtocolVersion;
  type: 'cloud.activityAck';
  acked: { src: (typeof ACTIVITY_SOURCES)[number]; sessionId: string; seq: number }[];
  /** Rows of the upload that failed their check: skipped, never sent again. */
  skipped: number;
  /** Nothing was stored for now (the write breaker is tripped, the activity budget is spent, or the day's usage is high):
   * send it again later. */
  later: boolean;
  nowMs: number;
}

export type CloudMessage = (import('@quina/protocol').FollowedCards & { nowMs: number }) | CloudSpotify | CloudActivityAck | CloudWelcome | CloudAck | CloudNeed | CloudConflict | CloudRefused | CloudCommand | CloudConsoles | CloudScreens | CloudPlan | CloudJournal | CloudResume | CloudNotice;

export const CLOSE = Object.freeze({
  /** Another laptop connected and took over: don't reconnect. */
  replaced: 4001,
  /** Nothing arrived for CLOUD.showSilenceMs. */
  silent: 4002,
  /** The first message wasn't a valid link.hello. */
  badHello: 4400,
});

/**
 * Which of a running link's connection attempts this is: `<run>.<n>`, `n` rising, no clock. A link gives up on an attempt
 * the cloud hasn't answered, and over a bad line that request can still arrive after the next one was taken. Taken as a
 * new laptop it would close the link's own live socket as `replaced`, and the link would stop for good.
 */
export const LINK_ATTEMPT_HEADER = 'x-quina-link-attempt';

export interface LinkAttempt {
  run: string;
  n: number;
}

/** The header's attempt; null when absent (an older laptop) or not one. */
export function readLinkAttempt(value: string | null): LinkAttempt | null {
  const match = /^([0-9a-f]{1,32})\.(\d{1,9})$/.exec(value ?? '');
  return match ? { run: match[1]!, n: Number(match[2]) } : null;
}

export type LinkCheck = { ok: true; message: LinkMessage } | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isGameId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 100;
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Check a message from the laptop. Never throws. Entries inside `link.journal` are checked by `ingest`. */
export function checkLinkMessage(value: unknown): LinkCheck {
  if (!isRecord(value)) return { ok: false, error: 'not an object' };
  if (value.v !== PROTOCOL_VERSION) return { ok: false, error: `protocol version ${String(value.v)} (expected ${PROTOCOL_VERSION})` };
  if (!isTime(value.sentAtMs)) return { ok: false, error: 'sentAtMs must be a number' };
  switch (value.type) {
    case 'link.hello':
      if (typeof value.clientId !== 'string' || !value.clientId || value.clientId.length > 100) return { ok: false, error: 'clientId must be a short string' };
      if (value.gameId !== null && !isGameId(value.gameId)) return { ok: false, error: 'gameId must be a short string or null' };
      if (!Number.isInteger(value.lastSeq) || (value.lastSeq as number) < 0) return { ok: false, error: 'lastSeq must be an integer ≥ 0' };
      return { ok: true, message: value as unknown as LinkHello };
    case 'link.journal':
      if (!isGameId(value.gameId)) return { ok: false, error: 'gameId must be a short string' };
      if (!Array.isArray(value.entries)) return { ok: false, error: 'entries must be a list' };
      return { ok: true, message: value as unknown as LinkJournal };
    case 'link.event': {
      const error = forwardedEventError(value.event);
      return error ? { ok: false, error } : { ok: true, message: value as unknown as LinkEvent };
    }
    case 'link.ping':
      if (value.echoMs !== undefined && !isTime(value.echoMs)) return { ok: false, error: 'invalid clock echo' };
      return { ok: true, message: value as unknown as LinkPing };
    case 'link.fetch':
      if (!isGameId(value.gameId)) return { ok: false, error: 'gameId must be a short string' };
      if (!Number.isInteger(value.fromSeq) || (value.fromSeq as number) < 1) return { ok: false, error: 'fromSeq must be an integer ≥ 1' };
      return { ok: true, message: value as unknown as LinkFetch };
    case 'link.plan':
      if (!isTime(value.savedAtMs)) return { ok: false, error: 'savedAtMs must be a number' };
      if (!isRecord(value.plan)) return { ok: false, error: 'plan must be a Game plan' };
      return { ok: true, message: value as unknown as LinkPlan };
    case 'link.spotify': {
      const view = readSpotifyView(value.view);
      if ((!view && value.view !== null) || (value.ack !== undefined && !spotifyId(value.ack)))
        return { ok: false, error: 'invalid playback update' };
      return { ok: true, message: { v: PROTOCOL_VERSION, type: 'link.spotify', sentAtMs: value.sentAtMs, view,
        ...(value.ack ? { ack: value.ack } : {}) } };
    }
    case 'link.sounds':
      if (typeof value.soundsDefault !== 'boolean') return { ok: false, error: 'soundsDefault must be a boolean' };
      return { ok: true, message: value as unknown as LinkSounds };
    case 'link.notice':
      // The length is the GameRoom's check (setNotice), as for Admin's PUT, so both refuse with the same words.
      if (!(value.notice === null || typeof value.notice === 'string')) return { ok: false, error: 'notice must be null or a text' };
      return { ok: true, message: value as unknown as LinkNotice };
    case 'link.activity':
      // Each row is checked by the GameRoom (domain/activity.ts readActivityBatch): a bad one is skipped, never the batch.
      if (!Array.isArray(value.rows)) return { ok: false, error: 'rows must be a list' };
      if (value.rows.length > ACTIVITY_BATCH_MAX) return { ok: false, error: `at most ${ACTIVITY_BATCH_MAX} rows per link.activity` };
      return { ok: true, message: value as unknown as LinkActivity };
    default:
      return { ok: false, error: `unknown message type ${String(value.type)}` };
  }
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

/** A night's public timetable as the projection reads it: at most a plan's rounds, each a number and a start. */
function isNightPublic(night: unknown): boolean {
  if (!isRecord(night) || !isRecord(night.public)) return false;
  const { rounds, endMs } = night.public;
  return isTime(endMs) && Array.isArray(rounds) && rounds.length <= 100 && rounds.every((r) => isRecord(r) && isCount(r.number) && isTime(r.startMs));
}

/**
 * A forwarded event: a known event type that isn't the journal, and for the types the public projection reads
 * (src/domain/projection.ts), the fields it reads. Consoles render the rest as the relay would hand it to them.
 */
function forwardedEventError(event: unknown): string | null {
  if (isRecord(event) && (event.type === 'relay.screens' || event.type === 'relay.identify')) return readScreensMessage(event) ? null : `${event.type} is malformed`;
  if (!isRecord(event) || !isEvent(event)) return 'event must be a show event';
  if ((NEVER_FORWARDED as readonly string[]).includes(event.type)) return `event type ${event.type} is not forwarded`;
  switch (event.type) {
    case 'state': {
      const { pause, interval, schedule } = event;
      if (pause !== null && !(isRecord(pause) && isTime(pause.sinceMs) && typeof pause.overlay === 'boolean')) return 'state.pause must be null or {sinceMs, overlay}';
      // The Break's start (Q38, the phones' ring): an older engine's state has none.
      if (interval !== null && !(isRecord(interval) && isCount(interval.nextRound) && isTime(interval.guideEndMs) && (interval.sinceMs === undefined || isTime(interval.sinceMs)))) {
        return 'state.interval must be null or {nextRound, guideEndMs} with an optional sinceMs';
      }
      if (!isRecord(schedule) || !isTime(schedule.gameEndMs)) return 'state.schedule.gameEndMs must be a number';
      // Horari's timetable (NightSchedule.public), the only part of the night phones get: an older engine has no `night`.
      if (!(schedule.night === undefined || schedule.night === null || isNightPublic(schedule.night))) {
        return 'state.schedule.night must be null or have public {rounds: [{number, startMs}], endMs}';
      }
      if (!(event.transition === null || isRecord(event.transition)) || !(event.suspense === null || isRecord(event.suspense))) return 'state.transition and state.suspense must be null or objects';
      return null;
    }
    case 'transition.scheduled':
      if (!isTime(event.spinStartAtMs) || !isTime(event.landAtMs)) return 'transition.scheduled needs spinStartAtMs and landAtMs';
      // D237's public spinSeed; an older engine sends none.
      if (!(event.spinSeed === undefined || isTime(event.spinSeed))) return 'transition.scheduled.spinSeed must be a number';
      // The landing song, public from the Spin's start (D277, U206); an older engine sends none.
      if (isRecord(event.drum) && !(event.drum.targetId === undefined || isCount(event.drum.targetId))) return 'transition.scheduled.drum.targetId must be a song id';
      // The Spin's fake-out (F61): its decoy's side or null; an older engine sends none.
      if (!(event.fakeOut === undefined || event.fakeOut === null || event.fakeOut === -1 || event.fakeOut === 1)) return 'transition.scheduled.fakeOut must be -1, 1 or null';
      return null;
    case 'suspense.started':
      return isTime(event.spinStartAtMs) ? null : 'suspense.started needs spinStartAtMs';
    case 'heat.sample':
      return typeof event.value === 'number' && event.value >= 0 && event.value <= 1 && isTime(event.fromMs) && isTime(event.toMs) ? null : 'heat.sample needs a value 0..1, fromMs and toMs';
    case 'shuffle.scheduled':
      return isCount(event.round) && isTime(event.startAtMs) && isTime(event.endAtMs) ? null : 'shuffle.scheduled needs round, startAtMs and endAtMs';
    case 'check.started': {
      const check = event.check;
      // The protocol's own win kinds (line, bingo, standing), as the journal check takes them.
      return isRecord(check) && isCount(check.cardId) && (WIN_KINDS as readonly unknown[]).includes(check.kind) ? null : 'check.started needs check.cardId and check.kind';
    }
    case 'relay.clients':
      return Array.isArray(event.clients) ? null : 'relay.clients needs clients';
    // The projector pages' (M6): the cloud hands them over as they came (protocol projectorMessage), so their shape is checked here.
    case 'drum': {
      const { cards, motion } = event;
      if (!Array.isArray(cards) || cards.length > 1000 || !cards.every(isCount) || !isTime(event.rest) || !isTime(event.atMs)) return 'drum needs cards (song ids), rest and atMs';
      if (!(event.selectedId === null || isCount(event.selectedId))) return 'drum.selectedId must be a song id or null';
      if (motion !== null && !(isRecord(motion) && isRecord(motion.solve) && isTime(motion.startMs) && isTime(motion.landMs) && (motion.targetId === null || isCount(motion.targetId)))) return 'drum.motion must be null or {solve, kind, targetId, startMs, landMs}';
      // A Suspense's three songs (D683); an older engine sends none.
      const { trio } = event;
      if (trio !== undefined && !(isRecord(trio) && Array.isArray(trio.songIds) && trio.songIds.length === 3 && trio.songIds.every(isCount) && isTime(trio.openMs) && Array.isArray(trio.jumps) && trio.jumps.length <= 200
        && trio.jumps.every((j) => isRecord(j) && isCount(j.to) && isTime(j.atMs)) && (trio.endMs === null || isTime(trio.endMs)) && (trio.landMs === null || isTime(trio.landMs)))) return 'drum.trio must be {songIds, openMs, jumps, endMs, landMs}';
      return null;
    }
    case 'calibrate.tick':
      return isScreenClientId(event.screenId) && isTime(event.atMs) ? null : 'calibrate.tick needs a screen id and atMs';
    default:
      return null;
  }
}

/** Build a link message, stamping the version and the clock. */
export function linkMessage<M extends LinkMessage>(body: Omit<M, 'v' | 'sentAtMs'>, nowMs: number): M {
  return { v: PROTOCOL_VERSION, ...body, sentAtMs: nowMs } as M;
}

/** Accept a message from the cloud on the laptop. It trusts the cloud for the fields. */
export function isCloudMessage(value: unknown): value is CloudMessage {
  if (!isRecord(value) || value.v !== PROTOCOL_VERSION || typeof value.type !== 'string') return false;
  if (value.type === 'cloud.spotify') return readSpotifyControl(value.control) !== null;
  return ['cloud.welcome', 'cloud.ack', 'cloud.need', 'cloud.conflict', 'cloud.refused', 'cloud.command', 'cloud.followed', 'cloud.consoles', 'cloud.screens', 'cloud.plan', 'cloud.journal', 'cloud.resume', 'cloud.notice', 'cloud.activityAck'].includes(value.type);
}
