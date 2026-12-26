// The engine's audio objects and the state its effects share (runtime/engine.ts builds one): what the machine calls
// current / incoming / outgoing, the players, the stores, the drum's motion and the bus. The machine decides; the
// modules beside this file carry out its effects on these.
import { SongLoader } from '../audio/loader.ts';
import { AudioGraph } from '../audio/graph.ts';
import type { Deck } from '../audio/deck.ts';
import { CHECK_FAIL_TRACK, HoldMusic, type SuspendedHold } from '../audio/holdmusic.ts';
import { IntervalPlayer, type SuspendedInterval } from '../audio/interval.ts';
import { ThrowPlayer } from '../audio/throw.ts';
import { ChimePlayer } from '../audio/chime.ts';
import { DrumRoll } from '../audio/padhold.ts';
import { ShuffleSound } from '../audio/synth/shuffle.ts';
import { TrioStore } from '../audio/trio.ts';
import { StemStore } from '../audio/stems.ts';
import { SignatureStore } from '../audio/signatures.ts';
import { BlendStore } from '../audio/blend.ts';
import { PreverbStore } from '../audio/preverb.ts';
import { CheckPlayer, SnippetStore } from '../audio/check.ts';
import { WinningLoop, type SuspendedLoop } from '../audio/celebration.ts';
import type { SolutionMethod } from '../wheel/solver.ts';
import type { Album } from '../../../../stage/render/drum-cards.ts';
import { DrumMotion } from '../../../../../packages/rules/drum-motion.ts';
import { Bus } from '../net/bus.ts';
import { LocalJournal } from '../journal-store.ts';
import type { Effect, EffectOf, Show, ShowPlan } from '../show/show.ts';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS, type AutoSounds, type MusicSet, type ShowEvent, type ShowState, type Volumes } from '@quina/protocol';
import { FLOW } from '../config.ts';
import type { EngineHost, EngineOptions } from './host.ts';

/** A card on the drum: a song and its cover. */
export interface DrumCard extends Album {
  id: number;
}

/** Something to run once the audio clock passes `at`. */
export interface Task {
  at: number;
  fn: () => void;
}

/** The audio objects for what the machine calls current / incoming / outgoing, and what the page shows. */
export interface Runtime {
  current: Deck | null;
  incoming: Deck | null;
  outgoing: Deck | null;
  tasks: Task[];
  /** The songs the latest prefetch keeps: a landing's later decodes (runtime/music.ts prefetch) only if still here. */
  wanted: ReadonlySet<number>;
  /** A landing is that recent until this context time: nothing starts decoding before it (ENGINE.decodeAfterLandingSec). */
  quietUntil: number;
  lastState: ShowState | null;
  catalog: Map<number, DrumCard>;
}

/** How the drum's Spin for a plan was solved (debug HUD). */
export interface SpinStats {
  method: SolutionMethod;
  scale: number;
  laps: number;
  solveMs: number;
  cards: number;
}

/** What Pausa saved (D128): the song deck and every bed, each where it was. */
export interface Paused {
  deck: Deck | null;
  hold: SuspendedHold | null;
  loop: SuspendedLoop | null;
  sets: Partial<Record<MusicSet, SuspendedInterval>>;
  doors: SuspendedInterval | null;
  throwAt: ReturnType<ThrowPlayer['suspend']>;
}

export interface EngineCore {
  readonly host: EngineHost;
  readonly options: EngineOptions;
  readonly ctx: AudioContext;
  readonly graph: AudioGraph;
  readonly loader: SongLoader;
  /** A Check's full songs that the round's loader doesn't hold (its own small window). */
  readonly checkSongs: SongLoader;
  readonly holdMusic: HoldMusic;
  /** The music sets (D129), each on its own player and slider. */
  readonly sets: Record<MusicSet, IntervalPlayer>;
  /** The doors (D366): the break playlist, on the doors' slider («Música d'entrada»). */
  readonly doorsPlayer: IntervalPlayer;
  /** Separate from the suspended Break and its interrupted track under Background music. */
  readonly pauseBreaks: IntervalPlayer;
  readonly throwPlayer: ThrowPlayer;
  readonly chimePlayer: ChimePlayer;
  readonly drumRoll: DrumRoll;
  readonly shuffleSound: ShuffleSound;
  readonly stems: StemStore;
  /** The songs a Suspense would show beside the next one. */
  readonly trio: TrioStore;
  readonly signatures: SignatureStore;
  readonly blends: BlendStore;
  readonly preverbs: PreverbStore;
  readonly snippets: SnippetStore;
  readonly checkPlayer: CheckPlayer;
  readonly winningLoop: WinningLoop;
  /** The sound test's own snippets (D229). */
  readonly testSnippets: SnippetStore;
  /** The drum's motion: the engine schedules its ticks; the pages draw it. */
  readonly drum: DrumMotion<DrumCard>;
  readonly bus: Bus<ShowEvent>;
  readonly rt: Runtime;
  /** Solve stats per plan, for the HUD (the plan itself belongs to the machine). */
  readonly spinStats: WeakMap<ShowPlan, SpinStats>;
  /** The Game journal: in `host.storage` unless `options.journal` is off; replaced at boot, once the repertoire is known. */
  journal: LocalJournal;
  /** The storage keys' prefix: per repertoire (the relay's --repertoire), ids restart at 1 in every repertoire. */
  storagePrefix: string;
  /** The machine, once boot has created it. */
  show: Show | null;
  /** A Spin turned into a Suspense after A's exit started (D177): its build's bars wait here until the Spin is cut. */
  spinCut: { bars: EffectOf<'suspenseBar'>[]; incoming: Deck | null } | null;
  paused: Paused | null;
  /** The sound test playing (D229): its stop. */
  soundCheck: { stop: () => void; parlem?: AudioParam; drum?: { motion: DrumMotion; out: GainNode } } | null;
  /** The sliders and the automatic sounds the engine last sent (`volumes`), for the sound test's lifted mutes. */
  lastVolumes: Readonly<Volumes>;
  lastAutoSounds: Readonly<AutoSounds>;
  /** The relay's test mode (`relay.mode`): only then does the engine act on the test tools. */
  relayTestMode: boolean;
  /** Carry out the machine's effects. */
  run(effects: readonly Effect[]): void;
  /** The drum changed (its cards, motion or selection). */
  drumChanged(): void;
}

/** The machine, once boot() has created it; effects and decode results only come after that. */
export function machine(core: EngineCore): Show {
  if (!core.show) throw new Error('the show has not started');
  return core.show;
}

export function addTask(core: EngineCore, at: number, fn: () => void): void {
  core.rt.tasks.push({ at, fn });
}

/** The player a set's music plays on now: the doors' while it plays the doors' break playlist. */
export const playerOf = (core: EngineCore, set: MusicSet): IntervalPlayer => set === 'breaks' && core.pauseBreaks.playing
  ? core.pauseBreaks : set === 'breaks' && core.doorsPlayer.playing ? core.doorsPlayer : core.sets[set];
export const allSets = (core: EngineCore): IntervalPlayer[] => [...Object.values(core.sets), core.doorsPlayer, core.pauseBreaks];
/** The sets give way (to a Spin's build, Hold music, the Celebration's music). */
export function stopSets(core: EngineCore, options: { at?: number; fadeSec?: number }): void {
  for (const player of allSets(core)) player.stop(options);
}

/** The drum's cards in the engine's order (the round's drum order, D237). */
export function cardsFor(core: EngineCore, ids: readonly number[]): DrumCard[] {
  return ids.flatMap((id) => core.rt.catalog.get(id) ?? []);
}

/** The audio objects, wired as the show page always had them; nothing plays until the machine says. */
export function createCore(host: EngineHost, options: EngineOptions, run: (core: EngineCore, effects: readonly Effect[]) => void, drumChanged: (core: EngineCore) => void): EngineCore {
  const { ctx } = host;
  const graph = new AudioGraph(ctx, { processingLatencySec: host.processingLatencySec });
  // A fresh show without a plan may never send a volume change.
  graph.setVolumes(VOLUME_DEFAULTS, AUTO_SOUNDS_DEFAULT, 0);
  // Muted: everything runs and is scheduled as usual, but nothing reaches the speakers (headless smoke tests).
  if (options.mute) {
    const silent = ctx.createGain();
    silent.gain.value = 0;
    graph.output.disconnect();
    graph.output.connect(silent).connect(ctx.destination);
  }
  // Built in the show page's order. The players' callbacks reach the machine through `core`, only once it exists.
  let core: EngineCore;
  const loader = new SongLoader(ctx);
  const holdMusic = new HoldMusic(graph, undefined, CHECK_FAIL_TRACK);
  holdMusic.onTrack = (mood, label) => core.show && core.run(core.show.holdTrack(mood, label));
  // The mixer channel and «back» history belong to the scene. The playlist supplies the shared shuffle.
  const setPlayer = (set: MusicSet, out: AudioNode = graph.vol[set]) => {
    const player = new IntervalPlayer(graph, { set, out });
    player.onTrack = (track, at) => core.show && core.run(core.show.intervalTrack(track, at, set));
    return player;
  };
  const sets: Record<MusicSet, IntervalPlayer> = { breaks: setPlayer('breaks'), pausa: setPlayer('pausa'), end: setPlayer('end') };
  const doorsPlayer = setPlayer('breaks', graph.vol.doors);
  const throwPlayer = new ThrowPlayer(graph);
  const chimePlayer = new ChimePlayer(graph);
  const drumRoll = new DrumRoll(graph);
  throwPlayer.onEnded = () => core.show && core.run(core.show.throwEnded());
  const stems = new StemStore(ctx);
  const signatures = new SignatureStore(ctx);
  const blends = new BlendStore(host.blendRenderer);
  const preverbs = new PreverbStore();
  const snippets = new SnippetStore(ctx);
  // A Check's full songs: one the round has decoded (or is decoding) already, else the Check's own small window, so its
  // reveals never evict the round's current, incoming or prefetched songs from `loader`.
  const checkSongs = new SongLoader(ctx);
  const checkPlayer = new CheckPlayer(graph, snippets, {
    get: (id) => loader.get(id) ?? checkSongs.get(id),
    ensure: (id) => (loader.entries.has(id) ? loader.ensure(id) : checkSongs.ensure(id)),
    retain: (ids) => checkSongs.retain(ids),
  }, FLOW.check);
  const winningLoop = new WinningLoop(graph);
  host.clock.extraLatencySec = graph.processingLatencySec;
  core = {
    host,
    options,
    ctx,
    graph,
    loader,
    checkSongs,
    holdMusic,
    sets,
    doorsPlayer,
    pauseBreaks: setPlayer('breaks', graph.vol.pauseBreaks),
    throwPlayer,
    chimePlayer,
    drumRoll,
    shuffleSound: new ShuffleSound(graph),
    stems,
    trio: new TrioStore(ctx, stems, loader),
    signatures,
    blends,
    preverbs,
    snippets,
    checkPlayer,
    winningLoop,
    testSnippets: new SnippetStore(ctx),
    drum: new DrumMotion<DrumCard>({ reducedMotion: options.reducedMotion }),
    bus: new Bus<ShowEvent>({ role: 'show' }),
    rt: { current: null, incoming: null, outgoing: null, tasks: [], wanted: new Set(), quietUntil: 0, lastState: null, catalog: new Map() },
    spinStats: new WeakMap(),
    journal: new LocalJournal(null),
    storagePrefix: 'mixer',
    show: null,
    spinCut: null,
    paused: null,
    soundCheck: null,
    lastVolumes: VOLUME_DEFAULTS,
    lastAutoSounds: AUTO_SOUNDS_DEFAULT,
    relayTestMode: false,
    run: (effects) => run(core, effects),
    drumChanged: () => drumChanged(core),
  };
  return core;
}
