// The engine's rows of the activity log (tools/activity/README.md, its Engine table): what each command did, how each
// song landed (a presenter's press or the auto-advance), the transitions planned and cancelled, the show's state
// changes, the sounds played and the engine's health. The machine (show/show.ts) stays pure: this only watches what
// goes through the runtime (the commands, the effects of every run, engine.health) and reads the machine's fields, and
// the host gives it where rows go (EngineHost.activity: the show process's ActivityLog; the Chrome page has none).
//
// - Nothing is recorded before `begin`: a resumed Game's replay writes no command or landing rows, only `engine.resumed`.
// - Nothing per tick or frame: a run with no effects costs a few field reads. Volume drags are one row once the slider
//   has been still for a second (the journal waits as long), and the remote's shake updates of a held pad effect are
//   counted on the row that lets it go. A console's keep-alive `padOpen` that changes nothing writes no row.
// - Privacy: activityCommandFields keeps winners' names and notes out; no row carries an answer to getUpcoming (only
//   that it was asked) nor a song before it is heard (`transition.planned` is written as its Spin starts).
import { activityCommandFields, reqIdVia, type ActivityShowContext, type CommandVia } from '@quina/protocol';
import type { Effect, EffectOf, Show } from '../show/show.ts';
import { NIGHT } from '../config.ts';
import { steerFactor } from '../plan/night.ts';

/** Where the rows go (night/activity-log.ts's ActivityLog in the show process). Writing must never throw. */
export interface ActivitySink {
  write(fields: { kind: string } & Record<string, unknown>): unknown;
}

export interface ActivityRecorderOptions {
  /** A monotonic clock in ms (durations). Default: performance.now. */
  mono?: () => number;
  /** The audio clock heard now (seconds), for how far ahead a transition lands. */
  audible?: () => number;
  /** For tests: the timers that settle a volume drag. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Commands that only read (asked on every connection): no row. */
const QUIET_COMMANDS: ReadonlySet<string> = new Set(['getState', 'getJournal']);
/** How long a volume slider stays still before its drag is one row (the journal's FLOW.volumesJournalSec). */
export const VOLUME_SETTLE_MS = 1000;
/** health.sampled's period. */
export const HEALTH_SAMPLE_MS = 60_000;
/** New underruns make a health.changed row at most this often (a device that keeps breaking up says so once a minute). */
export const UNDERRUN_ROW_MS = 60_000;
/** The prefix the cloud stamps on its consoles' `from` (protocol commands.ts CLOUD_FROM_PREFIX). */
const CLOUD_PREFIX = 'cloud:';

/** The label a sender's clientId (or reqId) starts with: the part before the first dash. */
export function senderLabel(id: string | null | undefined): string | null {
  if (typeof id !== 'string' || id === '') return null;
  const plain = id.startsWith(CLOUD_PREFIX) ? id.slice(CLOUD_PREFIX.length) : id;
  const dash = plain.indexOf('-');
  return dash > 0 ? plain.slice(0, dash) : plain;
}

/** Who gave a command: the relay's `from` (the sender's clientId; `cloud:` for a console through the cloud), else the
 * show process's own (`local-` reqIds, engine.send). */
function senderOf(from: string | null, reqId: string | null): { client: string | null; through: 'relay' | 'cloud' | 'engine' | null } {
  if (from) return { client: senderLabel(from), through: from.startsWith(CLOUD_PREFIX) ? 'cloud' : 'relay' };
  if (reqId?.startsWith('local-')) return { client: 'engine', through: 'engine' };
  return { client: null, through: null };
}

type Held = 'aguanta' | 'parlem' | null;

/** The machine's fields the rows follow from one run to the next. */
interface Observed {
  scene: string;
  status: string;
  held: Held;
  holdReason: string | null;
  paused: boolean;
  suspense: boolean;
  musicAlert: string | null;
  /** The auto-advance's press (audio clock), or null. */
  autoAt: number | null;
  /** A Next waiting for its song to decode (or the Shuffle to end). */
  pending: { reqId: string | null } | null;
  /** The auto-advance on, and «Auto»'s Pace (false: a Pace picked by hand): how long the presenters ran without them. */
  autoAdvance: boolean;
  paceAuto: boolean;
}
const STATE_FIELDS = ['scene', 'status', 'held', 'paused', 'suspense', 'musicAlert', 'autoAdvance', 'paceAuto'] as const;
type StateField = (typeof STATE_FIELDS)[number];

/** Aguanta (the song at full volume, nothing advancing) or Parlem (ducked under the voices), as the consoles name them. */
function heldOf(show: Show): Held {
  if (show.hold) return show.hold.ducked ? 'parlem' : 'aguanta';
  return show.sceneTalk || show.checkParlem ? 'parlem' : null;
}

function observe(show: Show): Observed {
  return {
    scene: show.scene,
    status: show.status,
    held: heldOf(show),
    holdReason: show.hold?.reason ?? null,
    paused: show.pause != null,
    suspense: show.suspense != null,
    musicAlert: show.musicAlert?.kind ?? null,
    autoAt: show.timers.autoAt,
    pending: show.pending ? { reqId: show.pending.reqId } : null,
    autoAdvance: show.game.autoAdvance,
    paceAuto: !show.game.paceLocked,
  };
}

/** The show's place, for every engine row (ActivityShowContext). */
export function showContext(show: Show): ActivityShowContext {
  const inRound = show.roundInJournal;
  return {
    scene: show.scene,
    status: show.status,
    round: inRound ? show.round.number : null,
    roundKind: inRound ? show.round.kind : null,
    songsCounted: inRound ? Math.max(0, show.position + 1) : 0,
    pace: show.game.pace ?? null,
    autoAdvance: show.game.autoAdvance ?? null,
    held: heldOf(show) != null,
    paused: show.pause != null,
  };
}

/**
 * What a command could change that the rows care about: a command that changes none of it, writes no journal entry
 * and has no effect but the state it always sends was a no-op (a second tap, a keep-alive).
 */
function fingerprint(show: Show): string {
  return JSON.stringify([
    show.scene, show.status, show.hold, show.pause?.since ?? null, show.pause?.music, show.suspense?.id ?? null, show.transition?.id ?? null, show.pending,
    show.twoLevelHeld && [show.twoLevelHeld.button, show.twoLevelHeld.clientId], show.padOpen && [show.padOpen.pad, show.padOpen.clientId, show.padOpen.ready, show.padOpen.presses],
    show.padHeld && [show.padHeld.effect, show.padHeld.intensity], show.game, show.volumes, show.cardsInPlayText, show.claims.length, show.check?.info ?? null,
    show.checkAutoOn, show.checkParlem, show.sceneTalk, show.announce, show.chime?.id ?? null, show.throwSong && [show.throwSong.song, show.throwSong.playing], show.soundTest?.kind ?? null,
    show.bed, show.bedSet, show.breakEndMs, show.celebrationChoice, show.finale, show.finaleCued, show.winners.length, show.prizesRevealed.length, show.position,
  ]);
}

/** The command being handled: what its run did, gathered from its effects. */
interface CommandRun {
  cmd: string | null;
  reqId: string | null;
  via: CommandVia | null;
  client: string | null;
  journalSeqs: number[];
  refused: { reason: string; detail: string | null } | null;
  /** An effect beyond the state every command sends (and its refusal). */
  acted: boolean;
}

/** How a transition was asked for, kept from its plan to its landing. */
interface PlannedInfo {
  trigger: 'command' | 'auto' | 'suspenseAuto';
  autoReason: 'timer' | 'runOut' | null;
  cmd: string | null;
  reqId: string | null;
  via: CommandVia | null;
  client: string | null;
  /** The press waited for its song to decode (or the Shuffle to end). */
  delayed: boolean;
  autoDueInMs: number | null;
  plannedMono: number;
}

/** A volume drag being settled. */
interface Drag {
  row: Record<string, unknown> & { kind: string };
  steps: number;
  firstMono: number;
  lastMono: number;
  timer: unknown;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);

export class ActivityRecorder {
  private readonly sink: ActivitySink;
  private readonly mono: () => number;
  private readonly audible: (() => number) | null;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private show: Show | null = null;
  private prev: Observed | null = null;
  /** When each state field took its value (mono ms); null: since before `begin`. */
  private readonly since = new Map<StateField, number | null>();
  private cause: CommandRun | null = null;
  private readonly plans = new Map<string, PlannedInfo>();
  private lastLanding: { mono: number; round: number } | null = null;
  private readonly drags = new Map<string, Drag>();
  /** Intensity updates of the pad effect held now (the remote's shakes), for the row that lets it go. */
  private padUpdates = 0;
  private lastHealth: Record<string, unknown> | null = null;
  private lastUnderrunMono: number | null = null;
  private lastSampleMono: number | null = null;
  /** `schedule.sampled`'s last row (mono ms), and the steer `schedule.steered` last told. */
  private lastScheduleMono: number | null = null;
  private lastSteer: { factor: number | null; breakRound: number | null } | null = null;

  constructor(sink: ActivitySink, options: ActivityRecorderOptions = {}) {
    this.sink = sink;
    this.mono = options.mono ?? (() => performance.now());
    this.audible = options.audible ?? null;
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  /**
   * The machine is up, its journal replayed: rows start here. A resumed Game gets one `engine.resumed` row (its id and
   * the journal seq it went on from), never rows for what its journal replayed.
   */
  begin(show: Show, resumed: { from: string; round: number; position: number } | null): void {
    this.show = show;
    this.prev = observe(show);
    for (const field of STATE_FIELDS) this.since.set(field, null);
    if (resumed) this.write({ kind: 'engine.resumed', from: resumed.from, resumedSeq: show.journalSeq, round: resumed.round, position: resumed.position });
  }

  /** Handle one command (`handle` runs it through the machine and carries out its effects) and write its row. */
  command(message: unknown, handle: () => void): void {
    const show = this.show;
    const m = isRecord(message) ? message : {};
    const cmd = str(m.cmd);
    if (!show || (cmd !== null && QUIET_COMMANDS.has(cmd))) return handle();
    const reqId = str(m.reqId);
    const from = str(m.from);
    const { client, through } = senderOf(from, reqId);
    const ctx = showContext(show);
    const before = fingerprint(show);
    const padHeldBefore = show.padHeld?.effect ?? null;
    const run: CommandRun = { cmd, reqId, via: reqIdVia(reqId), client, journalSeqs: [], refused: null, acted: false };
    const outer = this.cause;
    this.cause = run;
    const t0 = this.mono();
    try {
      handle();
    } finally {
      this.cause = outer;
    }
    const handleMs = round1(this.mono() - t0);
    const outcome = run.refused ? 'refused' : run.acted || run.journalSeqs.length > 0 || fingerprint(show) !== before ? 'applied' : 'noop';
    // A console says its open pad again every few seconds while it stays open: only a change is a row.
    if (cmd === 'padOpen' && outcome === 'noop') return;
    // The remote's shakes while a pad effect is held: counted, and told on the row that lets it go.
    if (cmd === 'padHold' && m.on === true && outcome === 'applied' && padHeldBefore !== null && padHeldBefore === m.effect) {
      this.padUpdates++;
      return;
    }
    const row: Record<string, unknown> & { kind: string } = {
      kind: 'command.handled', cmd, reqId, from, client, through, via: run.via, fields: activityCommandFields(m), outcome,
      reason: run.refused?.reason ?? null, detail: run.refused?.detail ?? null, handleMs, journalSeqs: run.journalSeqs, ctx,
    };
    if (cmd === 'padHold' && m.on === false) {
      row.updates = this.padUpdates;
      this.padUpdates = 0;
    }
    if (cmd === 'setVolume' && outcome !== 'refused') return this.drag(`${from ?? ''}|${String(m.key)}`, row);
    this.write(row);
  }

  /** A volume drag's steps: one row once the slider has been still for VOLUME_SETTLE_MS, with its last value. */
  private drag(key: string, row: Record<string, unknown> & { kind: string }): void {
    const now = this.mono();
    const drag = this.drags.get(key);
    if (drag) this.clearTimer(drag.timer);
    const next: Drag = { row, steps: (drag?.steps ?? 0) + 1, firstMono: drag?.firstMono ?? now, lastMono: now, timer: null };
    next.timer = this.setTimer(() => this.settle(key), VOLUME_SETTLE_MS);
    this.drags.set(key, next);
  }

  private settle(key: string): void {
    const drag = this.drags.get(key);
    if (!drag) return;
    this.drags.delete(key);
    this.clearTimer(drag.timer);
    this.write({ ...drag.row, steps: drag.steps, msDragging: round1(drag.lastMono - drag.firstMono) });
  }

  /** Write what is still waiting (a volume drag): the process is stopping. */
  flush(): void {
    for (const key of [...this.drags.keys()]) this.settle(key);
  }

  /** Every run's effects, before the runtime carries them out (nested runs too). */
  effects(effects: readonly Effect[]): void {
    const show = this.show;
    const prev = this.prev;
    if (!show || !prev) return;
    const run = this.cause;
    let landed = false;
    for (const e of effects) {
      if (e.type === 'landed') landed = true;
      switch (e.type) {
        case 'journal':
          run?.journalSeqs.push(e.entry.seq);
          break;
        case 'reject':
          if (run && !run.refused && e.reqId === run.reqId) run.refused = { reason: e.reason, detail: e.detail ?? null };
          break;
        case 'startTransition':
          this.planned(show, e, prev);
          break;
        case 'landed':
          this.landed(show, e);
          break;
        case 'emit':
          this.event(e.message);
          break;
        default:
          this.sound(e);
      }
      if (run && !run.acted && e.type !== 'reject' && e.type !== 'journal' && !(e.type === 'emit' && (e.message.type === 'state' || e.message.type === 'command.rejected' || e.message.type === 'journal.entry'))) run.acted = true;
    }
    const sceneChanged = prev.scene !== show.scene;
    this.stateChanged(show, prev);
    this.schedule(show, landed ? 'landing' : sceneChanged ? (show.scene === 'interval' ? 'break' : 'scene') : null);
  }

  /**
   * The night's forecast for the analysis (the user, 18 Dec 2026: "save snapshots of our predictions throigh the actual
   * game night"): `schedule.sampled` at each landing, each scene change, each Break's start, else every
   * NIGHT.sampleEverySec; `schedule.steered` when Auto's steer moves materially (its Pace factor by 0.02 or more since the
   * last row, or a Break's countdown chosen). Never per tick: a run that is none of these costs a clock read.
   */
  private schedule(show: Show, reason: 'landing' | 'scene' | 'break' | 'timer' | null): void {
    const mono = this.mono();
    const due = reason ?? (this.lastScheduleMono == null || mono - this.lastScheduleMono >= NIGHT.sampleEverySec * 1000 ? 'timer' : null);
    if (due) {
      this.lastScheduleMono = mono;
      const s = show.schedule();
      this.write({
        kind: 'schedule.sampled', reason: due,
        roundEndMs: Math.round(s.roundEndMs), gameEndMs: Math.round(s.gameEndMs), roundDriftSec: Math.round(s.roundDriftSec), gameDriftSec: s.gameDriftSec == null ? null : Math.round(s.gameDriftSec),
        night: s.night ?? null, learned: s.night?.learned ?? null,
        pace: show.game.pace, paceAuto: !show.game.paceLocked, nudge: round3(show.nudge), steer: round3(show.steer), phase: show.phaseName(),
        round: show.round.number, roundKind: show.round.kind, position: show.position, scene: show.scene,
      });
    }
    const factor = show.steering() ? round3(steerFactor(show.steer)) : null;
    const breakRound = show.steeredBreak?.round ?? null;
    const last = this.lastSteer;
    const moved = !last || (factor == null) !== (last.factor == null) || (factor != null && last.factor != null && Math.abs(factor - last.factor) >= 0.02);
    const breakChosen = breakRound != null && breakRound !== last?.breakRound;
    if (!last && factor == null && !breakChosen) {
      this.lastSteer = { factor, breakRound };
      return;
    }
    if (moved || breakChosen) {
      this.lastSteer = { factor: moved ? factor : last!.factor, breakRound };
      this.write({
        kind: 'schedule.steered', what: breakChosen ? 'break' : 'pace', paceFactor: factor, steer: round3(show.steer), from: last?.factor ?? null,
        ...(breakChosen ? { breakAfterRound: breakRound, breakSec: show.steeredBreak!.sec, plannedSec: show.steeredBreak!.plannedSec } : {}),
        targetEndMs: show.nightTargetMs(),
      });
    }
  }

  /** A transition's plan, as its Spin starts: how it was asked for is kept for its landing. */
  private planned(show: Show, e: EffectOf<'startTransition'>, prev: Observed): void {
    const plan = e.plan;
    const run = this.cause;
    let info: PlannedInfo;
    const autoDueInMs = prev.autoAt != null ? Math.round((prev.autoAt - plan.now) * 1000) : null;
    const base = { autoDueInMs, plannedMono: this.mono(), delayed: false, autoReason: null };
    if (run) info = { ...base, trigger: 'command', cmd: run.cmd, reqId: run.reqId, via: run.via, client: run.client };
    else if (prev.suspense) info = { ...base, trigger: 'suspenseAuto', cmd: null, reqId: null, via: null, client: null };
    else if (prev.pending) {
      const reqId = prev.pending.reqId;
      info = { ...base, trigger: reqId ? 'command' : 'auto', cmd: reqId ? 'next' : null, reqId, via: reqIdVia(reqId), client: senderOf(null, reqId).client ?? senderLabel(reqId), delayed: true };
    } else {
      // The auto-advance: its timer, or the song running out before it (pace.ts's run-out press).
      const timer = prev.autoAt != null && prev.autoAt <= plan.now + 0.05;
      info = { ...base, trigger: 'auto', autoReason: timer ? 'timer' : 'runOut', cmd: null, reqId: null, via: null, client: null };
    }
    const id = plan.id ?? '';
    this.plans.set(id, info);
    this.write({
      kind: 'transition.planned', id, recipe: plan.recipe, name: plan.recipeName, family: plan.family, shape: plan.shape, exit: plan.exit, variant: plan.variant, ...(plan.trio ? { trio: plan.trio.songIds, looks: plan.trio.looks } : {}),
      timing: plan.phase, landing: plan.landing, impact: plan.impact, layers: plan.layers, vocal: plan.vocal ?? null,
      blend: plan.blend ? { bars: plan.blend.bars, bpm: round1(plan.blend.toBpm), bass: plan.blend.bass } : null,
      signature: plan.signature ? { deck: plan.signature.deck, id: plan.signature.id } : null,
      bpm: plan.b.bpm != null ? round1(plan.b.bpm) : null, durationS: round3(plan.D), landsInS: this.audible ? round3(plan.T - this.audible()) : null,
      relaxed: plan.relaxed, from: plan.a?.songId ?? null, to: plan.b.songId, position: plan.targetPos, hookTag: plan.hook.tag, phraseClass: plan.phraseClass,
      brake: e.drum.brake === true, fakeOut: e.drum.fakeOut, fromHoldMusic: e.fromHoldMusic,
      trigger: info.trigger, autoReason: info.autoReason, cmd: info.cmd, reqId: info.reqId, via: info.via, client: info.client, delayed: info.delayed, autoDueInMs,
    });
  }

  private landed(show: Show, e: EffectOf<'landed'>): void {
    const info = this.plans.get(e.planId) ?? null;
    this.plans.delete(e.planId);
    const now = this.mono();
    const round = show.round.number;
    const last = this.lastLanding;
    this.lastLanding = { mono: now, round };
    this.write({
      kind: 'song.landed', round, position: e.plan.targetPos, songId: e.plan.b.songId, planId: e.planId, recipe: e.plan.recipe,
      trigger: info?.trigger ?? null, autoReason: info?.autoReason ?? null, cmd: info?.cmd ?? null, reqId: info?.reqId ?? null, via: info?.via ?? null,
      client: info?.client ?? null, delayed: info?.delayed ?? false, autoDueInMs: info?.autoDueInMs ?? null,
      msSincePrevLanding: last && last.round === round ? round1(now - last.mono) : null, msSpin: info ? round1(now - info.plannedMono) : null, pace: show.game.pace ?? null,
    });
  }

  /** The events worth a row: a transition cancelled, a landing undone. */
  private event(message: EffectOf<'emit'>['message']): void {
    const run = this.cause;
    if (message.type === 'transition.cancelled') {
      const id = message.id;
      this.plans.delete(id);
      this.write({ kind: 'transition.cancelled', id, why: message.reason, keptOutgoing: message.keptOutgoing, reqId: run?.reqId ?? null, via: run?.via ?? null, client: run?.client ?? null });
    } else if (message.type === 'landing.undone') {
      this.write({ kind: 'song.undone', songId: message.songId, position: message.position, reqId: run?.reqId ?? null, via: run?.via ?? null, client: run?.client ?? null });
    }
  }

  /** The sounds a row names: pads, effects and fanfares, the chime, throw songs, the scenes' music, the sound test. */
  private sound(e: Effect): void {
    let what: { sound: string; name: string | null; slider?: string } | null = null;
    switch (e.type) {
      case 'sfx':
        what = { sound: 'sfx', name: e.name, slider: e.volume };
        break;
      case 'chime':
        if (e.action === 'ring') what = { sound: 'chime', name: 'chime' };
        break;
      case 'throwSong':
        if (e.action === 'play') what = { sound: 'throw', name: e.track?.name ?? null };
        break;
      case 'padHold':
        if (e.action === 'start') what = { sound: 'padHold', name: e.effect };
        break;
      case 'soundTest':
        if (e.kind != null) what = { sound: 'soundTest', name: e.kind };
        break;
      case 'holdMusic':
      case 'songToHoldMusic':
        what = { sound: 'holdMusic', name: e.track ?? e.mood };
        break;
      case 'celebrationMusic':
        what = { sound: 'celebration', name: e.track ?? e.choice };
        break;
      case 'intervalMusic':
        what = { sound: 'setMusic', name: e.set };
        break;
      case 'introMusic':
        what = { sound: 'intro', name: String(e.moment) };
        break;
      case 'pausaMusic':
        if (e.on) what = { sound: 'pausa', name: e.set };
        break;
      default:
        break;
    }
    if (!what) return;
    const run = this.cause;
    this.write({ kind: 'sound.played', ...what, by: run ? 'command' : 'auto', cmd: run?.cmd ?? null, reqId: run?.reqId ?? null, via: run?.via ?? null });
  }

  /** The state fields that changed since the last run: one row each, with how long the old value lasted. */
  private stateChanged(show: Show, prev: Observed): void {
    const now = observe(show);
    this.prev = now;
    const mono = this.mono();
    for (const field of STATE_FIELDS) {
      if (prev[field] === now[field]) continue;
      const since = this.since.get(field) ?? null;
      this.since.set(field, mono);
      const extra = field === 'held' && now.held ? { reason: now.holdReason } : {};
      this.write({ kind: 'state.changed', field, from: prev[field], to: now[field], msInPrevious: since == null ? null : round1(mono - since), ...extra });
    }
  }

  /**
   * engine.health (every 5 s): `health.changed` when its states change (the context, memory over budget or paged out,
   * the output device or its loss, new underruns (at most once a minute, `was` the count last told), a stalled audio
   * clock), and `health.sampled` once a minute.
   */
  health(message: Record<string, unknown>): void {
    if (!this.show) return;
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(message)) if (key !== 'v' && key !== 'type' && key !== 'atMs') fields[key] = value;
    const output = isRecord(message.output) ? message.output : {};
    const states: Record<string, unknown> = {
      contextState: message.contextState ?? null,
      memoryOver: message.memoryOver ?? null,
      pagedOut: message.pagedOut ?? null,
      sink: output.sink ?? null,
      lost: output.lost ?? null,
      underrunEvents: output.underrunEvents ?? null,
      audioStalled: this.show.audioStall != null,
    };
    const last = this.lastHealth;
    const mono = this.mono();
    const underrunsDue = this.lastUnderrunMono == null || mono - this.lastUnderrunMono >= UNDERRUN_ROW_MS;
    const changed = last ? Object.keys(states).filter((key) => states[key] !== last[key] && (key !== 'underrunEvents' || underrunsDue)) : [];
    if (changed.includes('underrunEvents')) this.lastUnderrunMono = mono;
    this.lastHealth = last && !changed.includes('underrunEvents') ? { ...states, underrunEvents: last.underrunEvents } : states;
    if (changed.length) this.write({ kind: 'health.changed', changed, was: Object.fromEntries(changed.map((key) => [key, last?.[key] ?? null])), ...fields, audioStalled: states.audioStalled });
    if (this.lastSampleMono == null || mono - this.lastSampleMono >= HEALTH_SAMPLE_MS) {
      this.lastSampleMono = mono;
      this.write({ kind: 'health.sampled', ...fields, audioStalled: states.audioStalled });
    }
    // The forecast's minute sample also comes with the health report (every 5 s), whatever else runs.
    this.schedule(this.show, null);
  }

  /** One row, with the Game, its journal's last seq and the show's place (unless the row brings its own). */
  private write(fields: Record<string, unknown> & { kind: string }): void {
    const show = this.show;
    try {
      this.sink.write({ gameId: show?.gameId ?? null, journalSeq: show?.journalSeq ?? null, ...(show && !('ctx' in fields) ? { ctx: showContext(show) } : {}), ...fields });
    } catch {
      // the night never stops for its own log
    }
  }
}
