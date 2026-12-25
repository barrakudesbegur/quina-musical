// World → AppView: the whole Mac app's view as one pure function (D360: Swift only renders it). Every rule of the
// content spec (temp/mac-app/mac-app-spec.md §1–§3) and the mockups (D369) lives here: which state the app is in,
// each light's level and words, the banners worst first, what each button does and whether it's enabled.
import {
  APP_STATE_CODES, type AppAction, type AppAddressRow, type AppAlert, type AppBanner, type AppButton, type AppCheckRow, type AppCommand,
  type AppComandament, type AppComprovacions, type AppEstat, type AppLevel, type AppLight, type AppLightId, type AppMenuEntry, type AppPane,
  type AppPantalles, type AppPicker, type AppScreenRow, type AppSettings, type AppSo, type AppStartSheet, type AppStateName, type AppStep,
  type AppStepGroup, type AppView, type AppAdreces, type AppCalibrateSheet, type AppAudioDevice, APP_PANES, type AppSetupStepId,
  APP_CHECKLIST, goesOn, type GameStand, type AppCancons, type AppHooksPage,
} from '@quina/protocol';
import { ENGINE } from '../../show/engine/src/config.ts';
import { T, gb, percent, roundName, songsCounted, ago } from './strings.ts';
import { lagFromCalibration, screenDelayMs, screenLag, soundMs } from './screens.ts';
import {
  APP_STEPS, HAND_STEPS, OUTPUT_DEVICE, OUTPUT_NONE, REQUIRED_STEPS, START_STEPS, STOP_STEPS, chosenOutput, consoleCounts, isSetUp, nightRepertoire, outputKind, outputs, stepToRun,
  toUpload, type CheckFact, type CloudWrites, type OutputEntry, type ShowGame, type StepRun, type World,
} from './world.ts';
import type { ScreenSetting } from './settings.ts';
import { reviewUrl } from './review-server.ts';

/** How long E1's «Represa» stays after the show came back. */
export const RESUMED_BANNER_MS = 5 * 60_000;
/** A cloud answer slower than this reads as congestion (CK:704). */
export const CLOUD_SLOW_MS = 1500;
/** The link's status file older than this: the link is silent (CK:720). */
export const LINK_SILENT_MS = 60_000;
export const BATTERY_LOW = 0.2;
export const DROPS_WARN = 2;
/** The engine says its health every 5 s: none for this long and its audio clock reads as stalled (E8). */
export const HEALTH_SILENT_MS = 15_000;
/** The level meter's floor: −60 dBFS reads as empty, 0 dBFS as full. */
export const METER_FLOOR_DB = -60;

/** The engine's peak (dBFS) on the meter's 0..1 scale, in steps of 1/50 (so a view goes out only when it moves). */
export const levelFromDb = (db: number): number => Math.round(Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)) * 50) / 50;

/** The engine's audio clock: running, stalled (D284's watchdog, or its context not running, or its health silent), or
 * null while the show doesn't run. */
export function audioClock(w: World): 'running' | 'stalled' | null {
  if (w.show.child !== 'up') return null;
  if (w.show.game?.audioStalled) return 'stalled';
  const h = w.show.health;
  if (h && (h.contextState !== 'running' || w.nowMs - h.atMs > HEALTH_SILENT_MS)) return 'stalled';
  return 'running';
}

// ---- small builders ------------------------------------------------------------------------------------------------

const button = (title: string, action: AppAction, o: { enabled?: boolean; style?: AppButton['style']; symbol?: string | null } = {}): AppButton => ({
  title, enabled: o.enabled ?? true, style: o.style ?? 'plain', symbol: o.symbol ?? null, action,
});
const cmd = (c: AppCommand, confirm?: AppAlert): AppAction => (confirm ? { do: 'cmd', cmd: c, confirm } : { do: 'cmd', cmd: c });
const alert = (title: string, message: string, confirm: string, o: { destructive?: boolean; critical?: boolean } = {}): AppAlert => ({
  title, message, confirm, cancel: T.common.cancel, destructive: o.destructive ?? false, critical: o.critical ?? false,
});
const RANK: Record<AppLevel, number> = { fail: 0, warn: 1, busy: 2, pending: 3, ok: 4, off: 5 };
const worst = (levels: readonly AppLevel[]): AppLevel | null => (levels.length ? [...levels].sort((a, b) => RANK[a] - RANK[b])[0]! : null);

const host = (origin: string | null): string | null => (origin ? new URL(origin).host : null);

/** «Vincula amb el núvol» (D382): the organizers' sign-in, at the cloud this supervisor signs in at. */
const signIn = (w: World): AppAction => ({ do: 'signIn', url: w.signInUrl, failed: T.signInFailed });

// ---- the state -----------------------------------------------------------------------------------------------------


/** The Game the running show is on: its live state, else the last one seen. */
const liveGame = (w: World): ShowGame | null => w.show.game ?? w.lastGame;

export function stateName(w: World): AppStateName {
  const life = w.life;
  switch (life.kind) {
    case 'stopped': {
      if (w.preparing) return 'preparing';
      if (!isSetUp(w.setup)) {
        const appDone = REQUIRED_STEPS.filter((s) => !HAND_STEPS.includes(s)).every((s) => w.setup[s].done);
        return appDone ? 'needsHand' : 'notSetUp';
      }
      return w.lastGame ? 'readyAfterGame' : 'ready';
    }
    case 'starting': return 'starting';
    case 'startFailed': return 'startFailed';
    case 'stopping': return life.stuck ? 'stoppingStuck' : 'stopping';
    case 'running': {
      const g = liveGame(w);
      if (!g || g.scene === 'before') return 'doors';
      if (g.scene === 'interval') return 'interval';
      if (g.scene === 'after') return 'end';
      return g.paused || g.held ? 'paused' : 'round';
    }
  }
}

const RUNNING: readonly AppStateName[] = ['doors', 'round', 'paused', 'interval', 'end'];
const SETUP: readonly AppStateName[] = ['notSetUp', 'preparing', 'needsHand'];
const STOPPED: readonly AppStateName[] = [...SETUP, 'ready', 'readyAfterGame', 'startFailed'];
/** Sparkle may check and install (D379): stopped, and not preparing (an install quits the supervisor). */
const updatesAllowed = (s: AppStateName) => STOPPED.includes(s) && s !== 'preparing';
/** «Calibra» and «Identifica»: only at the doors and in a Break (D349, D355). */
const paMayClick = (s: AppStateName) => s === 'doors' || s === 'interval';
const inRound = (s: AppStateName) => s === 'round' || s === 'paused';

// ---- the Game's words ------------------------------------------------------------------------------------------------

/** At a round's intro (F73: no round in play yet), «Comença la Quina 4»: the introduced round, with no count; else null. */
const introLine = (g: ShowGame | null): string | null => (g?.intro ? T.intro(roundName(g.intro.number, g.intro.kind)) : null);

/** Where a Game is: «Quina 3 · En joc · 14 cançons comptades» (CK:531–549's description, in the Console's words). */
export function describeGame(g: ShowGame & { roundsInPlan?: number | null }): string {
  const round = roundName(g.round.number, g.round.kind);
  if (g.scene === 'before') return `${T.doors.title} · ${songsCounted(0)}`;
  if (g.scene === 'interval') return `${T.interval(round)} · ${songsCounted(g.songsCounted)}`;
  if (g.scene === 'after') return T.game.endLine(g.roundsInPlan ?? null);
  const intro = introLine(g);
  if (intro) return g.paused ? `${intro} · ${T.pause}` : intro;
  const how = g.paused ? T.pause : g.held ? T.hold : T.inPlay;
  return `${round} · ${how} · ${songsCounted(g.songsCounted)}`;
}

function headerTitle(w: World, s: AppStateName): string {
  const g = liveGame(w);
  const round = g ? roundName(g.round.number, g.round.kind) : '';
  switch (s) {
    case 'notSetUp': return T.notSetUp.title;
    case 'preparing': return T.preparing.title;
    case 'needsHand': return T.needsHand.title(HAND_STEPS.filter((x) => REQUIRED_STEPS.includes(x) && !w.setup[x].done).length);
    case 'ready': case 'readyAfterGame': return T.ready.title;
    case 'starting': return T.starting.title;
    case 'startFailed': return T.startFailed.title(w.life.kind === 'startFailed' ? T.startSteps[w.life.failed] : '');
    case 'doors': return T.doors.title;
    case 'round': return introLine(g) ?? `${round} · ${T.inPlay} · ${songsCounted(g?.songsCounted ?? 0)}`;
    case 'paused': {
      const intro = introLine(g);
      return intro ? `${intro} · ${T.pause}` : `${round} · ${T.inPlay} · ${songsCounted(g?.songsCounted ?? 0)} · ${g?.paused ? T.pause : T.hold}`;
    }
    case 'interval': return T.interval(round);
    case 'end': return T.end.title;
    case 'stopping': case 'stoppingStuck': return T.stopping.title;
  }
}

function subtitle(w: World, s: AppStateName): string {
  const g = liveGame(w);
  const round = g ? roundName(g.round.number, g.round.kind) : '';
  const base = {
    notSetUp: T.notSetUp.subtitle, preparing: T.preparing.subtitle, needsHand: T.notSetUp.subtitle,
    ready: T.ready.title, readyAfterGame: T.ready.title, starting: T.starting.subtitle, startFailed: T.startFailed.subtitle,
    doors: T.doors.title, round: introLine(g) ?? `${round} · ${T.inPlay}`, paused: `${introLine(g) ?? round} · ${g?.paused ? T.pause : T.hold}`,
    interval: T.intervalShort, end: T.end.title, stopping: T.stopping.subtitle, stoppingStuck: T.stopping.subtitle,
  }[s];
  return w.testMode ? `${base}${T.testModeSuffix}` : base;
}

/** The menu's state line (m01–m08): the round first («En joc · Quina 3 · …»), the step going on while busy. */
function stateLine(w: World, s: AppStateName): string {
  const g = liveGame(w);
  const round = g ? roundName(g.round.number, g.round.kind) : '';
  const counted = songsCounted(g?.songsCounted ?? 0);
  let line: string;
  const intro = introLine(g);
  if (s === 'round') line = intro ?? `${T.inPlay} · ${round} · ${counted}`;
  else if (s === 'paused') line = intro ? `${g?.paused ? T.pause : T.hold} · ${intro}` : `${g?.paused ? T.pause : T.hold} · ${round} · ${counted}`;
  else if (s === 'starting' && w.life.kind === 'starting') {
    const life = w.life;
    const now = START_STEPS.find((x) => life.steps[x] === 'running');
    line = now ? `${T.starting.title} · ${T.startSteps[now]}` : T.starting.title;
  } else if ((s === 'stopping' || s === 'stoppingStuck') && w.life.kind === 'stopping') {
    const life = w.life;
    const now = STOP_STEPS.find((x) => life.steps[x] === 'running');
    line = now ? `${T.stopping.title} · ${stopStepName(w, now)}` : T.stopping.title;
  } else line = headerTitle(w, s);
  return w.testMode ? `${line}${T.testModeSuffix}` : line;
}

// ---- the lights (§2.2) -------------------------------------------------------------------------------------------------

/** A light with what the window, the menu and the banners say about it. */
interface LightRead {
  level: AppLevel;
  message: string;
  /** The menu's short words, when not OK. */
  short: string;
  banners: AppBanner[];
}

const ok = (message: string): LightRead => ({ level: 'ok', message, short: '', banners: [] });
const LIGHT_PANES: Record<AppLightId, AppPane> = {
  show: 'comprovacions', so: 'so', enllac: 'comprovacions', nuvol: 'comprovacions', pantalles: 'pantalles', consoles: 'adreces', comandament: 'comandament',
};

const battery = (b: number | null): string | null => (b === null ? null : percent(b));

/** The kind word in a light or the output list: «cable», «USB», «el portàtil». */
export function kindWord(d: Pick<AppAudioDevice, 'transport' | 'name'>): string {
  if (d.transport === 'builtin') return outputKind(d) === 'speakers' ? T.transports.builtin : T.cable;
  if (d.transport === 'unknown') return T.cable;
  return T.transports[d.transport];
}

function showLight(w: World): LightRead {
  const s = w.show;
  // A testReset's new Game: the show starting again on purpose, no E1.
  if (s.child === 'starting') return { level: 'busy', message: T.light.showStarting, short: T.light.showStarting.toLowerCase(), banners: [] };
  if (s.child === 'restarting') {
    return { level: 'fail', message: T.light.showRestarting, short: T.menuShort.showRestarting, banners: [{ id: 'e1', level: 'fail', title: T.banner.e1, detail: T.banner.e1Detail[s.game?.scene ?? 'before'], action: null }] };
  }
  if (s.child === 'failed' || s.child === 'off' || !s.repertoire) {
    return {
      level: 'fail', message: T.light.showFailed, short: T.menuShort.showFailed,
      banners: [{ id: 'e1b', level: 'fail', title: T.banner.e1b, detail: T.banner.e1bDetail, action: button(T.banner.e1bAction, cmd({ cmd: 'restartShow' }), { style: 'prominent' }) }],
    };
  }
  // The plan named another repertoire since the show started (D633: the plan names it).
  const wanted = nightRepertoire(w.setup);
  if (wanted !== null && s.repertoire !== wanted) {
    return {
      level: 'fail', message: T.light.showWrong(s.repertoire), short: T.menuShort.showWrong(s.repertoire),
      banners: [{ id: 'e11b', level: 'fail', title: T.banner.e11wrong(s.repertoire, wanted), detail: T.banner.e11wrongDetail, action: null }],
    };
  }
  const read: LightRead = s.health?.memoryOver
    ? { level: 'warn', message: T.light.showMemory, short: T.menuShort.showMemory, banners: [{ id: 'memory', level: 'warn', title: T.banner.memory, detail: T.banner.memoryDetail, action: null }] }
    : ok(T.light.showUp(s.repertoire));
  if (s.resumedAtMs !== null && w.nowMs - s.resumedAtMs < RESUMED_BANNER_MS) {
    // E1's «Represa»: where the Game came back, in that scene's words (D366: only a round in play and a Check come back in Pausa).
    const scene = s.game?.scene ?? 'before';
    read.banners.push({ id: 'e1c', level: 'warn', title: T.banner.e1c[scene], detail: T.banner.e1cDetail(w.nowMs - s.resumedAtMs), action: null });
  }
  return read;
}

function soLight(w: World): LightRead {
  const openSo = button(T.banner.openSo, { do: 'pane', pane: 'so' });
  if (audioClock(w) === 'stalled') {
    return {
      level: 'fail', message: T.light.soStalled, short: T.menuShort.soStalled,
      banners: [{ id: 'e8', level: 'fail', title: T.banner.e8, detail: T.banner.e8Detail, action: button(T.banner.e8Action, cmd({ cmd: 'restartSound' }), { style: 'prominent' }) }],
    };
  }
  const { device, gone, none } = chosenOutput(w);
  if (none) return { level: 'warn', message: T.light.soNoneChosen, short: T.menuShort.soNoneChosen, banners: [] };
  // The show lost the chosen device (unplugged mid-show, E7): it plays on, silent, until the device is back.
  if (gone && w.settings.output && (w.sound.devices !== null || w.sound.engine?.lost)) {
    const name = `${w.settings.output.name} (${kindWord(w.settings.output)})`;
    return { level: 'fail', message: T.light.soNone, short: T.menuShort.soNone, banners: [{ id: 'e7', level: 'fail', title: T.banner.e7gone(name), detail: T.banner.e7goneDetail, action: openSo }] };
  }
  if (w.sound.devices === null) return { level: 'warn', message: T.light.soUnknown, short: T.light.soUnknown.toLowerCase(), banners: [] };
  if (!device) return { level: 'fail', message: T.light.soNone, short: T.menuShort.soNone, banners: [{ id: 'e7', level: 'fail', title: T.banner.e7none, detail: T.banner.e7goneDetail, action: openSo }] };
  switch (outputKind(device)) {
    case 'wireless':
      return { level: 'fail', message: T.light.soWireless(device.name, T.transports[device.transport]), short: T.menuShort.soWireless, banners: [{ id: 'e7', level: 'fail', title: T.banner.e7wireless(device.name), detail: T.banner.e7wirelessDetail, action: openSo }] };
    case 'speakers':
      return { level: 'warn', message: T.light.soSpeakers(device.name), short: T.menuShort.soSpeakers, banners: [{ id: 'e7', level: 'warn', title: T.banner.e7speakers, detail: T.banner.e7speakersDetail, action: openSo }] };
    case 'virtual':
      return { level: 'warn', message: T.light.soVirtual(device.name), short: T.menuShort.soVirtual, banners: [{ id: 'e7', level: 'warn', title: T.banner.e7virtual(device.name), detail: T.banner.e7virtualDetail, action: openSo }] };
    case 'cable':
      if (device.muted) return { level: 'warn', message: T.light.soMuted, short: T.menuShort.soMuted, banners: [{ id: 'e7', level: 'warn', title: T.banner.e7muted, detail: T.banner.e7mutedDetail, action: openSo }] };
      return ok(T.light.soOk(device.name, kindWord(device)));
  }
}

function linkLight(w: World): LightRead {
  const st = w.link.status;
  if (w.link.child === 'failed') {
    return {
      level: 'fail', message: T.light.linkFailed, short: T.menuShort.linkFailed,
      banners: [{ id: 'e2b', level: 'fail', title: T.banner.e2b, detail: T.banner.e2bDetail, action: button(T.banner.e2bAction, cmd({ cmd: 'restartLink' }), { style: 'prominent' }) }],
    };
  }
  if (w.link.child !== 'up' || (st && w.nowMs - st.updatedAtMs > LINK_SILENT_MS)) {
    return { level: 'fail', message: T.light.linkRestarting, short: T.menuShort.linkRestarting, banners: [{ id: 'e2', level: 'fail', title: T.banner.e2, detail: T.banner.e2Detail, action: null }] };
  }
  if (!st) return { level: 'warn', message: T.light.linkConnecting, short: T.light.linkConnecting.toLowerCase(), banners: [] };
  if (st.uploader.kind === 'stopped') {
    return { level: 'fail', message: T.light.linkStopped, short: T.menuShort.linkStopped, banners: [{ id: 'e5', level: 'fail', title: T.banner.e5, detail: T.banner.e5Detail(st.uploader.reason ?? null), action: null }] };
  }
  if (st.cloud === 'replaced') {
    return {
      level: 'fail', message: T.light.linkReplaced, short: T.menuShort.linkReplaced,
      banners: [{
        id: 'e6', level: 'fail', title: T.banner.e6, detail: '',
        action: button(T.banner.e6Action, cmd({ cmd: 'retakeOver' }, alert(T.alerts.retake, T.alerts.retakeMessage, T.alerts.takeOverConfirm, { critical: true }))),
      }],
    };
  }
  const left = toUpload(st);
  if (left > 0) return { level: 'warn', message: T.light.linkPending(left), short: T.menuShort.linkPending(left), banners: [] };
  return ok(T.light.linkOk);
}

function cloudLight(w: World): LightRead {
  const c = w.cloud;
  if (!c.origin) return { level: 'fail', message: T.light.cloudNone, short: T.light.cloudNone.toLowerCase(), banners: [] };
  const a = c.answer;
  if (!a) return { level: 'warn', message: T.light.linkConnecting, short: T.light.linkConnecting.toLowerCase(), banners: [] };
  if (a.refused) {
    // The signed-in key: sign in again from here; a developer's `.env.link`: check the file.
    const key = w.setup.cloudKey.source === 'key';
    const banner: AppBanner = key
      ? { id: 'refused', level: 'fail', title: T.banner.refused, detail: T.banner.refusedKeyDetail, action: button(T.setupButtons.cloudKey, signIn(w), { style: 'prominent' }) }
      : { id: 'refused', level: 'fail', title: T.banner.refused, detail: T.banner.refusedDetail, action: null };
    return { level: 'fail', message: T.light.cloudRefused, short: T.menuShort.cloudRefused, banners: [banner] };
  }
  if (!a.ok) {
    const since = w.nowMs - (c.downSinceMs ?? w.nowMs);
    return { level: 'warn', message: T.light.cloudDown(since), short: T.menuShort.cloudDown, banners: [{ id: 'e3', level: 'warn', title: T.banner.e3, detail: T.banner.e3Detail, action: null }] };
  }
  // E4c: the GameRoom's write breaker. Not the day's usage (that is E4b's, with its own banner beside this one): a loop
  // in the cloud, which it contains by itself, so an AVÍS that says what it means for the night, never Workers Paid.
  const writes = a.writes?.tripped ? writesBanner(w, a.writes) : null;
  if (a.usage?.level === 'fail') {
    return {
      level: 'fail', message: T.light.cloudUsage(a.usage.share), short: T.menuShort.cloudUsage(a.usage.share),
      banners: [
        { id: 'e4', level: 'fail', title: T.banner.e4b, detail: T.banner.e4bDetail(a.usage.share), action: button(T.banner.e4bAction, { do: 'url', url: 'https://dash.cloudflare.com/' }) },
        ...(writes ? [writes] : []),
      ],
    };
  }
  if (writes) return { level: 'warn', message: T.light.cloudWrites, short: T.menuShort.cloudWrites, banners: [writes] };
  if (a.ms > CLOUD_SLOW_MS) return { level: 'warn', message: T.light.cloudSlow(a.ms), short: T.menuShort.cloudSlow, banners: [{ id: 'e4', level: 'warn', title: T.banner.e4a, detail: '', action: null }] };
  if (a.usage?.level === 'warn') {
    return { level: 'warn', message: T.light.cloudUsage(a.usage.share), short: T.menuShort.cloudUsage(a.usage.share), banners: [{ id: 'e4', level: 'warn', title: T.banner.e4warn(a.usage.share), detail: T.banner.e4warnDetail, action: null }] };
  }
  return ok(T.light.cloudOk(a.edition));
}

function writesBanner(w: World, writes: CloudWrites): AppBanner {
  const agoMs = writes.trippedAtMs === null ? null : Math.max(0, w.nowMs - writes.trippedAtMs);
  const top = writes.top ? { statement: writes.top.statement, rows: writes.top.rows + writes.top.skipped } : null;
  return { id: 'e4c', level: 'warn', title: T.banner.e4c, detail: T.banner.e4cDetail(agoMs, top), action: null };
}

const screenConnected = (w: World, n: number): boolean => w.screens.find((s) => s.n === n)?.connected ?? false;

function screensLight(w: World): LightRead {
  const all = w.settings.screens;
  const connected = all.filter((s) => screenConnected(w, s.n)).length;
  const banners: AppBanner[] = all.filter((s) => !screenConnected(w, s.n)).map((s) => ({
    id: `e10-${s.n}`,
    level: s.where === 'local' ? 'fail' : 'warn',
    title: /^Projector \d+$/.test(s.name) ? T.banner.e10(s.name) : T.banner.e10named(s.name),
    detail: s.where === 'local' ? T.banner.e10local : T.banner.e10online,
    action: s.where === 'local'
      ? button(T.common.open, cmd({ cmd: 'screen', op: 'open', screen: s.n }))
      : button(T.banner.openPantalles, { do: 'pane', pane: 'pantalles' }),
  }));
  const level = worst(banners.map((b) => b.level)) ?? 'ok';
  const message = T.light.screens(connected, all.length);
  return { level, message, short: T.menuShort.screens(connected, all.length), banners };
}

function consolesLight(w: World): LightRead {
  const { local, online } = consoleCounts(w.show);
  if (local + online > 0) return ok(T.light.consoles(local, online));
  const laptop = w.settings.laptopOnly;
  return {
    level: laptop ? 'fail' : 'warn', message: T.light.consolesNone, short: T.menuShort.consolesNone,
    banners: [{
      id: 'e13', level: laptop ? 'fail' : 'warn',
      title: laptop ? T.banner.e13laptop : T.banner.e13, detail: laptop ? T.banner.e13laptopDetail : T.banner.e13Detail,
      action: button(T.banner.openAdreces, { do: 'pane', pane: 'adreces' }),
    }],
  };
}

function remoteLight(w: World): LightRead {
  const r = w.remote;
  if (!r) return { level: 'warn', message: T.light.remoteNone, short: T.menuShort.remoteNone, banners: [] };
  if (!r.connected) {
    return { level: 'warn', message: T.light.remoteLost(w.nowMs - r.sinceMs), short: T.menuShort.remoteLost, banners: [{ id: 'e9', level: 'warn', title: T.banner.e9lost, detail: T.banner.e9lostDetail, action: null }] };
  }
  if ((r.drops ?? 0) >= DROPS_WARN) {
    return { level: 'warn', message: T.light.remoteDrops(r.drops ?? 0), short: T.menuShort.remoteDrops(r.drops ?? 0), banners: [{ id: 'e9', level: 'warn', title: T.banner.e9drops(r.drops ?? 0), detail: T.banner.e9dropsDetail, action: null }] };
  }
  if (r.battery !== null && r.battery < BATTERY_LOW) {
    const b = percent(r.battery);
    return { level: 'warn', message: T.light.remoteBattery(b), short: T.menuShort.remoteBattery(b), banners: [{ id: 'e9', level: 'warn', title: T.banner.e9battery, detail: '', action: button(T.banner.rumble, cmd({ cmd: 'rumble' })) }] };
  }
  return ok(T.light.remoteOk(battery(r.battery)));
}

const LIGHT_READERS: Record<AppLightId, (w: World) => LightRead> = {
  show: showLight, so: soLight, enllac: linkLight, nuvol: cloudLight, pantalles: screensLight, consoles: consolesLight, comandament: remoteLight,
};
const LIGHT_ORDER: readonly AppLightId[] = ['show', 'so', 'enllac', 'nuvol', 'pantalles', 'consoles', 'comandament'];

function readLights(w: World, s: AppStateName): { lights: AppLight[]; banners: AppBanner[]; shorts: { level: AppLevel; text: string; pane: AppPane }[] } {
  if (!RUNNING.includes(s)) {
    return { lights: LIGHT_ORDER.map((id) => ({ id, name: T.lights[id], level: 'off', word: T.words.off, message: '', pane: LIGHT_PANES[id] })), banners: [], shorts: [] };
  }
  const reads = LIGHT_ORDER.map((id) => ({ id, read: LIGHT_READERS[id](w) }));
  const lights = reads.map(({ id, read }) => ({ id, name: T.lights[id], level: read.level, word: T.words[read.level], message: read.message, pane: LIGHT_PANES[id] }));
  const banners = reads.flatMap((r) => r.read.banners);
  const shorts = reads
    .filter((r) => r.read.level === 'fail' || r.read.level === 'warn')
    .sort((a, b) => RANK[a.read.level] - RANK[b.read.level])
    .map((r) => ({ level: r.read.level, text: T.menuLight(T.words[r.read.level], T.lights[r.id], r.read.short), pane: LIGHT_PANES[r.id] }));
  return { lights, banners, shorts };
}

/** E11 before the start (S2): the preflight found the repertoire's files wrong; or the plan's images aren't all here
 * (the setup's facts, as the preflight's «Logos i imatges» reads them), with the button that fetches them. */
function stoppedBanners(w: World, s: AppStateName): AppBanner[] {
  if (s !== 'ready' && s !== 'readyAfterGame') return [];
  const failed = (name: string) => w.preflight.checks?.some((c) => c.name === name && c.status === 'fail') ?? false;
  const missing = w.setup.media.songsWithoutAudio;
  const banners: AppBanner[] = [];
  if (missing > 0 || failed('Media files') || failed('Songs')) {
    banners.push({
      id: 'e11', level: 'fail', title: missing > 0 ? T.banner.e11missing(missing) : T.banner.e11mismatch, detail: T.banner.e11Detail,
      action: button(T.setupButtons.media, cmd({ cmd: 'prepareStep', step: 'media' }), { style: 'prominent' }),
    });
  }
  const plan = w.setup.plan;
  if (plan.imagesMissing > 0 || plan.jxlMissing > 0) {
    const images = plan.imagesMissing > 0;
    banners.push({
      id: 'images', level: images ? 'fail' : 'warn',
      title: images ? T.banner.imagesMissing(plan.imagesMissing, plan.images) : T.banner.imagesJxl(plan.jxlMissing),
      detail: images ? T.banner.imagesMissingDetail : T.banner.imagesJxlDetail,
      action: button(T.setupButtons.plan, cmd({ cmd: 'prepareStep', step: 'plan' }), { style: images ? 'prominent' : 'plain' }),
    });
  }
  return banners;
}

/** The start's resume code (D634), while the show runs: being applied, applied (for RESUMED_BANNER_MS), or refused with
 * the show's reason and «Torna a provar el codi». */
function resumeCodeBanners(w: World, s: AppStateName): AppBanner[] {
  const c = w.resumeCode;
  if (!c || !RUNNING.includes(s)) return [];
  const round = roundName(c.round, c.kind);
  if (c.state === 'sending') return [{ id: 'resume-code', level: 'warn', title: T.banner.codeSending(round), detail: '', action: null }];
  if (c.state === 'resumed') {
    return w.nowMs - c.atMs < RESUMED_BANNER_MS
      ? [{ id: 'resume-code', level: 'warn', title: T.banner.codeResumed(round, songsCounted(c.counted)), detail: T.banner.codeResumedDetail, action: null }]
      : [];
  }
  return [{
    id: 'resume-code', level: 'fail', title: T.banner.codeRefused(round), detail: T.banner.codeRefusedDetail(c.detail ?? '?'),
    action: button(T.banner.codeRetry, cmd({ cmd: 'resumeCode' }), { style: 'prominent' }),
  }];
}

const byLevel = (banners: AppBanner[]): AppBanner[] => banners.map((b, i) => ({ b, i })).sort((x, y) => RANK[x.b.level] - RANK[y.b.level] || x.i - y.i).map(({ b }) => b);

// ---- the steps -----------------------------------------------------------------------------------------------------------

function setupStep(w: World, id: AppSetupStepId): AppStep {
  const f = w.setup[id];
  const d = T.setupDetail;
  const p = w.preparing;
  const running = p?.step === id;
  const queued = p?.queue.includes(id) ?? false;
  const cloudKey = w.setup.cloudKey.done;
  let detail = '';
  let btn: AppButton | null = null;
  const step = (title: string, enabled = true) => button(title, cmd({ cmd: 'prepareStep', step: id }), { enabled });
  switch (f.step) {
    case 'disk':
      detail = d.disk(Math.round(f.needBytes / 1e9), String(Math.round(f.freeBytes / 1e9)));
      break;
    case 'macWiiPair':
      detail = f.done ? d.macWiiPairDone : d.macWiiPairMissing;
      if (!f.done) btn = step(T.setupButtons.install);
      break;
    case 'cloudKey':
      detail = f.done ? (f.source === 'key' ? d.cloudKeyBy(f.by ?? '?') : d.cloudKeyFile(f.cloudHost ?? '?'))
        : f.problem === 'refused' ? d.cloudKeyRefused : f.problem === 'incomplete' ? d.cloudKeyIncomplete : d.cloudKeyMissing;
      if (!f.done) btn = button(T.setupButtons.cloudKey, signIn(w));
      break;
    case 'media':
      if (running && p?.progress) {
        detail = d.mediaProgress(gb(p.progress.doneBytes), gb(p.progress.totalBytes), p.progress.etaS === null ? null : p.progress.etaS * 1000);
      } else if (f.problem === 'noPlan') detail = d.mediaNoPlan;
      else if (f.problem === 'noRepertoire') detail = d.mediaNoRepertoire;
      else if (f.problem === 'unknownRepertoire') detail = d.mediaUnknownRepertoire(f.repertoire ?? '?');
      else if (f.done) detail = d.mediaDone(f.repertoire ?? '?', gb(f.bytes));
      else detail = f.hasReference && f.missing < f.files ? d.mediaSome(f.missing, gb(f.missingBytes)) : d.mediaMissing;
      // The media follow the plan's repertoire (D633): no button until the plan names one this app has.
      if (!f.done && !f.problem) btn = step(T.setupButtons.media, cloudKey);
      break;
    case 'plan':
      detail = !f.done || !f.title ? d.planMissing
        : f.imagesMissing > 0 ? d.planImagesMissing(f.title, f.rounds ?? 0, f.imagesMissing)
        : f.jxlMissing > 0 ? d.planJxlMissing(f.title, f.rounds ?? 0, f.jxlMissing)
        : d.planDone(f.title, f.rounds ?? 0);
      if (stepToRun(w.setup, id)) btn = step(T.setupButtons.plan, cloudKey);
      break;
    case 'remotePairing':
      detail = f.done ? d.remoteDone : d.remoteMissing;
      if (!f.done) btn = button(T.setupButtons.macWiiPair, cmd({ cmd: 'openMacWiiPair' }), { enabled: w.setup.macWiiPair.done });
      break;
  }
  if (queued) {
    detail = id === 'media' && (p?.step === 'plan' || p?.queue.includes('plan')) ? d.afterPlan : detail;
    if (!HAND_STEPS.includes(id)) btn = null;
  }
  if (running) btn = null;
  // The step that failed last: why, on its row; its button runs it again.
  const failed = !running && !f.done && w.setupFailure?.step === id;
  if (failed) detail = d.failed(w.setupFailure!.message);
  // A refresh that couldn't reach the cloud: the plan here stands, and its row says so (D633 follow-up).
  else if (id === 'plan' && !running && f.done && w.setupFailure?.step === 'plan') detail = d.planKept(detail, w.setupFailure.message);
  const state: AppStep['state'] = running ? 'running' : f.done ? 'done' : failed ? 'failed' : id === 'cloudKey' ? 'needsYou' : 'pending';
  const progress = running && p?.progress ? p.progress.doneBytes / Math.max(1, p.progress.totalBytes) : null;
  return { id, name: T.setupSteps[id], detail, state, progress, progressLabel: progress === null ? null : T.progressLabel, button: btn };
}

const runState = (r: StepRun): AppStep['state'] => r;

function startStepDetail(w: World, id: (typeof START_STEPS)[number], run: StepRun): string {
  const life = w.life;
  if (life.kind === 'startFailed' && life.failed === id) {
    const why = life.why;
    switch (why.kind) {
      case 'portTaken': return T.startFailure.portTaken(why.port);
      case 'showExited': return T.startFailure.showExited;
      case 'showSlow': return T.startFailure.showSlow(why.seconds);
      case 'nothingToContinue': return T.startFailure.nothingToContinue;
      case 'noOutput': return T.startFailure.noOutput(why.name);
      case 'caffeinate': return T.startFailure.caffeinate;
      case 'cloudGame': return T.startFailure.cloudGame(why.status);
    }
  }
  if (run === 'pending') return '';
  switch (id) {
    case 'show': return T.startDetail.show;
    case 'sound': {
      if (w.sound.devices === null) return T.startDetail.soundSystem;
      const { device } = chosenOutput(w);
      return device ? T.startDetail.sound(`${device.name} (${kindWord(device)})`) : T.startDetail.soundSystem;
    }
    case 'link':
      if (run === 'running') return T.startDetail.linkRunning(host(w.cloud.origin) ?? '?');
      return w.cloud.answer?.ok === false ? T.startDetail.linkOffline : '';
    case 'screens': {
      if (run !== 'done') return '';
      if (!w.settings.screens.some((s) => s.where === 'local')) return T.startDetail.screensNone;
      return w.settings.openScreensAtStart ? '' : T.startDetail.screensClosed;
    }
    case 'checks': return run === 'running' ? T.startDetail.checksRunning : '';
    default: return '';
  }
}

function stopStepName(w: World, id: (typeof STOP_STEPS)[number]): string {
  if (id !== 'uploads') return T.stopSteps[id];
  const life = w.life;
  const left = life.kind === 'stopping' ? life.uploads?.left ?? 0 : 0;
  return left > 0 ? T.uploading(left) : T.uploaded;
}

function stepGroups(w: World, s: AppStateName): AppStepGroup[] {
  const life = w.life;
  if (SETUP.includes(s)) {
    return [
      { title: T.stepsTitle.setup, footer: null, steps: APP_STEPS.map((id) => setupStep(w, id)) },
      { title: T.handTitle, footer: T.handFooter, steps: HAND_STEPS.map((id) => setupStep(w, id)) },
    ];
  }
  if (life.kind === 'starting' || life.kind === 'startFailed') {
    return [{
      title: T.stepsTitle.start, footer: null,
      steps: START_STEPS.map((id) => ({ id, name: T.startSteps[id], detail: startStepDetail(w, id, life.steps[id]), state: runState(life.steps[id]), progress: null, progressLabel: null, button: null })),
    }];
  }
  if (life.kind === 'stopping') {
    return [{
      title: T.stepsTitle.stop, footer: null,
      steps: STOP_STEPS.map((id) => {
        const uploads = id === 'uploads' && life.uploads && life.uploads.total > 0 && life.steps.uploads === 'running';
        return {
          id, name: stopStepName(w, id),
          detail: id === 'uploads' && life.steps.uploads === 'running' ? (life.stuck ? T.uploadingStuck : T.uploadingDetail) : '',
          state: runState(life.steps[id]),
          progress: uploads && life.uploads ? (life.uploads.total - life.uploads.left) / life.uploads.total : null,
          progressLabel: null,
          button: null,
        };
      }),
    }];
  }
  return [];
}

// ---- the panes -------------------------------------------------------------------------------------------------------------

/**
 * Whether «Engegar» opens the start sheet (D634): only with a real choice to make, the cloud on another Game than this
 * laptop's, or no Game on this laptop (a cloud Game to take, or, with no cloud, a resume code). Otherwise it continues
 * at once; «Opcions…» (toolbar) or «Engegar amb opcions…» (menu bar) opens the sheet any time.
 */
export function startNeedsChoice(w: World): boolean {
  const current = w.cloud.answer?.ok ? w.cloud.answer.current : null;
  const own = w.ownGame ?? w.lastGame;
  return !own || Boolean(current && current.gameId !== localGameId(w)) || tooOldToContinue(w);
}

/** The Game «Continua la partida» would resume is over 12 h old: the engine resumes neither copy, so the sheet asks (with «Partida nova» selected). */
function tooOldToContinue(w: World): boolean {
  const game = continued(w);
  return game !== null && w.nowMs - game.atMs > ENGINE.resumeWithinMs;
}

const START_SHEET: AppAction = { do: 'sheet', sheet: { sheet: 'start' } };

/** «Engegar»: the start sheet when there's a choice to make, else «Continua la partida» at once. */
function startAction(w: World): AppAction {
  return startNeedsChoice(w) ? START_SHEET : cmd({ cmd: 'start', game: 'continue', takeOver: false });
}

function stopAlert(s: AppStateName): AppAlert {
  return inRound(s)
    ? alert(T.alerts.stopInRound, T.stopMessage, T.alerts.stopConfirm, { destructive: true, critical: true })
    : alert(T.alerts.stop, T.stopMessage, T.alerts.stopConfirm);
}

/** «Atura igualment…»: the stop without the uploads still waiting, in Estat's header and the menu bar. */
function stopAnywayAction(w: World): AppAction {
  const left = w.life.kind === 'stopping' ? w.life.uploads?.left ?? 0 : 0;
  return cmd({ cmd: 'stop', force: true }, alert(T.alerts.stopAnyway, T.alerts.stopAnywayMessage(left), T.alerts.stopAnywayConfirm));
}

function quitAlert(s: AppStateName): AppAlert {
  return inRound(s)
    ? alert(T.alerts.quitInRound, T.stopMessage, T.alerts.quitConfirm, { destructive: true, critical: true })
    : alert(T.alerts.quit, T.stopMessage, T.alerts.quitConfirm);
}

function toolbar(w: World, s: AppStateName): AppButton {
  if (SETUP.includes(s)) return button(T.start, startAction(w), { enabled: false, symbol: 'play.fill' });
  if (s === 'ready' || s === 'readyAfterGame') return button(T.start, startAction(w), { style: 'prominent', symbol: 'play.fill' });
  if (s === 'starting') return button(T.common.cancel, cmd({ cmd: 'cancelStart' }));
  if (s === 'startFailed') return button(T.retry, cmd({ cmd: 'retryStart' }), { style: 'prominent', symbol: 'arrow.clockwise' });
  return button(T.stopEllipsis, cmd({ cmd: 'stop', force: false }, stopAlert(s)), { enabled: RUNNING.includes(s), symbol: 'stop.fill' });
}

function estat(w: World, s: AppStateName, banners: AppBanner[], lights: AppLight[]): AppEstat {
  const fail = banners.some((b) => b.level === 'fail');
  const warn = banners.some((b) => b.level === 'warn');
  const running = RUNNING.includes(s);
  const symbol = SETUP.includes(s) ? 'wrench.and.screwdriver'
    // «Preparat» beside a green check, as in the subtitle (the user, 5 Dec: «Preparant» looks too alike at a glance).
    : s === 'ready' || s === 'readyAfterGame' ? (fail ? 'xmark.octagon.fill' : 'checkmark.circle.fill')
    : s === 'starting' || s === 'stopping' || s === 'stoppingStuck' ? 'hourglass'
    : s === 'startFailed' ? 'xmark.octagon.fill'
    : fail ? 'xmark.octagon.fill' : warn ? 'exclamationmark.triangle.fill' : 'play.circle.fill';
  const tone: AppEstat['header']['tone'] = s === 'startFailed' || (fail && !SETUP.includes(s) && s !== 'starting') ? 'fail'
    : running ? (warn ? 'warn' : 'ok') : s === 'ready' || s === 'readyAfterGame' ? 'ok' : 'secondary';
  let note: string | null = null;
  if (s === 'notSetUp') note = T.notSetUp.note;
  else if (s === 'preparing') note = T.preparing.note;
  else if (s === 'needsHand') note = T.needsHand.note(!w.setup.cloudKey.done);
  else if (s === 'ready' || s === 'readyAfterGame') note = T.ready.note;
  else if (s === 'doors') note = T.doors.note;
  else if (s === 'end') note = T.end.note;
  else if (s === 'stoppingStuck') note = T.stopping.stuckNote;
  else if (s === 'startFailed' && w.life.kind === 'startFailed') {
    const why = w.life.why;
    note = why.kind === 'portTaken' ? T.startFailure.portTakenNote(why.port)
      : why.kind === 'showExited' ? T.startFailure.showExitedNote(why.line)
      : why.kind === 'showSlow' ? T.startFailure.showSlowNote
      : why.kind === 'noOutput' ? T.startFailure.noOutputNote
      : why.kind === 'nothingToContinue' ? T.startFailure.nothingToContinueNote
      : why.kind === 'cloudGame' ? T.startFailure.cloudGameNote
      : why.message;
  }
  const buttons: AppButton[] = s === 'notSetUp' ? [button(T.prepare, cmd({ cmd: 'prepare' }), { style: 'prominent' }), button(T.recheck, cmd({ cmd: 'recheck' }))]
    : s === 'preparing' ? [button(T.stopPreparing, cmd({ cmd: 'stopPreparing' }))]
    : s === 'needsHand' ? [button(T.recheck, cmd({ cmd: 'recheck' }))]
    : s === 'startFailed' ? [button(T.common.cancel, cmd({ cmd: 'cancelStart' }))]
    // D633, Q15: the Mac app ends the Game (Admin's «Acabar» moved here); none once the night has ended.
    : running && s !== 'end' ? [button(T.endGameEllipsis, cmd({ cmd: 'endGame' }, alert(T.alerts.endGame, T.alerts.endGameMessage, T.alerts.endGameConfirm, { destructive: true, critical: true })))]
    : s === 'stoppingStuck' ? [button(T.stopAnywayEllipsis, stopAnywayAction(w))]
    : [];
  const since = running && w.life.kind === 'running' ? T.since(w.nowMs - w.life.sinceMs) : null;
  const showLights = !SETUP.includes(s) && !['starting', 'startFailed', 'stopping', 'stoppingStuck'].includes(s);
  const showGame = !SETUP.includes(s) && !['starting', 'stopping', 'stoppingStuck'].includes(s);
  return {
    header: { symbol, tone, title: headerTitle(w, s), testModeLine: w.testMode ? T.testModeLine : null, note, since, buttons },
    banners,
    steps: stepGroups(w, s),
    signInAgain: w.setup.cloudKey.problem === 'refused'
      ? {
        id: 'cloudKeyRefused',
        alert: { title: T.signInAgain.title, message: T.signInAgain.message, confirm: T.setupButtons.cloudKey, cancel: T.signInAgain.later, destructive: false, critical: false },
        confirm: signIn(w),
      }
      : null,
    lightsTitle: showLights ? T.lightsTitle : null,
    lights: showLights ? lights : [],
    game: showGame ? gameSection(w, s) : null,
  };
}

function gameSection(w: World, s: AppStateName): NonNullable<AppEstat['game']> {
  const plan = w.setup.plan;
  const edition = w.cloud.answer?.edition ?? plan.edition;
  const running = RUNNING.includes(s);
  const local = running ? (liveGame(w) ? describeGame({ ...liveGame(w)!, roundsInPlan: plan.rounds }) : describeGame({ scene: 'before', status: 'idle', round: { number: 0, kind: 'normal' }, intro: null, songsCounted: 0, paused: false, held: false, audioStalled: false }))
    : w.lastGame ? describeGame(w.lastGame) : T.game.none;
  return {
    title: T.game.title,
    rows: [
      { label: T.game.repertoire, value: repertoireLine(w) },
      { label: T.game.plan, value: plan.done && plan.title ? T.game.planLine(plan.title, plan.rounds ?? 0, edition) : T.game.noPlan },
      { label: T.game.local, value: local },
      { label: T.game.cloud, value: cloudGame(w) },
    ],
    footer: s === 'readyAfterGame' ? (startNeedsChoice(w) ? T.game.footerAsk : T.game.footerDirect) : null,
  };
}

/** The night's repertoire, as the plan names it (D633), or why there is none. */
function repertoireLine(w: World): string {
  const m = w.setup.media;
  if (m.problem === 'unknownRepertoire') return T.game.repertoireUnknown(m.repertoire ?? '?');
  return m.repertoire ?? (m.problem === 'noRepertoire' ? T.game.repertoireNone : T.game.noPlan);
}

const localGameId = (w: World): string | null => w.link.status?.gameId ?? (w.life.kind === 'stopped' ? w.ownGame?.gameId : null) ?? w.lastGame?.gameId ?? null;

function cloudGame(w: World): string {
  const a = w.cloud.answer;
  if (!a || !a.ok) return T.game.cloudUnknown;
  if (!a.current) return T.game.cloudNone;
  return a.current.gameId === localGameId(w) ? T.game.cloudSame : T.game.cloudOther(a.current.seq);
}

/**
 * The Game «Continua la partida» resumes, as the engine will choose it (journal-store.ts chooseResume): Admin's manual
 * resume when it came after this laptop's last entry, else the later of this laptop's Game and the cloud's (goesOn). Null
 * when the app can't tell: an older cloud doesn't say where its Game stands.
 */
function continued(w: World): GameStand | null {
  const own = w.ownGame;
  const current = w.cloud.answer?.ok ? w.cloud.answer.current : null;
  const theirs = current?.atMs === undefined ? null : current;
  if (w.manualResume && (!own || w.manualResume.atMs > own.atMs)) return theirs?.gameId === w.manualResume.gameId ? theirs : null;
  if (!current) return own;
  if (theirs) return goesOn(theirs, own ?? undefined) ? theirs : own;
  return own && own.gameId === current.gameId && own.seq >= current.seq ? own : null;
}

const describeStand = (g: GameStand, w: World): string =>
  describeGame({ ...g, round: g.round ?? { number: 0, kind: 'normal' }, status: 'idle', paused: false, held: false, audioStalled: false, roundsInPlan: w.setup.plan.rounds });

/** The cloud's other Games the start sheet offers to take over (D633), newest first. */
const CLOUD_GAMES_IN_SHEET = 4;

function startSheet(w: World): AppStartSheet {
  const current = w.cloud.answer?.ok ? w.cloud.answer.current : null;
  const differs = Boolean((w.ownGame ?? w.lastGame) && current && current.gameId !== localGameId(w));
  const game = continued(w);
  // Over 12 h old, the engine resumes neither: «Partida nova» is what's left.
  const old = tooOldToContinue(w);
  const place = game ? T.startSheet.stands(describeStand(game, w), w.nowMs - game.atMs) : null;
  const how = differs ? T.startSheet.continueLatest : !w.ownGame && !w.lastGame && current ? T.startSheet.cloudOnly : null;
  // D633, Q15: the one place that picks the Game also takes over another of the cloud's (Admin's manual resume, moved):
  // every cloud Game but the one «Continua la partida» already resumes.
  const others = (w.cloud.answer?.ok ? w.cloud.games ?? [] : [])
    .filter((g) => g.gameId !== game?.gameId)
    .slice(0, CLOUD_GAMES_IN_SHEET)
    .map((g) => ({ game: `cloud:${g.gameId}` as const, title: T.startSheet.cloudGame(w.nowMs - g.lastAtMs), detail: T.startSheet.cloudGameDetail(g.rounds, g.gameId) }));
  return {
    title: T.startSheet.title,
    label: T.startSheet.label,
    options: [
      { game: 'continue', title: T.startSheet.continue, detail: [place, how].filter(Boolean).join('\n') || (w.lastGame ? describeGame(w.lastGame) : current ? T.startSheet.cloudOnly : T.game.none) },
      { game: 'new', title: T.startSheet.fresh, detail: T.startSheet.freshDetail },
      ...others,
      { game: 'code', title: T.startSheet.code, detail: T.startSheet.codeDetail },
    ],
    selected: old ? 'new' : 'continue',
    warning: differs ? T.startSheet.cloudDiffers : null,
    code: { label: T.startSheet.codeLabel, placeholder: T.startSheet.codePlaceholder },
    cancel: T.common.cancel,
    confirm: T.startSheet.confirm,
  };
}

type AddressPage = 'console' | 'admin' | 'screen';
type AddressPlace = 'tablet' | 'laptop' | 'online';

function address(id: string, title: string, url: string, where: [AddressPage, AddressPlace], o: { note?: string | null; enabled: boolean; open: AppAction; qrNote?: string | null; qrTitle?: string }): AppAddressRow {
  return {
    id, title, url, note: o.note ?? null,
    pageSymbol: T.addressSymbols[where[0]], placeSymbol: T.addressSymbols[where[1]],
    open: button(T.common.open, o.open, { enabled: o.enabled }),
    copy: button(T.common.copy, { do: 'copy', text: url }, { enabled: o.enabled }),
    qr: button(T.common.qr, { do: 'sheet', sheet: { sheet: 'qr', qr: { title: o.qrTitle ?? title, url, note: o.qrNote ?? null } } }, { enabled: o.enabled }),
  };
}

const localBase = (w: World) => `http://localhost:${w.port}`;

function adreces(w: World, s: AppStateName): AppAdreces {
  const running = RUNNING.includes(s);
  const lan = w.lan;
  const token = w.show.token;
  const plainUrl = lan && token ? `http://${lan.address}:${w.port}/console/?t=${token}` : T.addresses.noNetwork;
  // https while it works, so the tablet's screen stays on (D684); the show takes it back within half a minute of the
  // phone losing its internet, and http is the address again.
  const secure = lan && token ? w.show.secure ?? null : null;
  const tabletUrl = secure ? `${secure}/console/?t=${token}` : plainUrl;
  const origin = w.cloud.origin;
  const online = (pathname: string) => (origin ? `${origin}${pathname}` : T.addresses.noCloud);
  return {
    sections: [
      {
        title: T.addresses.console, footer: null,
        rows: [
          address('tablet', T.addresses.tablet, running && !lan ? T.addresses.noNetwork : tabletUrl, ['console', 'tablet'], {
            note: running && !lan ? T.addresses.noNetworkNote : secure ? `${T.addresses.secureNote} ${T.addresses.tokenNote}` : T.addresses.tokenNote,
            enabled: running && Boolean(lan && token), open: { do: 'url', url: tabletUrl }, qrNote: T.addresses.tokenNote,
          }),
          ...(secure ? [address('tabletPlain', T.addresses.tabletPlain, plainUrl, ['console', 'tablet'], {
            note: T.addresses.tabletPlainNote, enabled: running, open: { do: 'url', url: plainUrl }, qrNote: T.addresses.tokenNote,
          })] : []),
          address('laptop', T.addresses.laptop, `${localBase(w)}/console/`, ['console', 'laptop'], { enabled: running, open: cmd({ cmd: 'openConsoleWindow' }) }),
          address('online', T.addresses.online, online('/console/'), ['console', 'online'], { enabled: Boolean(origin), open: { do: 'url', url: online('/console/') } }),
        ],
      },
      {
        title: T.addresses.admin, footer: T.addresses.footer,
        rows: [
          address('adminLaptop', T.addresses.adminLaptop, `${localBase(w)}/admin/#nit`, ['admin', 'laptop'], { note: T.addresses.adminLaptopNote, enabled: running, open: { do: 'url', url: `${localBase(w)}/admin/#nit` } }),
          address('adminOnline', T.addresses.adminOnline, online('/admin/'), ['admin', 'online'], { enabled: Boolean(origin), open: { do: 'url', url: online('/admin/') } }),
        ],
      },
    ],
  };
}

function screenRow(w: World, s: AppStateName, screen: ScreenSetting): AppScreenRow {
  const running = RUNNING.includes(s);
  const connected = screenConnected(w, screen.n);
  const externals = w.displays.filter((d) => !d.builtIn);
  const whereOptions = [
    ...(externals.length
      ? externals.map((d) => ({ id: `display-${d.id}`, title: T.screens.whereLocal(d.name), enabled: true, action: cmd({ cmd: 'screen', op: 'display', screen: screen.n, where: 'local', displayId: d.id }) }))
      : [{ id: 'local', title: T.screens.whereLocal(null), enabled: true, action: cmd({ cmd: 'screen', op: 'display', screen: screen.n, where: 'local', displayId: null }) }]),
    { id: 'online', title: T.screens.whereOnline, enabled: true, action: cmd({ cmd: 'screen', op: 'display', screen: screen.n, where: 'online' }) },
  ];
  const whereSelected = screen.where === 'online' ? 'online'
    : externals.length ? `display-${(externals.find((d) => d.id === screen.displayId) ?? externals[0])!.id}` : 'local';
  const { lagMs, preset } = screenLag(screen, w.presets);
  const total = screenDelayMs(screen, w.presets);
  const delay: AppPicker = {
    label: T.screens.delay,
    selected: preset ? preset.id : 'manual',
    enabled: true,
    sections: [
      ...(w.presets.length ? [{ title: T.screens.presets, options: w.presets.map((p) => ({ id: p.id, title: T.screens.preset(p.name, p.lagMs), enabled: true, action: cmd({ cmd: 'screen', op: 'delay', screen: screen.n, preset: p.id }) })) }] : []),
      { title: null, options: [{ id: 'manual', title: T.screens.manual(preset ? screen.lagMs : lagMs), enabled: true, action: cmd({ cmd: 'screen', op: 'delay', screen: screen.n, preset: null }) }] },
    ],
    extra: [button(T.screens.addProjector, { do: 'sheet', sheet: { sheet: 'addProjector' } })],
  };
  const local = screen.where === 'local';
  const localUrl = `${localBase(w)}/projector/?screen=${screen.n}`;
  const onlineUrl = w.cloud.origin ? `${w.cloud.origin}/projector/?screen=${screen.n}` : T.addresses.noCloud;
  const quiet = paMayClick(s);
  const cal = w.calibration?.screen === screen.n ? w.calibration : null;
  const calTotal = cal ? cal.totalMs : total;
  const filmM = cal ? cal.filmDistanceM : screen.distanceM;
  const calibrateSheet: AppCalibrateSheet = {
    title: T.calibrate.title(screen.name),
    clicks: T.calibrate.clicks,
    distance: { label: T.calibrate.distance, value: String(filmM), placeholder: T.screens.distancePlaceholder, enabled: !cal?.running, kind: 'integer', min: 0, max: 200, step: 1, suffix: T.calibrate.distanceSuffix, edit: { edit: 'calibrateDistance', screen: screen.n } },
    running: cal?.running ?? false,
    explanation: cal?.running ? T.calibrate.running : T.calibrate.idle,
    toggle: cal?.running
      ? button(T.calibrate.stop, cmd({ cmd: 'calibrate', op: 'stop' }))
      : button(T.calibrate.start, cmd({ cmd: 'calibrate', op: 'start', screen: screen.n, filmDistanceM: filmM }), { enabled: quiet && running }),
    instruction: T.calibrate.instruction,
    rule: T.calibrate.rule,
    value: { label: T.calibrate.value, value: T.screens.ms(calTotal) },
    minus: button(T.calibrate.minus, cmd({ cmd: 'calibrate', op: 'nudge', deltaMs: -5 }), { enabled: Boolean(cal) }),
    plus: button(T.calibrate.plus, cmd({ cmd: 'calibrate', op: 'nudge', deltaMs: 5 }), { enabled: Boolean(cal) }),
    footer: T.calibrate.footer(lagFromCalibration(calTotal, filmM), soundMs(filmM), calTotal),
    saveAsPreset: button(T.calibrate.saveAsPreset, { do: 'sheet', sheet: { sheet: 'addProjector' } }, { enabled: Boolean(cal) }),
    cancel: button(T.common.cancel, cmd({ cmd: 'calibrate', op: 'cancel' })),
    save: button(T.common.save, cmd({ cmd: 'calibrate', op: 'save' }), { style: 'prominent', enabled: Boolean(cal) }),
  };
  return {
    n: screen.n,
    header: screen.name,
    name: { label: T.screens.name, value: screen.name, placeholder: T.screens.name, enabled: true, kind: 'text', min: null, max: null, step: null, suffix: null, edit: { edit: 'screenName', screen: screen.n } },
    connection: {
      label: T.screens.connection,
      where: { label: T.screens.connection, selected: whereSelected, enabled: true, sections: [{ title: null, options: whereOptions }], extra: [] },
      status: running
        ? { text: connected ? T.screens.connected : T.screens.disconnected, level: connected ? 'ok' : local ? 'fail' : 'warn' }
        : { text: T.screens.disconnected, level: 'off' },
    },
    delay,
    lag: preset ? null : { label: T.screens.lag, value: String(screen.lagMs), placeholder: T.screens.lagPlaceholder, enabled: true, kind: 'integer', min: -1000, max: 2000, step: null, suffix: 'ms', edit: { edit: 'screenLag', screen: screen.n } },
    distance: { label: T.screens.distance, value: String(screen.distanceM), placeholder: T.screens.distancePlaceholder, enabled: true, kind: 'integer', min: 0, max: 200, step: 1, suffix: T.screens.distanceSuffix(soundMs(screen.distanceM)), edit: { edit: 'screenDistance', screen: screen.n } },
    total: { label: T.screens.total, value: T.screens.ms(total), pending: w.screens.find((x) => x.n === screen.n)?.pendingDelay ? T.screens.pending : null },
    addresses: [
      address(`screen-${screen.n}-local`, T.screens.local, localUrl, ['screen', 'laptop'], { enabled: running, open: local ? cmd({ cmd: 'screen', op: 'open', screen: screen.n }) : { do: 'url', url: localUrl }, qrTitle: T.screens.qrLocal(screen.name) }),
      address(`screen-${screen.n}-online`, T.screens.online, onlineUrl, ['screen', 'online'], { enabled: Boolean(w.cloud.origin), open: { do: 'url', url: onlineUrl }, qrTitle: T.screens.qrOnline(screen.name) }),
    ],
    calibrate: button(T.screens.calibrate, { do: 'sheet', sheet: { sheet: 'calibrate', screen: screen.n } }, { enabled: quiet }),
    identify: button(T.screens.identify, cmd({ cmd: 'screen', op: 'identify', screen: screen.n }), { enabled: quiet && connected }),
    remove: button(T.screens.remove, cmd({ cmd: 'screen', op: 'remove', screen: screen.n }, alert(T.alerts.remove(screen.name), T.alerts.removeMessage, T.alerts.removeConfirm, { destructive: true })), { enabled: w.settings.screens.length > 1, style: 'destructive' }),
    footer: quiet ? null : T.screens.onlyWhenQuiet,
    calibrateSheet,
  };
}

function pantalles(w: World, s: AppStateName): AppPantalles {
  return { screens: w.settings.screens.map((x) => screenRow(w, s, x)), add: button(T.screens.add, cmd({ cmd: 'screen', op: 'add' })) };
}

/** System Settings › Privacy & Security › Input Monitoring. */
export const INPUT_MONITORING_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent';

function comandament(w: World): AppComandament {
  const r = w.remote;
  const paired = w.setup.remotePairing.done;
  const rumble = (enabled: boolean) => button(T.banner.rumble, cmd({ cmd: 'rumble' }), { enabled });
  const t = T.remote;
  const drops = String(r?.drops ?? 0);
  const lowBattery = Boolean(r?.connected && r.battery !== null && r.battery < BATTERY_LOW);
  const batterySymbol = (b: number) => (b < 0.13 ? 'battery.0percent' : b < 0.38 ? 'battery.25percent' : b < 0.63 ? 'battery.50percent' : b < 0.88 ? 'battery.75percent' : 'battery.100percent');
  let rows: AppComandament['rows'];
  let text: string | null = null;
  let buttons: AppButton[];
  if (r?.connected) {
    rows = [
      { label: t.state, value: t.connectedFor(w.nowMs - r.sinceMs), level: 'ok', symbol: null },
      { label: t.battery, value: battery(r.battery) ?? '—', level: null, symbol: r.battery === null ? null : batterySymbol(r.battery) },
      { label: t.drops, value: drops, level: null, symbol: null },
      { label: t.lastSeen, value: 'ara', level: null, symbol: null },
    ];
    buttons = [rumble(true)];
  } else if (r) {
    rows = [
      { label: t.state, value: t.lost, level: 'warn', symbol: null },
      { label: t.battery, value: r.battery === null ? '—' : t.batteryWas(percent(r.battery), w.nowMs - r.sinceMs), level: null, symbol: null },
      { label: t.drops, value: drops, level: null, symbol: null },
      { label: t.lastSeen, value: ago(w.nowMs - r.sinceMs), level: null, symbol: null },
    ];
    buttons = [rumble(false)];
  } else if (!paired) {
    rows = [{ label: t.state, value: t.notPaired, level: 'off', symbol: null }];
    text = t.pairLine;
    buttons = [button(t.openMacWiiPair, cmd({ cmd: 'openMacWiiPair' }), { enabled: w.setup.macWiiPair.done })];
  } else {
    rows = [{ label: t.state, value: t.noRemote, level: 'off', symbol: null }];
    text = t.waitLine;
    buttons = [rumble(false)];
  }
  // macOS won't let the app read the remote: say so instead of «press a button», and open the setting from here too.
  const openSettings: AppAction = { do: 'url', url: INPUT_MONITORING_URL };
  if (w.remoteRefused) {
    text = t.permissionText;
    buttons = [button(t.permissionOpen, openSettings)];
  }
  return {
    title: t.title, rows, text, buttons,
    warning: lowBattery ? { level: 'warn', text: t.lowBattery } : null,
    lost: { title: t.lostTitle, lines: [...t.lostLines] },
    keys: { title: t.keysTitle, rows: t.keys.map((k) => ({ ...k })), footer: t.keysFooter },
    permission: w.remoteRefused
      ? { id: 'inputMonitoring', alert: { title: t.permissionTitle, message: t.permissionText, confirm: t.permissionOpen, cancel: t.permissionLater, destructive: false, critical: false }, confirm: openSettings }
      : null,
  };
}

function so(w: World, s: AppStateName): AppSo {
  const running = RUNNING.includes(s);
  const list = outputs(w);
  const { device, none } = chosenOutput(w);
  // Changing it in a round cuts the music a moment: it asks first (D369).
  const ask = (title: string) => (inRound(s) ? alert(T.alerts.outputChange, T.alerts.outputChangeMessage(title), T.alerts.outputChangeConfirm) : undefined);
  const option = (d: OutputEntry) => {
    const wireless = outputKind(d) === 'wireless';
    return {
      id: `${OUTPUT_DEVICE}${d.name}`,
      title: wireless ? T.sound.wirelessNo(d.name, T.transports[d.transport]) : T.sound.deviceLine(d.name, kindWord(d)),
      enabled: !wireless,
      action: cmd({ cmd: 'setOutput', uid: `${OUTPUT_DEVICE}${d.name}` }, ask(`${d.name} (${kindWord(d)})`)),
    };
  };
  const wired = (list ?? []).filter((d) => outputKind(d) !== 'wireless');
  const wireless = (list ?? []).filter((d) => outputKind(d) === 'wireless');
  const chosen = w.settings.output;
  const goneOption = chosen && list && !list.some((d) => d.name === chosen.name)
    ? [{ id: `${OUTPUT_DEVICE}${chosen.name}`, title: T.sound.gone(chosen.name), enabled: false, action: cmd({ cmd: 'setOutput', uid: `${OUTPUT_DEVICE}${chosen.name}` }) }]
    : [];
  // Test mode only, for this launch: the show plays on no device (a rehearsal at home at night).
  const noneOption = w.testMode ? [{ title: null, options: [{ id: OUTPUT_NONE, title: T.sound.none, enabled: true, action: cmd({ cmd: 'setOutput', uid: OUTPUT_NONE }, ask(T.sound.none)) }] }] : [];
  const output: AppPicker = list === null
    ? {
      label: T.sound.output, selected: none ? OUTPUT_NONE : 'system', enabled: noneOption.length > 0,
      sections: [{ title: null, options: [{ id: 'system', title: T.sound.system, enabled: false, action: { do: 'pane', pane: 'so' } }] }, ...noneOption], extra: [],
    }
    : {
      label: T.sound.output,
      selected: none ? OUTPUT_NONE : chosen ? `${OUTPUT_DEVICE}${chosen.name}` : device ? `${OUTPUT_DEVICE}${device.name}` : null,
      enabled: true,
      sections: [{ title: null, options: [...goneOption, ...wired.map(option)] }, ...(wireless.length ? [{ title: null, options: wireless.map(option) }] : []), ...noneOption],
      extra: [],
    };
  const level = running ? w.sound.level : null;
  const clock = audioClock(w);
  return {
    title: T.sound.title,
    output,
    level: { label: T.sound.level, value: level, off: running ? null : T.words.off, accessibilityLabel: T.sound.levelAx, accessibilityValue: level === null || level === 0 ? T.sound.silence : percent(level) },
    volume: { label: T.sound.volume, value: device?.muted ? T.sound.muted : device?.volume !== null && device?.volume !== undefined ? percent(device.volume) : T.sound.volumeUnknown },
    clock: running && clock
      ? (clock === 'stalled' ? { label: T.sound.clock, text: T.sound.clockStalled, level: 'fail' } : { label: T.sound.clock, text: T.sound.clockOn, level: 'ok' })
      : { label: T.sound.clock, text: T.sound.clockOff, level: 'off' },
    footer: T.sound.footer,
  };
}

const CHECK_GROUPS: readonly CheckFact['group'][] = ['Repertoire', 'Laptop', 'Network', 'Cloud'];
const CHECK_LEVEL: Record<CheckFact['status'], AppLevel> = { pass: 'ok', warn: 'warn', fail: 'fail' };

function comprovacions(w: World, s: AppStateName): AppComprovacions {
  const p = w.preflight;
  const checks = p.checks;
  const busy = SETUP.includes(s) || s === 'starting' || s === 'stopping' || s === 'stoppingStuck';
  const count = (st: CheckFact['status']) => checks?.filter((c) => c.status === st).length ?? 0;
  const agoText = p.atMs === null ? '' : T.checks.ago(w.nowMs - p.atMs);
  const detail = p.running ? T.checks.running : !checks ? T.checks.never : p.scope === 'stopped' ? T.checks.stoppedDetail(agoText) : T.checks.runningDetail(agoText);
  // «Preparació» (F1): ticked by hand, informational (never a light, a mark or a refused start); not while the show
  // stops, which unticks them all.
  const stopping = s === 'stopping' || s === 'stoppingStuck';
  return {
    checklist: {
      title: T.checklist.title,
      items: APP_CHECKLIST.map((id) => ({ id, title: T.checklist.items[id].text, done: w.settings.checklist.includes(id), enabled: !stopping })),
      footer: T.checklist.footer,
    },
    summary: { title: checks ? T.checks.summary(count('fail'), count('warn'), count('pass')) : T.checks.never, detail: checks ? detail : p.running ? T.checks.running : '' },
    run: button(T.checks.run, cmd({ cmd: 'runChecks' }), { enabled: !busy && !p.running }),
    running: p.running,
    groups: CHECK_GROUPS.map((g) => {
      const rows: AppCheckRow[] = (checks ?? []).filter((c) => c.group === g).map((c) => ({
        level: CHECK_LEVEL[c.status], name: T.checks.names[c.name] ?? c.name, detail: c.detail, word: T.words[CHECK_LEVEL[c.status]],
      }));
      const notRun = (g === 'Network' || g === 'Cloud') && (p.scope === 'stopped' || !checks);
      return { title: T.checks.groups[g], rows: notRun ? [] : rows, empty: notRun ? T.checks.empty : rows.length ? null : p.running ? T.checks.running : T.checks.never };
    }),
  };
}

function menu(w: World, s: AppStateName, shorts: { level: AppLevel; text: string; pane: AppPane }[]): AppMenuEntry[] {
  const running = RUNNING.includes(s);
  const busy = s === 'starting' || s === 'stopping' || s === 'stoppingStuck' || s === 'preparing';
  const stopping = s === 'stopping' || s === 'stoppingStuck';
  const entries: AppMenuEntry[] = [{ kind: 'header', title: stateLine(w, s) }];
  if (SETUP.includes(s)) {
    const missing = [...APP_STEPS, ...HAND_STEPS].filter((id) => !w.setup[id].done && id !== 'remotePairing').length;
    entries.push({ kind: 'item', title: T.stepsLeft(missing), enabled: true, key: null, action: { do: 'pane', pane: 'estat' } });
  } else if (running) {
    if (shorts.length) for (const x of shorts) entries.push({ kind: 'item', title: x.text, enabled: true, key: null, action: { do: 'pane', pane: x.pane } });
    else entries.push({ kind: 'item', title: T.allOk, enabled: true, key: null, action: { do: 'pane', pane: 'estat' } });
  }
  entries.push(
    { kind: 'separator' },
    { kind: 'item', title: T.menu.openWindow, enabled: true, key: '0', action: { do: 'window' } },
    { kind: 'item', title: T.menu.openConsole, enabled: running, key: null, action: cmd({ cmd: 'openConsoleWindow' }) },
    { kind: 'item', title: T.menu.openScreens, enabled: running, key: null, action: cmd({ cmd: 'openLocalScreens' }) },
    { kind: 'item', title: T.menu.runChecks, enabled: !busy && !SETUP.includes(s) && !w.preflight.running, key: null, action: cmd({ cmd: 'runChecks' }) },
    { kind: 'separator' },
    // Stuck uploads: «Atura igualment…» here too, or a stop asked from the menu bar waited with no way on but the window.
    s === 'stoppingStuck'
      ? { kind: 'item', title: T.stopAnywayEllipsis, enabled: true, key: null, action: stopAnywayAction(w) }
      : running || stopping
      ? { kind: 'item', title: T.menu.stop, enabled: running, key: null, action: cmd({ cmd: 'stop', force: false }, stopAlert(s)) }
      : { kind: 'item', title: T.menu.start, enabled: s === 'ready' || s === 'readyAfterGame', key: null, action: startAction(w) },
    ...(running || stopping ? [] : [{ kind: 'item' as const, title: T.menu.startWithOptions, enabled: s === 'ready' || s === 'readyAfterGame', key: null, action: START_SHEET }]),
    { kind: 'item', title: T.menu.settings, enabled: true, key: ',', action: { do: 'pane', pane: 'configuracio' } },
    { kind: 'item', title: T.menu.checkForUpdates, enabled: updatesAllowed(s), key: null, action: { do: 'checkForUpdates' } },
    { kind: 'separator' },
    running
      ? { kind: 'item', title: T.menu.quitEllipsis, enabled: true, key: 'q', action: cmd({ cmd: 'quit' }, quitAlert(s)) }
      : { kind: 'item', title: T.menu.quit, enabled: true, key: 'q', action: cmd({ cmd: 'quit' }) },
  );
  return entries;
}

function settings(w: World, s: AppStateName): AppSettings {
  const stopped = STOPPED.includes(s);
  const t = T.settings;
  const h = host(w.cloud.origin);
  const k = w.setup.cloudKey;
  return {
    toggles: [
      { id: 'laptopOnly', title: t.laptopOnly, value: w.settings.laptopOnly, enabled: true },
      { id: 'openConsoleAtStart', title: t.openConsole, value: w.settings.openConsoleAtStart, enabled: true },
      { id: 'openScreensAtStart', title: t.openScreens, value: w.settings.openScreensAtStart, enabled: true },
      { id: 'openAtLogin', title: t.openAtLogin, value: w.settings.openAtLogin, enabled: true },
    ],
    footer: t.footer,
    testMode: { toggle: { id: 'testMode', title: t.testMode, value: w.testMode, enabled: stopped }, footer: t.testModeFooter },
    cloud: {
      title: t.cloud,
      rows: [
        { label: t.cloudAddress, value: h ?? t.none, level: null, symbol: null },
        { label: t.pairing, value: pairing(w), level: k.done ? 'ok' : 'warn', symbol: null },
      ],
      // Unlinking only with the show stopped: a running link keeps the key it started with.
      button: k.source === 'key' && k.problem === null
        ? button(t.unlink, { do: 'forgetCloudKey', confirm: alert(t.unlinkTitle, t.unlinkMessage, t.unlinkConfirm, { destructive: true }) }, { enabled: stopped })
        : k.source === 'file' ? null
        : button(T.setupButtons.cloudKey, signIn(w)),
    },
  };
}

const HOOKS_PAGE_IDS: readonly AppHooksPage[] = ['audition'];

/** «Cançons» (D623, D630): with the repertoire's media in this data folder, and only with the show stopped (it's for
 * preparing the quina, never on the night). */
function cancons(w: World, s: AppStateName): AppCancons | null {
  const r = w.review;
  if (!r.media || !STOPPED.includes(s)) return null;
  const t = T.cancons;
  const { sent, refused, pending, lastSentAtMs } = r.saves;
  const status: AppCancons['saves']['status'] = pending > 0 ? { text: t.pending(pending), level: 'warn' }
    : sent > 0 ? { text: t.allSaved, level: 'ok' }
    : { text: t.nothingYet, level: 'off' };
  const detail = [
    pending > 0 ? (r.linked ? t.waitCloud : t.waitKey) : null,
    sent > 0 ? t.sent(sent, lastSentAtMs === null ? null : ago(w.nowMs - lastSentAtMs)) : null,
    refused > 0 ? t.refused(refused) : null,
  ].filter(Boolean).join(' ') || null;
  return {
    pages: {
      rows: HOOKS_PAGE_IDS.map((id) => ({
        id, title: t.pages[id].title, url: reviewUrl(r.port, id),
        note: t.pages[id].note, symbol: t.pages[id].symbol,
        open: button(T.common.open, cmd({ cmd: 'hooks', op: 'open', page: id })),
      })),
      footer: r.failure ?? t.footer,
    },
    saves: { title: t.saves, status, detail, footer: t.savesFooter },
  };
}

/** Configuració › Núvol › Vinculació. */
function pairing(w: World): string {
  const k = w.setup.cloudKey;
  const t = T.settings;
  if (k.problem === 'refused') return t.refused;
  if (!k.done) return t.notPaired;
  return k.source === 'key' ? t.pairedBy(k.by ?? '?') : t.paired(k.cloudHost ?? '?');
}

function icon(w: World, s: AppStateName, lights: AppLight[], line: string): AppView['icon'] {
  const lv = worst(lights.map((l) => l.level));
  const badge: AppView['icon']['badge'] = SETUP.includes(s) && s !== 'preparing' ? 'fail'
    : s === 'preparing' || s === 'starting' || s === 'stopping' || s === 'stoppingStuck' ? 'busy'
    : s === 'startFailed' ? 'fail'
    : RUNNING.includes(s) ? (lv === 'fail' ? 'fail' : lv === 'warn' ? 'warn' : 'ok')
    : 'none';
  return { badge, title: w.testMode ? T.menu.proves : null, accessibilityLabel: T.menu.accessibility(line) };
}

function sidebar(s: AppStateName, lights: AppLight[], withCancons: boolean): AppView['sidebar'] {
  return APP_PANES.filter((pane) => pane !== 'cancons' || withCancons).map((pane) => {
    let mark: 'warn' | 'fail' | null = null;
    if (pane === 'estat' && SETUP.includes(s)) mark = 'warn';
    else if (RUNNING.includes(s)) {
      const mine = lights.filter((l) => l.pane === pane || (pane === 'estat' && (l.pane === 'comprovacions' || l.pane === 'adreces')));
      const lv = worst(mine.map((l) => l.level));
      mark = lv === 'fail' ? 'fail' : lv === 'warn' ? 'warn' : null;
    }
    return { pane, title: T.panes[pane], symbol: T.paneSymbols[pane], mark };
  });
}

// ---- the view --------------------------------------------------------------------------------------------------------------

export function view(w: World): AppView {
  const s = stateName(w);
  const { lights, banners: lightBanners, shorts } = readLights(w, s);
  const banners = byLevel([...lightBanners, ...stoppedBanners(w, s), ...resumeCodeBanners(w, s)]);
  const line = stateLine(w, s);
  const cal = w.calibration;
  const calScreen = cal ? w.settings.screens.find((x) => x.n === cal.screen) : undefined;
  const songs = cancons(w, s);
  return {
    state: s,
    code: APP_STATE_CODES[s],
    running: RUNNING.includes(s),
    subtitle: subtitle(w, s),
    subtitleLevel: (s === 'ready' || s === 'readyAfterGame') && !banners.some((b) => b.level === 'fail') ? 'ok' : null,
    testMode: w.testMode,
    icon: icon(w, s, lights, line),
    toolbar: { primary: toolbar(w, s), options: (s === 'ready' || s === 'readyAfterGame') && !startNeedsChoice(w) ? button(T.startOptions, START_SHEET, { symbol: 'chevron.down' }) : null },
    sidebar: sidebar(s, lights, songs !== null),
    estat: estat(w, s, banners, lights),
    pantalles: pantalles(w, s),
    adreces: adreces(w, s),
    comandament: comandament(w),
    so: so(w, s),
    comprovacions: comprovacions(w, s),
    cancons: songs,
    menu: menu(w, s, shorts),
    menuBar: { show: T.menuBar.show, edit: { ...T.menuBar.edit }, window: { ...T.menuBar.window } },
    settings: settings(w, s),
    sheets: {
      start: STOPPED.includes(s) ? startSheet(w) : null,
      addProjector: {
        title: T.addProjector.title,
        name: { label: T.addProjector.name, value: '', placeholder: T.addProjector.namePlaceholder },
        lag: { label: T.addProjector.lag, value: cal && calScreen ? String(lagFromCalibration(cal.totalMs, cal.filmDistanceM)) : '', placeholder: T.addProjector.lagPlaceholder },
        includes: { label: T.addProjector.includes, value: '', placeholder: T.addProjector.includesPlaceholder },
        footer: T.addProjector.footer,
        cancel: T.common.cancel,
        save: T.common.save,
      },
    },
    prompt: w.takeOver
      ? {
        id: 'takeOver',
        alert: alert(T.alerts.takeOver, T.alerts.takeOverMessage, T.alerts.takeOverConfirm, { critical: true }),
        confirm: { cmd: 'start', game: w.takeOver.game, takeOver: true },
        cancel: { cmd: 'cancelStart' },
      }
      : null,
    notices: { firstClose: { ...T.firstClose } },
    windows: w.windows,
    updates: { allowed: updatesAllowed(s), refused: s === 'preparing' ? T.updates.refusedPreparing : T.updates.refusedShow, words: T.updates.words },
    common: { ...T.common },
  };
}

/**
 * FALLA banners that need a person where their light's earlier FALLA didn't: E2's link restarting by itself becomes
 * E2b's «Torna a engegar» on the same light, still FALLA, and E1's show restarting by itself becomes E1b's «Torna a
 * engegar el show»; each change deserves its own notification.
 */
const OWN_NOTIFICATION: ReadonlySet<string> = new Set(['e1b', 'e2b']);

/** The lights that are FALLA in this view, for D354's notifications (a new one, with the window closed). Each is keyed
 * by its light (`id`), or by its light and banner for an OWN_NOTIFICATION banner («enllac-e2b»). */
export function failures(v: AppView): { id: string; title: string; body: string; pane: AppPane }[] {
  return v.estat.lights.filter((l) => l.level === 'fail').map((l) => {
    const banner = v.estat.banners.find((b) => b.level === 'fail' && bannerLight(b.id) === l.id);
    const id = banner && OWN_NOTIFICATION.has(banner.id) ? `${l.id}-${banner.id}` : l.id;
    return { id, title: `${l.name}: ${l.word}`, body: banner?.title ?? l.message, pane: l.pane };
  });
}

const BANNER_LIGHTS: Record<string, AppLightId> = {
  e1: 'show', e1b: 'show', e11b: 'show', memory: 'show', e7: 'so', e8: 'so', e2: 'enllac', e2b: 'enllac', e5: 'enllac', e6: 'enllac', e3: 'nuvol', e4: 'nuvol', e4c: 'nuvol', refused: 'nuvol', e13: 'consoles', e9: 'comandament',
};
const bannerLight = (id: string): AppLightId | null => BANNER_LIGHTS[id] ?? (id.startsWith('e10-') ? 'pantalles' : null);
