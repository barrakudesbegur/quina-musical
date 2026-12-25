// The supervisor's runtime (plan §1.4): it gathers facts into the World, runs the person's commands, starts and
// stops the night's processes, restarts the ones that die (E1, E2), and sends the app a new view after every change.
// Every word and rule of the view is view.ts's; this file never builds one.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_CHECKLIST, APP_PROTOCOL_VERSION, PROTOCOL_VERSION, activityCommandFields, cloudGameOf, gameStand, newReqId, screenClientId, type AppCloudKey, type AppCommand, type AppInbound, type AppSetupStepId, type AppStartGame, type AppView, type AppWindow, type CommandRejected, type ResumePoint } from '@quina/protocol';
import { readResume, resumeCommand, resumeSummary } from '../../../packages/rules/resume.ts';
import { fetchCloudGame } from '../../cloud/laptop/link.ts';
import { runPreflight } from '../../cloud/laptop/preflight/gather.ts';
import { CA } from '../../cloud/laptop/preflight/words.ts';
import { repertoireRoots } from '../../cloud/laptop/repertoire-roots.ts';
import { playableSongs } from '../../show/engine/src/analysis.ts';
import { FileStore } from '../../show/engine/src/hosts/node/file-store.ts';
import { LocalJournal, journalPrefix } from '../../show/engine/src/journal-store.ts';
import { defaultRouteInterface, lanAddresses } from '../../show/relay/lan.ts';
import { LINK, NIGHT_REPERTOIRE, REPO, ROOT, availableRepertoires, loadRepertoire } from '../../show/relay/repertoire.ts';
import { forkChild, keepAwake, type Child } from './children/children.ts';
import { ShowProcess, keepAwakeForShow, type ShowAnswer, type ShowReady } from './children/show.ts';
import { SHOW_SILENT_MS, SHOW_TERM_GRACE_MS, SHOW_WATCH_TICK_MS, SOUND_ANSWER_MS, STALL_RESTART_MS, STALL_SOUND_MS, ShowWatch, StallWatch, type WatchTime } from './children/show-watch.ts';
import { NOTHING_TO_CONTINUE_EXIT, type ShowUp } from '../../show/night/ipc.ts';
import { ActivityLog, type ActivityFields } from '../../show/night/activity-log.ts';
import { LanHttps } from './lan-https.ts';
import { RelayClient } from './relay-client.ts';
import { hasReviewMedia, reviewPort, reviewUrl, startReviewServer, type ReviewServer } from './review-server.ts';
import { ReviewStore } from '../../show/relay/review.ts';
import { appendPreset, readPresets } from './presets.ts';
import { lagFromCalibration, liveScreens, relayScreens, screenDelayMs } from './screens.ts';
import { SpotifyHost } from './spotify.ts';
import type { AppClient, AppServer, AppServerHandlers } from './server.ts';
import { addScreen, changeScreen, loadSettings, removeScreen, saveSettings, tickChecklist, type Settings } from './settings.ts';
import { CLOUD_ORIGIN, accessHeaders, cloudKeyFact, cloudVars, credentials, envLinkFile, keyAnswer, pingKey, readCloudKey, signInUrl, type Credentials, type KeyAnswer } from './cloud-key.ts';
import { MACWIIPAIR, NEEDS_CLOUD_KEY, RUNNABLE_STEPS, runStep, type RunningStep } from './setup/run.ts';
import { detectSetup, repertoireOf, systemBluetooth, type SetupPlaces } from './setup/steps.ts';
import { T } from './strings.ts';
import { LINK_SILENT_MS, audioClock, failures, kindWord, levelFromDb, stateName, view } from './view.ts';
import { nodeHid, type HidBackend } from './wii/hid.ts';
import { SupervisorRemote } from './wii/remote.ts';
import {
  APP_STEPS, OUTPUT_DEVICE, OUTPUT_NONE, START_STEPS, STOP_STEPS, chosenOutput, isSetUp, nightRepertoire, outputs, readCloudGames, readCloudStats, readCurrentGame, stepToRun, toUpload,
  type LastGame, type Life, type SetupFacts, type StartFailure, type StartStepId, type StepRun, type World,
} from './world.ts';

/** The app's commands carry no person's name (screens' and presets' names are kept in the activity log). */
const NO_PRIVATE_FIELDS: ReadonlySet<string> = new Set();

export const SHOW_READY_TIMEOUT_MS = 60_000;
/** A show process found running at the supervisor's start (a respawn) that says nothing for this long is hung. */
export const REATTACH_TIMEOUT_MS = 5000;
/** «Identifica»: the screen shows its name this long (D349, D355). */
export const IDENTIFY_MS = 5000;
export const LINK_FIRST_STATUS_MS = 15_000;
/** «Continua la partida»: the cloud's Game is copied before the show boots, waiting this long at most. A night's Game is a
 * few hundred KB; on a connection that can't give it in this time, the show starts with what the laptop has. */
export const CLOUD_GAME_MS = 8000;
export const SCREENS_CONNECT_MS = 15_000;
export const RESTART_STABLE_MS = 30_000;
export const UPLOADS_STUCK_MS = 30_000;
export const PREFLIGHT_EVERY_MS = 5 * 60_000;
/** The cloud's /api/health and /api/ping this often while it answers. */
export const CLOUD_EVERY_MS = 10_000;
/** While the cloud fails, each poll in a row waits twice as long, up to this (30 Nov: a GameRoom down for the day was
 * still asked every 10 s, three requests each time). */
export const CLOUD_BACKOFF_MAX_MS = 2 * 60_000;
/** /api/stats (today's usage, another laptop's link) at most this often, and only while the show runs and the cloud
 * answers: the lights that show it are only lit then, and E12's check at the start asks for it itself. Each answer is a
 * GameRoom request. */
export const CLOUD_STATS_EVERY_MS = 60_000;
/** The cloud's Games (/api/games, a scan of the edition's journal) are read again while stopped when its current Game
 * changes, else at most this often: they are only the start sheet's take-over choices (D633). */
export const CLOUD_GAMES_EVERY_MS = 10 * 60_000;
/** The reqId of «Acaba la partida…»: the consoles name its sender by the part before the dash (as the remote's). */
const END_GAME_REQ_PREFIX = 'App';
/** How long a start's resume code waits for the show's refusal before it counts as taken (D634). */
export const RESUME_ANSWER_MS = 3000;
/** The wait before the next cloud poll after `failures` failed ones in a row. */
export const cloudPollDelayMs = (failures: number): number => Math.min(CLOUD_EVERY_MS * 2 ** failures, CLOUD_BACKOFF_MAX_MS);
/** E2: a link that exits, or that E2's silence stopped, is started again after this; after each run in a row that ended
 * before it worked (still writing its status RESTART_STABLE_MS after its start), twice as long. */
export const LINK_RESTART_MS = 1000;
/** E2b: after this many runs in a row that ended before they worked, the link isn't started again until «Torna a
 * engegar». A link that crashed at once was restarted every second, and one that ran but never wrote its status (a full
 * disk, a folder it can't write) every 61 s, each start a /ws/show upgrade on the cloud. E2b's words say «cinc cops»
 * (strings.ts). */
export const LINK_FAILURES_MAX = 5;
/** The wait before the link starts again after `failures` runs in a row that ended before they worked (0: it worked). */
export const linkRestartDelayMs = (failures: number): number => LINK_RESTART_MS * 2 ** Math.max(0, failures - 1);
export const SETUP_EVERY_MS = 60_000;
/** Stopped with no app connected for this long, the supervisor exits (plan §1.4; Swift respawns it within ~1 s). */
export const IDLE_EXIT_MS = 60_000;
/** «Cançons»: how often the supervisor looks at the review's media and saves, and sends what waits (D630), with the
 * show stopped. */
export const REVIEW_POLL_MS = 10_000;
const VIEW_DEBOUNCE_MS = 100;

export interface SupervisorOptions {
  home: string;
  /** The relay's port for this run (--port), instead of the setting. */
  port?: number;
  /** The code (the repo, or the app's copy of it, Contents/Resources/app). */
  repo?: string;
  /** The data root (QUINA_ROOT, else the repo): the media, the outputs, the cloud link's folder, the laptop's presets,
   * a developer's `<root>/.env.link`. The supervisor makes its data/ when it is missing (a new laptop). */
  root?: string;
  /** Where «Vincula amb el núvol» signs in (main.ts --cloud, verify runs): CLOUD_ORIGIN unless named. */
  cloud?: string;
  log?: (line: string) => void;
  /** Called when the supervisor should exit (a quit, or idle). */
  onExit?: (reason: 'quit' | 'idle') => void;
  /** The Wii remote's HID backend (M7): node-hid unless a test gives a fake remote (wii/fake-hid.ts). */
  hid?: () => Promise<HidBackend>;
  /** Waits a test shortens; the night's are the constants named in SupervisorWaits. */
  waits?: Partial<SupervisorWaits>;
  /** Opens a page in the default browser («Cançons», D623): `open <url>` unless a test watches instead. */
  openUrl?: (url: string) => void;
  /** Where MacWiiPair is looked for and installed: /Applications unless a test gives a scratch folder. */
  applications?: string;
}

export interface SupervisorWaits {
  /** E2: a link with no fresh status for this long is stopped (LINK_SILENT_MS). */
  linkSilentMs: number;
  /** A link run worked when it was still writing its status this long after its start (RESTART_STABLE_MS). */
  linkStableMs: number;
  /** /api/stats at most this often while the show runs (CLOUD_STATS_EVERY_MS). */
  cloudStatsMs: number;
  /** A running show that says nothing for this long is hung (show-watch.ts SHOW_SILENT_MS). */
  showSilentMs: number;
  /** A hung show's SIGTERM, then SIGKILL this long after (SHOW_TERM_GRACE_MS). */
  showTermGraceMs: number;
  /** «Torna a engegar el so» unanswered for this long: the show is hung (SOUND_ANSWER_MS). */
  soundAnswerMs: number;
  /** The show's audio clock stalled this long: the supervisor restarts the sound itself (show-watch.ts STALL_SOUND_MS). */
  stallSoundMs: number;
  /** Still stalled this long after «Torna a engegar el so»: the show is hung (STALL_RESTART_MS). */
  stallRestartMs: number;
  /** A start that continues waits this long at most for the cloud's Game (CLOUD_GAME_MS). */
  cloudGameMs: number;
  /** E1's restart worked once it has run this long with its audio clock advancing then (RESTART_STABLE_MS). */
  showStableMs: number;
}

type Result = { ok: boolean; message: string | null };
const done: Result = { ok: true, message: null };
const refuse = (message: string): Result => ({ ok: false, message });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const watchNow = (): WatchTime => ({ monoMs: performance.now(), wallMs: Date.now() });

/** Whether something already listens on the port (a relay started from a terminal). */
function portTaken(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** Never following a redirect: Access sends a refused service token to its login page, which would read as a 200. */
async function getJson(url: string, headers: Record<string, string> = {}, timeoutMs = 5000): Promise<{ ok: boolean; status: number; body: unknown; ms: number }> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    const body: unknown = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    return { ok: res.ok, status: res.status, body, ms: Date.now() - t0 };
  } catch {
    return { ok: false, status: 0, body: null, ms: Date.now() - t0 };
  }
}

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const steps = <K extends string>(ids: readonly K[]): Record<K, StepRun> => Object.fromEntries(ids.map((id) => [id, 'pending'])) as Record<K, StepRun>;

/** Why the show process is being started again (the activity log's `show.restarted`). */
type RestartWhy = 'crashed' | 'hung' | 'asked' | 'reattachHung';

/** The app's version and commit, for the activity log's `app.started`: the version from apps/mac/package.json; the
 * commit from the app's Info.plist (QuinaCommit, apps/mac/tools/build.ts) when the code is the app's own copy
 * (Contents/Resources/app), else the checkout's HEAD. Null where unknown; never throws. */
export function appBuild(repo: string): { version: string | null; sha: string | null } {
  let version: string | null = null;
  try {
    version = (JSON.parse(fs.readFileSync(path.join(repo, 'apps/mac/package.json'), 'utf8')) as { version?: string }).version ?? null;
  } catch {
    // Unknown.
  }
  let sha: string | null = null;
  try {
    const plist = fs.readFileSync(path.join(repo, '..', '..', 'Info.plist'), 'utf8');
    sha = /<key>QuinaCommit<\/key>\s*<string>([^<]*)<\/string>/.exec(plist)?.[1] ?? null;
  } catch {
    // Not the app's copy.
  }
  if (sha === null) {
    try {
      sha = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: repo, timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim() || null;
    } catch {
      // No git.
    }
  }
  return { version, sha };
}

/** A process's last line, as a row keeps it: the home folder's path (the laptop's user name) as `~`, and short. */
const rowLine = (line: string | null): string | null => (line === null ? null : line.split(os.homedir()).join('~').slice(0, 300));

export class Supervisor {
  readonly home: string;
  readonly repo: string;
  readonly root: string;
  private readonly portOverride: number | undefined;
  private readonly log: (line: string) => void;
  private readonly onExit: (reason: 'quit' | 'idle') => void;
  private readonly waits: SupervisorWaits;
  private server: AppServer | null = null;
  private world: World;
  private seq = 0;
  private viewTimer: NodeJS.Timeout | null = null;
  private notified = new Set<string>();
  private timers: NodeJS.Timeout[] = [];
  private idleTimer: NodeJS.Timeout | null = null;

  private show: ShowProcess | null = null;
  private link: Child | null = null;
  /** Keep-awake while starting (`caffeinate -w <supervisor>`); the show keeps its own from then on (keepAwakeForShow). */
  private awake: Child | null = null;
  private relay: RelayClient | null = null;
  /** The Wii remote and the media keys (M7, wii/remote.ts): read for the supervisor's whole life. */
  private readonly wii: SupervisorRemote;
  /** Each start gets a token; a cancel or a new start makes the old one's steps stop where they are. */
  /** The start under way: its id, its Game, and the resume code it was given (D634), kept for E12's take-over and a retry. */
  private run: { id: number; game: AppStartGame; code: ResumePoint | null } = { id: 0, game: 'continue', code: null };
  /** The repertoire the show last said it serves: a crashed show's restart keeps it (D633), whatever the plan says now. */
  private servedRepertoire: string | null = null;
  /** When the cloud's Games were last read, and its current Game then (askCloudGames). */
  private gamesAsked: { current: string | null; atMs: number } = { current: null, atMs: 0 };
  /** Restarts in a row that didn't work (E1's cap, E1b): one that never came up, or one that ended (a crash, a hang)
   * before it had run showStableMs with its audio clock advancing then. */
  private showFailures = 0;
  /** Pending while the last restart hasn't worked yet (armStable); null once it has (or with no restart). */
  private stableTimer: NodeJS.Timeout | null = null;
  /** The running show's watchdogs (show-watch.ts), from its adoption: its silence and its audio clock's stall; `hung`
   * once it is being stopped for either. */
  private watched: { show: ShowProcess; watch: ShowWatch; stall: StallWatch; hung: boolean } | null = null;
  private forceStop = false;
  /** The next show start must be `--fresh`: «Partida nova» (or testReset) until the new Game's first journal entry. */
  private freshPending = false;
  /** The setup step running, and whether «Atura la preparació» stopped the queue. */
  private setupRun: { run: RunningStep; stopped: boolean } | null = null;
  /** Screens whose delay changed during a Spin: «S'aplica al proper gir» until it ends (D349). */
  private pendingDelays = new Set<number>();

  /** The cloud key the app sent from the Keychain (D382): in memory only, never written or logged. */
  private cloudKey: AppCloudKey | null = null;
  /** What /api/ping last said of that key. */
  private keyAnswer: KeyAnswer = 'unknown';
  /** The credentials in use (the key, else `.env.link`) as of the last recheck. */
  private creds: Credentials = { source: null, problem: 'missing' };
  /** The Access headers for this supervisor's own requests (cloud-key.ts accessHeaders). */
  private envHeaders: Record<string, string> = {};
  /** shutdown() began: no show is (re)started from here on. */
  private closed = false;
  /** What the children that talk to the cloud get in their env (cloud-key.ts cloudVars). */
  private cloudVars: Record<string, string> = {};
  /** When the running link started (its status file must be newer). */
  private linkSinceMs = 0;
  /** The link's runs in a row that ended before they worked (E2, E2b; linkWorked). */
  private linkFailures = 0;
  /** The link the supervisor is stopping, until it has exited: to start it again on purpose ('asked', never counted), or
   * because it was silent too long ('silent', E2: its end counts as a crash's). */
  private linkStopping: { child: Child; why: 'asked' | 'silent' } | null = null;
  /** The link's next start after an exit. */
  private linkTimer: NodeJS.Timeout | null = null;
  /** keepLastGame's last write failed (said once until one succeeds). */
  private lastGameUnwritten = false;
  /** The cloud's next poll, its failed polls in a row, when the last one began, and when /api/stats was last asked. */
  private cloudTimer: NodeJS.Timeout | null = null;
  private cloudFailures = 0;
  private cloudPolledAtMs = 0;
  private cloudStatsAtMs = 0;
  /** The activity log (tools/activity/README.md, `src: 'mac'`): `<home>/activity/`, uploaded by the link. */
  private readonly activity: ActivityLog;
  private readonly openUrl: (url: string) => void;
  private readonly applications: string;
  /** «Cançons» (D630): the review's saves (the data folder's files, the local journal, the cloud), its server while
   * it runs, and its start under way. */
  private readonly review: ReviewStore;
  private reviewServer: ReviewServer | null = null;
  private reviewStarting: Promise<ReviewServer | null> | null = null;

  private readonly spotify?: SpotifyHost;
  /** What the show's https address needs (D684): the names and this laptop's certificate. Only the person's own app has
   * one: a verify run or a test with a home of its own would spend the week's few certificates on nothing. */
  private readonly lanHttps: LanHttps | null;

  constructor(o: SupervisorOptions) {
    this.home = o.home;
    this.repo = o.repo ?? REPO;
    const connect = fs.existsSync(path.join(this.repo, 'connect-route'));
    this.root = o.root ?? ROOT;
    this.portOverride = o.port;
    this.log = o.log ?? ((line) => console.log(`[supervisor] ${line}`));
    this.onExit = o.onExit ?? (() => process.exit(0));
    this.waits = {
      linkSilentMs: LINK_SILENT_MS, linkStableMs: RESTART_STABLE_MS, cloudStatsMs: CLOUD_STATS_EVERY_MS,
      showSilentMs: SHOW_SILENT_MS, showTermGraceMs: SHOW_TERM_GRACE_MS, soundAnswerMs: SOUND_ANSWER_MS,
      stallSoundMs: STALL_SOUND_MS, stallRestartMs: STALL_RESTART_MS, showStableMs: RESTART_STABLE_MS, cloudGameMs: CLOUD_GAME_MS, ...o.waits,
    };
    this.applications = o.applications ?? '/Applications';
    this.openUrl = o.openUrl ?? ((url) => spawn('/usr/bin/open', [url], { stdio: 'ignore', detached: true }).on('error', () => {}).unref());
    if (connect) this.spotify = new SpotifyHost(this.openUrl);
    const ownHome = path.join(os.homedir(), 'Library', 'Application Support', 'Quina');
    this.lanHttps = this.home === ownHome || process.env.QUINA_ACME ? new LanHttps({ home: this.home, log: this.log, directory: process.env.QUINA_ACME }) : null;
    fs.mkdirSync(path.join(this.home, 'logs'), { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.join(this.root, 'data'), { recursive: true });
    const settings = this.loadSettings();
    this.world = {
      nowMs: Date.now(),
      settings,
      port: o.port ?? settings.port,
      testMode: false,
      presets: readPresets(this.repo, this.root),
      setup: null as unknown as SetupFacts,
      signInUrl: signInUrl(o.cloud ?? CLOUD_ORIGIN),
      preparing: null,
      setupFailure: null,
      life: { kind: 'stopped' },
      show: { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: null, health: null },
      link: { child: 'off', status: null },
      cloud: { origin: null, answer: null, downSinceMs: null, games: null },
      remote: null,
      remoteRefused: false,
      sound: { devices: null, engine: null, level: null, none: false },
      displays: [],
      screens: [],
      calibration: null,
      preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
      lan: null,
      lastGame: readJson(this.lastGameFile()) as LastGame | null,
      ownGame: null,
      manualResume: null,
      takeOver: null,
      resumeCode: null,
      windows: [],
      review: { media: false, port: reviewPort(o.port ?? settings.port), failure: null, linked: false, saves: { sent: 0, refused: 0, pending: 0, lastSentAtMs: null } },
    };
    this.activity = new ActivityLog({ home: this.home, src: 'mac', log: this.log });
    this.wii = new SupervisorRemote({ backend: o.hid ?? nodeHid, log: this.log, onChange: () => this.changed(), activity: (row) => this.record(row) });
    const build = appBuild(this.repo);
    this.record({ kind: 'app.started', ...build, node: process.version, os: os.release(), arch: process.arch, repertoire: repertoireOf(LINK, availableRepertoires()).repertoire });
    const night = loadRepertoire(NIGHT_REPERTOIRE);
    this.review = new ReviewStore({
      repertoire: night,
      notesFile: path.join(this.root, 'data', 'repertoires', night.name, 'transition-notes.jsonl'),
      dir: path.join(this.root, 'data', 'review'),
      cloud: () => (this.creds.source ? { origin: this.creds.origin, headers: accessHeaders(this.creds) } : null),
      forCloud: true,
      version: () => `app ${build.version ?? '?'} (${build.sha ?? '?'})`,
      code: async () => build.sha,
      log: this.log,
    });
  }

  /** One activity row, with the Game it was on when known. Never throws, never waits (the writer appends at once). */
  private record(fields: ActivityFields): void {
    try {
      this.activity.write({ gameId: this.world.link.status?.gameId ?? this.world.lastGame?.gameId ?? null, ...fields });
    } catch {
      // The night never stops for its own log.
    }
  }

  // ---- lifecycle ---------------------------------------------------------------------------------------------

  /** Reads what this laptop has, reattaches to a show still running (D374), then serves the app. */
  async start(serve: (handlers: AppServerHandlers) => Promise<AppServer>): Promise<void> {
    await this.recheck();
    await this.reattach();
    this.server = await serve({ onMessage: (c, m) => this.onMessage(c, m), onDisconnect: () => this.onDisconnect() });
    this.wii.start();
    this.every(10_000, () => void this.pollLan());
    this.every(2000, () => this.pollLink());
    this.every(SHOW_WATCH_TICK_MS, () => this.watchShow());
    this.every(SETUP_EVERY_MS, () => {
      if (this.world.life.kind === 'stopped') void this.recheck(false);
    });
    this.every(PREFLIGHT_EVERY_MS, () => {
      if (this.world.life.kind === 'running') void this.preflight();
    });
    // The clock in the view («fa 3 min»): once a minute is enough.
    this.every(30_000, () => this.changed());
    // «Cançons»: the review's media and saves, only while the show is stopped (the pane shows only then).
    this.every(REVIEW_POLL_MS, () => void this.pollReview());
    void this.pollReview();
    // The cloud's poll arms its own next one (pollCloud).
    void this.pollCloud();
    void this.pollLan();
    this.armIdle();
    this.log(`serving the app on ${path.join(this.home, 'supervisor.sock')}; relay port ${this.port()}`);
  }

  private every(ms: number, f: () => void): void {
    const t = setInterval(f, ms);
    t.unref();
    this.timers.push(t);
  }

  /**
   * Closes the socket and stops this supervisor's own children (the link, the start's keep-awake). The show is never
   * stopped here (D374): a quit stops it first, through «Aturar el show»; any other exit leaves it playing, and the next
   * supervisor reattaches to it.
   */
  async shutdown(reason: 'quit' | 'idle' | 'replaced'): Promise<void> {
    this.closed = true;
    this.record({ kind: 'app.stopped', reason, life: this.world.life.kind });
    this.server?.broadcast({ type: 'bye', reason });
    // A setup step runs in its own process group: it goes with the supervisor (it resumes from its button).
    this.setupRun?.run.stop();
    this.relay?.stop();
    this.relay = null;
    this.show?.detach();
    this.show = null;
    this.spotify?.attach();
    await Promise.all([this.link?.stop(), this.awake?.stop()]);
    await this.wii.stop();
    await this.closeReviewServer();
    for (const t of this.timers) clearInterval(t);
    for (const t of [this.stableTimer, this.viewTimer, this.idleTimer, this.linkTimer, this.cloudTimer]) if (t) clearTimeout(t);
    await this.server?.close();
  }

  private port(): number {
    return this.world.port;
  }

  private loadSettings(): Settings {
    return loadSettings(this.home);
  }

  /** The settings in use from now on, and kept in the home; when they can't be written there (a full disk) they still
   * apply, said in the log (the show's 'devices' calls this, and a throw there ended the supervisor). */
  private saveSettings(next: Settings): void {
    this.world.settings = next;
    this.world.port = this.portOverride ?? next.port;
    try {
      saveSettings(this.home, next);
    } catch (error) {
      this.log(`the settings can't be written (${error instanceof Error ? error.message : String(error)}): they apply until the supervisor stops`);
    }
    this.pushScreens();
    this.changed();
  }

  /** The projector pages' names and delays, to the relay (D349; the relay keeps them for the pages). A screen being
   * calibrated gets the delay being tried, so each ±5 ms shows at once on its flashes. */
  private pushScreens(): void {
    const cal = this.world.calibration;
    const screens = this.world.settings.screens.map((s) => (cal?.screen === s.n ? { ...s, preset: null, lagMs: lagFromCalibration(cal.totalMs, s.distanceM) } : s));
    this.relay?.setScreens(relayScreens(screens, this.world.presets));
  }

  private lastGameFile(): string {
    return path.join(this.home, 'last-game.json');
  }

  /** The night's repertoire: the downloaded plan's, when this app has it (D633); null until then. */
  private repertoire(): string | null {
    return this.world.setup ? nightRepertoire(this.world.setup) : null;
  }

  private places(): SetupPlaces {
    // The plan names the repertoire (D633, Q17); the app follows it, and says why when it can't.
    const named = repertoireOf(LINK, availableRepertoires());
    const repertoire = named.problem === null && named.repertoire ? loadRepertoire(named.repertoire) : null;
    return {
      root: this.root,
      cloudKey: cloudKeyFact(this.creds, this.keyAnswer),
      linkDir: LINK,
      repertoire: named.repertoire,
      repertoireProblem: named.problem,
      roots: repertoire ? repertoireRoots(repertoire) : [],
      analysisIndex: repertoire ? path.join(repertoire.dataDir, 'analysis', 'index.json') : '',
      cacheDir: repertoire?.cacheDir ?? '',
      applications: this.applications,
      bluetooth: systemBluetooth,
      playable: (index) => playableSongs(index).map((s) => s.id),
    };
  }

  /** The steps the app runs that are still missing, in order; the media and the plan only once the cloud key is in. */
  private missingSteps(): AppSetupStepId[] {
    return APP_STEPS.filter((id) => RUNNABLE_STEPS.includes(id) && stepToRun(this.world.setup, id) && (!NEEDS_CLOUD_KEY.includes(id) || this.world.setup.cloudKey.done));
  }

  /**
   * «Prepara aquest portàtil» (D362), or one step's own button (D353): the steps one after the other, each ticked as the
   * facts say it's done; a failure stops the queue and says why on its row; «Atura la preparació» stops it where it is.
   * `refreshPlan` (D633 follow-up, 18 Dec: a laptop kept a morning's plan that named no repertoire, and neither «Prepara
   * aquest portàtil» nor «Torna a comprovar» fetched the new one): the plan first, even when it counts as done; a cloud
   * that can't be reached keeps the copy here (its row says so) without failing. Then `thenMissing`: every step still
   * missing as the fresh plan has it (a media step that needed its repertoire runs in the same go); `only`: nothing else.
   */
  private async prepare(queue: AppSetupStepId[], refreshPlan?: 'thenMissing' | 'only'): Promise<void> {
    this.world.setupFailure = null;
    let steps = refreshPlan ? ['plan' as const, ...queue.filter((id) => id !== 'plan')] : queue;
    for (let i = 0; i < steps.length; i += 1) {
      const step = steps[i]!;
      // The media follow the plan's repertoire (D633): with none to fetch, the step's row says why.
      if (step === 'media' && this.world.setup.media.problem) break;
      this.world.preparing = { step, queue: steps.slice(i + 1), progress: null };
      this.changed();
      const run = runStep(step, {
        repo: this.repo,
        node: process.execPath,
        repertoire: this.repertoire() ?? '',
        applications: this.applications,
        downloads: path.join(this.home, 'downloads'),
        macWiiPair: MACWIIPAIR,
        openApp: (app) => spawn('open', [app], { stdio: 'ignore', detached: true }).unref(),
        env: { ...process.env, ...this.cloudVars },
      }, (progress) => {
        if (this.world.preparing?.step !== step) return;
        this.world.preparing = { ...this.world.preparing, progress };
        this.changed();
      }, (line) => this.log(line));
      this.setupRun = { run, stopped: false };
      const reason = await run.done;
      const stopped = this.setupRun.stopped;
      this.setupRun = null;
      await this.recheck(false);
      if (stopped) break;
      const refresh = refreshPlan !== undefined && i === 0;
      if (refresh && reason !== null && this.world.setup.plan.done) {
        // The copy here stands; the plan's row says it couldn't be refreshed (view.ts).
        this.log(`the plan: kept this laptop's copy (${reason})`);
        this.world.setupFailure = { step, message: reason };
      } else if (reason !== null || stepToRun(this.world.setup, step)) {
        this.world.setupFailure = { step, message: reason ?? T.setupDetail.notDone };
        break;
      }
      if (refresh) steps = refreshPlan === 'only' ? [step] : [step, ...this.missingSteps().filter((id) => id !== 'plan')];
    }
    this.world.preparing = null;
    await this.recheck();
  }

  /** The setup steps again (S1), and the stopped preflight once set up. */
  async recheck(preflight = true): Promise<void> {
    this.useCredentials();
    this.world.setup = await detectSetup(this.places());
    this.world.presets = readPresets(this.repo, this.root);
    if (this.world.life.kind === 'stopped') this.readOwnGame();
    this.pushScreens();
    this.changed();
    if (preflight && isSetUp(this.world.setup) && this.world.life.kind === 'stopped') void this.preflight();
  }

  /** What «Continua la partida» would find on this laptop (chooseResume's own journal and Admin's manual resume), for the
   * start sheet to name the Game it resumes. Nothing readable: none. */
  private readOwnGame(): void {
    this.world.ownGame = null;
    const resume = readJson(path.join(LINK, 'resume.json')) as { gameId?: unknown; atMs?: unknown } | null;
    this.world.manualResume = typeof resume?.gameId === 'string' && typeof resume.atMs === 'number' ? { gameId: resume.gameId, atMs: resume.atMs } : null;
    const repertoire = this.repertoire();
    if (!repertoire) return;
    const { name } = loadRepertoire(repertoire);
    const dir = path.join(this.home, 'engine', name);
    if (!fs.existsSync(dir)) return;
    const own = new LocalJournal(new FileStore(dir), journalPrefix(name)).resume(Date.now(), Infinity);
    const last = own.ok ? own.entries.at(-1) : undefined;
    if (own.ok && last) this.world.ownGame = gameStand(own.record, last.atMs);
  }

  /** The key, else `.env.link` (cloud-key.ts credentials): the cloud's origin, the headers, the children's env. */
  private useCredentials(): void {
    this.creds = credentials(this.cloudKey, envLinkFile(this.repo, this.root));
    const origin = this.creds.source ? this.creds.origin : null;
    if (origin !== this.world.cloud.origin) {
      this.world.cloud = { origin, answer: null, downSinceMs: null, games: null };
      this.gamesAsked = { current: null, atMs: 0 };
      this.cloudFailures = 0;
    }
    this.envHeaders = accessHeaders(this.creds);
    this.cloudVars = cloudVars(this.creds);
  }

  /**
   * `cloudKey` from the app (after every hello, a sign-in, «Desvincula aquest portàtil…»): kept in memory, checked
   * with /api/ping, then the setup again. The same key again changes nothing.
   */
  private async takeCloudKey(sent: AppCloudKey | null): Promise<void> {
    const key = readCloudKey(sent);
    if (sent && !key) this.log('cloud key from the app: not a key (ignored)');
    const same = (a: AppCloudKey | null, b: AppCloudKey | null) => a?.id === b?.id && a?.secret === b?.secret && a?.cloud === b?.cloud && a?.by === b?.by;
    if (same(key, this.cloudKey)) return;
    this.cloudKey = key;
    this.keyAnswer = 'unknown';
    this.log(key ? `cloud key from the app for ${new URL(key.cloud).host}` : 'no cloud key in the app');
    if (key) {
      this.keyAnswer = await pingKey({ origin: key.cloud, id: key.id, secret: key.secret });
      if (this.cloudKey !== key) return;
      this.log(`cloud key: /api/ping says ${this.keyAnswer}`);
    }
    await this.recheck();
    void this.pollCloud();
    // While the show runs, the link starts (or starts again) with it: a supervisor that reattached to a running show
    // hears the key only once the app says hello, and a sign-in again replaces a refused one.
    if (this.world.life.kind === 'running' && this.creds.source) void this.restartLink();
  }

  /** /api/ping's answer for the key (every cloud poll): a refusal unlinks it at once, whatever the show is doing. */
  private keyPinged(status: number): void {
    if (this.creds.source !== 'key') return;
    const answer = keyAnswer(status);
    if (answer === 'unknown' || answer === this.keyAnswer) return;
    this.keyAnswer = answer;
    this.log(`cloud key: /api/ping says ${answer}`);
    this.world.setup = { ...this.world.setup, cloudKey: cloudKeyFact(this.creds, answer) };
    this.changed();
  }

  // ---- the view ----------------------------------------------------------------------------------------------

  current(): AppView {
    this.world.nowMs = Date.now();
    this.world.screens = this.screensLive();
    // The remote: this laptop's own (M7), else what another host reports through the relay.
    this.world.remote = this.wii.status(this.relay?.facts.remote ?? null);
    this.world.remoteRefused = this.wii.permissionRefused;
    return view(this.world);
  }

  private changed(): void {
    if (this.viewTimer) return;
    this.viewTimer = setTimeout(() => {
      this.viewTimer = null;
      this.emit();
    }, VIEW_DEBOUNCE_MS);
  }

  private emit(): void {
    const v = this.current();
    this.seq += 1;
    this.server?.broadcast({ type: 'view', v: APP_PROTOCOL_VERSION, seq: this.seq, view: v });
    // D354: a notification for each new FALLA while no window is open.
    const now = failures(v);
    const windowOpen = this.server?.clients().some((c) => c.ready && c.windowOpen) ?? false;
    for (const f of now) {
      if (this.notified.has(f.id)) continue;
      this.notified.add(f.id);
      if (!windowOpen) this.server?.broadcast({ type: 'notify', id: `${f.id}-${this.seq}`, title: f.title, body: f.body, pane: f.pane });
    }
    for (const id of [...this.notified]) if (!now.some((f) => f.id === id)) this.notified.delete(id);
  }

  /** Which screens are on (their projector pages, `screen-N`, on the relay or on the cloud's /ws/projector as the link
   * says, D300), and which wait for the next Spin's delay. */
  private screensLive(): World['screens'] {
    return liveScreens(this.world.settings.screens, this.world.show.clients ?? [], this.relay?.facts.onlineScreens ?? [], this.pendingDelays);
  }

  // ---- the socket --------------------------------------------------------------------------------------------

  private onMessage(client: AppClient, m: AppInbound): void {
    switch (m.type) {
      case 'hello':
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.idleTimer = null;
        this.log(`app connected: ${m.app || '?'}`);
        this.record({ kind: 'app.connected', app: m.app || null, windowOpen: m.windowOpen });
        // A replacement supervisor only knows the startup settings until the app reconnects.
        if (this.world.life.kind === 'running' && typeof m.consoleOpen === 'boolean') {
          if (m.consoleOpen) this.openWindows(['console']);
          else this.world.windows = this.world.windows.filter((w) => w.id !== 'console');
        }
        // The view as it is now (the last one sent may be a debounce behind).
        client.send({ type: 'view', v: APP_PROTOCOL_VERSION, seq: this.seq, view: this.current() });
        if (m.windowOpen) this.cloudSoon();
        return;
      case 'ui':
        if (m.windowOpen) this.cloudSoon();
        this.changed();
        return;
      case 'displays':
        this.world.displays = m.displays;
        this.changed();
        return;
      case 'audioDevices':
        this.world.sound.devices = m.devices;
        this.changed();
        return;
      case 'windowEvent':
        if (m.event === 'closed') this.world.windows = this.world.windows.filter((w) => w.id !== m.windowId);
        this.changed();
        return;
      case 'spotify':
        void this.spotify?.handle(client, m);
        return;
      case 'cloudKey':
        void this.takeCloudKey(m.key);
        return;
      case 'mediaKey':
        // D356: ⏭ the Console's default action, ⏯ Parlem (or out of Pausa), through the Wii remote's resolver.
        if (m.key !== 'next' && m.key !== 'playPause') return;
        this.log(`media key ${m.key}: ${this.wii.mediaKey(m.key) ? 'sent' : 'nothing to send'}`);
        return;
      case 'cmd':
        // Every command gets its ack, a refusing one when it fails: never a crash for a command (an app newer than this
        // supervisor sends some it doesn't know, and those are refused too).
        void this.command(m.cmd)
          .catch((error: unknown): Result => {
            this.log(`cmd ${m.cmd.cmd} failed: ${error instanceof Error ? error.stack : String(error)}`);
            return refuse(T.ack.notNow);
          })
          .then((r) => client.send({ type: 'ack', id: m.id, ok: r.ok, message: r.message }));
    }
  }

  private onDisconnect(): void {
    this.record({ kind: 'app.disconnected' });
    this.changed();
    this.armIdle();
  }

  /** Stopped with no app connected: exit after a while (the app respawns the supervisor when it needs it). */
  private armIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (this.server?.clients().some((c) => c.ready)) return;
    if (this.world.life.kind !== 'stopped') return;
    this.idleTimer = setTimeout(() => {
      if (this.world.life.kind === 'stopped' && !this.server?.clients().some((c) => c.ready)) this.onExit('idle');
    }, IDLE_EXIT_MS);
  }

  // ---- commands ----------------------------------------------------------------------------------------------

  /** An app command (its buttons, its settings): the activity log's `command.sent`, and `command.refused` when it is. */
  async command(c: AppCommand): Promise<Result> {
    this.record({ kind: 'command.sent', cmd: c.cmd, fields: activityCommandFields(c as unknown as Record<string, unknown>, NO_PRIVATE_FIELDS), life: this.world.life.kind });
    const r = await this.runCommand(c);
    if (!r.ok) this.record({ kind: 'command.refused', cmd: c.cmd, message: r.message });
    return r;
  }

  private async runCommand(c: AppCommand): Promise<Result> {
    const s = stateName({ ...this.world, nowMs: Date.now() });
    const stopped = this.world.life.kind === 'stopped' || this.world.life.kind === 'startFailed';
    switch (c.cmd) {
      case 'prepare': {
        // Every step the app runs that is still missing, in order; with the cloud key in, the plan first, always (it
        // names the repertoire, D633: a plan that counts as done may be this morning's).
        if (this.world.life.kind !== 'stopped' || this.world.preparing) return refuse(T.ack.notNow);
        const queue = this.missingSteps();
        const refresh = this.world.setup.cloudKey.done;
        if (!queue.length && !refresh) return refuse(T.ack.nothingToPrepare);
        void this.prepare(queue, refresh ? 'thenMissing' : undefined);
        return done;
      }
      case 'prepareStep':
        if (this.world.life.kind !== 'stopped' || this.world.preparing || !RUNNABLE_STEPS.includes(c.step)) return refuse(T.ack.notNow);
        if (NEEDS_CLOUD_KEY.includes(c.step) && !this.world.setup.cloudKey.done) return refuse(T.ack.needsCloudKey);
        void this.prepare([c.step]);
        return done;
      case 'stopPreparing':
        if (!this.setupRun) return refuse(T.ack.notNow);
        this.setupRun.stopped = true;
        this.setupRun.run.stop();
        return done;
      case 'recheck':
        // «Torna a comprovar»: with the cloud key in and the show stopped, the plan again first (D633 follow-up).
        if (this.world.life.kind === 'stopped' && !this.world.preparing && this.world.setup.cloudKey.done) void this.prepare([], 'only');
        else await this.recheck();
        return done;
      case 'start': {
        if (s !== 'ready' && s !== 'readyAfterGame') return refuse(isSetUp(this.world.setup) ? T.ack.notNow : T.ack.notSetUp);
        // «Recupera amb el codi» (D634): a code that parses, else nothing starts; E12's take-over repeats it without one.
        if (c.game === 'code') {
          const read = c.code !== undefined ? readResume(c.code).point : this.run.code;
          if (!read) return refuse(T.ack.badCode);
          this.run.code = read;
        }
        void this.startShow(c.game, c.takeOver);
        return done;
      }
      case 'resumeCode':
        if (this.world.life.kind !== 'running' || this.world.resumeCode?.state !== 'refused' || !this.run.code) return refuse(T.ack.notNow);
        void this.applyResumeCode(this.run.code);
        return done;
      case 'cancelStart':
        if (this.world.takeOver) {
          this.world.takeOver = null;
          this.changed();
          return done;
        }
        if (this.world.life.kind !== 'starting' && this.world.life.kind !== 'startFailed') return refuse(T.ack.notNow);
        this.run.id += 1;
        await this.stopProcesses();
        this.setLife({ kind: 'stopped' }, { why: 'cancelled' });
        return done;
      case 'retryStart':
        if (this.world.life.kind !== 'startFailed') return refuse(T.ack.notNow);
        await this.stopProcesses();
        this.setLife({ kind: 'stopped' }, { why: 'retry' });
        void this.startShow(this.run.game, true);
        return done;
      case 'stop':
        if (this.world.life.kind === 'stopping') {
          if (c.force) this.forceStop = true;
          return done;
        }
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        void this.stopShow(c.force);
        return done;
      case 'quit':
        void (async () => {
          if (this.world.life.kind === 'running') await this.stopShow(false);
          else if (this.world.life.kind !== 'stopped') {
            this.run.id += 1;
            await this.stopProcesses();
          }
          this.onExit('quit');
        })();
        return done;
      case 'restartShow':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.showFailures = 0;
        void this.restartShowChild('asked');
        return done;
      case 'restartLink':
        if (this.world.life.kind !== 'running' || !this.world.cloud.origin) return refuse(T.ack.notNow);
        await this.restartLink();
        return done;
      case 'endGame': {
        // «Acaba la partida…» (D633, Q15): the show's endGame, as a console sends it, on the supervisor's relay socket.
        if (this.world.life.kind !== 'running' || this.world.show.game?.scene === 'after') return refuse(T.ack.notNow);
        const sent = this.relay?.send({ v: PROTOCOL_VERSION, type: 'cmd', cmd: 'endGame', reqId: newReqId(END_GAME_REQ_PREFIX) }) ?? false;
        if (!sent) return refuse(T.ack.notNow);
        this.record({ kind: 'game.ended', by: 'mac' });
        return done;
      }
      case 'retakeOver':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        await this.restartLink();
        return done;
      case 'runChecks':
        if (!isSetUp(this.world.setup)) return refuse(T.ack.notSetUp);
        void this.preflight();
        return done;
      case 'setSetting':
        return this.setSetting(c, stopped);
      case 'setOutput':
        return this.setOutput(c.uid);
      case 'screen':
        return this.screenCommand(c);
      case 'calibrate':
        return this.calibrateCommand(c);
      case 'addPreset':
        return this.addPreset(c);
      case 'restartSound': {
        if (this.world.life.kind !== 'running' || !this.show) return refuse(T.ack.notNow);
        // No answer at all: the show itself is hung (30 Nov), and restarts (E1): taken all the same.
        const r = await this.restartSound(this.show, 'app');
        return r.ok || r.timedOut ? done : refuse(T.ack.soundFailed);
      }
      case 'rumble':
        return this.wii.rumble() ? done : refuse(T.ack.notNow);
      case 'openMacWiiPair':
        if (!this.world.setup.macWiiPair.done) return refuse(T.ack.noMacWiiPair);
        spawn('open', ['-a', 'MacWiiPair'], { stdio: 'ignore', detached: true }).unref();
        return done;
      case 'openConsoleWindow':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.openWindows(['console']);
        return done;
      case 'openLocalScreens':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.openWindows(['screens']);
        return done;
      case 'hooks':
        return this.hooksCommand(c);
      case 'checklist':
        // «Preparació» (F1): any time but while the show stops (the stop unticks them all).
        if (!APP_CHECKLIST.includes(c.item) || typeof c.done !== 'boolean') return refuse(T.ack.badValue);
        if (this.world.life.kind === 'stopping') return refuse(T.ack.notNow);
        this.saveSettings(tickChecklist(this.world.settings, c.item, c.done));
        return done;
      default:
        return this.unknown(c);
    }
  }

  // ---- «Cançons»: the review pages and their saves (D623, D630) ---------------------------------------------------

  /** The review's facts as of now, with the show stopped: its media here, its saves; what waits is sent. With the show
   * running, its server closes (it's never for the night). */
  private async pollReview(): Promise<void> {
    const life = this.world.life.kind;
    if (life !== 'stopped' && life !== 'startFailed') {
      await this.closeReviewServer();
      return;
    }
    const linked = this.creds.source !== null;
    if (linked && this.review.unsent().length > 0) await this.review.flush();
    this.reviewFacts({ media: hasReviewMedia(loadRepertoire(NIGHT_REPERTOIRE)), linked });
  }

  private reviewFacts(change: Partial<World['review']> = {}): void {
    const next = { ...this.world.review, ...change, saves: this.review.status() };
    if (JSON.stringify(next) === JSON.stringify(this.world.review)) return;
    this.world.review = next;
    this.changed();
  }

  private async hooksCommand(c: Extract<AppCommand, { cmd: 'hooks' }>): Promise<Result> {
    const life = this.world.life.kind;
    if (!this.world.review.media || (life !== 'stopped' && life !== 'startFailed')) return refuse(T.ack.notNow);
    if (c.page !== 'audition') return refuse(T.ack.badValue);
    const server = await this.ensureReviewServer();
    if (!server) return refuse(T.ack.reviewPortTaken(this.world.review.port));
    this.openUrl(reviewUrl(server.port, c.page));
    return done;
  }

  /** The review server, started when it isn't running; null when it can't listen. */
  private ensureReviewServer(): Promise<ReviewServer | null> {
    if (this.reviewServer) return Promise.resolve(this.reviewServer);
    this.reviewStarting ??= (async () => {
      const port = this.world.review.port;
      try {
        this.reviewServer = await startReviewServer({ port, distDir: path.join(this.repo, 'apps', 'show', 'dist'), repertoire: loadRepertoire(NIGHT_REPERTOIRE), store: this.review, log: this.log });
        this.log(`review server: on http://localhost:${port}`);
        this.reviewFacts({ failure: null });
      } catch (error) {
        this.log(`review server: can't listen on ${port}: ${error instanceof Error ? error.message : String(error)}`);
        this.reviewFacts({ failure: T.cancons.portTaken(port) });
      }
      return this.reviewServer;
    })().finally(() => (this.reviewStarting = null));
    return this.reviewStarting;
  }

  private async closeReviewServer(): Promise<void> {
    const server = this.reviewServer ?? (await this.reviewStarting);
    this.reviewServer = null;
    if (!server) return;
    await server.close();
    this.log('review server: closed');
  }


  /** A command, setting or op this supervisor doesn't know (the socket's types say which it does): refused, logged. */
  private unknown(c: never): Result {
    this.log(`cmd ${JSON.stringify(c).slice(0, 200)}: not one this supervisor knows`);
    return refuse(T.ack.notYet);
  }

  private setSetting(c: Extract<AppCommand, { cmd: 'setSetting' }>, stopped: boolean): Result {
    switch (c.key) {
      case 'testMode':
        if (!stopped) return refuse(T.ack.onlyStopped);
        this.world.testMode = c.value === true;
        // «Cap: sense so» is a test mode's: it goes with it.
        if (!this.world.testMode) this.world.sound.none = false;
        this.changed();
        return done;
      case 'laptopOnly':
      case 'openConsoleAtStart':
      case 'openScreensAtStart':
      case 'openAtLogin':
        if (typeof c.value !== 'boolean') return refuse(T.ack.badValue);
        this.saveSettings({ ...this.world.settings, [c.key]: c.value });
        return done;
      default:
        return this.unknown(c);
    }
  }

  private screenCommand(c: Extract<AppCommand, { cmd: 'screen' }>): Result {
    const s = this.world.settings;
    let next: Settings | null;
    switch (c.op) {
      case 'add':
        next = addScreen(s);
        break;
      case 'remove':
        next = removeScreen(s, c.screen);
        if (!next) return refuse(T.ack.lastScreen);
        this.world.windows = this.world.windows.filter((w) => w.id !== `screen-${c.screen}`);
        break;
      case 'rename':
        next = changeScreen(s, c.screen, { name: c.name });
        break;
      case 'delay': {
        if (c.preset && !this.world.presets.some((p) => p.id === c.preset)) return refuse(T.ack.badValue);
        const change: Parameters<typeof changeScreen>[2] = {};
        if (c.preset !== undefined) change.preset = c.preset;
        if (c.lagMs !== undefined) change.lagMs = c.lagMs;
        if (c.distanceM !== undefined) change.distanceM = c.distanceM;
        next = changeScreen(s, c.screen, change);
        break;
      }
      case 'display':
        next = changeScreen(s, c.screen, { where: c.where, displayId: c.where === 'local' ? c.displayId ?? null : null });
        break;
      case 'identify': {
        // Its name on that screen for a few seconds (D349, D355): only at the doors and in a Break, when connected.
        const st = stateName({ ...this.world, nowMs: Date.now() });
        if (st !== 'doors' && st !== 'interval') return refuse(T.ack.onlyQuiet);
        if (!this.screensLive().find((x) => x.n === c.screen)?.connected) return refuse(T.ack.screenNotConnected);
        this.relay?.identify(screenClientId(c.screen), Date.now() + IDENTIFY_MS);
        return done;
      }
      case 'open':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.openWindows(['screens'], c.screen);
        return done;
      default:
        return this.unknown(c);
    }
    if (!next) return refuse(T.ack.badValue);
    // A delay changed during a Spin applies at the next one (D349): the row says so until this one ends.
    if (c.op === 'delay' && this.world.show.game?.status === 'transition') {
      const before = this.world.settings.screens.find((x) => x.n === c.screen);
      const after = next.screens.find((x) => x.n === c.screen);
      if (before && after && screenDelayMs(before, this.world.presets) !== screenDelayMs(after, this.world.presets)) this.pendingDelays.add(c.screen);
    }
    if (c.op === 'remove') this.pendingDelays.delete(c.screen);
    this.saveSettings(next);
    return done;
  }

  /**
   * «Sortida» (So): an output of the show's (or CoreAudio's, before the show runs), or, in test mode, none at all for
   * this launch. The choice is kept by name (settings); a running show switches at once, with the
   * new device's own latency (CoreAudio's stream latency) for its clock.
   */
  private async setOutput(option: string): Promise<Result> {
    const w = this.world;
    let sink: string;
    let latencyMs = 0;
    if (option === OUTPUT_NONE) {
      if (!w.testMode) return refuse(T.ack.badValue);
      w.sound.none = true;
      sink = 'none';
      this.changed();
    } else {
      const entry = option.startsWith(OUTPUT_DEVICE) ? outputs(w)?.find((d) => d.name === option.slice(OUTPUT_DEVICE.length)) : undefined;
      if (!entry) return refuse(T.ack.badValue);
      w.sound.none = false;
      // Before the show runs its id for the device isn't known: the show then starts on no device and moves onto it
      // as soon as it lists it by this name (followDeviceId).
      this.saveSettings({ ...w.settings, output: { uid: entry.showId ?? '', name: entry.name, transport: entry.transport } });
      if (!entry.showId) return done;
      sink = entry.showId;
      latencyMs = entry.streamLatencyMs ?? 0;
    }
    if (!this.show || w.life.kind !== 'running') return done;
    const r = await this.show.send({ type: 'setOutput', sink, deviceLatencyMs: latencyMs });
    return r.ok ? done : refuse(T.ack.outputFailed);
  }

  /** The show's `--sink`: the chosen device's id when last seen (none until the show lists it, or in test mode's
   * «Cap»), or the system's default when nothing was chosen. */
  private sinkArg(): string {
    const chosen = this.world.settings.output;
    if (this.world.sound.none) return 'none';
    return chosen ? chosen.uid || 'none' : 'default';
  }

  /** «Calibra» (D349, D372): the PA clicks for one screen, ±5 ms moves its delay at once, «Desa» keeps its own lag. */
  private async calibrateCommand(c: Extract<AppCommand, { cmd: 'calibrate' }>): Promise<Result> {
    const w = this.world;
    const cal = w.calibration;
    switch (c.op) {
      case 'start': {
        const st = stateName({ ...w, nowMs: Date.now() });
        if (st !== 'doors' && st !== 'interval') return refuse(T.ack.onlyQuiet);
        const screen = w.settings.screens.find((x) => x.n === c.screen);
        if (!screen || !this.show || !Number.isInteger(c.filmDistanceM) || c.filmDistanceM < 0 || c.filmDistanceM > 200) return refuse(T.ack.badValue);
        // Another screen's calibration ends: one at a time.
        const totalMs = cal?.screen === c.screen ? cal.totalMs : screenDelayMs(screen, w.presets);
        const r = await this.show.send({ type: 'calibrate', screenId: screenClientId(c.screen) });
        if (!r.ok) return refuse(T.ack.onlyQuiet);
        w.calibration = { screen: c.screen, filmDistanceM: c.filmDistanceM, running: true, totalMs };
        this.pushScreens();
        this.changed();
        return done;
      }
      case 'stop':
        if (!cal) return refuse(T.ack.notNow);
        await this.show?.send({ type: 'calibrate', screenId: null });
        w.calibration = { ...cal, running: false };
        this.changed();
        return done;
      case 'nudge':
        if (!cal || !Number.isInteger(c.deltaMs) || Math.abs(c.deltaMs) > 100) return refuse(T.ack.badValue);
        w.calibration = { ...cal, totalMs: cal.totalMs + c.deltaMs };
        this.pushScreens();
        this.changed();
        return done;
      case 'save': {
        if (!cal) return refuse(T.ack.notNow);
        await this.show?.send({ type: 'calibrate', screenId: null });
        const lagMs = lagFromCalibration(cal.totalMs, cal.filmDistanceM);
        const next = changeScreen(w.settings, cal.screen, { preset: null, lagMs });
        w.calibration = null;
        if (!next) return refuse(T.ack.badValue);
        this.saveSettings(next);
        return done;
      }
      case 'cancel':
        if (cal) await this.show?.send({ type: 'calibrate', screenId: null });
        w.calibration = null;
        this.pushScreens();
        this.changed();
        return done;
      default:
        return this.unknown(c);
    }
  }

  /** «Afegeix un projector» (D349): a preset in this laptop's data/projectors.json (presets.ts: the data root's; without
   * QUINA_ROOT the tracked one, for every laptop once committed). */
  private addPreset(c: Extract<AppCommand, { cmd: 'addPreset' }>): Result {
    const name = c.name.trim();
    const includes = c.includes.trim();
    if (!name || name.length > 80 || includes.length > 200 || !Number.isInteger(c.lagMs) || c.lagMs < -1000 || c.lagMs > 2000) return refuse(T.ack.badValue);
    const presets = readPresets(this.repo, this.root);
    const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projector';
    let id = base;
    for (let k = 2; presets.some((p) => p.id === id); k += 1) id = `${base}-${k}`;
    appendPreset(this.root, { id, name, lagMs: c.lagMs, includes });
    this.world.presets = readPresets(this.repo, this.root);
    // «Desa com a projector…» from a calibration: that screen takes the new preset, its calibration done.
    const cal = this.world.calibration;
    if (cal) {
      void this.show?.send({ type: 'calibrate', screenId: null });
      this.world.calibration = null;
      const next = changeScreen(this.world.settings, cal.screen, { preset: id });
      if (next) this.saveSettings(next);
      else this.pushScreens();
    }
    this.changed();
    return done;
  }

  // ---- windows -----------------------------------------------------------------------------------------------

  /** The local screens' and the Console's WKWebView windows: each local screen's projector page (display only, D348) on
   * its display, full screen; the Console on this laptop. */
  private openWindows(which: ('screens' | 'console')[], only?: number): void {
    const port = this.port();
    const add: AppWindow[] = [];
    if (which.includes('screens')) {
      for (const s of this.world.settings.screens) {
        if (s.where !== 'local' || (only !== undefined && only !== s.n)) continue;
        add.push({
          id: `screen-${s.n}`, kind: 'screen', title: T.windows.screen(s.name),
          url: `http://localhost:${port}/projector/?screen=${s.n}`, displayId: s.displayId, fullScreen: true,
        });
      }
    }
    if (which.includes('console') && !this.world.windows.some((w) => w.id === 'console')) {
      add.push({ id: 'console', kind: 'console', title: T.windows.console, url: `http://localhost:${port}/console/`, displayId: null, fullScreen: false });
    }
    this.world.windows = [...this.world.windows.filter((w) => !add.some((a) => a.id === w.id)), ...add];
    this.changed();
  }

  // ---- facts -------------------------------------------------------------------------------------------------

  /**
   * The cloud's answers, then the next poll armed: CLOUD_EVERY_MS while it answers, twice as long after each failed poll
   * in a row (cloudPollDelayMs). `stats`: ask /api/stats now (E12's check at the start); else only while the show runs
   * and the cloud answers, every CLOUD_STATS_EVERY_MS.
   */
  private async pollCloud(o: { stats?: boolean } = {}): Promise<void> {
    if (this.cloudTimer) clearTimeout(this.cloudTimer);
    this.cloudTimer = null;
    this.cloudPolledAtMs = Date.now();
    const due = this.world.life.kind === 'running' && this.cloudFailures === 0 && Date.now() - this.cloudStatsAtMs >= this.waits.cloudStatsMs;
    const stats = o.stats === true || due;
    try {
      await this.askCloud(stats);
    } finally {
      if (!this.closed) {
        if (this.cloudTimer) clearTimeout(this.cloudTimer);
        this.cloudTimer = setTimeout(() => void this.pollCloud(), cloudPollDelayMs(this.cloudFailures));
        this.cloudTimer.unref();
      }
    }
  }

  /** The window opened, or the link reached the cloud again, while the cloud fails: ask now, not at the end of a long
   * wait (at most every CLOUD_EVERY_MS). */
  private cloudSoon(): void {
    if (this.cloudFailures > 0 && Date.now() - this.cloudPolledAtMs >= CLOUD_EVERY_MS) void this.pollCloud();
  }

  /** /api/health, then /api/ping and maybe /api/stats; without health neither is asked (the same Worker answers them). */
  private async askCloud(withStats: boolean): Promise<void> {
    const origin = this.world.cloud.origin;
    if (!origin) return;
    if (withStats) this.cloudStatsAtMs = Date.now();
    const health = await getJson(`${origin}/api/health`);
    const [ping, stats] = health.ok
      ? await Promise.all([getJson(`${origin}/api/ping`, this.envHeaders), withStats ? getJson(`${origin}/api/stats`, this.envHeaders) : null])
      : [null, null];
    if (this.world.cloud.origin !== origin) return;
    // A refusal is an answer (the key's: its light and banner say so); no answer or an error is a failure.
    const failed = (r: { ok: boolean; status: number } | null) => r !== null && !r.ok && keyAnswer(r.status) !== 'refused';
    const before = this.cloudFailures;
    this.cloudFailures = failed(health) || failed(ping) || failed(stats) ? before + 1 : 0;
    if (before === 0 && this.cloudFailures > 0) {
      this.log(`the cloud doesn't answer (health ${health.status}, ping ${ping?.status ?? '-'}): asking it less often until it does`);
      this.record({ kind: 'cloud.unreachable', health: health.status, ping: ping?.status ?? null, stats: stats?.status ?? null });
    } else if (before > 0 && this.cloudFailures === 0) {
      this.log('the cloud answers again');
      this.record({ kind: 'cloud.reachable', failedPolls: before });
    }
    if (ping) this.keyPinged(ping.status);
    // Not asked this time: the last answer's usage, link and write breaker stand (unknown while the cloud is down).
    const prev = this.world.cloud.answer;
    const unknown = { usage: null, linkOnline: null, writes: null };
    const statsFacts = stats
      ? stats.ok ? readCloudStats(stats.body) : unknown
      : health.ok ? { usage: prev?.usage ?? null, linkOnline: prev?.linkOnline ?? null, writes: prev?.writes ?? null } : unknown;
    const tripped = statsFacts.writes?.tripped;
    if (tripped && !prev?.writes?.tripped) {
      const top = statsFacts.writes?.top;
      this.log(`the cloud's write breaker tripped: it skips the writes it can do without${top ? ` (most: ${top.statement}, ${top.rows + top.skipped} rows in the last minute)` : ''}`);
      this.record({ kind: 'breaker.tripped', top: top ? { statement: top.statement, rows: top.rows, skipped: top.skipped } : null });
    } else if (tripped === false && prev?.writes?.tripped) {
      this.log("the cloud's write breaker cleared");
      this.record({ kind: 'breaker.cleared' });
    }
    this.world.cloud.answer = {
      ok: health.ok,
      refused: keyAnswer(ping?.status ?? 0) === 'refused' || keyAnswer(stats?.status ?? 0) === 'refused',
      edition: (health.body as { edition?: string } | null)?.edition ?? null,
      ms: health.ms,
      ...statsFacts,
      current: ping?.ok ? readCurrentGame((ping.body as { current?: unknown } | null)?.current) : null,
    };
    this.world.cloud.downSinceMs = health.ok ? null : this.world.cloud.downSinceMs ?? Date.now();
    this.changed();
    if (ping?.ok && this.world.life.kind === 'stopped') await this.askCloudGames(origin);
  }

  /** The cloud's Games for the start sheet (D633), while stopped: when its current Game changed, or the list is old. */
  private async askCloudGames(origin: string): Promise<void> {
    const current = this.world.cloud.answer?.current?.gameId ?? null;
    // Asked once per current Game and CLOUD_GAMES_EVERY_MS, answered or not (an older cloud has no list for the key).
    if (this.gamesAsked.atMs > 0 && this.gamesAsked.current === current && Date.now() - this.gamesAsked.atMs < CLOUD_GAMES_EVERY_MS) return;
    this.gamesAsked = { current, atMs: Date.now() };
    const r = await getJson(`${origin}/api/games`, this.envHeaders);
    if (this.world.cloud.origin !== origin || !r.ok) return;
    this.world.cloud.games = readCloudGames(r.body);
    this.changed();
  }

  private async pollLan(): Promise<void> {
    const best = lanAddresses(os.networkInterfaces(), await defaultRouteInterface())[0];
    const lan = best && !best.isTunnel ? { address: best.address, iface: best.iface } : null;
    if (lan?.address !== this.world.lan?.address) {
      this.world.lan = lan;
      this.changed();
    }
    // The console's https address (D684): this address's name, and this laptop's certificate while nothing plays.
    void this.lanHttps?.look({ creds: this.creds, address: lan?.address ?? null, stopped: this.world.life.kind === 'stopped' });
  }

  private pollLink(): void {
    const link = this.link;
    if (!link) return;
    const st = this.linkStatus();
    const prev = this.world.link.status;
    if (JSON.stringify(st) !== JSON.stringify(prev)) {
      this.world.link.status = st;
      this.changed();
    }
    // The link reached the cloud again (its own reconnect waits at most 30 s): ask now, or «Núvol» would say «Sense
    // núvol» for up to CLOUD_BACKOFF_MAX_MS after «Enllaç» is back (5G back, or the laptop moved to phone B).
    if (st?.cloud === 'online' && prev?.cloud !== 'online') this.cloudSoon();
    // E2: silent for over LINK_SILENT_MS → stop it; it starts again as after a crash, counted unless it worked (a link
    // that runs but can't write its status was started again every 61 s, forever).
    if (this.world.link.child === 'up' && this.linkStopping?.child !== link && Date.now() - Math.max(st?.updatedAtMs ?? 0, this.linkSinceMs) > this.waits.linkSilentMs) {
      this.log(`the link has been silent for over ${this.waits.linkSilentMs / 1000} s: stopping it`);
      this.linkStopping = { child: link, why: 'silent' };
      void link.stop();
    }
  }

  /** `<link dir>/status.json` as the running link last wrote it; a file from before it started (an earlier run's) says
   * nothing about this one. */
  private linkStatus(): World['link']['status'] {
    const read = readJson(path.join(LINK, 'status.json')) as World['link']['status'];
    return read && read.updatedAtMs >= this.linkSinceMs ? read : null;
  }

  /** The link run that just ended worked: it was still writing its status linkStableMs after its start. One that ended
   * sooner, or ran without writing it (a full disk, a folder it can't write, a hung loop), didn't. */
  private linkWorked(): boolean {
    const st = this.linkStatus();
    return st !== null && st.updatedAtMs - this.linkSinceMs >= this.waits.linkStableMs;
  }

  private async preflight(): Promise<void> {
    if (this.world.preflight.running) return;
    const running = this.world.life.kind === 'running' || this.world.life.kind === 'starting';
    this.world.preflight = { ...this.world.preflight, running: true };
    this.changed();
    const t0 = Date.now();
    // The running show's repertoire, else the plan's (D633); none: the setup's media row says why, nothing to check.
    const repertoire = this.world.show.repertoire ?? this.repertoire();
    if (!repertoire) {
      this.world.preflight = { ...this.world.preflight, running: false };
      this.changed();
      return;
    }
    try {
      const checks = await runPreflight({
        repertoire,
        relay: `http://127.0.0.1:${this.port()}`,
        cloud: this.world.cloud.origin,
        headers: this.envHeaders,
        dataDir: LINK,
        fast: true,
        laptopOnly: this.world.settings.laptopOnly,
        only: running ? undefined : ['Repertoire', 'Laptop'],
        words: CA,
        app: this.preflightFacts(),
      });
      this.world.preflight = { checks, atMs: Date.now(), running: false, scope: running ? 'running' : 'stopped' };
      const count = (status: string) => checks.filter((c) => c.status === status).length;
      // The checks' names and verdicts; their details stay out (paths, addresses).
      this.record({
        kind: 'preflight.result', scope: running ? 'running' : 'stopped', ms: Date.now() - t0, pass: count('pass'), warn: count('warn'), fail: count('fail'),
        problems: checks.filter((c) => c.status !== 'pass').map((c) => ({ group: c.group, name: c.name, status: c.status })),
      });
    } catch (error) {
      this.log(`preflight failed: ${error instanceof Error ? error.message : String(error)}`);
      this.record({ kind: 'preflight.result', scope: running ? 'running' : 'stopped', ms: Date.now() - t0, error: error instanceof Error ? error.message : String(error) });
      this.world.preflight = { ...this.world.preflight, running: false };
    }
    this.changed();
  }

  /** What the app knows for its preflight (plan §4): its keep-awake, its screens, the engine's output and clock. */
  private preflightFacts(): NonNullable<Parameters<typeof runPreflight>[0]['app']> {
    const w = { ...this.world, nowMs: Date.now() };
    const live = this.screensLive();
    const { device, gone, none } = chosenOutput(w);
    const chosen = w.settings.output;
    const output = none ? null
      : gone && chosen ? { name: `${chosen.name} (${kindWord(chosen)})`, transport: chosen.transport, lost: true }
      : device ? { name: `${device.name} (${kindWord(device)})`, transport: device.transport, lost: false }
      : { name: T.sound.system, transport: 'unknown', lost: false };
    return {
      // The show keeps the laptop and its display awake for as long as it runs (caffeinate -w <show>).
      keepAwake: true,
      screens: w.settings.screens.map((s) => ({ name: s.name, where: s.where, connected: live.find((x) => x.n === s.n)?.connected ?? false })),
      output,
      audioClock: audioClock(w),
      game: null,
    };
  }

  // ---- the show's life ---------------------------------------------------------------------------------------

  /** The life's kind changing is the activity log's `life.changed` (`why`: what changed it); a start's or a stop's steps
   * aren't. */
  private setLife(life: Life, why: { why: string } & Record<string, unknown> = { why: 'step' }): void {
    const from = this.world.life;
    this.world.life = life;
    if (from.kind !== life.kind) this.record({ kind: 'life.changed', from: from.kind, to: life.kind, msInPrevious: 'sinceMs' in from ? Date.now() - from.sinceMs : null, ...why });
    this.changed();
    this.armIdle();
  }

  private setStep(id: StartStepId, state: StepRun): void {
    const life = this.world.life;
    if (life.kind !== 'starting') return;
    this.setLife({ ...life, steps: { ...life.steps, [id]: state } });
  }

  private failStart(id: StartStepId, why: StartFailure): void {
    const life = this.world.life;
    if (life.kind !== 'starting') return;
    this.setLife({ kind: 'startFailed', sinceMs: life.sinceMs, steps: { ...life.steps, [id]: 'failed' }, failed: id, why }, { why: why.kind, step: id });
  }

  /** S3: the six steps (spec §2.1), each ticked as it's done. */
  private async startShow(game: AppStartGame, takeOver: boolean): Promise<void> {
    // E12: another laptop's link already on the cloud → ask before taking over (/api/stats' link.online).
    if (!takeOver && this.world.cloud.origin) {
      await this.pollCloud({ stats: true });
      if (this.world.cloud.answer?.linkOnline) {
        this.world.takeOver = { game };
        this.changed();
        return;
      }
    }
    this.world.takeOver = null;
    this.world.resumeCode = null;
    const id = ++this.run.id;
    this.run.game = game;
    const live = () => this.run.id === id && this.world.life.kind === 'starting';
    this.setLife({ kind: 'starting', sinceMs: Date.now(), steps: steps(START_STEPS) }, { why: 'start', game, takeOver });
    // «Cançons» is never for the night: its server goes as the show starts.
    void this.closeReviewServer();
    // «Partida nova»: --fresh until the new Game's first journal entry (a restart before it starts it fresh again).
    if (game === 'new') {
      this.world.lastGame = null;
      fs.rmSync(this.lastGameFile(), { force: true });
      this.freshPending = true;
    }

    // Keep-awake for the start; the show keeps its own from its first moment (keepAwakeForShow), for its whole life.
    this.setStep('keepAwake', 'running');
    this.awake = keepAwake(path.join(this.home, 'logs', 'caffeinate.log'), this.log);
    const awakeFailed = await Promise.race([this.awake.exited.then(() => true), sleep(300).then(() => false)]);
    if (!live()) return;
    if (awakeFailed) return this.failStart('keepAwake', { kind: 'caffeinate', message: this.awake.lastLine() ?? '' });
    this.setStep('keepAwake', 'done');

    this.setStep('show', 'running');
    // A Game of the cloud's taken over (D633): the cloud makes it current first, so the copy below is that Game.
    const taken = cloudGameOf(game);
    if (taken) {
      const refused = await this.takeCloudGame(taken);
      if (!live()) return void this.stopProcesses();
      if (refused) return this.failStart('show', refused);
    }
    // A resume code (D634) rebuilds its round on what this laptop has: no cloud Game copied over it.
    const continueGame = (game === 'continue' || taken !== null) && await this.copyCloudGame();
    if (!live()) return void this.stopProcesses();
    const up = await this.startShowChild(continueGame);
    // Cancelled while the show started: it goes too.
    if (!live()) return void this.stopProcesses();
    if (up !== 'up') return this.failStart('show', up);
    this.setStep('show', 'done');

    // The output the show opened: the chosen device listed (or the system's), else the start stops here (E7's words).
    this.setStep('sound', 'running');
    for (let t = 0; t < 3000 && live() && !this.world.sound.engine; t += 100) await sleep(100);
    if (!live()) return void this.stopProcesses();
    const output = chosenOutput(this.world);
    if (!output.none && output.gone && this.world.settings.output) return this.failStart('sound', { kind: 'noOutput', name: this.world.settings.output.name });
    if (!output.none && this.world.sound.engine?.devices.length === 0) return this.failStart('sound', { kind: 'noOutput', name: null });
    this.setStep('sound', 'done');

    if (!live()) return;
    this.setStep('link', 'running');
    if (this.world.cloud.origin) {
      const since = Date.now();
      this.startLinkChild();
      for (let t = 0; t < LINK_FIRST_STATUS_MS && live(); t += 500) {
        this.pollLink();
        if ((this.world.link.status?.updatedAtMs ?? 0) >= since && this.world.link.status?.cloud === 'online') break;
        await sleep(500);
      }
    }
    if (!live()) return void this.stopProcesses();
    this.setStep('link', 'done');

    this.setStep('screens', 'running');
    const open = this.windowsAtStart();
    if (open.length) this.openWindows(open);
    // The checks that follow look at the screens: give the local ones a moment to connect (E10 says if one doesn't).
    for (let t = 0; t < SCREENS_CONNECT_MS && live() && open.includes('screens'); t += 500) {
      const local = this.world.settings.screens.filter((s) => s.where === 'local').map((s) => s.n);
      if (this.screensLive().filter((s) => local.includes(s.n)).every((s) => s.connected)) break;
      await sleep(500);
    }
    if (!live()) return;
    this.setStep('screens', 'done');

    this.setStep('checks', 'running');
    await this.preflight();
    if (!live()) return;
    this.setStep('checks', 'done');
    await this.awake?.stop();
    this.awake = null;
    // «En marxa fa …» counts from the show's own start, as a supervisor that reattaches to it reads it (D374).
    this.setLife({ kind: 'running', sinceMs: this.show?.ready?.startedAtMs ?? Date.now() }, { why: 'started' });
    if (game === 'code' && this.run.code) void this.applyResumeCode(this.run.code);
  }

  /**
   * «Recupera amb el codi» (D634, Q21 b: the code is typed in the start sheet, the console only shows it): the show's
   * `resumeAt` for the code, on the supervisor's relay socket, once the show runs. The engine checks the code against
   * its cards in play and refuses one that doesn't fit, with its reason; no refusal within RESUME_ANSWER_MS is taken.
   * Estat's banner says which; a refusal offers «Torna a provar el codi» (cards added in the meantime).
   */
  private async applyResumeCode(point: ResumePoint): Promise<void> {
    const { counted } = resumeSummary(point);
    const facts = { round: point.round, kind: point.kind, counted };
    this.world.resumeCode = { ...facts, state: 'sending', detail: null, atMs: Date.now() };
    this.changed();
    const reqId = newReqId(END_GAME_REQ_PREFIX);
    let refusal: CommandRejected | null = null;
    const relay = this.relay;
    const unlisten = relay?.listen({
      open: () => {},
      closed: () => {},
      message: (m) => {
        if (m.type === 'command.rejected' && m.reqId === reqId) refusal = m as unknown as CommandRejected;
      },
    });
    let sent = false;
    for (let t = 0; t < 10_000 && this.world.life.kind === 'running'; t += 250) {
      sent = relay?.send({ ...resumeCommand(point), v: PROTOCOL_VERSION, type: 'cmd', cmd: 'resumeAt', reqId }) ?? false;
      if (sent) break;
      await sleep(250);
    }
    for (let t = 0; sent && t < RESUME_ANSWER_MS && !refusal; t += 100) await sleep(100);
    unlisten?.();
    const why: string | null = !sent ? T.resumeRefusal('noRelay') : refusal ? ((refusal as CommandRejected).detail ?? T.resumeRefusal((refusal as CommandRejected).reason)) : null;
    this.world.resumeCode = { ...facts, state: why ? 'refused' : 'resumed', detail: why, atMs: Date.now() };
    this.log(why ? `the show refused the start's resume code (round ${point.round}): ${why}` : `round ${point.round} resumed from the start's code`);
    this.record({ kind: 'game.resumedFromCode', round: point.round, position: point.position, ok: !why, reason: refusal ? (refusal as CommandRejected).reason : sent ? null : 'noRelay' });
    this.changed();
  }

  /**
   * The start sheet's take-over of one of the cloud's Games (D633, Q15: Admin's manual resume moved here): `/api/resume`
   * makes it the cloud's current Game, then `resume.json` says so as the link writes it for a take-over, newer than
   * anything this laptop journalled, so the show resumes that Game up to the cloud's last entry (journal-store.ts
   * chooseResume's first choice), whatever this laptop played. Null when done, else why the start stops.
   */
  private async takeCloudGame(gameId: string): Promise<StartFailure | null> {
    const origin = this.world.cloud.origin;
    if (!origin || !this.creds.source) return { kind: 'cloudGame', gameId, status: 0 };
    let status = 0;
    let seq: number | null = null;
    try {
      const res = await fetch(`${origin}/api/resume`, {
        method: 'POST', headers: { ...this.envHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ gameId }), redirect: 'manual', signal: AbortSignal.timeout(10_000),
      });
      status = res.status;
      const body = (await res.json().catch(() => null)) as { ok?: unknown; seq?: unknown } | null;
      if (res.ok && body?.ok === true && typeof body.seq === 'number') seq = body.seq;
    } catch {
      status = 0;
    }
    if (seq === null) {
      this.log(`the cloud didn't let this laptop take Game ${gameId} over (${status || 'no answer'})`);
      return { kind: 'cloudGame', gameId, status };
    }
    fs.mkdirSync(LINK, { recursive: true });
    fs.writeFileSync(path.join(LINK, 'resume.json'), `${JSON.stringify({ gameId, seq, by: 'the Mac app', atMs: Date.now() })}\n`);
    const answer = this.world.cloud.answer;
    if (answer) this.world.cloud.answer = { ...answer, current: { gameId, seq } };
    this.log(`took Game ${gameId} over from the cloud, at entry ${seq}`);
    this.record({ kind: 'game.takenOver', gameId, seq });
    return null;
  }

  /**
   * «Continua la partida»: the cloud's current Game into the link's folder before the show boots, since the engine picks
   * its Game there once, as it boots. True when the cloud said it has one, copied or not: then the show resumes the later
   * of it and this laptop's, or doesn't start. False with no cloud, or no Game in it: the show starts as ever.
   */
  private async copyCloudGame(): Promise<boolean> {
    const answer = this.world.cloud.answer;
    if (!answer?.ok || !answer.current || !this.creds.source) return false;
    const copied = await fetchCloudGame({
      cloudUrl: this.cloudVars.QUINA_CLOUD_URL!, cloudHeaders: this.envHeaders, dataDir: LINK, clientId: 'laptop-continua', log: (line) => this.log(line),
    }, this.waits.cloudGameMs).catch((error: unknown) => {
      this.log(`the cloud's Game couldn't be copied: ${String(error)}`);
      return false;
    });
    if (!copied) this.log(`the cloud's Game ${answer.current.gameId} isn't copied: the show continues with what this laptop has`);
    return true;
  }

  /** Startup preferences apply only to windows managed by this app. */
  private windowsAtStart(): ('screens' | 'console')[] {
    const open: ('screens' | 'console')[] = [];
    if (this.world.settings.openScreensAtStart) open.push('screens');
    if (this.world.settings.openConsoleAtStart) open.push('console');
    return open;
  }

  /**
   * Starts the show process (detached, D374) and waits for its engine to run. A port already answering (a relay or a
   * show from a terminal) would answer for ours, so that's the start's failure; so is an exit before `ready`.
   */
  private async startShowChild(continueGame = false): Promise<'up' | StartFailure> {
    const port = this.port();
    if (await portTaken(port)) return { kind: 'portTaken', port };
    const fresh = this.freshPending;
    const output = chosenOutput(this.world);
    // A running show's new process (E1's restart, a test mode's new Game) continues it: «En marxa fa …» keeps its start.
    const life = this.world.life;
    // A running show's new process keeps its repertoire; a start takes the plan's (D633).
    const repertoire = (life.kind === 'running' ? this.world.show.repertoire ?? this.servedRepertoire : null) ?? this.repertoire();
    if (!repertoire) return { kind: 'showExited', code: null, line: T.setupDetail.mediaNoRepertoire };
    const show = ShowProcess.start({
      repo: this.repo,
      home: this.home,
      args: {
        port, repertoire, test: this.world.testMode, fresh, continueGame, sink: this.sinkArg(), deviceLatencyMs: output.device?.streamLatencyMs ?? 0,
        ...(life.kind === 'running' ? { startedAtMs: life.sinceMs } : {}),
      },
    });
    this.log(`show process started (pid ${show.pid}${fresh ? ', a new Game' : ''})`);
    this.show = show;
    keepAwakeForShow(show.pid);
    this.world.show = { ...this.world.show, child: this.world.show.child === 'restarting' ? 'restarting' : 'starting' };
    show.on((m) => this.onShowMessage(show, m));
    const ready = await show.waitReady(SHOW_READY_TIMEOUT_MS);
    if (this.show !== show) {
      show.kill();
      return { kind: 'showExited', code: null, line: null };
    }
    if (!ready) {
      const exited = show.exited;
      if (!exited) await show.stop(2000);
      this.show = null;
      this.spotify?.attach();
      if (exited && show.exitCode === NOTHING_TO_CONTINUE_EXIT) return { kind: 'nothingToContinue' };
      return exited ? { kind: 'showExited', code: null, line: show.lastLine() } : { kind: 'showSlow', seconds: Math.round(SHOW_READY_TIMEOUT_MS / 1000) };
    }
    this.adoptShow(show, ready);
    return 'up';
  }

  /** A show process that runs (just started, or found at the supervisor's start): its facts, its relay, its exit (E1). */
  private adoptShow(show: ShowProcess, ready: ShowReady): void {
    this.spotify?.attach(show);
    this.world.port = ready.port;
    this.freshPending = ready.freshPending;
    this.world.show = { ...this.world.show, child: 'up', repertoire: ready.repertoire, token: ready.token };
    this.servedRepertoire = ready.repertoire;
    this.relay?.stop();
    this.relay = new RelayClient(`ws://127.0.0.1:${ready.port}/ws`, () => this.onRelay(), (line) => this.log(line));
    this.wii.use(this.relay);
    this.pushScreens();
    this.relay.start();
    show.onExit(() => this.onShowExit(show));
    const now = watchNow();
    this.watched = {
      show, hung: false,
      watch: new ShowWatch(now, { silentMs: this.waits.showSilentMs }),
      stall: new StallWatch(now, { soundMs: this.waits.stallSoundMs, restartMs: this.waits.stallRestartMs }),
    };
    this.changed();
  }

  /**
   * E1 for a hung show (show-watch.ts): a running show that says nothing for showSilentMs is stopped and restarted; so is
   * one whose audio clock it says is stalled, once the supervisor's own «Torna a engegar el so» (sent after
   * stallSoundMs), or a person's, hasn't brought it back in stallRestartMs.
   */
  private watchShow(): void {
    const w = this.watched;
    if (!w || w.hung || w.show !== this.show || this.closed || this.world.life.kind !== 'running' || this.world.show.child !== 'up') return;
    const now = watchNow();
    const silent = w.watch.tick(now, w.show.lastHeardMs);
    const stall = w.stall.tick(now, w.show.audioStalledSinceMs !== null);
    const seconds = (ms: number | null) => Math.round((ms ?? 0) / 1000);
    if (silent) this.hung(w.show, `has said nothing for ${this.waits.showSilentMs / 1000} s`, 'silent');
    else if (stall === 'hung') {
      this.hung(w.show, `has said its audio clock is stalled for ${seconds(w.stall.stalledForMs(now))} s, and «Torna a engegar el so» didn't bring it back in ${this.waits.stallRestartMs / 1000} s`, 'stalled');
    } else if (stall === 'restartSound') {
      this.log(`the show's audio clock has been stalled for ${seconds(w.stall.stalledForMs(now))} s: restarting its sound (E8), and the show if that doesn't bring it back in ${this.waits.stallRestartMs / 1000} s`);
      void this.restartSound(w.show, 'stall');
    }
  }

  /** «Torna a engegar el so» (E8), a person's or the stall watch's: the show's output closed and opened again. A show that
   * doesn't answer is hung, and restarts (E1). */
  private async restartSound(show: ShowProcess, by: 'app' | 'stall'): Promise<ShowAnswer> {
    if (this.watched?.show === show) this.watched.stall.soundRestarted(watchNow());
    const t0 = Date.now();
    const r = await show.send({ type: 'restartAudio' }, this.waits.soundAnswerMs);
    this.record({ kind: 'sound.restarted', by, ok: r.ok, timedOut: r.timedOut === true, ms: Date.now() - t0 });
    if (r.timedOut) this.hung(show, `didn't answer «Torna a engegar el so» in ${this.waits.soundAnswerMs / 1000} s`, 'soundUnanswered');
    else if (!r.ok) this.log(`«Torna a engegar el so» failed: ${r.message ?? ''}`);
    return r;
  }

  /** A running show that stopped answering: SIGTERM, then SIGKILL; its exit is E1's (a restart from its journal, the
   * cap, E1b). */
  private hung(show: ShowProcess, why: string, code: 'silent' | 'stalled' | 'soundUnanswered'): void {
    const w = this.watched;
    if (!w || w.show !== show || w.hung || this.show !== show) return;
    w.hung = true;
    this.log(`the show process (pid ${show.pid}) ${why}: it is hung; stopping it (SIGTERM, SIGKILL after ${this.waits.showTermGraceMs / 1000} s) to start it again`);
    this.record({ kind: 'show.hung', why: code });
    void show.terminate(this.waits.showTermGraceMs);
  }

  /**
   * At the supervisor's start (D374): a show process still running for this home (the last supervisor crashed or was
   * killed) is adopted, the night going on as it was; one that doesn't answer is hung, so it is killed and restarted
   * from its journal (E1).
   */
  private async reattach(): Promise<void> {
    const show = ShowProcess.find(this.home);
    if (!show) return;
    this.show = show;
    show.on((m) => this.onShowMessage(show, m));
    const ready = await show.waitReady(REATTACH_TIMEOUT_MS);
    if (this.show !== show) return;
    if (!ready) {
      this.log(`the show process (pid ${show.pid}) runs but doesn't answer: killing it and starting it again`);
      this.show = null;
      this.spotify?.attach();
      show.kill();
      this.world.testMode = false;
      this.setLife({ kind: 'running', sinceMs: Date.now() }, { why: 'reattachHung' });
      void this.restartShowChild('reattachHung');
      return;
    }
    this.log(`reattached to the running show (pid ${show.pid}, port ${ready.port}, since ${new Date(ready.startedAtMs).toISOString()})`);
    this.world.testMode = ready.test;
    // «Cap: sense so» isn't kept anywhere: a test-mode show on no device with no device chosen was set to it.
    for (let t = 0; t < 2000 && !this.world.sound.engine; t += 100) await sleep(100);
    const engine = this.world.sound.engine;
    this.world.sound.none = ready.test && engine?.sink === 'none' && !engine.lost;
    keepAwakeForShow(show.pid);
    this.adoptShow(show, ready);
    // A calibration the last supervisor left clicking has no sheet any more: the clicks stop.
    void show.send({ type: 'calibrate', screenId: null });
    this.setLife({ kind: 'running', sinceMs: ready.startedAtMs }, { why: 'reattached', test: ready.test });
    if (this.world.cloud.origin) this.startLinkChild();
    // The windows the app keeps open (a new supervisor's view must list them, or the app would close them).
    const open = this.windowsAtStart();
    if (open.length) this.openWindows(open);
  }

  /** What the show process says of itself. */
  private onShowMessage(show: ShowProcess, m: ShowUp): void {
    if (this.show !== show) return;
    switch (m.type) {
      case 'spotify':
        this.spotify?.status(m.status);
        return;
      case 'gameStarted':
        this.freshPending = false;
        this.log(`the show started Game ${m.gameId}`);
        this.record({ kind: 'game.started', gameId: m.gameId, test: this.world.testMode });
        return;
      case 'health':
        this.world.show = { ...this.world.show, health: { atMs: Date.now(), contextState: m.health.contextState, memoryOver: m.health.memoryOver === true } };
        this.changed();
        return;
      case 'devices':
        this.world.sound.engine = { devices: m.devices, sink: m.sink, lost: m.lost };
        this.followDeviceId(show);
        this.changed();
        return;
      case 'level': {
        const level = m.peakDb === null ? 0 : levelFromDb(m.peakDb);
        if (level === this.world.sound.level) return;
        this.world.sound.level = level;
        // The meter is only seen with the window open: the view goes out for it only then.
        if (this.server?.clients().some((c) => c.ready && c.windowOpen)) this.changed();
        return;
      }
      case 'testReset':
        void this.testReset();
        return;
      case 'audioStall':
        this.log(m.sinceMs === null ? "the show says its audio clock advances again" : `the show says its audio clock is stalled (since ${new Date(m.sinceMs).toISOString()})`);
        this.record(m.sinceMs === null ? { kind: 'sound.resumed' } : { kind: 'sound.stalled', sinceMs: m.sinceMs });
        return;
      case 'error':
        this.log(`the show says: ${m.message}`);
        return;
      case 'ready':
      case 'ack':
        return;
    }
  }

  /** The chosen output kept by name; the show's id for it may differ from the one kept (another enumeration): follow it. */
  private followDeviceId(show: ShowProcess): void {
    const chosen = this.world.settings.output;
    const engine = this.world.sound.engine;
    if (!chosen || !engine || this.world.sound.none) return;
    const listed = engine.devices.find((d) => d.label === chosen.name);
    if (!listed || listed.id === chosen.uid) return;
    this.log(`the output «${chosen.name}» is listed as ${listed.id} now (was ${chosen.uid || 'none'}): playing on it`);
    this.saveSettings({ ...this.world.settings, output: { ...chosen, uid: listed.id } });
    const latency = outputs(this.world)?.find((d) => d.name === chosen.name)?.streamLatencyMs ?? 0;
    void show.send({ type: 'setOutput', sink: listed.id, deviceLatencyMs: latency });
  }

  /** The console's «Proves» new Game (testReset, test mode): the show starts again with --fresh, quietly (no E1). */
  private async testReset(): Promise<void> {
    if (this.world.life.kind !== 'running' || !this.show) return;
    this.log('testReset: restarting the show with a new Game');
    const old = this.show;
    this.show = null;
    this.spotify?.attach();
    this.relay?.stop();
    this.relay = null;
    this.world.show = { ...this.world.show, child: 'starting', clients: null, onlineConsoles: undefined, secure: undefined, game: null, health: null, resumedAtMs: null };
    this.world.lastGame = null;
    fs.rmSync(this.lastGameFile(), { force: true });
    this.freshPending = true;
    this.changed();
    await old.stop();
    const up = await this.startShowChild();
    this.record({ kind: 'show.restarted', why: 'testReset', ok: up === 'up', ...(up === 'up' ? {} : { failure: up.kind }) });
    if (this.world.life.kind !== 'running') return;
    if (up !== 'up') {
      this.world.show = { ...this.world.show, child: 'failed' };
      this.changed();
    }
  }

  private onRelay(): void {
    const f = this.relay?.facts;
    if (!f) return;
    this.world.show = { ...this.world.show, clients: f.clients, onlineConsoles: f.onlineConsoles, secure: f.secure, game: f.game ?? this.world.show.game };
    this.world.remote = f.remote;
    if (f.game) this.keepLastGame();
    // A Spin over: the delays changed during it apply from now (the pages took them at this motion's end).
    if (f.game?.status !== 'transition') this.pendingDelays.clear();
    // The scene left the doors or the Break: the engine stopped the clicks itself.
    const cal = this.world.calibration;
    if (cal?.running && f.game && f.game.scene !== 'before' && f.game.scene !== 'interval') this.world.calibration = { ...cal, running: false };
    this.changed();
  }

  /** Where the Game is, kept so a stopped app can say it (S11). It runs on the relay's messages: a file that can't be
   * written (a full disk) is said in the log once, and the place is still kept in memory. */
  private keepLastGame(): void {
    const g = this.world.show.game;
    if (!g) return;
    const next: LastGame = { ...g, atMs: Date.now(), gameId: this.world.link.status?.gameId ?? this.world.lastGame?.gameId ?? null, roundsInPlan: this.world.setup.plan.rounds };
    const prev = this.world.lastGame;
    this.world.lastGame = next;
    if (prev && JSON.stringify({ ...prev, atMs: 0 }) === JSON.stringify({ ...next, atMs: 0 })) return;
    try {
      fs.writeFileSync(this.lastGameFile(), `${JSON.stringify(next)}\n`, { mode: 0o600 });
      if (this.lastGameUnwritten) this.log('last-game.json is written again');
      this.lastGameUnwritten = false;
    } catch (error) {
      if (!this.lastGameUnwritten) this.log(`last-game.json can't be written (${error instanceof Error ? error.message : String(error)}): the Game's place is kept in memory only`);
      this.lastGameUnwritten = true;
    }
  }

  /** E1: the show died while running → restart it from its journal; after two failed restarts, «Torna a engegar». */
  private onShowExit(show: ShowProcess): void {
    if (this.closed || this.show !== show) return;
    const wasHung = this.watched?.show === show && this.watched.hung;
    this.show = null;
    this.spotify?.attach();
    this.watched = null;
    this.relay?.stop();
    this.relay = null;
    this.world.sound.engine = null;
    this.world.sound.level = null;
    if (this.world.life.kind !== 'running') return;
    this.log(`the show exited: ${show.lastLine() ?? ''}`);
    // A restart that ended before it worked (armStable) didn't work either: it counts towards E1b.
    if (this.stableTimer) {
      clearTimeout(this.stableTimer);
      this.stableTimer = null;
      this.showFailures += 1;
      this.log(`the show's restart ended before it had run ${this.waits.showStableMs / 1000} s with its audio clock advancing (${this.showFailures})`);
    }
    this.world.show = { ...this.world.show, clients: null, onlineConsoles: undefined, secure: undefined, repertoire: null, resumedAtMs: null, health: null };
    if (this.world.calibration) this.world.calibration = { ...this.world.calibration, running: false };
    this.record({ kind: 'show.crashed', why: wasHung ? 'hung' : 'exited', lastLine: rowLine(show.lastLine()), failures: this.showFailures, restarting: this.showFailures < 2 });
    if (this.showFailures >= 2) {
      this.world.show = { ...this.world.show, child: 'failed' };
      this.changed();
      return;
    }
    void this.restartShowChild(wasHung ? 'hung' : 'crashed');
  }

  private async restartShowChild(why: RestartWhy): Promise<void> {
    // A supervisor shutting down starts nothing: the next one reattaches, or restarts the show itself.
    if (this.closed || this.world.life.kind !== 'running') return;
    this.world.show = { ...this.world.show, child: 'restarting', restarts: this.world.show.restarts + 1 };
    this.changed();
    const old = this.show;
    this.show = null;
    this.spotify?.attach();
    await old?.stop();
    const up = await this.startShowChild();
    const attempt = this.world.show.restarts;
    if (this.world.life.kind !== 'running') return;
    if (up === 'up') {
      this.record({ kind: 'show.restarted', why, attempt, ok: true });
      this.world.show = { ...this.world.show, resumedAtMs: Date.now() };
      this.armStable(this.waits.showStableMs);
      this.changed();
      return;
    }
    this.showFailures += 1;
    this.log(`the show's restart failed (${this.showFailures})`);
    this.record({ kind: 'show.restarted', why, attempt, ok: false, failure: up.kind, failures: this.showFailures, gaveUp: this.showFailures >= 2 });
    if (this.showFailures >= 2) {
      this.world.show = { ...this.world.show, child: 'failed' };
      this.changed();
    } else {
      await sleep(1000);
      void this.restartShowChild(why);
    }
  }

  /**
   * E1b's count: a restart worked once it has run showStableMs with its audio clock advancing then; stalled then, it
   * works only once the clock runs again. A show restarted into the same stall is stopped again by the stall watch
   * about 28 s after it comes up with the night's waits (3 s for the show to say it, 15 s, 10 s), as late as showStableMs
   * itself: that must count, or E1 would restart it for ever.
   */
  private armStable(ms: number): void {
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.stableTimer = setTimeout(() => {
      if (this.watched?.show === this.show && this.show?.audioStalledSinceMs != null) return this.armStable(SHOW_WATCH_TICK_MS);
      this.stableTimer = null;
      this.showFailures = 0;
    }, ms);
  }

  /**
   * The cloud link (apps/cloud/laptop/main.ts, unchanged). E2: started again when it exits (or E2's silence stops it)
   * while the show runs, after LINK_RESTART_MS, twice as long after each run in a row that ended before it worked
   * (linkWorked); E2b: after LINK_FAILURES_MAX of those, not until «Torna a engegar».
   */
  private startLinkChild(): void {
    if (this.linkTimer) clearTimeout(this.linkTimer);
    this.linkTimer = null;
    const child = forkChild(path.join(this.repo, 'apps/cloud/laptop/main.ts'), ['--relay', `ws://127.0.0.1:${this.port()}/ws`], {
      cwd: path.join(this.repo, 'apps/cloud'), logFile: path.join(this.home, 'logs', 'link.log'), env: { ...process.env, ...this.cloudVars }, report: this.log,
    });
    this.link = child;
    this.linkSinceMs = Date.now();
    this.world.link = { child: 'up', status: null };
    this.changed();
    void child.exited.then((code) => {
      if (this.link !== child) return;
      this.link = null;
      const why = this.linkStopping?.child === child ? this.linkStopping.why : null;
      this.linkStopping = null;
      const life = this.world.life.kind;
      // A supervisor shutting down starts nothing (the next one starts the link with the show it reattaches to).
      if (this.closed || (life !== 'running' && life !== 'starting')) {
        this.world.link = { child: 'off', status: null };
        this.changed();
        return;
      }
      // Stopped to start again on purpose (a new key, «Torna a agafar el relleu», «Torna a engegar»), or a run that
      // worked: not failing. A crash, or E2's stop of a silent link, before it worked: one more in a row.
      this.linkFailures = why === 'asked' || this.linkWorked() ? 0 : this.linkFailures + 1;
      const ended = why === 'silent' ? 'was stopped for its silence' : `exited (${code ?? 'signal'})`;
      const linkWhy = why ?? 'exited';
      if (this.linkFailures >= LINK_FAILURES_MAX) {
        this.log(`the link ${ended}: ${this.linkFailures} runs in a row ended before it worked for ${this.waits.linkStableMs / 1000} s; not starting it again until «Torna a engegar»`);
        this.record({ kind: 'link.failed', why: linkWhy, code, failures: this.linkFailures });
        this.world.link = { child: 'failed', status: null };
        this.changed();
        return;
      }
      const delay = linkRestartDelayMs(this.linkFailures);
      this.log(`the link ${ended}: restarting it in ${delay / 1000} s`);
      this.record({ kind: 'link.restarted', why: linkWhy, code, attempt: this.linkFailures, delayMs: delay });
      this.world.link = { ...this.world.link, child: 'restarting' };
      this.changed();
      this.linkTimer = setTimeout(() => {
        this.linkTimer = null;
        const now = this.world.life.kind;
        if ((now === 'running' || now === 'starting') && !this.closed && !this.link) this.startLinkChild();
      }, delay);
    });
  }

  /** The link started again on purpose (a new key, «Torna a agafar el relleu», «Torna a engegar»): a running one is
   * stopped and starts again after LINK_RESTART_MS, else one starts now; its failures count from 0. */
  private async restartLink(): Promise<void> {
    this.linkFailures = 0;
    if (this.link) {
      this.linkStopping = { child: this.link, why: 'asked' };
      await this.link.stop();
      return;
    }
    if (this.world.cloud.origin) this.startLinkChild();
  }

  /** The link gone with the show: no restart pending, its failures forgotten. */
  private linkOff(): void {
    if (this.linkTimer) clearTimeout(this.linkTimer);
    this.linkTimer = null;
    this.linkFailures = 0;
    this.world.link = { child: 'off', status: null };
  }

  /** S10: the link's uploads first (30 s without progress: «Atura igualment»), then the show, the screens, keep-awake. */
  private async stopShow(force: boolean): Promise<void> {
    this.forceStop = force;
    // No internet: the link can't reach the cloud and the cloud doesn't answer this supervisor either. The wait for its
    // uploads never ended and looked like a hang (21 Dec, the night laptop). The journal keeps those entries and the link
    // uploads them at the next start, as «Atura igualment» says, so the stop goes on. A link only reconnecting (the
    // cloud answers) is still waited for: the night's last entries shouldn't wait a year for the next start.
    // Decided on this stop's own /api/health, never the cloud poll's last answer: that one can be up to
    // CLOUD_BACKOFF_MAX_MS old, from a blip since over, and a poll already on its way can land after a newer one. Asked
    // while the link isn't online, again CLOUD_EVERY_MS after an answer (the internet can go mid-wait); getJson gives up
    // after 5 s, and until an answer the stop waits as before.
    let asking = false;
    let answer: { ok: boolean; atMs: number } | null = null;
    const noInternet = () => {
      if (this.world.link.status?.cloud === 'online') return false;
      const origin = this.world.cloud.origin;
      if (!origin) return true;
      if (!asking && (!answer || Date.now() - answer.atMs >= CLOUD_EVERY_MS)) {
        asking = true;
        void getJson(`${origin}/api/health`).then((r) => {
          answer = { ok: r.ok, atMs: Date.now() };
          asking = false;
        });
      }
      return answer !== null && !answer.ok;
    };
    const pending = () => (this.link && !noInternet() ? toUpload(this.world.link.status) : 0);
    this.pollLink();
    const total = this.link ? toUpload(this.world.link.status) : 0;
    let life: Extract<Life, { kind: 'stopping' }> = { kind: 'stopping', sinceMs: Date.now(), steps: { ...steps(STOP_STEPS), uploads: 'running' }, uploads: { left: total, total }, stuck: false };
    const set = (next: Partial<typeof life>) => {
      life = { ...life, ...next };
      this.setLife(life, { why: 'stop', force });
    };
    set({});
    let lastLeft = total;
    let lastProgress = Date.now();
    while (!this.forceStop && pending() > 0) {
      this.pollLink();
      const left = pending();
      if (left < lastLeft) {
        lastLeft = left;
        lastProgress = Date.now();
      }
      set({ uploads: { left, total: Math.max(total, left) }, stuck: Date.now() - lastProgress > UPLOADS_STUCK_MS });
      await sleep(500);
    }
    const left = this.link ? toUpload(this.world.link.status) : 0;
    if (left > 0) this.log(`stopping with ${left} entries not in the cloud (${this.forceStop ? '«Atura igualment»' : `no internet: the link ${this.world.link.status?.cloud ?? 'silent'}, the cloud not answering`}): they wait in the journal for the next start`);
    await this.link?.stop();
    this.link = null;
    this.linkOff();
    set({ steps: { ...life.steps, uploads: 'done', show: 'running' }, uploads: { left: pending(), total }, stuck: false });
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.stableTimer = null;
    const show = this.show;
    this.show = null;
    this.spotify?.attach();
    this.relay?.stop();
    this.relay = null;
    await show?.stop();
    this.resetShowFacts();
    set({ steps: { ...life.steps, show: 'done', screens: 'running' } });
    this.world.windows = [];
    // Keep-awake ends with the show (caffeinate -w <show pid>), and the start's own was stopped when it finished.
    set({ steps: { ...life.steps, screens: 'done', keepAwake: 'running' } });
    await this.awake?.stop();
    this.awake = null;
    set({ steps: { ...life.steps, keepAwake: 'done' } });
    this.showFailures = 0;
    this.forceStop = false;
    this.world.remote = null;
    // The night is over (or stopped to be started again): «Preparació» starts again unticked (F1).
    if (this.world.settings.checklist.length) this.saveSettings({ ...this.world.settings, checklist: [] });
    this.setLife({ kind: 'stopped' }, { why: 'stopped' });
    void this.recheck();
  }

  private resetShowFacts(): void {
    this.world.show = { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: this.world.show.token, health: null };
    this.world.sound.engine = null;
    this.world.sound.level = null;
    this.world.calibration = null;
    this.pendingDelays.clear();
  }

  /** Everything a start started, gone (a cancel, a quit while starting). */
  private async stopProcesses(): Promise<void> {
    const show = this.show;
    const link = this.link;
    this.show = null;
    this.spotify?.attach();
    this.link = null;
    this.relay?.stop();
    this.relay = null;
    await Promise.all([show?.stop(), link?.stop(), this.awake?.stop()]);
    this.awake = null;
    this.resetShowFacts();
    this.linkOff();
    this.world.windows = [];
    this.world.remote = null;
    this.changed();
  }
}
