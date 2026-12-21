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
import { createCore, type DrumCard, type EngineCore } from '../runtime/core.ts';
import { drumEffect } from '../runtime/drum.ts';
import { apply } from '../runtime/effects.ts';
import { startTransition } from '../runtime/transitions.ts';
import { AudioGraph } from '../audio/graph.ts';
import { webStretchPool } from './stretch-pool.ts';
import { AFTER_LANDING_SEC, previewStart, pressAfterLanding, tryRequest, type Ask, type Decoded, type LeadIn, type PairSong } from './trial.ts';
import type { PairFacts } from './types.ts';

/** A song of the pair: decoded, with the analysis its hook is in (review.ts withLanding). */
export interface Side extends PairSong {
  analysis: AuditionAnalysis;
  hook: AuditionHook;
}

/** One try: what was asked (the same seed plays the same transition again), and what to hear of it. */
export interface Take extends Ask {
  lead: LeadIn;
  solo: boolean;
  ticks: boolean;
}

/** A try under way, in context seconds. */
export interface Playing {
  plan: Plan;
  buffer: AudioBuffer;
  solo: boolean;
  /** The rendered timeline starts on A’s hook. */
  startedAt: number;
  aFrom: number;
  pressAt: number;
  endsAt: number;
}

/**
 * The spans of a song a try plays: as B from its build to after its landing, as A from its landing to the end of the
 * Spin (`afterPressSec` past Next). Nothing else of it is fetched.
 */
const SPAN = { beforeSec: 20, afterSec: 40, afterPressSec: 16 } as const;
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
  private out = this.ctx.createGain();
  private source: AudioBufferSourceNode | null = null;
  private fade: GainNode | null = null;
  private started = 0;
  private offset = 0;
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
    }, { fresh: true, queue: null, journal: false, auto: false, pace: null, cards: '', mute: false, reducedMotion: true },
    (core, effects) => effects.forEach((effect) => apply(core, effect)), () => {});
    this.samples = Promise.all([this.core.graph.loadSamples(ENGINE.fxSamples), this.core.blends.loadKeys()]);
    // The songs stream (audio/streamed-song.ts): a try waits only for the spans it plays, never for whole files.
    this.core.loader.stream = { onFill: (buffer, from, to) => this.onFill(buffer, from, to) };
    this.core.stems.windowed = true;
    this.out.connect(ctx.destination);
    this.volume = 80;
  }

  set volume(v: number) {
    this.out.gain.setTargetAtTime(v / 100, this.ctx.currentTime, 0.01);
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

  /** Render the actual recipe once so a seek includes filter ramps, tails, rate changes and stems. */
  async play(a: Side, b: Side, take: Take, cards: readonly DrumCard[], wanted: () => boolean, reuse?: Plan): Promise<Playing | null> {
    const { core, ctx } = this;
    const pressAt = pressAfterLanding(a.analysis, a.hook, take);
    const aFrom = a.hook.downbeatSec;
    const [song] = await Promise.all([
      core.loader.span(a.id, aFrom - 1, aFrom + pressAt + SPAN.afterPressSec),
      core.loader.span(b.id, b.hook.downbeatSec - SPAN.beforeSec, b.hook.downbeatSec + AFTER_LANDING_SEC + 2),
      ctx.resume(),
    ]);
    if (!wanted()) return null;
    const clock = { startCtx: 0, offset: aFrom };
    const plan = reuse ?? planTransition(withInputs(core, tryRequest(a, b, take, clock, pressAt, this.decoded)));
    if ('error' in plan) throw new Error('B has no hook that can be played');
    const endsAt = plan.T + AFTER_LANDING_SEC;
    const offline = new OfflineAudioContext(2, Math.ceil(endsAt * ctx.sampleRate), ctx.sampleRate);
    const graph = new AudioGraph(offline, { processingLatencySec: 0.006 });
    graph.samples = core.graph.samples;
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    // Match the direct player's linear control. Avoid applying the live mix's extra headroom
    // and a second squared master fader to just one of the two listening modes.
    graph.headroom.gain.value = 1;
    graph.limiter.threshold.value = -1;
    let deck: Deck | null = null;
    if (!take.solo) {
      deck = new Deck(graph, { songId: a.id, buffer: song.buffer, analysis: a.analysis, trimDb: trimDbFor(a.analysis, a.hook) });
      deck.hookId = a.hook.id;
      deck.signatures = core.signatures.buffersFor(a.id);
      deck.lanes = core.stems.lanesFor(a.id);
      // frameAligned subtracts a tiny epsilon. Start one sample in, on the same song clock.
      deck.start(1 / offline.sampleRate, aFrom + 1 / offline.sampleRate);
    }
    const effect = {
      type: 'startTransition' as const,
      plan: { ...plan, seed: take.seed, reqId: null, targetPos: 1,
        events: take.solo ? plan.events.filter(e => e.kind !== 'sfx' && e.kind !== 'synth' && e.kind !== 'decoy') : plan.events },
      fromHoldMusic: false,
      drum: { removeId: a.id, targetId: b.id, minLaps: 1, seed: take.seed, fakeOut: fakeOutOf({ seed: take.seed, phase: take.phase }) },
    };
    // The runtime would fade a nearly finished A at the press. The offline clock is still at zero.
    if (!plan.a) deck?.fadeOut(0.8, pressAt);
    startTransition({ ...core, graph, rt: { ...core.rt, current: plan.a ? deck : null } }, effect);
    if (take.ticks && !take.solo) {
      core.drum.spin = null;
      core.drum.setCards(cards, Math.max(0, cards.findIndex((card) => card.id === a.id)));
      drumEffect(core.drum, effect, { audible: () => pressAt, cards: () => [], seed: () => take.seed });
      for (let t = pressAt; t <= plan.T; t += 0.025) {
        for (const tick of core.drum.ticksDue(t)) drumTick(offline, graph.drumBus, tick.when, tick.speed);
      }
    }
    const buffer = await offline.startRendering();
    if (!wanted()) return null;
    this.playing = { plan, buffer, startedAt: 0, aFrom, pressAt, endsAt, solo: take.solo };
    this.seek(previewStart(plan, take.lead, take.solo), true);
    return this.playing;
  }

  position(): number {
    return this.offset + (this.source ? Math.max(0, this.clock.audible() - this.started) : 0);
  }

  seek(seconds: number, play: boolean): void {
    const clip = this.playing;
    if (!clip) return;
    this.stop();
    this.offset = Math.max(0, Math.min(clip.endsAt - 0.05, seconds));
    if (!play) return;
    const source = this.ctx.createBufferSource();
    this.source = source;
    source.buffer = clip.buffer;
    const fade = this.ctx.createGain();
    this.fade = fade;
    source.connect(fade).connect(this.out);
    this.started = this.ctx.currentTime + 0.01;
    const end = this.started + clip.endsAt - this.offset;
    fade.gain.setValueAtTime(0, this.started);
    fade.gain.linearRampToValueAtTime(1, this.started + 0.005);
    fade.gain.setValueAtTime(1, Math.max(end - 0.3, this.started + 0.005));
    fade.gain.linearRampToValueAtTime(0, end);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = null;
      this.offset = 0;
      this.onEnded();
    };
    source.start(this.started, this.offset);
  }

  stop(): void {
    this.offset = this.position();
    if (this.source && this.fade) {
      const now = this.ctx.currentTime;
      const gain = this.fade.gain;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(now < this.started ? 0 : level, now);
      gain.linearRampToValueAtTime(0, now + 0.005);
      this.source.stop(now + 0.005);
    }
    this.fade = null;
    this.source = null;
  }
}

/** The drum for a try: the pair and other songs of the repertoire, in an order drawn from the pair. */
export function drumCards(rows: readonly DrumCard[], a: number, b: number): DrumCard[] {
  const random = drumRandom(a * 1000 + b);
  const pair = rows.filter((r) => r.id === a || r.id === b);
  const others = rows.filter((r) => r.id !== a && r.id !== b).map((r) => ({ r, at: random() })).sort((x, y) => x.at - y.at).slice(0, DRUM_CARDS - pair.length).map(({ r }) => r);
  return [...pair, ...others].map((r) => ({ r, at: random() })).sort((x, y) => x.at - y.at).map(({ r }) => r);
}
