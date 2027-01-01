// The show engine's core: wires the pure show state machine (show/show.ts) to Web Audio, the drum's motion and the
// relay. The machine decides; this carries out its effects. Commands from the relay and from the host (a page's keys
// and buttons) all go through the same protocol (@quina/protocol). It touches no browser global: the host gives it
// the audio context, its clock, storage, the relay's transport, the Blend's renderer and a log (runtime/host.ts), so
// the same core runs on the Chrome show page (hosts/browser.ts) and in the show process in Node (D348).
import { fetchJson, isRecord } from '../audio/loader.ts';
import { plannerWithInputs } from '../audio/plan-inputs.ts';
import { drumTick } from '../audio/synth/clicks.ts';
import { tickLevel } from '../plan/starts.ts';
import { indexPools, playableSongs } from '../analysis.ts';
import { LocalJournal, chooseResume, journalPrefix, parseJournalLines, storagePrefix, type CloudCopy } from '../journal-store.ts';
import { Show, type Effect, type ShowOptions } from '../show/show.ts';
import type { PrintedCard } from '../game/cards.ts';
import { randomSeed, secureRandom } from '../rng.ts';
import { AUDIO_WATCHDOG, ENGINE, THROW } from '../config.ts';
import {
  checkGamePlan,
  isPoolId,
  isRelayMode,
  isFollowedCards,
  isSide,
  isTestCommand,
  makeCommand,
  makeEvent,
  type CardTypeSides,
  type CommandArgs,
  type CommandName,
  type GameRecord,
} from '@quina/protocol';
import { tabletProbe } from './tablet-probe.ts';
import { apply } from './effects.ts';
import { drumEffect, drumSnapshot } from './drum.ts';
import { loopBeat } from '../plan/beat.ts';
import { songBounds } from './music.ts';
import { audioWatchdog, silenceWatchdog } from './watchdogs.ts';
import { calibrationAllowed, startCalibration, type Calibration } from './calibrate.ts';
import { allSets, cardsFor, createCore, type EngineCore } from './core.ts';
import { ActivityRecorder } from './activity.ts';
import { recordCommand, recordSafely } from './activity-guard.ts';
import type { EngineHost, EngineOptions } from './host.ts';

/** How a boot resumed a Game: from the laptop's own journal or the cloud's copy, and where in it. */
export interface Resumed {
  from: 'cloud' | 'local';
  round: NonNullable<GameRecord['round']>;
}

export interface Engine {
  /** The audio objects and the state the effects share (tests, the page's HUD and debugging). */
  readonly core: EngineCore;
  /** Load the repertoire, resume or start the Game, connect to the relay and start the loops. */
  start(): Promise<{ resumed: Resumed | null }>;
  /**
   * start() without its loops: an offline render (tests/support/engine-offline.ts) runs `tick` on its own context's
   * clock instead of the wall clock's timers.
   */
  boot(): Promise<{ resumed: Resumed | null }>;
  /** One pass of the 25 ms loop (start()'s timer runs it while the context runs). */
  tick(): void;
  /** A command from the host itself (a page's keys and buttons); a test tool only while the relay is in test mode. */
  send<C extends CommandName>(cmd: C, ...fields: CommandArgs<C>): void;
  /** The activity log's engine rows (runtime/activity.ts), when the host gives them somewhere to go. */
  readonly activity: ActivityRecorder | null;
  /** Hear every effect once it has been carried out (what only a page shows is the host's: a flash, the status line). */
  onEffect(listener: (effect: Effect) => void): void;
  /** Hear every drum change (its cards, motion or selection). */
  onDrum(listener: () => void): void;
  /**
   * «Calibra» (D349): the PA clicks every 1.5 s for projector screen `screenId` (`calibrate.tick`), or, with null, the
   * clicks stop. Only at the doors and in a Break: anywhere else it answers why not and nothing plays.
   */
  calibrate(screenId: string | null): { ok: true } | { ok: false; reason: string };
}

const isArray = (x: unknown): x is readonly unknown[] => Array.isArray(x);
const isCardSongRef = (x: unknown) => Number.isInteger(x) || (isRecord(x) && Number.isInteger(x.id));
const isLines = (x: unknown) => isArray(x) && x.every((line) => isArray(line) && line.every(isCardSongRef));
const isCard = (x: unknown): x is PrintedCard =>
  isRecord(x) && Number.isInteger(x.id) && typeof x.type === 'string' &&
  (isLines(x.lines) || (isArray(x.sides) && x.sides.length > 0 && x.sides.every((s) => isRecord(s) && isSide(s.side) && isLines(s.lines))));

/** apps/cards' cards.json, checked: card ids, types, sides and song ids (titles are trusted). */
function checkCards(json: unknown): readonly PrintedCard[] {
  if (!isArray(json) || !json.every(isCard)) throw new Error('cards.json: not a list of cards');
  return json;
}

/** apps/cards' card-types.json, as far as sides go (D178): a type without sides has one, side 1 on pool 1. */
function checkCardTypes(json: unknown): CardTypeSides[] {
  if (!isArray(json)) throw new Error('card-types.json: not a list');
  return json.flatMap((t): CardTypeSides[] => {
    if (!isRecord(t) || typeof t.type !== 'string') return [];
    const sides = isArray(t.sides) ? t.sides.flatMap((s) => (isRecord(s) && isSide(s.side) && isPoolId(s.pool) ? [{ side: s.side, pool: s.pool, ...(typeof s.label === 'string' ? { label: s.label } : {}) }] : [])) : undefined;
    return [{ type: t.type, ...(typeof t.name === 'string' ? { name: t.name } : {}), ...(sides?.length ? { sides } : {}) }];
  });
}

/**
 * «Continua la partida» found nothing to resume though the cloud has a Game (it couldn't be copied, its last entry is
 * over 12 h old, or it doesn't replay). A new Game in its place would become the cloud's, and the phones would follow it,
 * so the start stops here (night/main.ts exits with a code of its own, which the Mac app has words for).
 */
export class NothingToContinue extends Error {
  override name = 'NothingToContinue';
  constructor() {
    super('nothing to continue, though the cloud has a Game: neither its copy nor this laptop\'s can be resumed');
  }
}

// What the laptop's cloud link left for the show (relay /cloud/, read-only); anything missing reads as null.
const cloudCopy: CloudCopy = {
  resume: async () => {
    const r = await fetchJson('/cloud/resume.json').catch(() => null);
    return isRecord(r) && typeof r.gameId === 'string' && Number.isInteger(r.seq) && typeof r.atMs === 'number' ? { gameId: r.gameId, seq: Number(r.seq), atMs: r.atMs } : null;
  },
  current: async () => {
    const response = await fetch('/cloud/current', { cache: 'no-store' }).catch(() => null);
    const text = response?.ok ? (await response.text()).trim() : '';
    return text || null;
  },
  journal: async (gameId) => {
    const response = await fetch(`/cloud/journal/${encodeURIComponent(gameId)}.jsonl`, { cache: 'no-store' }).catch(() => null);
    return response?.ok ? parseJournalLines(await response.text()) : null;
  },
};

/**
 * engine.health's memory words where the host knows its resident memory (the show process): over the engine's budget,
 * and below the decoded audio's size, which only happens once macOS has paged part of that audio out.
 */
export function memoryHealth(rssMB: number, decodedMB: number): { rssMB: number; memoryOver: boolean; pagedOut: boolean } {
  return { rssMB, memoryOver: rssMB > ENGINE.rssBudgetMB, pagedOut: rssMB < decodedMB };
}

export function createEngine(host: EngineHost, options: EngineOptions): Engine {
  const effectListeners = new Set<(effect: Effect) => void>();
  const drumListeners = new Set<() => void>();
  /** A recorder's error is logged once and dropped (activity-guard.ts): the show goes on. */
  let recordFailed = false;
  const recordError = (error: unknown): void => {
    if (recordFailed) return;
    recordFailed = true;
    host.log.warn(`activity: a row couldn't be recorded (${error instanceof Error ? error.message : String(error)}); the show goes on`);
  };
  const activity = host.activity ? new ActivityRecorder(host.activity, { audible: () => host.clock.audible() }) : null;
  const core = createCore(
    host,
    options,
    (core, effects) => {
      if (activity) recordSafely(() => activity.effects(effects), recordError);
      for (const effect of effects) {
        try {
          apply(core, effect);
          applyDrum(core, effect);
        } catch (error) {
          host.log.error('effect failed', effect.type, error); // the watchdog hears a silence it causes (silenceHeard)
          continue;
        }
        for (const listener of effectListeners) listener(effect);
      }
    },
    // Every drum change: the whole drum to the relay and the pages (D348), then whoever draws it here.
    (core) => {
      core.bus.emit(drumSnapshot(core.drum, (t) => host.clock.ctxToEpochMs(t), host.nowMs()));
      for (const listener of drumListeners) listener();
    },
  );
  const { ctx, bus } = core;

  /** An effect's drum part, after its sound: the motion, a Spin's solve stats for the HUD, and the snapshot. */
  function applyDrum(core: EngineCore, effect: Effect): void {
    const t0 = performance.now();
    const { changed, spin } = drumEffect(core.drum, effect, {
      audible: () => host.clock.audible(),
      cards: (ids) => cardsFor(core, ids),
      seed: () => randomSeed(), // secure: where a Suspense's coast waits gives nothing away; a page re-solves it from it
    });
    if (spin && effect.type === 'startTransition') {
      const cards = core.drum.cards.length;
      core.spinStats.set(effect.plan, { method: spin.method, scale: spin.scale, laps: Math.abs(spin.traveled) / cards, solveMs: performance.now() - t0, cards });
    }
    if (changed) core.drumChanged();
  }

  /** Whether a command may reach the machine: any but a test tool, which needs the relay in test mode. */
  const testToolAllowed = (cmd: unknown): boolean => {
    if (!isTestCommand(cmd) || core.relayTestMode) return true;
    host.log.warn(`${cmd}: ignored, the relay is not in test mode (start it with --test, for test runs only)`);
    return false;
  };

  const send = <C extends CommandName>(cmd: C, ...fields: CommandArgs<C>): void => {
    if (!core.show || !testToolAllowed(cmd)) return;
    // Commands from the host carry a `local-` reqId instead of the one makeCommand draws.
    command(core.show, { ...makeCommand(cmd, ...fields), reqId: `local-${Date.now().toString(36)}` });
  };

  /**
   * One command through the machine, its effects carried out, and its activity row. The recorder's own failure never
   * stops the command: it runs exactly once, its own error still reaches the caller as before, and the recorder's is
   * dropped (activity-guard.ts).
   */
  const command = (show: Show, message: unknown): void => {
    const handle = () => core.run(show.command(message));
    if (activity) recordCommand((run) => activity.command(message, run), handle, recordError);
    else handle();
  };


  // The 25 ms loop: the drum's ticks, the pad's roll, the sets' and the Check's own timing, the tasks due, the machine.
  const tick = (): void => {
    const { show, rt } = core;
    if (!show) return;
    const now = ctx.currentTime;
    const testDrum = core.soundCheck?.drum;
    const level = testDrum || !show.transition ? 1 : tickLevel(show.transition.plan.recipe);
    for (const t of (testDrum?.motion ?? core.drum).ticksDue(now)) drumTick(ctx, testDrum?.out ?? core.graph.drumBus, t.when, t.speed, level);
    core.drumRoll.tick(now);
    for (const player of allSets(core)) player.tick();
    core.checkPlayer.tick();
    const due = rt.tasks.filter((task) => task.at <= now);
    if (due.length) {
      rt.tasks = rt.tasks.filter((task) => task.at > now);
      for (const task of due) task.fn();
    }
    core.run(show.tick());
  };

  const emitHealth = (): void => {
    const vitals = host.vitals?.() ?? { jsHeapMB: null, longTasks: 0 };
    const decodedMB = core.loader.decodedMB() + core.checkSongs.decodedMB();
    const health = makeEvent({
      type: 'engine.health',
      atMs: host.nowMs(),
      ...host.clock.latencyMs(),
      contextState: ctx.state,
      decodedMB,
      jsHeapMB: vitals.jsHeapMB,
      longTasks: vitals.longTasks,
      holdMusic: core.holdMusic.title,
      ...(vitals.rssMB != null ? memoryHealth(vitals.rssMB, decodedMB) : {}),
      ...(vitals.output ? { output: vitals.output } : {}),
    });
    bus.emit(health);
    if (activity) recordSafely(() => activity.health(health as unknown as Record<string, unknown>), recordError);
  };

  async function boot(): Promise<{ resumed: Resumed | null }> {
    const { rt, loader, stems, signatures, blends, preverbs } = core;
    const repertoire = await fetchJson('/api/repertoire').catch(() => null);
    const repertoireName = isRecord(repertoire) && typeof repertoire.name === 'string' && /^[a-z0-9-]+$/.test(repertoire.name) ? repertoire.name : 'default';
    core.storagePrefix = storagePrefix(repertoireName);
    // The Game journal: kept in the host's storage so a restart resumes the Game. A test show with a fixed Queue or
    // without a journal keeps it in memory only; `fresh` starts a new Game (the old journal stays).
    core.journal = new LocalJournal(options.journal ? host.storage : null, journalPrefix(repertoireName));
    const songs = playableSongs(await fetchJson('/analysis/index.json'));
    let cards: readonly PrintedCard[] = [];
    try {
      cards = checkCards(await fetchJson('/cards/cards.json'));
    } catch (error) {
      host.log.warn('cards.json not available; the Phase falls back to the placeholder', error);
    }
    let cardTypes: CardTypeSides[] = [];
    try {
      cardTypes = checkCardTypes(await fetchJson('/cards/card-types.json'));
    } catch (error) {
      host.log.warn('card-types.json not available; every card type plays one side, on pool 1', error);
    }
    for (const s of songs) rt.catalog.set(s.id, { id: s.id, title: s.title, artist: s.artist, cover: `/covers/${s.id}.jpg` });
    const settings: NonNullable<ShowOptions['settings']> = {};
    if (!options.auto) settings.autoAdvance = false;
    if (options.pace != null) settings.pace = options.pace;
    // Resume: Admin's manual resume from the cloud, else this laptop's own journal, else the cloud copy's current
    // Game (a new laptop). `fresh` starts a new Game; old journals are never deleted.
    let restore: ShowOptions['restore'] = null;
    let restoreJournal: ShowOptions['restoreJournal'] = null;
    let resumedFrom: Resumed['from'] | null = null;
    if (options.journal && !options.fresh) {
      const choice = await chooseResume({ local: core.journal, cloud: cloudCopy, nowMs: host.nowMs(), maxAgeMs: ENGINE.resumeWithinMs, continueLatest: options.continueGame });
      for (const warning of choice.warnings) host.log.warn(warning);
      if (choice.source !== 'none') {
        restore = choice.record;
        restoreJournal = choice.entries;
        resumedFrom = choice.source;
      } else if (options.continueGame) throw new NothingToContinue();
    }
    const probe = tabletProbe(host);
    const created = new Show({
      env: {
        now: () => ctx.currentTime,
        nowMs: host.nowMs,
        tabletReady: probe.ready,
        toEpochMs: (t) => host.clock.ctxToEpochMs(t),
        analysis: (id) => loader.get(id)?.analysis ?? null,
        checkBeat: (now) => core.checkPlayer.beat(now),
        loopBeat: (kind, now) => {
          const voice = kind === 'winningSong' ? core.winningLoop.voice : kind === 'intro' ? core.holdMusic.introVoice(now) : core.holdMusic.voice;
          return voice ? loopBeat(voice, now, kind) : null;
        },
        isDecoded: (id) => loader.isReady(id),
        stems: (id) => stems.summary(id),
        signatures: (id) => signatures.summary(id),
        blend: (aSongId, hookId) => blends.summary(aSongId, hookId),
        trioLanding: (id, hook) => core.trio.landingOn(id, hook),
        trioBeside: (id) => core.trio.besideIt(id),
        audibleEndSec: (id) => songBounds(core, id)?.endSec ?? null,
        soundStartSec: (id) => songBounds(core, id)?.startSec ?? null,
        soundSec: (name) => core.graph.samples.get(name)?.buffer.duration ?? null,
        // The track Hold music would start now for the mood: the machine decides the fanfare with it (F77).
        holdPick: (mood) => {
          const track = core.holdMusic.pick(mood);
          return track && { track: track.name, fanfare: track.fanfare };
        },
        // The planner plus what the audio stores have for the two songs (A's stem lanes, B's pre-verbs, keys).
        plan: plannerWithInputs({ stems, preverbs, blends }),
        random: secureRandom,
      },
      // Each song with its pools (D178, D268): a round's Queue is a Shuffle of its side's pool's members.
      songs: songs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, pools: indexPools(s), bpm: s.bpm, beatsPerBar: s.beatsPerBar, hooks: s.hooks, durationSec: s.durationSec, audibleEndSec: s.audibleEndSec })),
      cards,
      cardTypes,
      // The cards in play are the Game's (D341): a resumed Game's come from its journal; a new Game starts with none,
      // until «Cartrons venuts» (or a test show's `cards`).
      cardsInPlay: options.cards,
      fixedQueue: options.queue,
      settings,
      restore,
      restoreJournal,
    });
    core.show = created;
    core.run(created.flush());
    const round = restore?.round;
    // The activity log starts once the journal is replayed: nothing it replayed is a row (only engine.resumed).
    if (activity) recordSafely(() => activity.begin(created, round && resumedFrom ? { from: resumedFrom, round: round.number, position: round.position } : null), recordError);
    if (round) host.log.info(`resumed game ${created.gameId} (${resumedFrom}): round ${round.number}, song ${round.position + 1} of ${round.queue.length}`);
    bus.on((message, { local }) => {
      if (!local && isRelayMode(message)) {
        core.relayTestMode = message.test;
        created.rehearsal = message.test;
      }
      if (!local && isFollowedCards(message)) core.run(created.followCards(message));
      if (!local && isRecord(message) && message.type === 'cmd' && testToolAllowed(message.cmd)) command(created, message);
      if (!local && isRecord(message) && message.type === 'relay.tabletPong') probe.acknowledge(message.clientId, message.sent);
      // Who is connected: a two-level button held on a console that left is let go (D234).
      if (!local && isRecord(message) && message.type === 'relay.clients' && Array.isArray(message.clients)) {
        const clients = message.clients.flatMap((c: unknown) => isRecord(c) && typeof c.clientId === 'string' ? [{ id: c.clientId, role: c.role, presenter: c.presenter === true, remoteTablet: c.remoteTablet === true }] : []);
        const presenters = clients.filter(c => c.id && (c.role === 'tablet' || (c.role === 'console' && c.presenter)));
        const remote = presenters.filter(c => c.role === 'console' || c.remoteTablet);
        core.run(created.clientsChanged(clients.map(c => c.id), presenters.map(c => c.id), remote.map(c => c.id)));
      }
      // The edition's plan, pushed by the relay: the Schedule and the Interval's countdown follow it.
      if (!local && isRecord(message) && message.type === 'relay.plan') {
        const check = message.plan == null ? null : checkGamePlan(message.plan);
        core.run(created.setPlan(check?.ok ? check.plan : null));
      }
    });
    bus.onOpen = () => {
      core.relayTestMode = false; // until this connection's relay says otherwise (relay.mode comes right after the hello)
      core.run(created.command(makeCommand('getState')));
    };
    bus.connect(host.transport);
    core.graph.loadSamples(ENGINE.fxSamples);
    blends.loadKeys();
    core.graph.loadSamples(ENGINE.stingers, '/stingers/');
    core.holdMusic.prepare().catch((error) => host.log.warn('hold music', error));
    for (const player of allSets(core)) void player.prepare();
    for (const song of Object.values(THROW.songs)) void core.throwPlayer.load(song.name);
    void core.chimePlayer.load();
    void core.snippets.loadIndex();
    return { resumed: round && resumedFrom ? { from: resumedFrom, round } : null };
  }

  async function start(): Promise<{ resumed: Resumed | null }> {
    const booted = await boot();
    setInterval(() => ctx.state === 'running' && tick(), ENGINE.taskIntervalMs);
    setInterval(emitHealth, ENGINE.healthIntervalMs);
    setInterval(silenceWatchdog(core), 1000);
    setInterval(audioWatchdog(core), AUDIO_WATCHDOG.sampleMs);
    return booted;
  }

  let calibration: Calibration | null = null;
  const calibrate = (screenId: string | null): { ok: true } | { ok: false; reason: string } => {
    calibration?.stop();
    calibration = null;
    if (screenId == null) return { ok: true };
    if (!core.show || !calibrationAllowed(core)) return { ok: false, reason: 'only at the doors or in a Break' };
    calibration = startCalibration(core, screenId);
    return { ok: true };
  };

  return {
    core,
    activity,
    start,
    boot,
    tick,
    send,
    calibrate,
    onEffect: (listener) => void effectListeners.add(listener),
    onDrum: (listener) => void drumListeners.add(listener),
  };
}
