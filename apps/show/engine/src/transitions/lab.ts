// The hook editor's transitions: each one planned by the show's planner and rendered by the show's own engine. The audio
// objects are the engine's core (runtime/core.ts), the plan takes the stores' inputs (audio/plan-inputs.ts), and the
// press and the landing run the engine's own effects (runtime/transitions.ts), drum ticks included. Only the machine is
// left out: A starts as it would be after landing on its hook, and the press comes when auto-advance would make it
// (trial.ts). A render is a finished piece of audio, so it starts the moment it is asked for.
import { VOLUME_DEFAULTS, drumRandom } from '@quina/protocol';
import { fakeOutOf } from '../../../../../packages/rules/drum-solver.ts';
import type { DueTick } from '../../../../../packages/rules/drum-motion.ts';
import { Deck } from '../audio/deck.ts';
import { AudioGraph } from '../audio/graph.ts';
import { withInputs } from '../audio/plan-inputs.ts';
import { WasmBlendRenderer } from '../audio/stretch/wasm-renderer.ts';
import type { DecodedSong, SongLoader } from '../audio/loader.ts';
import { drumTick } from '../audio/synth/clicks.ts';
import type { AuditionAnalysis, AuditionHook } from '../hooks/song-data.ts';
import { AudioClock } from '../clock.ts';
import { ENGINE } from '../config.ts';
import { planTransition, summarize, trimDbFor, type Plan, type PlanSummary } from '../plan/planner.ts';
import { tempoMatch } from '../plan/tempo.ts';
import { createCore, type DrumCard, type EngineCore, type Runtime } from '../runtime/core.ts';
import { drumEffect } from '../runtime/drum.ts';
import { apply } from '../runtime/effects.ts';
import { startTransition } from '../runtime/transitions.ts';
import { blocksOf, type Block } from './blocks.ts';
import { CHANNELS, measure, tapGraph, type Heard } from './heard.ts';
import { webStretchPool } from './stretch-pool.ts';
import { AFTER_LANDING_SEC, drawPlan, pressAfterLanding, previewStart, tryRequest, type Decoded, type Draw, type PairSong } from './trial.ts';

/** A song of the pair, with the analysis its hook is in (hooks/slots.ts withHook). */
export interface Side extends PairSong {
  title: string;
  analysis: AuditionAnalysis;
  hook: AuditionHook;
}

/** A rendered transition. Times are its plan's: A's landing on its hook is at 0. */
export interface Take {
  plan: Plan;
  summary: PlanSummary;
  a: { id: number; title: string; hookSec: number };
  /** Where B lands, in its own seconds. */
  hookSec: number;
  /** What to play, from `from` to `to`. */
  buffer: AudioBuffer;
  from: number;
  to: number;
  blocks: readonly Block[];
  heard: Heard;
  /** The drum's ticks, each with how fast it turns there (cards a second). */
  ticks: readonly DueTick[];
}

/** A repeat's Pace, in seconds: the most common gap of a night. */
const PACE_SEC = 14;
/** The seconds of a song a transition may play: as B before and after its landing, as A up to its own exit. */
const B_SPAN = { before: 20, after: AFTER_LANDING_SEC + 2 } as const;
const A_SPAN = { before: 1, after: 40 } as const;
/** The drum's cards in a try: a round's second half. Only its ticks are heard. */
const DRUM_CARDS = 30;
type Role = 'a' | 'b';

export class TransitionLab {
  readonly ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  readonly clock = new AudioClock(this.ctx);
  /** The songs on the drum. */
  cards: readonly DrumCard[] = [];
  private readonly core: EngineCore;
  private readonly samples: Promise<unknown>;
  private readonly decoded: Decoded = {
    stems: (id) => this.core.stems.summary(id),
    signatures: (id) => this.core.signatures.summary(id),
    blend: (aSongId, hookId) => this.core.blends.summary(aSongId, hookId),
  };
  /** Which hook, and as A or as B, each song's stores were filled for: another one fills them again. */
  private readonly filledFor = new Map<number, string>();

  /** `onFill`: some of a song's samples came in (the pictures). */
  constructor(onFill: (buffer: AudioBuffer, from: number, to: number) => void) {
    const { ctx } = this;
    let renderer: Promise<WasmBlendRenderer> | null = null;
    const analysisOf = async (id: number): Promise<unknown> => this.core.loader.get(id)?.analysis;
    this.core = createCore({
      ctx,
      clock: this.clock,
      processingLatencySec: 0.006, // Chrome's, as the show page's (hosts/browser.ts)
      storage: null,
      transport: { connected: false, connect() {}, send: () => false },
      // Rubber Band as the night's show process runs it, started with the first pair that can blend.
      blendRenderer: { render: async (request) => (await (renderer ??= webStretchPool().then((pool) => Object.assign(new WasmBlendRenderer(ctx, pool, analysisOf), { windowed: true })))).render(request) },
      log: console,
      nowMs: () => Date.now(),
    }, { fresh: true, queue: null, journal: false, auto: false, pace: null, cards: '', mute: false, reducedMotion: true },
    (core, effects) => effects.forEach((effect) => apply(core, effect)), () => {});
    this.samples = Promise.all([this.core.graph.loadSamples(ENGINE.fxSamples), this.core.blends.loadKeys()]);
    // The songs stream (audio/streamed-song.ts): a transition waits only for the seconds it plays, never for whole files.
    this.core.loader.stream = { onFill };
    this.core.stems.windowed = true;
    this.clock.extraLatencySec = 0; // a take is finished audio: nothing of the graph's own delay is added as it plays
  }

  /** The songs, shared with the editor: the open song is in memory once. */
  get songs(): SongLoader {
    return this.core.loader;
  }

  /** The songs to keep in memory; the rest go. */
  keep(ids: readonly number[]): void {
    const { loader, stems, signatures, preverbs, blends } = this.core;
    for (const store of [loader, stems, signatures, preverbs, blends]) store.retain(ids);
    for (const id of [...this.filledFor.keys()]) if (!ids.includes(id)) this.filledFor.delete(id);
  }

  /** What the engine has ready for a song by the time Next is pressed, as the song playing or as the one coming in. */
  private async warm(side: Side, role: Role): Promise<DecodedSong> {
    const { core } = this;
    const { id, hook } = side;
    const song = await core.loader.ensure(id);
    song.analysis = side.analysis;
    const key = `${role} ${hook.id}@${hook.downbeatSec}`;
    if (this.filledFor.get(id) !== key) {
      core.stems.songs.delete(id);
      core.stems.lanes.delete(id);
      core.preverbs.songs.delete(id);
      // A hook moved and derived again may come back under the same id.
      for (const render of [...core.blends.renders.keys()]) if (render.endsWith(`:${hook.id}`)) core.blends.renders.delete(render);
      this.filledFor.set(id, key);
    }
    // Only the hook that plays: the show readies every hook of a song, which would triple the wait here.
    const own = { ...side.analysis, hooks: [hook] };
    const span = role === 'a' ? A_SPAN : B_SPAN;
    const audio = core.loader.span(id, hook.downbeatSec - span.before, hook.downbeatSec + span.after);
    const stems = core.stems.ensure(id, own);
    await Promise.all([
      audio, stems, core.signatures.ensure(id),
      role === 'a'
        ? core.stems.ensureLanes(id, hook.id, own)
        : Promise.all([audio.then(() => core.preverbs.ensure(id, own, song.buffer)), stems]).then(() => core.preverbs.ensureVocals(id, own, (hookId) => core.stems.forHook(id, hookId))),
    ]);
    return song;
  }

  /** B's bars stretched to A's tempo, when the two are near enough to mix. Both songs are warm: the renderer reads them. */
  private async blend(a: Side, b: Side): Promise<void> {
    const match = tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm);
    if (match.pairClass === 'none') return;
    await this.core.blends.prepare({
      aSongId: a.id, aBpm: a.analysis.tempo.bpm, aHookId: a.hook.id, bSongId: b.id, hookId: b.hook.id, beatsPerBar: b.analysis.tempo.beatsPerBar, tight: match.pairClass === 'tight',
    });
  }

  /** `quick`: don't wait for the Blends, whose stretching is the one step that can take seconds. */
  async render(a: Side, b: Side, draw: Draw, { quick }: { quick: boolean }): Promise<Take> {
    const { core, ctx } = this;
    const [songA] = await Promise.all([this.warm(a, 'a'), this.warm(b, 'b'), this.samples]);
    if (!quick) await this.blend(a, b);
    const { phase, seed } = draw;
    const pressAt = pressAfterLanding(a.analysis, a.hook, { phase, pace: PACE_SEC });
    const aFrom = a.hook.downbeatSec;
    const plan = drawPlan((asked) => planTransition(withInputs(core, tryRequest(a, b, { asked, phase, pace: PACE_SEC, seed, history: draw.history }, { startCtx: 0, offset: aFrom }, pressAt, this.decoded))), draw.type);

    const to = plan.T + AFTER_LANDING_SEC;
    const from = previewStart(plan);
    const offline = new OfflineAudioContext(CHANNELS, Math.ceil(to * ctx.sampleRate), ctx.sampleRate);
    const graph = new AudioGraph(offline, { processingLatencySec: 0.006 });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    // As loud as the same song played on its own: without the live mix's headroom for the presenters' sliders.
    graph.headroom.gain.value = 1;
    graph.limiter.threshold.value = -1;
    const deck = new Deck(graph, { songId: a.id, buffer: songA.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
    deck.hookId = a.hook.id;
    deck.signatures = core.signatures.buffersFor(a.id);
    deck.lanes = core.stems.lanesFor(a.id);
    // frameAligned subtracts a tiny epsilon: start one sample in, on the same song clock.
    deck.start(1 / offline.sampleRate, aFrom + 1 / offline.sampleRate);
    const effect = {
      type: 'startTransition' as const,
      plan: { ...plan, seed, reqId: null, targetPos: 1 },
      fromHoldMusic: false,
      drum: { removeId: a.id, targetId: b.id, minLaps: 1, seed, fakeOut: fakeOutOf({ seed, phase, durationSec: plan.D }) },
    };
    // The runtime would fade a nearly finished A at the press. The offline clock is still at zero.
    if (!plan.a) deck.fadeOut(0.8, pressAt);
    const rt: Runtime = { ...core.rt, current: plan.a ? deck : null };
    startTransition({ ...core, graph, rt }, effect);
    tapGraph(graph, deck, rt.incoming);

    core.drum.spin = null;
    const cards = drumCards(this.cards, a.id, b.id);
    core.drum.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === a.id)));
    drumEffect(core.drum, effect, { audible: () => pressAt, cards: () => [], seed: () => seed });
    const ticks: DueTick[] = [];
    for (let t = pressAt; t <= plan.T; t += 0.025) ticks.push(...core.drum.ticksDue(t));
    for (const tick of ticks) drumTick(offline, graph.drumBus, tick.when, tick.speed);

    const rendered = await offline.startRendering();
    const sampleSec = (name: string): number => graph.samples.get(name)?.buffer.duration ?? 0.5;
    return {
      plan, summary: summarize(plan), a: { id: a.id, title: a.title, hookSec: a.hook.downbeatSec }, hookSec: b.hook.downbeatSec,
      buffer: this.mixOf(rendered, from), from, to, blocks: blocksOf(plan, sampleSec), heard: measure(rendered, from), ticks,
    };
  }

  /** The two channels of the mix alone, from the second it is heard from: all of a render worth keeping in memory. */
  private mixOf(rendered: AudioBuffer, from: number): AudioBuffer {
    const first = Math.round(from * rendered.sampleRate);
    const mix = this.ctx.createBuffer(2, rendered.length - first, rendered.sampleRate);
    for (const c of [0, 1]) mix.copyToChannel(rendered.getChannelData(c).subarray(first), c);
    return mix;
  }
}

/** The drum for a try: the pair and other songs of the repertoire, in an order drawn from the pair. */
function drumCards(songs: readonly DrumCard[], a: number, b: number): DrumCard[] {
  const random = drumRandom(a * 1000 + b);
  const shuffled = <T>(list: readonly T[]): T[] => list.map((x) => ({ x, at: random() })).sort((p, q) => p.at - q.at).map(({ x }) => x);
  const inPair = (card: DrumCard) => card.id === a || card.id === b;
  return shuffled([...songs.filter(inPair), ...shuffled(songs.filter((card) => !inPair(card))).slice(0, DRUM_CARDS - 2)]);
}
