// The playground's sound: one transition played by the show's own engine. The audio objects are the engine's core
// (runtime/core.ts), the plan is the planner's with the stores' inputs (audio/plan-inputs.ts), and the press and the
// landing run the engine's own effects (runtime/transitions.ts), drum ticks included. Only the machine is left out: A
// starts as it would be after landing on its hook, and the press comes when auto-advance would make it (trial.ts).
import { VOLUME_DEFAULTS, drumRandom, type PhaseName } from '@quina/protocol';
import { fakeOutOf } from '../../../../../packages/rules/drum-solver.ts';
import { Deck } from '../audio/deck.ts';
import { withInputs } from '../audio/plan-inputs.ts';
import { WasmBlendRenderer } from '../audio/stretch/wasm-renderer.ts';
import type { DecodedSong } from '../audio/loader.ts';
import { drumTick } from '../audio/synth/clicks.ts';
import type { AuditionAnalysis, AuditionHook } from '../audition/song-data.ts';
import { AudioClock } from '../clock.ts';
import { ENGINE } from '../config.ts';
import { planTransition, transitionCaps, trimDbFor, type Plan } from '../plan/planner.ts';
import { tempoMatch } from '../plan/tempo.ts';
import { deckTimeline } from '../plan/timeline.ts';
import { addTask, createCore, type DrumCard, type EngineCore } from '../runtime/core.ts';
import { drumEffect } from '../runtime/drum.ts';
import { apply } from '../runtime/effects.ts';
import { stopAll } from '../runtime/music.ts';
import { webStretchPool } from './stretch-pool.ts';
import { AFTER_LANDING_SEC, heardFrom, pressAfterLanding, tryRequest, type Ask, type Decoded, type LeadIn, type PairSong } from './trial.ts';
import type { PairFacts } from './types.ts';

/** A song of the pair: decoded, with the analysis its hook is in (review.ts withLanding). */
export interface Side extends PairSong {
  analysis: AuditionAnalysis;
  hook: AuditionHook;
}

/** One try: what was asked (the same seed plays the same transition again), and what to hear of it. */
export interface Take extends Ask {
  lead: LeadIn;
  ticks: boolean;
}

/** A try under way, in context seconds. */
export interface Playing {
  plan: Plan;
  /** A starts to sound here, at its song second `aFrom`. */
  startedAt: number;
  aFrom: number;
  pressAt: number;
  endsAt: number;
}

/** A try starts this far ahead: the deck starts before the plan is drawn, so only the call itself must fit in it. */
const START_AHEAD_SEC = 0.06;
/**
 * The spans of a song a try plays: as B from its build to after its landing, as A from its landing to the end of the
 * Spin (`afterPressSec` past Next). Nothing else of it is fetched.
 */
const SPAN = { beforeSec: 20, afterSec: 40, afterPressSec: 16 } as const;
/** A try cut short by the next one fades this fast (a key press must sound at once; 60 ms is still no click). */
const STOP_FADE_SEC = 0.06;
/** stopAll's end after its fade: the decks disposed 30 ms later, then the master back over 50 ms (runtime/music.ts). */
const STOP_SETTLE_MS = 90;
/** The drum's cards in a try: a round's second half. Only its ticks are heard. */
const DRUM_CARDS = 30;

export class TransitionLab {
  readonly ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  readonly clock = new AudioClock(this.ctx);
  readonly core: EngineCore;
  playing: Playing | null = null;
  onEnded: () => void = () => {};
  /** A span of a song came in (the pictures). */
  onFill: (buffer: AudioBuffer, from: number, to: number) => void = () => {};
  private ticks = true;
  private stopping: Promise<void> = Promise.resolve();
  private samples: Promise<unknown>;
  private readonly decoded: Decoded = {
    stems: (id) => this.core.stems.summary(id),
    signatures: (id) => this.core.signatures.summary(id),
    blend: (aSongId, hookId) => this.core.blends.summary(aSongId, hookId),
  };
  /** Each song's hook the stores were filled for: another one fills them again. */
  private readonly filledFor = new Map<number, string>();

  constructor() {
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
      blendRenderer: { render: async (request) => (await (renderer ??= webStretchPool().then((pool) => new WasmBlendRenderer(ctx, pool, analysisOf)))).render(request) },
      log: console,
      nowMs: () => Date.now(),
    }, { fresh: true, queue: null, journal: false, auto: false, pace: null, phase: null, cards: '', mute: false, reducedMotion: true },
    (core, effects) => effects.forEach((effect) => apply(core, effect)), () => {});
    this.samples = Promise.all([this.core.graph.loadSamples(ENGINE.fxSamples), this.core.blends.loadKeys()]);
    // The songs stream (audio/streamed-song.ts): a try waits only for the spans it plays, never for whole files.
    this.core.loader.stream = { onFill: (buffer, from, to) => this.onFill(buffer, from, to) };
    this.core.stems.windowed = true;
    setInterval(() => this.tick(), ENGINE.taskIntervalMs);
  }

  set volume(v: number) {
    this.core.graph.setVolumes({ ...VOLUME_DEFAULTS, master: v });
  }

  /** The songs to keep decoded (the pair, and the songs got ready ahead); the rest go. */
  keep(ids: readonly number[]): void {
    const { loader, stems, signatures, preverbs, blends } = this.core;
    for (const store of [loader, stems, signatures, preverbs, blends]) store.retain(ids);
    for (const id of [...this.filledFor.keys()]) if (!ids.includes(id)) this.filledFor.delete(id);
  }

  decode(id: number): Promise<DecodedSong> {
    return this.core.loader.ensure(id);
  }

  /** The song (streamed: its header), with the analysis its hook is in; another hook than last time empties what was cut round the old one. */
  private async loaded(side: Side): Promise<DecodedSong> {
    const { core } = this;
    const song = await core.loader.ensure(side.id);
    song.analysis = side.analysis;
    const key = `${side.hook.id}@${side.hook.downbeatSec}`;
    if (this.filledFor.get(side.id) !== key) {
      core.stems.songs.delete(side.id);
      core.stems.lanes.delete(side.id);
      core.preverbs.songs.delete(side.id);
      this.filledFor.set(side.id, key);
    }
    return song;
  }

  /** What a try of the song can play, as A or as B (SPAN); its pre-verb's excerpt is inside it. */
  private spans(side: Side): Promise<unknown> {
    const at = side.hook.downbeatSec;
    return this.core.loader.span(side.id, at - SPAN.beforeSec, at + SPAN.afterSec);
  }

  /**
   * What the engine has ready for a song by the time Next is pressed, whichever its partner (runtime/music.ts prefetch,
   * transitions.ts landed): its spans, its stems and Signatures, its pre-verbs, and its stem lanes as the song playing,
   * all side by side. Each store keeps what it made, so a song readied ahead (the session's next A and B) plays at once.
   */
  async warm(side: Side): Promise<void> {
    const { core } = this;
    const song = await this.loaded(side);
    const spans = this.spans(side);
    // The pre-verbs of the hook that plays only (the show renders every hook's; each render takes 100–200 ms here).
    const own = { ...side.analysis, hooks: side.analysis.hooks.filter((h) => h.id === side.hook.id) };
    await Promise.all([
      spans,
      core.signatures.ensure(side.id),
      core.stems.ensureLanes(side.id, side.hook.id, side.analysis),
      // The pre-verbs from the song's own sound once its spans are in, then from its voice once its stems are.
      Promise.all([spans.then(() => core.preverbs.ensure(side.id, own, song.buffer)), core.stems.ensure(side.id, side.analysis)])
        .then(() => core.preverbs.ensureVocals(side.id, own, (hookId) => core.stems.forHook(side.id, hookId))),
    ]);
  }

  /** B's bars stretched to A's tempo, when their tempos are near enough to mix (both decoded first: the renderer reads them). */
  async blend(a: Side, b: Side): Promise<void> {
    const match = tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm);
    if (match.pairClass === 'none') return;
    await Promise.all([this.loaded(a), this.loaded(b)]);
    await this.core.blends.prepare({
      aSongId: a.id, aBpm: a.analysis.tempo.bpm, aHookId: a.hook.id, bSongId: b.id, hookId: b.hook.id, beatsPerBar: b.analysis.tempo.beatsPerBar, tight: match.pairClass === 'tight',
    });
  }

  /** Whether the pair still has to stretch B to A's tempo (the one step that can take seconds). */
  blendPending(a: Side, b: Side): boolean {
    return tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm).pairClass !== 'none' && !this.core.blends.renders.get(`${a.id}:${b.hook.id}`)?.summary && !this.core.blends.renders.get(`${a.id}:${b.hook.id}`)?.error;
  }

  /**
   * Everything the pair needs, side by side: both songs warmed and B stretched to A's tempo. The stretch (Rubber Band,
   * a few seconds) is waited for only when asked: without it the plan simply leaves the Blends out.
   */
  async prepare(a: Side, b: Side, { waitForBlend = true } = {}): Promise<void> {
    const blend = this.blend(a, b);
    await Promise.all([this.samples, this.warm(a), this.warm(b), waitForBlend ? blend : null]);
  }

  /** What the prepared pair can play, and why not the rest. */
  facts(a: Side, b: Side, { phase, pace }: { phase: PhaseName; pace: number }): PairFacts {
    const { core } = this;
    const press = pressAfterLanding(a.analysis, a.hook, { phase, pace });
    const clock = { startCtx: 0, offset: a.hook.downbeatSec };
    const full = withInputs(core, tryRequest(a, b, { phase, pace, history: [], seed: 1, asked: null }, clock, press, this.decoded));
    const tl = full.A ? deckTimeline(a.analysis, clock, a.hook.downbeatIndex) : null;
    return {
      caps: transitionCaps(full.A, full.B, b.hook, tl).caps,
      aBpm: a.analysis.tempo.bpm,
      bBpm: b.analysis.tempo.bpm,
      pair: tempoMatch(a.analysis.tempo.bpm, b.analysis.tempo.bpm).pairClass,
      aParts: core.stems.laneSummary(a.id) != null,
      bParts: core.stems.summary(b.id)?.[b.hook.id] != null,
      blendError: core.blends.renders.get(`${a.id}:${b.hook.id}`)?.error ?? null,
    };
  }

  /**
   * Play a prepared pair, from a little before the press (or from A's landing) to a while after B lands.
   * @returns null when `wanted` says another try took its place meanwhile
   */
  async play(a: Side, b: Side, take: Take, cards: readonly DrumCard[], wanted: () => boolean): Promise<Playing | null> {
    const { core, ctx } = this;
    const press = pressAfterLanding(a.analysis, a.hook, take);
    const from = heardFrom(press, take.lead);
    // Usually in already (warm): a long press heard from A's landing may reach further.
    const [song] = await Promise.all([
      core.loader.span(a.id, a.hook.downbeatSec + from - 1, a.hook.downbeatSec + press + SPAN.afterPressSec),
      core.loader.span(b.id, b.hook.downbeatSec - SPAN.beforeSec, b.hook.downbeatSec + AFTER_LANDING_SEC + 2),
    ]);
    await ctx.resume();
    await this.stop();
    if (!wanted()) return null;
    const startedAt = ctx.currentTime + START_AHEAD_SEC;
    const aFrom = a.hook.downbeatSec + from;
    const pressAt = startedAt + press - from;
    // A as its landing left it (transitions.ts startTransition and landed).
    const deck = new Deck(core.graph, { songId: a.id, buffer: song.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
    deck.hookId = a.hook.id;
    deck.signatures = core.signatures.buffersFor(a.id);
    deck.lanes = core.stems.lanesFor(a.id);
    deck.start(startedAt, aFrom);
    if (from > 0) {
      deck.fader.gain.setValueAtTime(0, startedAt);
      deck.fader.gain.linearRampToValueAtTime(1, startedAt + 0.25);
    }
    core.rt.current = deck;
    const clock = { startCtx: deck.startCtx ?? startedAt, offset: deck.offset };
    const planned = planTransition(withInputs(core, tryRequest(a, b, take, clock, pressAt, this.decoded)));
    if ('error' in planned) {
      void this.stop();
      throw new Error('B has no hook that can be played');
    }
    const plan = planned;
    // The drum: A's card leaves and the Spin lands on B's, its ticks heard.
    core.drum.spin = null;
    core.drum.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === a.id)));
    this.ticks = take.ticks;
    const effect = {
      type: 'startTransition' as const, plan: { ...plan, seed: take.seed, reqId: null, targetPos: 1 }, fromHoldMusic: false,
      drum: { removeId: a.id, targetId: b.id, minLaps: 1, seed: take.seed, fakeOut: fakeOutOf({ seed: take.seed, phase: take.phase }) },
    };
    addTask(core, pressAt, () => {
      apply(core, effect);
      drumEffect(core.drum, effect, { audible: () => this.clock.audible(), cards: () => [], seed: () => take.seed });
    });
    addTask(core, plan.T, () => apply(core, { type: 'landed', planId: 'try', plan: effect.plan }));
    const endsAt = plan.T + AFTER_LANDING_SEC;
    addTask(core, endsAt, () => void this.stop(1.2).then(() => this.onEnded()));
    this.playing = { plan, startedAt, aFrom, pressAt, endsAt };
    return this.playing;
  }

  /** Resolves once the sound is gone and the buses are back, whoever asked first: the next try never starts under it. */
  stop(fadeSec = STOP_FADE_SEC): Promise<void> {
    const { core } = this;
    if (!this.playing && !core.rt.current) return this.stopping;
    this.playing = null;
    core.rt.tasks = [];
    core.drum.spin = null; // no more ticks
    stopAll(core, fadeSec);
    // stopAll's own end (the decks disposed, the buses and the master back) comes fadeSec and a little later.
    this.stopping = new Promise((resolve) => setTimeout(resolve, fadeSec * 1000 + STOP_SETTLE_MS));
    return this.stopping;
  }

  /** The engine's 25 ms loop (runtime/engine.ts tick), without the machine. */
  private tick(): void {
    const { core, ctx } = this;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    for (const t of core.drum.ticksDue(now)) if (this.ticks) drumTick(ctx, core.graph.drumBus, t.when, t.speed);
    const due = core.rt.tasks.filter((task) => task.at <= now);
    if (!due.length) return;
    core.rt.tasks = core.rt.tasks.filter((task) => task.at > now);
    for (const task of due) task.fn();
  }
}

/** The drum for a try: the pair and other songs of the repertoire, in an order drawn from the pair. */
export function drumCards(rows: readonly DrumCard[], a: number, b: number): DrumCard[] {
  const random = drumRandom(a * 1000 + b);
  const pair = rows.filter((r) => r.id === a || r.id === b);
  const others = rows.filter((r) => r.id !== a && r.id !== b).map((r) => ({ r, at: random() })).sort((x, y) => x.at - y.at).slice(0, DRUM_CARDS - pair.length).map(({ r }) => r);
  return [...pair, ...others].map((r) => ({ r, at: random() })).sort((x, y) => x.at - y.at).map(({ r }) => r);
}
