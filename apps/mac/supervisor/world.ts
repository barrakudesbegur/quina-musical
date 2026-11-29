// The World: every fact the supervisor knows, as plain data. view.ts derives the whole AppView from it (a pure
// function), so each state of the app is a World, and the fixtures are Worlds (fixtures/worlds.ts). The supervisor's
// runtime (supervisor.ts) only gathers facts into the World and runs commands; it never builds a word for the screen.
import type { AppAudioDevice, AppAudioTransport, AppDisplay, AppSetupStepId, AppWindow, RemoteStatus, RoundKind, ShowScene, ShowStatus } from '@quina/protocol';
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
  | { step: 'engine'; done: boolean; nodeVersion: string; bundled: boolean }
  | { step: 'disk'; done: boolean; freeBytes: number; needBytes: number }
  | { step: 'packages'; done: boolean; missing: number }
  | { step: 'pages'; done: boolean; problem: string | null }
  | { step: 'macWiiPair'; done: boolean }
  | { step: 'envLink'; done: boolean; cloudHost: string | null; problem: 'missing' | 'incomplete' | null }
  /** Against the media manifest by size (the preflight hashes them); `songsWithoutAudio`: playable songs whose
   * decoded audio isn't there (E11, even with every listed file present). */
  | { step: 'media'; done: boolean; files: number; missing: number; bytes: number; missingBytes: number; hasReference: boolean; songsWithoutAudio: number }
  | { step: 'plan'; done: boolean; title: string | null; rounds: number | null; edition: string | null }
  | { step: 'remotePairing'; done: boolean };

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
  | { kind: 'noOutput'; name: string | null }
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
  round: { number: number; kind: RoundKind };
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

export interface ShowFacts {
  /** The show process (today: the relay). */
  child: 'off' | 'starting' | 'up' | 'restarting' | 'failed';
  /** Restarts after crashes since the start (E1). */
  restarts: number;
  /** When it came back after a crash (E1's «Represa»), or null. */
  resumedAtMs: number | null;
  /** The repertoire the relay serves (`/api/repertoire`), or null when it doesn't answer. */
  repertoire: string | null;
  /** Who is on the relay (`relay.clients`, the supervisor itself left out), or null when unknown. */
  clients: { role: string; clientId: string }[] | null;
  game: ShowGame | null;
  /** The relay's pairing token (the tablet's Console address carries it). */
  token: string | null;
}

export interface LinkFacts {
  child: 'off' | 'up' | 'restarting';
  /** `<link dir>/status.json` as the link last wrote it, or null. */
  status: { updatedAtMs: number; cloud: string; gameId: string | null; journalled: number; ackSeq: number; pending: number; uploader: { kind: string; reason?: string } } | null;
}

/** The journal entries not yet in the cloud: the ones on disk past the cloud's ack (the uploader's `pending` only
 * counts those sent and unanswered, so it reads 0 while the cloud is unreachable). */
export const toUpload = (status: LinkFacts['status']): number =>
  status ? Math.max(status.pending, status.journalled - status.ackSeq, 0) : 0;

export interface CloudFacts {
  /** The cloud's https origin from `.env.link`, or null. */
  origin: string | null;
  /** The last answer to `/api/health` and `/api/stats`, or null before the first. */
  answer: null | {
    ok: boolean;
    /** 403: the service token refused. */
    refused: boolean;
    edition: string | null;
    ms: number;
    /** Today's usage share (0..1) and level, from `/api/stats`. */
    usage: { share: number; level: 'pass' | 'warn' | 'fail' } | null;
    /** Another link is connected to the cloud (`/api/stats` link.online). */
    linkOnline: boolean | null;
    /** The cloud's current Game (`/api/ping`). */
    current: { gameId: string; seq: number } | null;
  };
  /** Since when it hasn't answered, or null. */
  downSinceMs: number | null;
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
  /** The engine's output level 0..1, or null (no engine level yet). */
  level: number | null;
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

export interface World {
  nowMs: number;
  settings: Settings;
  /** The relay's port this run: the setting, or the supervisor's --port. */
  port: number;
  /** Test mode for this launch (off at every launch, D356). */
  testMode: boolean;
  /** The night's repertoire name (NIGHT_REPERTOIRE), to name another one only when it differs. */
  nightRepertoire: string;
  /** The repertoires data/repertoires has. */
  repertoires: string[];
  presets: ProjectorPreset[];
  setup: SetupFacts;
  preparing: Preparing | null;
  life: Life;
  show: ShowFacts;
  link: LinkFacts;
  cloud: CloudFacts;
  /** The Wii remote, or null when no host reported one. */
  remote: RemoteStatus | null;
  sound: SoundFacts;
  displays: AppDisplay[];
  screens: ScreenLive[];
  calibration: CalibrationFacts | null;
  preflight: PreflightFacts;
  /** This laptop's address on the hotspot, or null. */
  lan: { address: string; iface: string } | null;
  /** The last Game the show reported (this launch or before). */
  lastGame: LastGame | null;
  /** The take-over question at the start (E12), or null. */
  takeOver: { game: 'continue' | 'new' } | null;
  windows: AppWindow[];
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

/** The output the show plays to: the chosen one when it's there, else the system's default. */
export function chosenOutput(w: Pick<World, 'settings' | 'sound'>): { device: AppAudioDevice | null; gone: boolean } {
  const devices = w.sound.devices ?? [];
  const chosen = w.settings.output;
  if (chosen) {
    const device = devices.find((d) => d.uid === chosen.uid) ?? null;
    return { device, gone: !device && w.sound.devices !== null };
  }
  return { device: devices.find((d) => d.isDefault) ?? null, gone: false };
}

/** The required setup steps (the remote's are optional: the Console does everything the remote does). */
export const REQUIRED_STEPS: readonly AppSetupStepId[] = ['engine', 'disk', 'packages', 'pages', 'envLink', 'media', 'plan'];
/** The steps the app does itself, in «Prepara aquest portàtil»'s order; the media and the plan need `.env.link` first. */
export const APP_STEPS: readonly AppSetupStepId[] = ['engine', 'disk', 'packages', 'pages', 'macWiiPair', 'media', 'plan'];
/** The steps by hand (D362). */
export const HAND_STEPS: readonly AppSetupStepId[] = ['envLink', 'remotePairing'];

export const isSetUp = (setup: SetupFacts): boolean => REQUIRED_STEPS.every((s) => setup[s].done);
