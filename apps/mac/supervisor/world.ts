// The World: every fact the supervisor knows, as plain data. view.ts derives the whole AppView from it (a pure
// function), so each state of the app is a World, and the fixtures are Worlds (fixtures/worlds.ts). The supervisor's
// runtime (supervisor.ts) only gathers facts into the World and runs commands; it never builds a word for the screen.
import type { AppAudioDevice, AppAudioTransport, AppDisplay, AppSetupStepId, AppStartGame, AppWindow, GameStand, RemoteStatus, RoundKind, ShowScene, ShowStatus } from '@quina/protocol';
import type { Settings } from './settings.ts';

/** A preflight row, as apps/cloud/laptop/preflight/checks.ts gives it. */
export interface CheckFact {
  group: 'Repertoire' | 'Laptop' | 'Network' | 'Cloud';
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

/** What one setup step found. `done` decides; the rest feeds its detail. */
export type SetupFact =
  | { step: 'disk'; done: boolean; freeBytes: number; needBytes: number }
  | { step: 'macWiiPair'; done: boolean }
  /** The cloud key (D382): the organizers' sign-in's (`key`, by an organizer's email; `refused` once /api/ping refuses
   * it), or a developer's `.env.link` (`file`); none: `missing`, or an `incomplete` `.env.link`. */
  | { step: 'cloudKey'; done: boolean; source: 'key' | 'file' | null; cloudHost: string | null; by: string | null; problem: 'missing' | 'incomplete' | 'refused' | null }
  /** Against the media manifest by size (the preflight hashes them); `songsWithoutAudio`: playable songs whose
   * decoded audio isn't there (E11, even with every listed file present). The repertoire is the downloaded plan's
   * (D633); `problem`: there is no plan yet, it names none, or this app lacks that repertoire (never done then). */
  | { step: 'media'; done: boolean; repertoire: string | null; problem: RepertoireProblem | null; files: number; missing: number; bytes: number; missingBytes: number; hasReference: boolean; songsWithoutAudio: number }
  /** The plan, and its images in the link's copy (plan-media.ts planMediaGaps): `images` the plan names, `imagesMissing`
   * of them not here, `jxlMissing` without their JPEG XL here nor known to be absent from the cloud. Only the plan
   * decides `done`: a missing logo never keeps the show from starting. */
  | { step: 'plan'; done: boolean; title: string | null; rounds: number | null; edition: string | null; repertoire: string | null; images: number; imagesMissing: number; jxlMissing: number }
  | { step: 'remotePairing'; done: boolean };

/** Why the media can't be checked or fetched (D633): no plan downloaded yet, a plan that names no repertoire, or one
 * this app's copy of data/repertoires doesn't have (an older app). */
export type RepertoireProblem = 'noPlan' | 'noRepertoire' | 'unknownRepertoire';

export type SetupFacts = { [K in AppSetupStepId]: Extract<SetupFact, { step: K }> };

/** A setup step running (from «Prepara aquest portàtil» or its own button, M8). */
export interface Preparing {
  step: AppSetupStepId;
  /** The steps still queued after it. */
  queue: AppSetupStepId[];
  progress: { doneBytes: number; totalBytes: number; etaS: number | null } | null;
}

export const START_STEPS = ['keepAwake', 'show', 'sound', 'link', 'screens', 'checks'] as const;
export type StartStepId = (typeof START_STEPS)[number];
export const STOP_STEPS = ['uploads', 'show', 'screens', 'keepAwake'] as const;
export type StopStepId = (typeof STOP_STEPS)[number];
export type StepRun = 'done' | 'running' | 'pending' | 'failed';

/** Why a start step failed. */
export type StartFailure =
  | { kind: 'portTaken'; port: number }
  | { kind: 'showExited'; code: number | null; line: string | null }
  | { kind: 'showSlow'; seconds: number }
  /** «Continua la partida» with a Game in the cloud, and nothing to resume (night/ipc.ts NOTHING_TO_CONTINUE_EXIT). */
  | { kind: 'nothingToContinue' }
  | { kind: 'noOutput'; name: string | null }
  /** The start sheet's take-over (D633): /api/resume refused that Game (`status`), or the cloud didn't answer (0). */
  | { kind: 'cloudGame'; gameId: string; status: number }
  | { kind: 'caffeinate'; message: string };

export type Life =
  | { kind: 'stopped' }
  | { kind: 'starting'; sinceMs: number; steps: Record<StartStepId, StepRun> }
  | { kind: 'startFailed'; sinceMs: number; steps: Record<StartStepId, StepRun>; failed: StartStepId; why: StartFailure }
  | { kind: 'running'; sinceMs: number }
  | { kind: 'stopping'; sinceMs: number; steps: Record<StopStepId, StepRun>; uploads: { left: number; total: number } | null; stuck: boolean };

/** The show's state as far as the app reads it (the engine's `state`, today from the show page through the relay). */
export interface ShowGame {
  scene: ShowScene;
  status: ShowStatus;
  /** The last round started (the show's `state.round`): the round in play, or out of play the round before (F73). */
  round: { number: number; kind: RoundKind };
  /** At a round's intro, before its Shuffle, the round being introduced (F73: no round is in play yet), else null. A
   * last-game.json from before it has none. */
  intro: { number: number; kind: RoundKind } | null;
  /** Songs counted in the round: the Queue's position + 1. */
  songsCounted: number;
  paused: boolean;
  /** A Hold (Parlem, Aguanta) outside Pausa. */
  held: boolean;
  audioStalled: boolean;
}

/** The last Game the show reported, kept in `<home>/last-game.json` so a stopped app can say where it is (S11). */
export interface LastGame extends ShowGame {
  atMs: number;
  /** The link's Game id, when it had one. */
  gameId: string | null;
  /** Rounds the plan had (for the end's «6 quines jugades»). */
  roundsInPlan: number | null;
}

/** What the engine's `engine.health` says (every 5 s), as far as the app reads it. */
export interface EngineHealthFacts {
  atMs: number;
  /** The AudioContext's state: 'running' while the audio clock can advance. */
  contextState: string;
  memoryOver: boolean;
}

export interface ShowFacts {
  /** The show process (apps/show/night/main.ts: the relay and the engine). 'starting' also while a testReset restarts it. */
  child: 'off' | 'starting' | 'up' | 'restarting' | 'failed';
  /** Restarts after crashes since the start (E1). */
  restarts: number;
  /** When it came back after a crash (E1's «Represa»), or null. */
  resumedAtMs: number | null;
  /** The repertoire the relay serves (`/api/repertoire`), or null when it doesn't answer. */
  repertoire: string | null;
  /** Who is on the relay (`relay.clients`, the supervisor itself left out), or null when unknown. */
  clients: { role: string; clientId: string }[] | null;
  onlineConsoles?: number;
  /** The laptop's https origin, while it works (`relay.secure`, D684): the tablet's address then. */
  secure?: string | null;
  game: ShowGame | null;
  /** The relay's pairing token (the tablet's Console address carries it). */
  token: string | null;
  /** The engine's last health report, or null. */
  health: EngineHealthFacts | null;
}

export interface LinkFacts {
  /** 'failed': it exited too often in a row just after starting, and waits for «Torna a engegar» (E2b). */
  child: 'off' | 'up' | 'restarting' | 'failed';
  /** `<link dir>/status.json` as the link last wrote it, or null. */
  status: { updatedAtMs: number; cloud: string; gameId: string | null; journalled: number; ackSeq: number; pending: number; uploader: { kind: string; reason?: string } } | null;
}

/** The journal entries not yet in the cloud: the ones on disk past the cloud's ack (the uploader's `pending` only
 * counts those sent and unanswered, so it reads 0 while the cloud is unreachable). */
export const toUpload = (status: LinkFacts['status']): number =>
  status ? Math.max(status.pending, status.journalled - status.ackSeq, 0) : 0;

export interface CloudFacts {
  /** The cloud's https origin: the key's, else `.env.link`'s, or null (cloud-key.ts credentials). */
  origin: string | null;
  /** The last answer to `/api/health` and `/api/stats`, or null before the first. */
  answer: null | {
    ok: boolean;
    /** 401, 403, or a redirect to the login: the service token refused (cloud-key.ts keyAnswer). */
    refused: boolean;
    edition: string | null;
    ms: number;
    /** Today's usage share (0..1) and level, from `/api/stats`. */
    usage: { share: number; level: 'pass' | 'warn' | 'fail' } | null;
    /** Another link is connected to the cloud (`/api/stats` link.online). */
    linkOnline: boolean | null;
    /** The GameRoom's write breaker (`/api/stats` writes; apps/cloud/src/domain/write-guard.ts), or null when unknown
     * or from a cloud before it. */
    writes: CloudWrites | null;
    /** The cloud's current Game (`/api/ping`), with where it stands, or its name alone (a cloud from before 17 Dec). */
    current: GameStand | { gameId: string; seq: number; atMs?: undefined } | null;
  };
  /** Since when it hasn't answered, or null. */
  downSinceMs: number | null;
  /** The cloud's Games (`/api/games`, newest first), read while the show is stopped for the start sheet's take-over
   * choices (D633), or null before the first answer. */
  games: CloudGameRow[] | null;
}

/** One of the cloud's Games, as `/api/games` lists it. */
export interface CloudGameRow {
  gameId: string;
  seq: number;
  lastAtMs: number;
  /** The rounds it started. */
  rounds: number;
  current: boolean;
}

/** `/api/games`' list; malformed rows are skipped, a malformed answer is none. */
export function readCloudGames(body: unknown): CloudGameRow[] | null {
  if (!isObject(body) || !Array.isArray(body.games)) return null;
  return body.games.flatMap((g): CloudGameRow[] => (isObject(g) && typeof g.gameId === 'string' && g.gameId && isCount(g.seq) && isCount(g.lastAtMs)
    ? [{ gameId: g.gameId, seq: g.seq, lastAtMs: g.lastAtMs, rounds: isCount(g.rounds) ? g.rounds : 0, current: g.current === true }]
    : []));
}

/** The write breaker: tripped when something in the cloud wrote far past a night's busiest minute (a loop), so the
 * GameRoom skips the writes it can do without; since when (the cloud's clock), and the statement that wrote most. */
export interface CloudWrites {
  tripped: boolean;
  trippedAtMs: number | null;
  top: { statement: string; rows: number; skipped: number } | null;
}

type StatsFacts = Pick<NonNullable<CloudFacts['answer']>, 'usage' | 'linkOnline' | 'writes'>;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** What the app reads of an `/api/stats` answer: today's usage (its worst share and level), another laptop's link and
 * the write breaker; whatever is missing or malformed reads as unknown. */
export function readCloudStats(body: unknown): StatsFacts {
  const st = isObject(body) ? body : {};
  const today = isObject(st.today) ? st.today : {};
  const level = today.level === 'pass' || today.level === 'warn' || today.level === 'fail' ? today.level : null;
  const shares = isObject(today.shares) ? Object.values(today.shares).filter((x): x is number => typeof x === 'number') : [];
  const link = isObject(st.link) ? st.link : {};
  const wr = isObject(st.writes) ? st.writes : null;
  const top = wr && Array.isArray(wr.top) ? wr.top.find((t): t is { statement: string; rows: number; skipped: number } => isObject(t) && typeof t.statement === 'string' && isCount(t.rows) && isCount(t.skipped)) : undefined;
  return {
    usage: level ? { share: Math.max(0, ...shares), level } : null,
    linkOnline: Boolean(link.online),
    writes: wr && typeof wr.tripped === 'boolean'
      ? { tripped: wr.tripped, trippedAtMs: isCount(wr.trippedAtMs) ? wr.trippedAtMs : null, top: top ? { statement: top.statement, rows: top.rows, skipped: top.skipped } : null }
      : null,
  };
}

/** `/api/ping`'s `current`: the Game with where it stands when the cloud says it, else its name alone. */
export function readCurrentGame(v: unknown): NonNullable<CloudFacts['answer']>['current'] {
  if (!isObject(v) || typeof v.gameId !== 'string' || !isCount(v.seq)) return null;
  const told = isCount(v.atMs) && isCount(v.songsCounted) && typeof v.scene === 'string';
  return told ? (v as unknown as GameStand) : { gameId: v.gameId, seq: v.seq };
}

export interface ScreenLive {
  n: number;
  connected: boolean;
  /** A delay change waits for the next Spin (D349). */
  pendingDelay: boolean;
}

export interface SoundFacts {
  /** CoreAudio's devices from the app, or null before the app sent them. */
  devices: AppAudioDevice[] | null;
  /** The show process's own output devices (its ids and names), what it plays on and whether the chosen one is
   * missing (E7), or null while it doesn't run. */
  engine: { devices: { id: string; label: string }[]; sink: string; lost: boolean } | null;
  /** The engine's output level 0..1 (its peak, −60..0 dBFS), or null (no engine level yet). */
  level: number | null;
  /** «Cap: sense so» for this launch (test mode only, never kept): the show plays on no device. */
  none: boolean;
}

export interface CalibrationFacts {
  screen: number;
  filmDistanceM: number;
  running: boolean;
  /** The total delay being tried, in ms. */
  totalMs: number;
}

export interface PreflightFacts {
  checks: CheckFact[] | null;
  atMs: number | null;
  running: boolean;
  /** Which groups the last run covered: with the show stopped only Repertoire and Laptop. */
  scope: 'stopped' | 'running';
}

/** «Cançons» (D623, D630): the review pages the app serves, and where their saves stand. */
export interface ReviewFacts {
  /** The repertoire's media is in this data folder (review-server.ts hasReviewMedia): the pages have songs to play. */
  media: boolean;
  /** The review server's port. */
  port: number;
  /** Why the last start of the review server failed, until the next one (its port held by another program…). */
  failure: string | null;
  /** The app has the cloud's credentials (the key, or `.env.link`): the saves can go. */
  linked: boolean;
  /** The local journal against the cloud (relay/review.ts ReviewSent). */
  saves: { sent: number; refused: number; pending: number; lastSentAtMs: number | null };
}

export interface World {
  nowMs: number;
  settings: Settings;
  /** The relay's port this run: the setting, or the supervisor's --port. */
  port: number;
  /** Test mode for this launch (off at every launch, D356). */
  testMode: boolean;
  presets: ProjectorPreset[];
  setup: SetupFacts;
  /** Where «Vincula amb el núvol» signs in (cloud-key.ts signInUrl): at CLOUD_ORIGIN, or a verify run's --cloud. */
  signInUrl: string;
  preparing: Preparing | null;
  /** The last step «Prepara aquest portàtil» ran that failed, and its last line, until a step runs again. */
  setupFailure: { step: AppSetupStepId; message: string } | null;
  life: Life;
  show: ShowFacts;
  link: LinkFacts;
  cloud: CloudFacts;
  /** The Wii remote, or null when no host reported one. */
  remote: RemoteStatus | null;
  /** macOS refused to open the remote for lack of Input Monitoring (wii/hid.ts; until it opens). */
  remoteRefused: boolean;
  sound: SoundFacts;
  displays: AppDisplay[];
  screens: ScreenLive[];
  calibration: CalibrationFacts | null;
  preflight: PreflightFacts;
  /** This laptop's address on the hotspot, or null. */
  lan: { address: string; iface: string } | null;
  /** The last Game the show reported (this launch or before). */
  lastGame: LastGame | null;
  /** This laptop's own Game as the engine's journal has it (what it would resume by itself), read while stopped. */
  ownGame: GameStand | null;
  /** A taken-over Game as the link or the start sheet left it (data/link/resume.json), or null. */
  manualResume: { gameId: string; atMs: number } | null;
  /** The take-over question at the start (E12), or null. */
  takeOver: { game: AppStartGame } | null;
  /** The resume code the start sheet was given (D634, Q21 b), and what the show made of it; null without one. */
  resumeCode: ResumeCodeFacts | null;
  windows: AppWindow[];
  /** «Cançons»: the review pages and their saves (D630). */
  review: ReviewFacts;
}

/** A round resumed from its code (D634): the code's round and counted songs, and the show's answer to its `resumeAt`. */
export interface ResumeCodeFacts {
  round: number;
  kind: RoundKind;
  /** The songs the code says were counted. */
  counted: number;
  /** `sending` until the show answers; `resumed` when it took it; `refused` with the show's reason. */
  state: 'sending' | 'resumed' | 'refused';
  detail: string | null;
  atMs: number;
}

/** A projector preset (D349): its own lag only; a splitter or wireless kit is part of the entry. */
export interface ProjectorPreset {
  id: string;
  name: string;
  lagMs: number;
  includes: string;
}

/** The kind of an output device as the So light reads it. */
export type OutputKind = 'cable' | 'speakers' | 'wireless' | 'virtual';

export function outputKind(d: Pick<AppAudioDevice, 'transport' | 'name'>): OutputKind {
  const t: AppAudioTransport = d.transport;
  if (t === 'bluetooth' || t === 'airplay') return 'wireless';
  if (t === 'virtual' || t === 'aggregate') return 'virtual';
  if (t === 'builtin' && /speaker|altaveu/i.test(d.name)) return 'speakers';
  return 'cable';
}

/**
 * An output as So lists it: one of the show process's devices while it runs (its id, the sink it is chosen by), else
 * one of CoreAudio's from the app; CoreAudio's facts (its kind, volume, stream latency) joined by name, the one thing
 * both lists share. Without the app (appctl runs) the kind is unknown.
 */
export interface OutputEntry {
  name: string;
  /** The show process's device id, or null before the show runs. */
  showId: string | null;
  transport: AppAudioTransport;
  isDefault: boolean;
  volume: number | null;
  muted: boolean | null;
  /** CoreAudio's stream latency, in ms (the show's clock adds it, plan §3), or null without the app. */
  streamLatencyMs: number | null;
}

const fromCoreAudio = (d: AppAudioDevice | undefined): Pick<OutputEntry, 'transport' | 'isDefault' | 'volume' | 'muted' | 'streamLatencyMs'> => ({
  transport: d?.transport ?? 'unknown',
  isDefault: d?.isDefault ?? false,
  volume: d?.volume ?? null,
  muted: d?.muted ?? null,
  streamLatencyMs: d && d.sampleRate > 0 ? Math.round((d.streamLatencyFrames / d.sampleRate) * 1000 * 100) / 100 : null,
});

/** The outputs So offers: the show's while it runs, else CoreAudio's; null when neither is known. */
export function outputs(w: Pick<World, 'sound'>): OutputEntry[] | null {
  const core = w.sound.devices;
  if (w.sound.engine) {
    return w.sound.engine.devices.map((d) => ({ name: d.label, showId: d.id, ...fromCoreAudio(core?.find((c) => c.name === d.label)) }));
  }
  return core ? core.map((d) => ({ name: d.name, showId: null, ...fromCoreAudio(d) })) : null;
}

/** «Sortida»'s option ids (and `setOutput`'s `uid`): a device by its name, or none at all (test mode). */
export const OUTPUT_DEVICE = 'device:';
export const OUTPUT_NONE = 'none';

/**
 * The output the show plays to: the chosen one when it's there, else the system's default; `gone` when the chosen
 * one isn't listed or the show says it lost it (E7); `none` while «Cap: sense so» is on (test mode).
 */
export function chosenOutput(w: Pick<World, 'settings' | 'sound'>): { device: OutputEntry | null; gone: boolean; none: boolean } {
  if (w.sound.none) return { device: null, gone: false, none: true };
  const list = outputs(w);
  const chosen = w.settings.output;
  if (chosen) {
    const device = list?.find((d) => d.name === chosen.name) ?? null;
    return { device, gone: (list !== null && !device) || Boolean(w.sound.engine?.lost), none: false };
  }
  return { device: list?.find((d) => d.isDefault) ?? null, gone: false, none: false };
}

/** The required setup steps (the remote's are optional: the Console does everything the remote does). */
export const REQUIRED_STEPS: readonly AppSetupStepId[] = ['disk', 'cloudKey', 'media', 'plan'];
/** The steps the app does itself, in «Prepara aquest portàtil»'s order; the plan and the media need the cloud key first,
 * and the media the plan (it names the repertoire, D633). */
export const APP_STEPS: readonly AppSetupStepId[] = ['disk', 'macWiiPair', 'plan', 'media'];

/** The night's repertoire (D633): the one the downloaded plan names, when this app has it; else null (the media step
 * says why). */
export const nightRepertoire = (setup: SetupFacts): string | null => (setup.media.problem === null ? setup.media.repertoire : null);
/** The steps by hand (D362). */
export const HAND_STEPS: readonly AppSetupStepId[] = ['cloudKey', 'remotePairing'];

export const isSetUp = (setup: SetupFacts): boolean => REQUIRED_STEPS.every((s) => setup[s].done);

/** A step «Prepara aquest portàtil» still has to run: not done, or (the plan) with images still to fetch. */
export const stepToRun = (setup: SetupFacts, id: AppSetupStepId): boolean =>
  !setup[id].done || (id === 'plan' && setup.plan.imagesMissing + setup.plan.jxlMissing > 0);

// Local Admin and the supervisor also use the relay. Neither can replace a
// presenter console. Older links only supply the combined remote count.
export function consoleCounts(show: Pick<ShowFacts, 'clients' | 'onlineConsoles'>) {
  const clients = show.clients ?? [];
  const local = clients.filter(c => c.role === 'tablet').length;
  const online = show.onlineConsoles ?? clients.filter(c => c.role === 'console').length;
  return { local, online };
}
