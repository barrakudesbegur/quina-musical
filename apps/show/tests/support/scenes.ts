// The night's scenes rendered offline in Node, as the engine plays them (the one-day check's harness,
// docs/research/reports/node-engine.md, ported): the engine's graph, decks, stores, planner, scheduler, Check player
// and drum solver on real songs of the 2026 repertoire, wired as runtime/transitions.ts and the Check's effects do,
// minus the screens. A Blend (12 → 11, D10 forced, mid), a Spin with its ticks (26 → 50, early, 24 cards) and a Check
// (a ✓, a ✗ whose tape breaks, a ✓). The Blend's bars are rendered by the show process's own renderer (WebAssembly
// Rubber Band on its worker pool). Math.random is seeded per scene.
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { applyPlan } from '../../engine/src/audio/scheduler.ts';
import { SongLoader, type DecodedSong } from '../../engine/src/audio/loader.ts';
import { StemStore } from '../../engine/src/audio/stems.ts';
import { SignatureStore } from '../../engine/src/audio/signatures.ts';
import { BlendStore, type BlendRenderer } from '../../engine/src/audio/blend.ts';
import { PreverbStore } from '../../engine/src/audio/preverb.ts';
import { plannerWithInputs } from '../../engine/src/audio/plan-inputs.ts';
import { CheckPlayer, SnippetStore } from '../../engine/src/audio/check.ts';
import { drumTick } from '../../engine/src/audio/synth/clicks.ts';
import { PHASES } from '../../engine/src/plan/phases.ts';
import { solveSpin, tickTimes } from '../../../../packages/rules/drum-solver.ts';
import { seededRandom } from '../../engine/src/rng.ts';
import { ENGINE, FLOW } from '../../engine/src/config.ts';
import { renderSuspended, type SuspendStep } from '../../engine/src/offline-render.ts';
import type { TimedStep } from '../../engine/src/game/check.ts';
import type { RecipeId } from '../../engine/src/plan/recipes.ts';
import type { PhaseName } from '@quina/protocol';
import { NODE_GRAPH, SR, channelsOf, seedMathRandom } from './node-audio.ts';

/** What a transition scene leaves out (to measure one part of the graph alone). */
export interface SceneCuts {
  /** Only the drum's ticks reach the limiter (the songs, effect returns, synths and samples cut). */
  ticksOnly?: boolean;
}

export interface TransitionScene {
  channels: Float32Array[];
  /** The plan's numbers. */
  plan: { recipe: string; landing: string; T: number; D: number; spinStart: number; blendBars: number | null; layers: readonly string[] };
  /** The ticks the drum scheduled (context seconds). */
  ticks: number[];
  races: number;
}

interface Stores {
  graph: AudioGraph;
  loader: SongLoader;
  stems: StemStore;
  signatures: SignatureStore;
  blends: BlendStore;
  preverbs: PreverbStore;
  plan: ReturnType<typeof plannerWithInputs>;
}

/** The engine's stores on one context (runtime/core.ts), the Blend on `renderer`. */
async function stores(ctx: BaseAudioContext, renderer: BlendRenderer): Promise<Stores> {
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  const stems = new StemStore(ctx);
  const preverbs = new PreverbStore();
  const blends = new BlendStore(renderer);
  await Promise.all([graph.loadSamples(ENGINE.fxSamples), blends.loadKeys()]);
  return { graph, loader: new SongLoader(ctx), stems, signatures: new SignatureStore(ctx), blends, preverbs, plan: plannerWithInputs({ stems, preverbs, blends }) };
}

/** The engine's prefetch (runtime/music.ts): decoded, its Signatures, and for B its pre-verbs and stems. */
async function prefetch(s: Stores, id: number, incoming: boolean): Promise<DecodedSong> {
  const entry = await s.loader.ensure(id);
  await s.signatures.ensure(id);
  if (incoming) {
    await s.preverbs.ensure(id, entry.analysis, entry.buffer);
    await s.stems.ensure(id, entry.analysis);
    await s.preverbs.ensureVocals(id, entry.analysis, (hookId) => s.stems.forHook(id, hookId));
  }
  return entry;
}

interface TransitionOptions {
  aId: number;
  bId: number;
  recipe: RecipeId | null;
  phase: PhaseName;
  seed: number;
  /** B's bars stretched to A's tempo first (BlendStore.prepare on `renderer`). */
  blend: boolean;
  /** The drum's Spin: its cards, where it starts, where it lands, its solver's seed. */
  drum: { cards: number; from: number; target: number; seed: number } | null;
  renderer: BlendRenderer;
  cuts?: SceneCuts;
  /** Next is pressed this long after A started from its hook (at 0.5 s). */
  press?: number;
  /** The render goes on this long after the landing. */
  after?: number;
}

/** One render of a transition (a suspend refused throws SuspendRaced: renderWithSuspends renders it again). */
export async function transitionScene({ aId, bId, recipe, phase, seed, blend, drum, renderer, cuts = {}, press = 3.3, after = 5 }: TransitionOptions): Promise<Omit<TransitionScene, 'races'>> {
  const restore = seedMathRandom(seed);
  try {
    const maxSec = 0.5 + press + 28;
    const ctx = new OfflineAudioContext(2, Math.round(maxSec * SR), SR);
    const s = await stores(ctx, renderer);
    const a = await prefetch(s, aId, false);
    const b = await prefetch(s, bId, true);
    const aHook = a.analysis.hooks.find((h) => h.valid) ?? a.analysis.hooks[0];
    const bHook = b.analysis.hooks.find((h) => h.valid) ?? b.analysis.hooks[0];
    // A landed on its hook (the engine's landed()).
    const deckA = new Deck(s.graph, { songId: aId, buffer: a.buffer, analysis: a.analysis });
    deckA.start(0.5, aHook.downbeatSec);
    deckA.landedDownbeatIndex = aHook.downbeatIndex;
    deckA.hookId = aHook.id;
    deckA.lanes = await s.stems.ensureLanes(aId, aHook.id, a.analysis);
    deckA.signatures = s.signatures.buffersFor(aId);
    if (blend) await s.blends.prepare({ aSongId: aId, aBpm: a.analysis.tempo.bpm, aHookId: aHook.id, bSongId: bId, hookId: bHook.id, beatsPerBar: b.analysis.tempo.beatsPerBar ?? 4, tight: true });
    const blendSource = blend ? s.blends.summary(aId, bHook.id) : null;
    if (blend && !blendSource) throw new Error(`no Blend render for ${aId} → ${bId}/${bHook.id}: ${s.blends.renders.get(`${aId}:${bHook.id}`)?.error ?? 'none'}`);
    if (cuts.ticksOnly) {
      for (const node of [s.graph.musicBus, s.graph.synthBus, s.graph.fxBus, s.graph.echo.ret, s.graph.reverb.ret]) node.disconnect();
    }
    const now = 0.5 + press;
    const startCtx = deckA.startCtx;
    if (startCtx == null) throw new Error('deck A did not start');
    const plan = s.plan({
      now,
      A: { songId: aId, analysis: a.analysis, deck: { startCtx, offset: deckA.offset, rate: deckA.rate }, landedDownbeatIndex: deckA.landedDownbeatIndex, signatures: s.signatures.summary(aId) },
      B: { songId: bId, analysis: b.analysis, stems: s.stems.summary(bId), blend: blendSource, signatures: s.signatures.summary(bId) },
      hookOverride: blendSource ? bHook : null,
      phase: PHASES[phase],
      spin: null,
      history: [],
      rng: seededRandom(seed),
      recipeOverride: recipe,
      kind: 'next',
      id: 'scene-1',
    });
    if ('error' in plan) throw new Error(`no plan: ${plan.error}`);
    const ticks: number[] = [];
    const step: SuspendStep = {
      at: now,
      run: () => {
        // runtime/transitions.ts startTransition
        const deck = new Deck(s.graph, { songId: bId, buffer: b.buffer, analysis: b.analysis, trimDb: plan.b.trimDb });
        deck.fader.gain.value = 0;
        deck.start(plan.b.startCtx, plan.b.offset, plan.b.rate, plan.b.powerUp ?? null);
        deck.hookId = plan.hook.id;
        deck.stems = s.stems.forHook(bId, plan.hook.id);
        deck.signatures = s.signatures.buffersFor(bId);
        deck.blend = plan.blend && plan.a ? s.blends.forPair(plan.a.songId, plan.hook.id) : null;
        deck.preverbs = s.preverbs.buffersFor(bId);
        applyPlan(plan, { graph: s.graph, decks: { A: deckA, B: deck } });
        if (plan.a) deckA.stop(plan.a.stopAt);
        if (drum) {
          // The engine's ticks from the drum's Spin, at most one per 22 ms (packages/rules/drum-motion.ts ticksDue).
          const solution = solveSpin({ cardCount: drum.cards, fromIndex: drum.from, targetIndex: drum.target, durationSec: plan.D, isCalm: false, minLaps: 1, random: seededRandom(drum.seed) });
          let last = -1;
          for (const tick of tickTimes(solution)) {
            const when = plan.spinStart + tick.t;
            if (when - last < 0.022) continue;
            last = when;
            drumTick(ctx, s.graph.drumBus, when, tick.speed);
            ticks.push(when);
          }
        }
      },
    };
    const rendered = await renderSuspended(ctx, [step]);
    const length = Math.min(Math.round((plan.T + after) * SR), rendered.length);
    const channels = channelsOf(rendered).map((c) => c.slice(0, length));
    return {
      channels,
      plan: { recipe: plan.recipe, landing: plan.landing, T: plan.T, D: plan.D, spinStart: plan.spinStart, blendBars: plan.blend?.bars ?? null, layers: plan.layers },
      ticks,
    };
  } finally {
    restore();
  }
}

export const BLEND_SCENE = { aId: 12, bId: 11, recipe: 'D10', phase: 'mid', seed: 101, blend: true, drum: null } as const;
export const SPIN_SCENE = { aId: 26, bId: 50, recipe: null, phase: 'early', seed: 202, blend: false, drum: { cards: 24, from: 0, target: 9, seed: 31337 } } as const;

export interface CheckScene {
  channels: Float32Array[];
  steps: readonly TimedStep[];
  endAt: number;
}

/** A Check's steps: a ✓, a ✗ (its tape breaks after FLOW.check.missBreakAfterSec), a ✓, then the duck off. */
export const CHECK_STEPS: readonly TimedStep[] = [
  { songId: 12, landed: true, at: 0.6, durationSec: 2.5, sound: 'snippet' },
  { songId: 26, landed: false, at: 4.0, durationSec: 2.5, sound: 'miss' },
  { songId: 50, landed: true, at: 9.0, durationSec: 2.5, sound: 'snippet' },
];

/** The Check's reveals as the engine plays them: checkDuck, a reveal per step, the Check player's tick every 25 ms. */
export async function checkScene({ seed = 303, steps = CHECK_STEPS, endAt = 12.5 } = {}): Promise<CheckScene> {
  const restore = seedMathRandom(seed);
  try {
    const ctx = new OfflineAudioContext(2, Math.round((endAt + 1.5) * SR), SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    const loader = new SongLoader(ctx);
    const snippets = new SnippetStore(ctx);
    await snippets.loadIndex();
    for (const st of steps) {
      if (st.sound === 'still') continue;
      await loader.ensure(st.songId);
      await snippets.get(st.songId);
    }
    const player = new CheckPlayer(graph, snippets, { get: (id) => loader.get(id), ensure: (id) => loader.ensure(id), retain: () => {} }, FLOW.check);
    const lead = FLOW.check.revealLeadSec;
    const actions: SuspendStep[] = steps.map((st, i) => ({
      at: st.at - lead,
      run: async () => {
        if (i === 0) player.duck(true);
        const next = steps[i + 1];
        player.reveal('claim-1', st, next && next.sound !== 'still' ? next.songId : null);
        // What the reveal awaited (a decoded song already there) settles before the render goes on.
        for (let k = 0; k < 6; k++) await Promise.resolve();
      },
    }));
    actions.push({ at: endAt, run: () => player.duck(false) });
    const tickSec = ENGINE.taskIntervalMs / 1000;
    for (let t = tickSec; t < endAt + 1; t += tickSec) actions.push({ at: t, run: () => player.tick() });
    const rendered = await renderSuspended(ctx, actions);
    return { channels: channelsOf(rendered), steps, endAt };
  } finally {
    restore();
  }
}
