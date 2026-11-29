// The supervisor's runtime (plan §1.4): it gathers facts into the World, runs the person's commands, starts and
// stops the night's processes, restarts the ones that die (E1, E2), and sends the app a new view after every change.
// Every word and rule of the view is view.ts's; this file never builds one.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_PROTOCOL_VERSION, type AppCommand, type AppInbound, type AppView, type AppWindow } from '@quina/protocol';
import { runPreflight } from '../../cloud/laptop/preflight/gather.ts';
import { repertoireRoots } from '../../cloud/laptop/repertoire-roots.ts';
import { playableSongs } from '../../show/engine/src/analysis.ts';
import { distProblem } from '../../show/relay/build-stamp.ts';
import { defaultRouteInterface, lanAddresses } from '../../show/relay/lan.ts';
import { CACHE, LINK, NIGHT_REPERTOIRE, REPO, availableRepertoires, loadRepertoire } from '../../show/relay/repertoire.ts';
import { forkChild, keepAwake, type Child } from './children/children.ts';
import { RelayClient } from './relay-client.ts';
import { relayScreens } from './screens.ts';
import type { AppClient, AppServer, AppServerHandlers } from './server.ts';
import { addScreen, changeScreen, loadSettings, removeScreen, saveSettings, type Settings } from './settings.ts';
import { cloudOrigin, detectSetup, envLinkFile, importEnvLink, readEnvLink, systemBluetooth, type SetupPlaces } from './setup/steps.ts';
import { T } from './strings.ts';
import { failures, stateName, view } from './view.ts';
import {
  START_STEPS, STOP_STEPS, isSetUp, toUpload,
  type LastGame, type Life, type ProjectorPreset, type SetupFacts, type StartFailure, type StartStepId, type StepRun, type World,
} from './world.ts';

export const SHOW_READY_TIMEOUT_MS = 30_000;
export const LINK_FIRST_STATUS_MS = 15_000;
export const SCREENS_CONNECT_MS = 15_000;
export const RESTART_STABLE_MS = 30_000;
export const UPLOADS_STUCK_MS = 30_000;
export const PREFLIGHT_EVERY_MS = 5 * 60_000;
export const CLOUD_EVERY_MS = 10_000;
export const SETUP_EVERY_MS = 60_000;
/** Stopped with no app connected for this long, the supervisor exits (plan §1.4; Swift respawns it within ~1 s). */
export const IDLE_EXIT_MS = 60_000;
const VIEW_DEBOUNCE_MS = 100;

export interface SupervisorOptions {
  home: string;
  /** The relay's port for this run (--port), instead of the setting. */
  port?: number;
  repo?: string;
  log?: (line: string) => void;
  /** Called when the supervisor should exit (a quit, or idle). */
  onExit?: (reason: 'quit' | 'idle') => void;
}

type Result = { ok: boolean; message: string | null };
const done: Result = { ok: true, message: null };
const refuse = (message: string): Result => ({ ok: false, message });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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

async function getJson(url: string, headers: Record<string, string> = {}, timeoutMs = 5000): Promise<{ ok: boolean; status: number; body: unknown; ms: number }> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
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

/** Projector presets: the tracked data/projectors.json (D349), when there is one. */
function readPresets(repo: string): ProjectorPreset[] {
  const list = readJson(path.join(repo, 'data', 'projectors.json'));
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is ProjectorPreset =>
    Boolean(p) && typeof p.id === 'string' && typeof p.name === 'string' && Number.isInteger(p.lagMs) && typeof p.includes === 'string');
}

const steps = <K extends string>(ids: readonly K[]): Record<K, StepRun> => Object.fromEntries(ids.map((id) => [id, 'pending'])) as Record<K, StepRun>;

export class Supervisor {
  readonly home: string;
  readonly repo: string;
  private readonly portOverride: number | undefined;
  private readonly log: (line: string) => void;
  private readonly onExit: (reason: 'quit' | 'idle') => void;
  private server: AppServer | null = null;
  private world: World;
  private seq = 0;
  private viewTimer: NodeJS.Timeout | null = null;
  private lastView: AppView | null = null;
  private notified = new Set<string>();
  private timers: NodeJS.Timeout[] = [];
  private idleTimer: NodeJS.Timeout | null = null;

  private show: Child | null = null;
  private link: Child | null = null;
  private awake: Child | null = null;
  private relay: RelayClient | null = null;
  /** Each start gets a token; a cancel or a new start makes the old one's steps stop where they are. */
  private run = { id: 0, game: 'continue' as 'continue' | 'new' };
  private showFailures = 0;
  private stableTimer: NodeJS.Timeout | null = null;
  private forceStop = false;
  private freshOnce = false;
  private envHeaders: Record<string, string> = {};
  /** When the running link started (its status file must be newer). */
  private linkSinceMs = 0;

  constructor(o: SupervisorOptions) {
    this.home = o.home;
    this.repo = o.repo ?? REPO;
    this.portOverride = o.port;
    this.log = o.log ?? ((line) => console.log(`[supervisor] ${line}`));
    this.onExit = o.onExit ?? (() => process.exit(0));
    fs.mkdirSync(path.join(this.home, 'logs'), { recursive: true, mode: 0o700 });
    const settings = this.loadSettings();
    this.world = {
      nowMs: Date.now(),
      settings,
      port: o.port ?? settings.port,
      testMode: false,
      nightRepertoire: NIGHT_REPERTOIRE,
      repertoires: availableRepertoires(),
      presets: readPresets(this.repo),
      setup: null as unknown as SetupFacts,
      preparing: null,
      life: { kind: 'stopped' },
      show: { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: null },
      link: { child: 'off', status: null },
      cloud: { origin: null, answer: null, downSinceMs: null },
      remote: null,
      sound: { devices: null, level: null },
      displays: [],
      screens: [],
      calibration: null,
      preflight: { checks: null, atMs: null, running: false, scope: 'stopped' },
      lan: null,
      lastGame: readJson(this.lastGameFile()) as LastGame | null,
      takeOver: null,
      windows: [],
    };
  }

  // ---- lifecycle ---------------------------------------------------------------------------------------------

  /** Reads what this laptop has, then serves the app. */
  async start(serve: (handlers: AppServerHandlers) => Promise<AppServer>): Promise<void> {
    await this.recheck();
    this.server = await serve({ onMessage: (c, m) => this.onMessage(c, m), onDisconnect: () => this.onDisconnect() });
    this.every(CLOUD_EVERY_MS, () => void this.pollCloud());
    this.every(10_000, () => void this.pollLan());
    this.every(2000, () => this.pollLink());
    this.every(SETUP_EVERY_MS, () => {
      if (this.world.life.kind === 'stopped') void this.recheck(false);
    });
    this.every(PREFLIGHT_EVERY_MS, () => {
      if (this.world.life.kind === 'running') void this.preflight();
    });
    // The clock in the view («fa 3 min»): once a minute is enough.
    this.every(30_000, () => this.changed());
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

  /** Stops whatever runs and closes the socket. */
  async shutdown(reason: 'quit' | 'idle' | 'replaced'): Promise<void> {
    this.server?.broadcast({ type: 'bye', reason });
    await this.stopProcesses();
    for (const t of this.timers) clearInterval(t);
    if (this.viewTimer) clearTimeout(this.viewTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    await this.server?.close();
  }

  private port(): number {
    return this.world.port;
  }

  private loadSettings(): Settings {
    return loadSettings(this.home, NIGHT_REPERTOIRE);
  }

  private saveSettings(next: Settings): void {
    this.world.settings = next;
    this.world.port = this.portOverride ?? next.port;
    saveSettings(this.home, next);
    this.pushScreens();
    this.changed();
  }

  /** The projector pages' names and delays, to the relay (D349; the relay keeps them for the pages). */
  private pushScreens(): void {
    this.relay?.setScreens(relayScreens(this.world.settings.screens, this.world.presets));
  }

  private lastGameFile(): string {
    return path.join(this.home, 'last-game.json');
  }

  private places(): SetupPlaces {
    const repertoire = loadRepertoire(this.world.settings.repertoire);
    return {
      repo: this.repo,
      linkDir: LINK,
      repertoire: repertoire.name,
      roots: repertoireRoots(repertoire),
      analysisIndex: path.join(repertoire.dataDir, 'analysis', 'index.json'),
      cacheDir: repertoire.cacheDir,
      applications: '/Applications',
      nodeVersion: process.version,
      execPath: process.execPath,
      bluetooth: systemBluetooth,
      playable: (index) => playableSongs(index).map((s) => s.id),
      distProblem,
    };
  }

  /** The setup steps again (S1), and the stopped preflight once set up. */
  async recheck(preflight = true): Promise<void> {
    this.world.setup = await detectSetup(this.places());
    this.world.presets = readPresets(this.repo);
    this.pushScreens();
    const env = readEnvLink(envLinkFile(this.repo));
    this.world.cloud.origin = env.ok ? cloudOrigin(env.cloudUrl) : null;
    this.envHeaders = env.ok ? { 'CF-Access-Client-Id': env.id, 'CF-Access-Client-Secret': env.secret } : {};
    this.changed();
    if (preflight && isSetUp(this.world.setup) && this.world.life.kind === 'stopped') void this.preflight();
  }

  // ---- the view ----------------------------------------------------------------------------------------------

  current(): AppView {
    this.world.nowMs = Date.now();
    this.world.screens = this.screensLive();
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
    this.lastView = v;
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

  /** Which screens are on the relay: `screen-N` (the projector pages, M5); until then the show page is the first local screen. */
  private screensLive(): World['screens'] {
    const clients = this.world.show.clients ?? [];
    const firstLocal = this.world.settings.screens.find((s) => s.where === 'local')?.n;
    return this.world.settings.screens.map((s) => ({
      n: s.n,
      connected: clients.some((c) => c.clientId === `screen-${s.n}`) || (s.n === firstLocal && clients.some((c) => c.role === 'show')),
      pendingDelay: false,
    }));
  }

  // ---- the socket --------------------------------------------------------------------------------------------

  private onMessage(client: AppClient, m: AppInbound): void {
    switch (m.type) {
      case 'hello':
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.idleTimer = null;
        this.log(`app connected: ${m.app || '?'}`);
        client.send({ type: 'view', v: APP_PROTOCOL_VERSION, seq: this.seq, view: this.lastView ?? this.current() });
        return;
      case 'ui':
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
        if (m.event === 'loaded') this.world.windows = this.world.windows.map((w) => (w.id === m.windowId ? { ...w, url: w.url.replace(/[?&]fresh=1$/, '') } : w));
        this.changed();
        return;
      case 'mediaKey':
        // D356: the Console's default action and Parlem, through the same resolver as the Wii remote (M7).
        this.log(`media key ${m.key}: arrives with the remote's resolver (M7)`);
        return;
      case 'cmd':
        void this.command(m.cmd).then(
          (r) => client.send({ type: 'ack', id: m.id, ok: r.ok, message: r.message }),
          (error: unknown) => {
            this.log(`cmd ${m.cmd.cmd} failed: ${error instanceof Error ? error.stack : String(error)}`);
            client.send({ type: 'ack', id: m.id, ok: false, message: T.ack.notNow });
          },
        );
    }
  }

  private onDisconnect(): void {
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

  async command(c: AppCommand): Promise<Result> {
    const s = stateName({ ...this.world, nowMs: Date.now() });
    const stopped = this.world.life.kind === 'stopped' || this.world.life.kind === 'startFailed';
    switch (c.cmd) {
      case 'prepare':
      case 'prepareStep':
      case 'stopPreparing':
        // The steps' running (npm ci, vite build, the media pull, the plan, MacWiiPair) comes with M8.
        return refuse(T.ack.notYet);
      case 'recheck':
        await this.recheck();
        return done;
      case 'importEnvLink': {
        const r = importEnvLink(c.path, this.repo);
        if (r !== 'ok') return refuse(r === 'bad' ? T.ack.envLinkBad : T.ack.envLinkUnreadable);
        await this.recheck();
        return done;
      }
      case 'start':
        if (s !== 'ready' && s !== 'readyAfterGame') return refuse(isSetUp(this.world.setup) ? T.ack.notNow : T.ack.notSetUp);
        void this.startShow(c.game, c.takeOver);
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
        this.setLife({ kind: 'stopped' });
        return done;
      case 'retryStart':
        if (this.world.life.kind !== 'startFailed') return refuse(T.ack.notNow);
        await this.stopProcesses();
        this.setLife({ kind: 'stopped' });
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
          this.onExit('quit');
        })();
        return done;
      case 'restartShow':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.showFailures = 0;
        void this.restartShowChild();
        return done;
      case 'retakeOver':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        await this.link?.stop();
        return done;
      case 'runChecks':
        if (!isSetUp(this.world.setup)) return refuse(T.ack.notSetUp);
        void this.preflight();
        return done;
      case 'setSetting':
        return this.setSetting(c, stopped);
      case 'setOutput': {
        const d = this.world.sound.devices?.find((x) => x.uid === c.uid);
        if (!d) return refuse(T.ack.badValue);
        this.saveSettings({ ...this.world.settings, output: { uid: d.uid, name: d.name, transport: d.transport } });
        return done;
      }
      case 'screen':
        return this.screenCommand(c);
      case 'calibrate':
      case 'addPreset':
        // The calibration's clicks and flashes need the engine and the projector pages (M5, M8); presets are written then.
        return refuse(T.ack.notYet);
      case 'restartSound':
      case 'rumble':
        return refuse(T.ack.notYet);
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
    }
  }

  private setSetting(c: Extract<AppCommand, { cmd: 'setSetting' }>, stopped: boolean): Result {
    switch (c.key) {
      case 'repertoire':
        if (!stopped) return refuse(T.ack.onlyStopped);
        if (!this.world.repertoires.includes(c.value)) return refuse(T.ack.badValue);
        this.saveSettings({ ...this.world.settings, repertoire: c.value });
        void this.recheck();
        return done;
      case 'testMode':
        if (!stopped) return refuse(T.ack.onlyStopped);
        this.world.testMode = c.value === true;
        this.changed();
        return done;
      case 'laptopOnly':
      case 'openScreensAtStart':
      case 'openAtLogin':
        if (typeof c.value !== 'boolean') return refuse(T.ack.badValue);
        this.saveSettings({ ...this.world.settings, [c.key]: c.value });
        return done;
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
      case 'identify':
        // Its name on that screen for a few seconds (D349, D355): the projector pages' (M5).
        return refuse(T.ack.notYet);
      case 'open':
        if (this.world.life.kind !== 'running') return refuse(T.ack.notNow);
        this.openWindows(['screens'], c.screen);
        return done;
    }
    if (!next) return refuse(T.ack.badValue);
    this.saveSettings(next);
    return done;
  }

  // ---- windows -----------------------------------------------------------------------------------------------

  /**
   * The local screens' and the Console's WKWebView windows. Until the projector pages (M5) the local screen is
   * today's show page (the engine runs there until M4b), so only the first local screen opens, on /show/, with
   * `?fresh=1` once after «Partida nova».
   */
  private openWindows(which: ('screens' | 'console')[], only?: number): void {
    const port = this.port();
    const add: AppWindow[] = [];
    if (which.includes('screens')) {
      const first = this.world.settings.screens.find((s) => s.where === 'local');
      if (first && (only === undefined || only === first.n)) {
        add.push({
          id: `screen-${first.n}`, kind: 'screen', title: T.windows.screen(first.name),
          url: `http://localhost:${port}/show/${this.freshOnce ? '?fresh=1' : ''}`, displayId: first.displayId, fullScreen: true,
        });
        this.freshOnce = false;
      }
    }
    if (which.includes('console')) add.push({ id: 'console', kind: 'console', title: T.windows.console, url: `http://localhost:${port}/console/`, displayId: null, fullScreen: false });
    this.world.windows = [...this.world.windows.filter((w) => !add.some((a) => a.id === w.id)), ...add];
    this.changed();
  }

  // ---- facts -------------------------------------------------------------------------------------------------

  private async pollCloud(): Promise<void> {
    const origin = this.world.cloud.origin;
    if (!origin) return;
    const health = await getJson(`${origin}/api/health`);
    const [ping, stats] = await Promise.all([getJson(`${origin}/api/ping`, this.envHeaders), getJson(`${origin}/api/stats`, this.envHeaders)]);
    if (this.world.cloud.origin !== origin) return;
    const p = ping.body as { current?: { gameId: string; seq: number } | null } | null;
    const st = stats.body as { today?: { shares?: Record<string, number>; level?: 'pass' | 'warn' | 'fail' }; link?: { online?: boolean } } | null;
    const shares = st?.today?.shares ? Object.values(st.today.shares).filter((x) => typeof x === 'number') : [];
    this.world.cloud.answer = {
      ok: health.ok,
      refused: ping.status === 403 || stats.status === 403,
      edition: (health.body as { edition?: string } | null)?.edition ?? null,
      ms: health.ms,
      usage: stats.ok && st?.today?.level ? { share: Math.max(0, ...shares), level: st.today.level } : null,
      linkOnline: stats.ok ? Boolean(st?.link?.online) : null,
      current: ping.ok ? p?.current ?? null : null,
    };
    this.world.cloud.downSinceMs = health.ok ? null : this.world.cloud.downSinceMs ?? Date.now();
    this.changed();
  }

  private async pollLan(): Promise<void> {
    const best = lanAddresses(os.networkInterfaces(), await defaultRouteInterface())[0];
    const lan = best && !best.isTunnel ? { address: best.address, iface: best.iface } : null;
    if (lan?.address !== this.world.lan?.address) {
      this.world.lan = lan;
      this.changed();
    }
  }

  private pollLink(): void {
    if (!this.link) return;
    // A status file from before this link started (an earlier run's) says nothing about this one.
    const read = readJson(path.join(LINK, 'status.json')) as World['link']['status'];
    const st = read && read.updatedAtMs >= this.linkSinceMs ? read : null;
    const prev = this.world.link.status;
    if (JSON.stringify(st) !== JSON.stringify(prev)) {
      this.world.link.status = st;
      this.changed();
    }
    // E2: silent for over a minute → restart it.
    if (this.world.link.child === 'up' && Date.now() - Math.max(st?.updatedAtMs ?? 0, this.linkSinceMs) > 60_000) {
      this.log('the link has been silent for over 60 s: restarting it');
      void this.link.stop();
    }
  }

  private async preflight(): Promise<void> {
    if (this.world.preflight.running) return;
    const running = this.world.life.kind === 'running' || this.world.life.kind === 'starting';
    this.world.preflight = { ...this.world.preflight, running: true };
    this.changed();
    try {
      const checks = await runPreflight({
        repertoire: this.world.settings.repertoire,
        relay: `http://127.0.0.1:${this.port()}`,
        cloud: this.world.cloud.origin,
        headers: this.envHeaders,
        dataDir: LINK,
        fast: true,
        laptopOnly: this.world.settings.laptopOnly,
        only: running ? undefined : ['Repertoire', 'Laptop'],
      });
      this.world.preflight = { checks, atMs: Date.now(), running: false, scope: running ? 'running' : 'stopped' };
    } catch (error) {
      this.log(`preflight failed: ${error instanceof Error ? error.message : String(error)}`);
      this.world.preflight = { ...this.world.preflight, running: false };
    }
    this.changed();
  }

  // ---- the show's life ---------------------------------------------------------------------------------------

  private setLife(life: Life): void {
    this.world.life = life;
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
    this.setLife({ kind: 'startFailed', sinceMs: life.sinceMs, steps: { ...life.steps, [id]: 'failed' }, failed: id, why });
  }

  /** S3: the six steps (spec §2.1), each ticked as it's done. */
  private async startShow(game: 'continue' | 'new', takeOver: boolean): Promise<void> {
    // E12: another laptop's link already on the cloud → ask before taking over (/api/stats' link.online).
    if (!takeOver && this.world.cloud.origin) {
      await this.pollCloud();
      if (this.world.cloud.answer?.linkOnline) {
        this.world.takeOver = { game };
        this.changed();
        return;
      }
    }
    this.world.takeOver = null;
    const id = ++this.run.id;
    this.run.game = game;
    const live = () => this.run.id === id && this.world.life.kind === 'starting';
    this.setLife({ kind: 'starting', sinceMs: Date.now(), steps: steps(START_STEPS) });
    if (game === 'new') {
      this.world.lastGame = null;
      fs.rmSync(this.lastGameFile(), { force: true });
      this.freshOnce = true;
    }

    this.setStep('keepAwake', 'running');
    this.awake = keepAwake(path.join(this.home, 'logs', 'caffeinate.log'));
    const awakeFailed = await Promise.race([this.awake.exited.then(() => true), sleep(300).then(() => false)]);
    if (!live()) return;
    if (awakeFailed) return this.failStart('keepAwake', { kind: 'caffeinate', message: this.awake.lastLine() ?? '' });
    this.setStep('keepAwake', 'done');

    this.setStep('show', 'running');
    const up = await this.startShowChild();
    // Cancelled while the show started: it goes too.
    if (!live()) return void this.stopProcesses();
    if (up !== 'up') return this.failStart('show', up);
    this.setStep('show', 'done');

    this.setStep('sound', 'running');
    const devices = this.world.sound.devices;
    const chosen = this.world.settings.output;
    if (devices && chosen && !devices.some((d) => d.uid === chosen.uid)) return this.failStart('sound', { kind: 'noOutput', name: chosen.name });
    if (devices && devices.length === 0) return this.failStart('sound', { kind: 'noOutput', name: null });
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
    const open: ('screens' | 'console')[] = [];
    if (this.world.settings.openScreensAtStart) open.push('screens');
    if (this.world.settings.laptopOnly) open.push('console');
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
    this.setLife({ kind: 'running', sinceMs: Date.now() });
  }

  /** Forks the show (until M4b: today's relay with --dist --lan) and waits until it answers. */
  private async startShowChild(): Promise<'up' | StartFailure> {
    const port = this.port();
    // Another relay on the port (one started from a terminal) would answer for ours.
    if (await portTaken(port)) return { kind: 'portTaken', port };
    const args = ['--dist', '--lan', '--port', String(port), '--repertoire', this.world.settings.repertoire];
    if (this.world.testMode) args.push('--test');
    const child = forkChild(path.join(this.repo, 'apps/show/relay/server.ts'), args, { cwd: path.join(this.repo, 'apps/show'), logFile: path.join(this.home, 'logs', 'show.log') });
    this.show = child;
    this.world.show = { ...this.world.show, child: this.world.show.child === 'restarting' ? 'restarting' : 'starting' };
    let exited: number | null | undefined;
    let up = false;
    // Before it answers, an exit is this start's failure (handled below); after, a crash (E1).
    void child.exited.then((code) => {
      exited = code;
      if (up && this.show === child) this.onShowExit(child, code);
    });
    const t0 = Date.now();
    while (Date.now() - t0 < SHOW_READY_TIMEOUT_MS) {
      if (exited !== undefined) {
        if (this.show === child) this.show = null;
        return { kind: 'showExited', code: exited, line: child.lastLine() };
      }
      const answer = await getJson(`http://127.0.0.1:${port}/api/repertoire`, {}, 1000);
      if (answer.ok) {
        up = true;
        this.world.show = {
          ...this.world.show,
          child: 'up',
          repertoire: (answer.body as { name?: string } | null)?.name ?? null,
          token: this.readToken(),
        };
        this.relay?.stop();
        this.relay = new RelayClient(`ws://127.0.0.1:${port}/ws`, () => this.onRelay(), (line) => this.log(line));
        this.pushScreens();
        this.relay.start();
        this.changed();
        return 'up';
      }
      await sleep(300);
    }
    await child.stop();
    if (this.show === child) this.show = null;
    return { kind: 'showSlow', seconds: Math.round(SHOW_READY_TIMEOUT_MS / 1000) };
  }

  /** The relay's pairing token, as it keeps it (data/cache/relay-token). */
  private readToken(): string | null {
    try {
      const t = fs.readFileSync(path.join(CACHE, 'relay-token'), 'utf8').trim();
      return /^[A-Za-z0-9]{12,64}$/.test(t) ? t : null;
    } catch {
      return null;
    }
  }

  private onRelay(): void {
    const f = this.relay?.facts;
    if (!f) return;
    this.world.show = { ...this.world.show, clients: f.clients, game: f.game ?? this.world.show.game };
    this.world.remote = f.remote;
    if (f.game) this.keepLastGame();
    this.changed();
  }

  /** Where the Game is, kept so a stopped app can say it (S11). */
  private keepLastGame(): void {
    const g = this.world.show.game;
    if (!g) return;
    const next: LastGame = { ...g, atMs: Date.now(), gameId: this.world.link.status?.gameId ?? this.world.lastGame?.gameId ?? null, roundsInPlan: this.world.setup.plan.rounds };
    const prev = this.world.lastGame;
    this.world.lastGame = next;
    if (prev && JSON.stringify({ ...prev, atMs: 0 }) === JSON.stringify({ ...next, atMs: 0 })) return;
    fs.writeFileSync(this.lastGameFile(), `${JSON.stringify(next)}\n`, { mode: 0o600 });
  }

  /** E1: the show died while running → restart it; after two failed restarts, «Torna a engegar». */
  private onShowExit(child: Child, code: number | null): void {
    if (this.show !== child) return;
    this.show = null;
    this.relay?.stop();
    this.relay = null;
    if (this.world.life.kind !== 'running') return;
    this.log(`the show exited (${code ?? 'signal'}): ${child.lastLine() ?? ''}`);
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.world.show = { ...this.world.show, clients: null, repertoire: null, resumedAtMs: null };
    if (this.showFailures >= 2) {
      this.world.show = { ...this.world.show, child: 'failed' };
      this.changed();
      return;
    }
    void this.restartShowChild();
  }

  private async restartShowChild(): Promise<void> {
    if (this.world.life.kind !== 'running') return;
    this.world.show = { ...this.world.show, child: 'restarting', restarts: this.world.show.restarts + 1 };
    this.changed();
    await this.show?.stop();
    const up = await this.startShowChild();
    if (this.world.life.kind !== 'running') return;
    if (up === 'up') {
      this.world.show = { ...this.world.show, resumedAtMs: Date.now() };
      this.stableTimer = setTimeout(() => (this.showFailures = 0), RESTART_STABLE_MS);
      this.changed();
      return;
    }
    this.showFailures += 1;
    this.log(`the show's restart failed (${this.showFailures})`);
    if (this.showFailures >= 2) {
      this.world.show = { ...this.world.show, child: 'failed' };
      this.changed();
    } else {
      await sleep(1000);
      void this.restartShowChild();
    }
  }

  /** The cloud link (apps/cloud/laptop/main.ts, unchanged); E2: restarted when it dies while the show runs. */
  private startLinkChild(): void {
    const child = forkChild(path.join(this.repo, 'apps/cloud/laptop/main.ts'), ['--relay', `ws://127.0.0.1:${this.port()}/ws`], {
      cwd: path.join(this.repo, 'apps/cloud'), logFile: path.join(this.home, 'logs', 'link.log'),
    });
    this.link = child;
    this.linkSinceMs = Date.now();
    this.world.link = { child: 'up', status: null };
    this.changed();
    void child.exited.then((code) => {
      if (this.link !== child) return;
      this.link = null;
      const life = this.world.life.kind;
      if (life !== 'running' && life !== 'starting') {
        this.world.link = { child: 'off', status: null };
        this.changed();
        return;
      }
      this.log(`the link exited (${code ?? 'signal'}): restarting it`);
      this.world.link = { ...this.world.link, child: 'restarting' };
      this.changed();
      setTimeout(() => {
        const now = this.world.life.kind;
        if ((now === 'running' || now === 'starting') && !this.link) this.startLinkChild();
      }, 1000);
    });
  }

  /** S10: the link's uploads first (30 s without progress: «Atura igualment»), then the show, the screens, keep-awake. */
  private async stopShow(force: boolean): Promise<void> {
    this.forceStop = force;
    const pending = () => (this.link ? toUpload(this.world.link.status) : 0);
    const total = pending();
    let life: Extract<Life, { kind: 'stopping' }> = { kind: 'stopping', sinceMs: Date.now(), steps: { ...steps(STOP_STEPS), uploads: 'running' }, uploads: { left: total, total }, stuck: false };
    const set = (next: Partial<typeof life>) => {
      life = { ...life, ...next };
      this.setLife(life);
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
    await this.link?.stop();
    this.link = null;
    this.world.link = { child: 'off', status: null };
    set({ steps: { ...life.steps, uploads: 'done', show: 'running' }, uploads: { left: pending(), total }, stuck: false });
    if (this.stableTimer) clearTimeout(this.stableTimer);
    const show = this.show;
    this.show = null;
    this.relay?.stop();
    this.relay = null;
    await show?.stop();
    this.world.show = { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: this.world.show.token };
    set({ steps: { ...life.steps, show: 'done', screens: 'running' } });
    this.world.windows = [];
    set({ steps: { ...life.steps, screens: 'done', keepAwake: 'running' } });
    await this.awake?.stop();
    this.awake = null;
    set({ steps: { ...life.steps, keepAwake: 'done' } });
    this.showFailures = 0;
    this.forceStop = false;
    this.world.remote = null;
    this.setLife({ kind: 'stopped' });
    void this.recheck();
  }

  /** Everything this supervisor started, gone (a cancel, a quit, the supervisor's own exit). */
  private async stopProcesses(): Promise<void> {
    const show = this.show;
    const link = this.link;
    this.show = null;
    this.link = null;
    this.relay?.stop();
    this.relay = null;
    await Promise.all([show?.stop(), link?.stop(), this.awake?.stop()]);
    this.awake = null;
    this.world.show = { child: 'off', restarts: 0, resumedAtMs: null, repertoire: null, clients: null, game: null, token: this.world.show.token };
    this.world.link = { child: 'off', status: null };
    this.world.windows = [];
    this.world.remote = null;
    this.changed();
  }
}
