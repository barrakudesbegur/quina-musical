// The landing tests (B11) and the DJ techniques' renders (docs/dj-techniques.md), shared by the Chrome page (test.ts) and
// the Node audio tests (tests/node-audio/landing.test.ts). Every case plans a transition with the real planner and
// renders it through the real graph, decks and scheduler in an OfflineAudioContext (a global), in three modes:
//  - landing: A is a DC level, B a tiny DC with one click at its hook; B's click must sound at T (±5 ms after
//    the limiter's fixed pre-delay) and A must leave no residual;
//  - mix: noise on both songs (and their stems) with every effect on: no NaN, peaks under +0.5 dBFS;
//  - silence: A is noise, B silent and disconnected (a scratch's needle noise is B's), the effect returns cut: A's
//    own path must be silent after its exit.
// Plus two primitive checks that need no relay: P1 with a lane rate (D15: a braking −lane still cancels its part)
// and the P3 pre-verb render's shape. The graph runs as the host's (GraphOptions: its limiter's look-ahead).
import { AudioGraph, type GraphOptions } from './audio/graph.ts';
import { Deck } from './audio/deck.ts';
import { applyPlan } from './audio/scheduler.ts';
import { preverbKey, renderPreverb } from './audio/preverb.ts';
import { planTransition } from './plan/planner.ts';
import { PHASES } from './plan/phases.ts';
import { seededRandom } from './rng.ts';
import { ANALYSIS_SCHEMA_VERSION, type Analysis } from './analysis.ts';
import { MOVES } from './config.ts';
import { renderSuspended } from './offline-render.ts';
import type { BlendSource, IncomingSong, OutgoingSong, PlanForce } from './plan/planner.ts';
import { RECIPES } from './plan/recipes.ts';
import type { RecipeId } from './plan/recipes.ts';
import type { StemSlices } from './audio/stems.ts';
import type { ExitName, PhaseName } from '@quina/protocol';

export const SR = 48000;
const SONG_SEC = 120;

/**
 * What a case gives the planner and the decks besides A and B: A's stem lanes, B's render (and its stretched
 * voice), B's vocals, B's build and riff Signatures, B's pre-verb (and its vocal one), agreeing keys.
 */
export interface Kit {
  lanes?: boolean;
  blend?: boolean;
  blendVocals?: boolean;
  vocals?: boolean;
  /** B's hook has drums to loop. */
  groove?: boolean;
  build?: boolean;
  riff?: boolean;
  preverb?: boolean;
  vocalPreverb?: boolean;
  keys?: boolean;
}

/** One render: A playing from its hook, Next pressed `pressOffset` s later, B's hook `pickupBeats` after its pickup. */
export interface RenderCase {
  label: string;
  recipe: RecipeId;
  phase: PhaseName;
  force?: PlanForce;
  kit?: Kit;
  bpmA: number;
  bpmB: number;
  pickupBeats: number;
  pressOffset: number;
}

export type Mode = 'landing' | 'mix' | 'silence';

/** One render's measurements. */
export interface RenderResult {
  label: string;
  mode: Mode;
  recipe: RecipeId;
  exit: ExitName | null;
  variant: string;
  landing: string;
  phase: PhaseName;
  bpm: string;
  pickupBeats: number;
  D: string;
  /** landing: B's click against T (ms, before the limiter's pre-delay is taken off). */
  clickErrorMs: number;
  /** landing: what is left of A after T; silence: A after its exit. */
  residual: number;
  peakDb: number;
  finite: boolean;
  /** The forced recipe or variant was played (it may fall back when it does not fit). */
  asForced: boolean;
  pass: boolean;
}

/** A primitive check (P1, P3). */
export interface CheckResult {
  name: string;
  pass: boolean;
  skipped: boolean;
  detail: string;
}

// A minimal analysis object with a steady grid: beats from 0, downbeats every bpb beats.
export function fakeAnalysis({ songId, bpm, seconds, hookBar, pickupBeats = 0 }: { songId: number; bpm: number; seconds: number; hookBar: number; pickupBeats?: number }): Analysis {
  const beat = 60 / bpm;
  const beats: number[] = [];
  for (let t = 0; t < seconds; t += beat) beats.push(Number(t.toFixed(6)));
  const downbeats = beats.filter((_, i) => i % 4 === 0);
  const hookDownbeat = downbeats[hookBar];
  return {
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    songId,
    title: `fake ${songId}`,
    artist: 'test',
    source: { durationSec: seconds, sampleRate: SR },
    tempo: { bpm, beatsPerBar: 4, barSecMedian: 4 * beat },
    beats,
    downbeats,
    hooks: [{ id: `${songId}-best-0`, tag: 'best', valid: true, downbeatSec: hookDownbeat, downbeatIndex: hookBar, pickupSec: pickupBeats * beat, barSecLocal: 4 * beat, gainToTargetDb: 0 }],
    loudness: { gainToTargetDb: 0 },
  };
}

export function buffer(ctx: BaseAudioContext, seconds: number, fill: (data: Float32Array) => void, channels = 1): AudioBuffer {
  const b = ctx.createBuffer(channels, Math.ceil(seconds * SR), SR);
  for (let c = 0; c < channels; c++) fill(b.getChannelData(c));
  return b;
}

export const noise = (level: number) => (d: Float32Array) => d.forEach((_, i) => (d[i] = (Math.random() * 2 - 1) * level));

/**
 * A song and its stems, stored at half scale like tools/prep/stems.py: mix = 2·(drums + bass + vocals) + other.
 * Landing mode uses DC levels (0.5 in all); the other modes noise.
 */
function songWithStems(ctx: BaseAudioContext, mode: Mode | 'quiet'): { mix: AudioBuffer; stems: StemSlices } {
  const level = mode === 'quiet' ? 0 : 1;
  const part = (dc: number, n: number) => buffer(ctx, SONG_SEC, (d) => (mode === 'landing' ? d.fill(dc) : noise(n * level)(d)));
  const drums = part(0.05, 0.08);
  const bass = part(0.05, 0.05);
  const vocals = part(0.1, 0.06);
  const mix = buffer(ctx, SONG_SEC, (d) => {
    const [a, b, c] = [drums, bass, vocals].map((x) => x.getChannelData(0));
    for (let i = 0; i < d.length; i++) d[i] = 2 * (a[i] + b[i] + c[i]) + (mode === 'landing' ? 0.1 : (Math.random() * 2 - 1) * 0.05 * level);
  });
  return { mix, stems: { buffers: { drums, bass, vocals }, startSec: 0, scale: 2 } };
}

export async function runCase(c: RenderCase, mode: Mode, graphOptions: GraphOptions): Promise<RenderResult> {
  const seconds = 24;
  const ctx = new OfflineAudioContext(1, SR * seconds, SR);
  const graph = new AudioGraph(ctx, graphOptions);
  if (mode !== 'mix') {
    // Measure B (or A) alone: no impacts, risers, rolls or whoosh, and a transparent limiter.
    graph.fxBus.gain.value = 0;
    graph.synthBus.gain.value = 0;
    graph.limiter.threshold.value = 0;
    graph.limiter.ratio.value = 1;
  }
  if (mode === 'silence') {
    // Only A's own path: the echo and the reverb carry its tails on purpose.
    graph.echo.ret.disconnect();
    graph.reverb.ret.disconnect();
  }
  const kit = c.kit ?? {};
  const A = fakeAnalysis({ songId: 1, bpm: c.bpmA, seconds: SONG_SEC, hookBar: 8 });
  const B = fakeAnalysis({ songId: 2, bpm: c.bpmB, seconds: SONG_SEC, hookBar: 16, pickupBeats: c.pickupBeats });
  const hook = B.hooks[0];
  const hookSample = Math.round(hook.downbeatSec * SR);
  const songA = songWithStems(ctx, mode);
  const songB = songWithStems(ctx, mode === 'silence' ? 'quiet' : mode === 'landing' ? 'landing' : 'mix');
  // B: a tiny DC with one click at its hook (landing), noise (mix) or nothing (silence). Its stems never click.
  const bufB = buffer(ctx, SONG_SEC, (d) => {
    if (mode === 'mix') noise(0.35)(d);
    else d.fill(mode === 'landing' ? 0.01 : 0);
  });
  if (mode === 'landing') bufB.getChannelData(0)[hookSample] = 0.9;
  const bStems = { ...songB.stems, buffers: { drums: songB.stems.buffers.drums, bass: songB.stems.buffers.bass, vocals: songB.stems.buffers.vocals } };

  // A has been playing from its hook since ctx time 0.5.
  const deckA = new Deck(graph, { songId: 1, buffer: songA.mix, analysis: A });
  deckA.start(0.5, A.hooks[0].downbeatSec);
  deckA.landedDownbeatIndex = 8;
  if (kit.lanes) deckA.lanes = songA.stems;
  const { startCtx, offset, rate } = deckA;
  if (startCtx == null) throw new Error('deck A did not start');
  const now = 0.5 + c.pressOffset;
  const keys = kit.keys ? { [A.hooks[0].id]: KEY, [hook.id]: KEY } : null;
  const aSong: OutgoingSong = {
    songId: 1, analysis: A, deck: { startCtx, offset, rate }, landedDownbeatIndex: 8,
    lanes: kit.lanes ? { fromSec: A.hooks[0].downbeatSec - 1, toSec: A.hooks[0].downbeatSec + 48, parts: ['drums', 'bass', 'vocals', 'other'] } : null,
    keys,
  };
  const barA = (4 * 60) / c.bpmA;
  const blend: BlendSource | null = kit.blend
    ? { aSongId: 1, hookId: hook.id, toBpm: c.bpmA, firstDownbeatSec: 0.1, hookSec: 0.1 + 8 * barA, barSec: barA, bass: true, vocals: Boolean(kit.blendVocals) }
    : null;
  const buildLength = (8 * 60) / c.bpmB + 0.03;
  const riffLength = (8 * 60) / c.bpmB + 0.05;
  const bSong: IncomingSong = {
    songId: 2, analysis: B, blend, keys,
    stems: kit.vocals ? { [hook.id]: { parts: ['drums', 'bass', 'vocals'], groove: Boolean(kit.groove), breaths: [{ sec: 3.1, sentence: true }] } } : null,
    signatures: [
      ...(kit.build ? [{ id: '2-build-0', kind: 'build', durationSec: buildLength, anchorSec: 0, beats: 8, bpm: c.bpmB, gainDb: -2 } as const] : []),
      ...(kit.riff ? [{ id: '2-riff-0', kind: 'riff', durationSec: riffLength, anchorSec: 0, beats: 8, bpm: c.bpmB, gainDb: -3 } as const] : []),
    ],
    preverbs: kit.preverb ? [hook.id] : null,
    vocalPreverbs: kit.vocalPreverb ? [hook.id] : null,
  };
  // A quick start has no A: it stops as Next is pressed.
  const quick = RECIPES[c.recipe].start != null;
  if (quick) deckA.stop(now);
  const plan = planTransition({ now, A: quick ? null : aSong, quickStart: quick ? { music: false } : null, B: bSong, phase: PHASES[c.phase], rng: seededRandom(7), recipeOverride: c.recipe, force: c.force ?? null });
  if ('error' in plan) throw new Error(`${c.label}: no plan (${plan.error})`);
  const deckB = new Deck(graph, { songId: 2, buffer: bufB, analysis: B, trimDb: 0 });
  deckB.fader.gain.value = 0;
  deckB.start(plan.b.startCtx, plan.b.offset, plan.b.rate, plan.b.powerUp ?? null);
  if (mode === 'silence') for (const out of [deckB.fader, deckB.stemOut, deckB.signatureOut]) out.disconnect();
  if (kit.vocals) deckB.stems = { ...bStems, parts: ['drums', 'bass', 'vocals'], groove: Boolean(kit.groove), breaths: [{ sec: 3.1, sentence: true }] };
  if (blend) {
    const render = (n: number) => buffer(ctx, blend.hookSec + 2 * barA, (d) => (mode === 'landing' ? d.fill(0.01) : noise(n * (mode === 'silence' ? 0 : 1))(d)));
    deckB.blend = { buffers: { drums: render(0.2), bass: render(0.15), vocals: render(0.12) }, scale: 1 };
  }
  // B's Signatures: a sine build and a riff of two bars of chords (silent in silence mode).
  const tone = (seconds: number, hz: number) => buffer(ctx, seconds, (d) => d.forEach((_, i) => (d[i] = mode === 'silence' ? 0 : 0.3 * Math.sin((2 * Math.PI * hz * i) / SR) * Math.min(1, i / 480))));
  deckB.signatures = new Map([...(kit.build ? [['2-build-0', tone(buildLength, 330)] as const] : []), ...(kit.riff ? [['2-riff-0', tone(riffLength, 220)] as const] : [])]);
  if (kit.preverb || kit.vocalPreverb) {
    // Rendered from B without its click, so the swell cannot be mistaken for the hook.
    const source = mode === 'landing' ? buffer(ctx, SONG_SEC, (d) => d.fill(0.01)) : bufB;
    const beat = 60 / c.bpmB;
    const cut = { fromSec: hook.downbeatSec - hook.pickupSec, durSec: beat, rt60: MOVES.preverb.rt60Bars * 4 * beat, fadeInSec: MOVES.preverb.fadeInSec };
    const renders = new Map<string, AudioBuffer>();
    if (kit.preverb) renders.set(preverbKey(hook.id), await renderPreverb(source, cut));
    if (kit.vocalPreverb) renders.set(preverbKey(hook.id, 'vocals'), await renderPreverb(songB.stems.buffers.vocals ?? source, { ...cut, gain: 2 }));
    deckB.preverbs = renders;
  }
  // Schedule at the plan's press time, like the live engine.
  const rendered = (await renderSuspended(ctx, [{
    at: now,
    run: () => {
      applyPlan(plan, { graph, decks: { A: deckA, B: deckB } });
      if (plan.a) deckA.stop(plan.a.stopAt);
    },
  }])).getChannelData(0);
  let peak = 0;
  let finite = true;
  for (let k = 0; k < rendered.length; k++) {
    const v = rendered[k];
    if (!Number.isFinite(v)) finite = false;
    else if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  const forcedRecipe = plan.recipe === c.recipe;
  // A forced variant shows as the plan's variant kind, as a flag or a detail of it (R4's pitchUp, D10's juggle,
  // R7's riff), or not at all for an exit's own variant (the spiral's direction under R7).
  const v = c.force?.variant;
  const forcedVariant = !v || plan.variant?.kind === v || plan.variant?.[v] === true || Object.values(plan.variant ?? {}).includes(v) ||
    (plan.recipe === 'R7' && (v === 'up' || v === 'down'));
  const forcedBridge = !c.force?.bridge || plan.variant?.kind === c.force.bridge;
  const forcedLanding = !c.force?.landing || plan.landing === c.force.landing;
  const forcedGhost = (!c.force?.ghost || plan.layers.includes('ghost')) && (!c.force?.ghostVoice || plan.layers.includes('ghostVoice'));
  const forcedExit = !c.force?.exit || plan.exit === c.force.exit;
  const forcedLayers = (!c.force?.riff || plan.layers.includes('riff')) &&
    (!c.force?.gapLayer || plan.layers.includes(c.force.gapLayer === 'chop' ? 'gapChop' : 'gapScratch')) &&
    (!c.force?.preverbSource || plan.events.some((e) => e.kind === 'preverb' && (e.source ?? 'mix') === c.force?.preverbSource));
  const result: RenderResult = {
    label: c.label, mode, recipe: plan.recipe, exit: plan.exit, variant: plan.variant ? String(plan.variant.kind) : '', landing: `${plan.landing}${plan.layers.length ? ` + ${plan.layers.join(', ')}` : ''}`,
    phase: c.phase, bpm: `${c.bpmA}→${c.bpmB}`, pickupBeats: c.pickupBeats, D: plan.D.toFixed(2),
    clickErrorMs: 0, residual: 0, peakDb: 20 * Math.log10(Math.max(peak, 1e-9)), finite,
    asForced: forcedRecipe && forcedVariant && forcedBridge && forcedLanding && forcedGhost && forcedExit && forcedLayers, pass: false,
  };
  const T = Math.round(plan.T * SR);
  if (mode === 'landing') {
    let clickAt = -1;
    let clickPeak = 0;
    for (let i = T - SR * 0.1; i < T + SR * 0.1; i++) {
      if (Math.abs(rendered[i]) > clickPeak) {
        clickPeak = Math.abs(rendered[i]);
        clickAt = i;
      }
    }
    // B's DC is removed by the deck's 20 Hz high-pass, so anything left is A or its echo.
    result.clickErrorMs = ((clickAt - T) / SR) * 1000;
    result.residual = maxAbs(rendered, T + Math.round(0.2 * SR), T + Math.round(0.4 * SR));
  } else if (mode === 'silence' && plan.a) {
    // A's own path from the end of its move (the gap, or the bridge's start) until after the landing. Where its drums carry
    // the beat through the gap (plan/entrance.ts), from the landing on.
    const silentAt = plan.layers.includes('beat') ? plan.T : plan.shape === 'S2' ? plan.exitAt : plan.T - plan.hook.pickupSec - plan.gapBeats * plan.hook.beat;
    const from = Math.round((Math.max(plan.a.stopAt, silentAt) + 0.03) * SR);
    result.residual = maxAbs(rendered, from, T + Math.round(0.5 * SR));
  }
  return result;
}

/** The largest |sample| in [from, to) (a loop: a spread of half a million samples overflows the call stack). */
export function maxAbs(data: Float32Array, from: number, to: number): number {
  let peak = 0;
  for (let k = Math.max(0, from); k < Math.min(data.length, to); k++) peak = Math.max(peak, Math.abs(data[k]));
  return peak;
}

/** Each case's own pass rule (the landing's needs the limiter's pre-delay, measured once). */
export function judge(r: RenderResult, latencyMs: number): boolean {
  if (!r.finite || !r.asForced) return false;
  if (r.mode === 'landing') return Math.abs(r.clickErrorMs - latencyMs) <= 5 && r.residual < 0.005;
  if (r.mode === 'silence') return r.residual < 0.001;
  return r.peakDb <= 0.5;
}

/** The render set: every recipe, each new technique per Phase, every variant, bridge, exit, landing and layer. */
export function renderSet(): RenderCase[] {
  const cases: RenderCase[] = [];
  const pairs: [number, number][] = [[128, 128], [96, 140], [150, 88]];
  const add = (label: string, recipe: RecipeId, phase: PhaseName, extra: Pick<RenderCase, 'force' | 'kit'> = {}, all = false, bpms: [number, number][] = pairs) => {
    for (const [bpmA, bpmB] of all ? bpms : bpms.slice(0, 1)) {
      for (const pickupBeats of [0, 1]) cases.push({ label, recipe, phase, bpmA, bpmB, pickupBeats, pressOffset: 3.3, ...extra });
    }
  };
  // The first recipes, as before (every tempo pair).
  for (const [recipe, phase] of [['R1', 'early'], ['R2', 'early'], ['R4', 'mid'], ['R5', 'early'], ['R6', 'early'], ['R7', 'late'], ['R10', 'final']] as const) add(recipe, recipe, phase, {}, true);
  // D1, D2, D3 in every Phase; D8 and D10 with A's stem lanes, D10 with B's render too; D11 with B's vocals.
  for (const phase of ['early', 'mid', 'late', 'final'] as const) {
    add(`D1 ${phase}`, 'D1', phase, {}, phase === 'mid');
    add(`D2 ${phase}`, 'D2', phase, {}, phase === 'late');
    add(`D3 ${phase}`, 'D3', phase, {}, phase === 'early');
    add(`D8 ${phase}`, 'D8', phase, { kit: { lanes: true } }, phase === 'late');
  }
  for (const variant of ['gate', 'pump', 'gatePump'] as const) add(`D1 ${variant}`, 'D1', 'mid', { force: { variant } });
  for (const variant of ['acapella', 'beat', 'drumsVoice'] as const) add(`D8 ${variant}`, 'D8', 'final', { kit: { lanes: true }, force: { variant } });
  const near: [number, number][] = [[128, 126], [100, 104]];
  add('D10', 'D10', 'mid', { kit: { lanes: true, blend: true } }, true, near);
  add('D10 juggle', 'D10', 'late', { kit: { lanes: true, blend: true }, force: { variant: 'juggle' } }, false, near);
  add('D10 throw', 'D10', 'mid', { kit: { lanes: true, blend: true }, force: { variant: 'throw' } }, false, near);
  add('D11 stem', 'D11', 'mid', { kit: { vocals: true } }, true);
  add('D11 with a build', 'D11', 'late', { kit: { vocals: true, build: true } });
  // Variants of the older recipes, R7's bridges and new exits, the landings and the Ghost.
  for (const variant of ['lpf', 'stab'] as const) add(`R1 ${variant}`, 'R1', 'early', { force: { variant } });
  add('R2 freeze', 'R2', 'mid', { force: { variant: 'freeze' } });
  add('R2 vocal throw', 'R2', 'mid', { kit: { lanes: true }, force: { variant: 'vocalThrow' } });
  for (const variant of ['triplet', 'pitchUp', 'lastBeat'] as const) add(`R4 ${variant}`, 'R4', 'mid', { force: { variant } });
  for (const variant of ['brake', 'spinback'] as const) add(`R5 ${variant}`, 'R5', 'late', { force: { variant } });
  for (const bridge of ['halftime', 'kickroll', 'clap'] as const) add(`R7 ${bridge}`, 'R7', 'mid', { force: { bridge } });
  add('R7 gate exit', 'R7', 'mid', { force: { exit: 'gate' } });
  add('R7 spiral exit', 'R7', 'late', { force: { exit: 'spiral', variant: 'up' } });
  add('R7 spiral-down exit', 'R7', 'late', { force: { exit: 'spiral', variant: 'down' } });
  add('dry landing', 'R1', 'early', { force: { landing: 'dry' } });
  add('pre-verb landing (S2)', 'R7', 'late', { kit: { preverb: true }, force: { landing: 'preverb' } }, true);
  add('pre-verb landing (S1)', 'D3', 'mid', { kit: { preverb: true }, force: { landing: 'preverb' } });
  add('D9 ghost', 'R2', 'mid', { kit: { vocals: true }, force: { ghost: true } }, true);
  add('D9 ghost on D1', 'D1', 'late', { kit: { vocals: true }, force: { ghost: true } });
  // The second batch: D6, D7, D15, D16, D19 in their Phases and variants; D5's riff bed; D14's tape start; the gap
  // layers; the ghost on a bridge and its voice; D12 from B's voice.
  // D6 needs three of B's bars of bridge: at 88 BPM that is longer than a 14 s Pace's Spin (the planner falls back).
  const fakePairs: [number, number][] = [[128, 128], [96, 140]];
  for (const phase of ['late', 'final'] as const) add(`D6 ${phase}`, 'D6', phase, { kit: { vocals: true } }, phase === 'late', fakePairs);
  for (const variant of ['drums', 'comedy', 'kicks'] as const) add(`D6 ${variant}`, 'D6', 'late', { kit: { vocals: true }, force: { variant } });
  for (const phase of ['mid', 'late'] as const) add(`D7 ${phase}`, 'D7', phase, { force: { variant: 'plain' } }, phase === 'mid');
  add('D7 gate', 'D7', 'late', { force: { variant: 'gate' } }, true);
  for (const phase of ['mid', 'late', 'final'] as const) add(`D15 ${phase}`, 'D15', phase, { kit: { lanes: true } }, phase === 'late');
  for (const phase of ['mid', 'late', 'final'] as const) add(`D16 ${phase}`, 'D16', phase, { kit: { lanes: true, blend: true, blendVocals: true, vocals: true } }, phase === 'mid', near);
  // The quick starts, with no song leaving.
  add('E2', 'E2', 'mid', { kit: { vocals: true, groove: true } }, true);
  for (const id of ['E3', 'E4'] as const) add(id, id, 'mid', { kit: { vocals: true } }, true);
  for (const phase of ['mid', 'late', 'final'] as const) add(`D19 ${phase}`, 'D19', phase, { kit: { vocals: true } }, phase === 'late');
  for (const variant of ['baby', 'chirp', 'forward'] as const) add(`D19 ${variant}`, 'D19', 'late', { kit: { vocals: true, build: true }, force: { variant } });
  // Late always Teases: the riff bed plays over B's stem Tease (never under a low-passed B).
  for (const variant of ['dry', 'throw', 'gate'] as const) add(`D5 riff ${variant}`, 'R7', 'late', { kit: { riff: true, vocals: true }, force: { riff: true, variant } }, variant === 'dry');
  add('D14 tape after R5', 'R5', 'late', { force: { landing: 'tape', gapBeats: 1 } }, true);
  add('D14 tape after R10 (stem Tease)', 'R10', 'final', { kit: { vocals: true }, force: { landing: 'tape' } });
  add('D14 tape after D2', 'D2', 'final', { force: { landing: 'tape', gapBeats: 1 } });
  add('gap chop (D11 in S1)', 'R1', 'late', { kit: { vocals: true }, force: { gapLayer: 'chop', landing: 'cymbal', gapBeats: 1 } }, true);
  add('gap scratch (D19 in S1)', 'D3', 'final', { kit: { vocals: true, build: true }, force: { gapLayer: 'scratch', landing: 'cymbal' } });
  add('D9 ghost on a bridge', 'R7', 'late', { kit: { vocals: true }, force: { ghost: true, exit: 'echo' } });
  add('D9 ghost becomes a voice', 'R2', 'late', { kit: { vocals: true, keys: true }, force: { ghost: true, ghostVoice: true } });
  add('D12 from B\'s vocals', 'R7', 'late', { kit: { preverb: true, vocalPreverb: true, vocals: true }, force: { landing: 'preverb', preverbSource: 'vocals' } }, true);
  return cases;
}

/** A confident key, the same for both songs: their hooks agree (D9's voice). */
const KEY = { key: 'C', mode: 'major', camelot: '8B', confidence: 0.9 } as const;

/**
 * P1 with a lane rate (D15): a song whose mix is its voice alone brakes (its rate ramps to 0.02, as A.rate does),
 * and a −vocals lane with the same rate automation removes the voice: the braking mix must be silent. The lane
 * starts half a second before the brake, so the deck's filters have rung out the voice they held by then.
 */
export async function laneRateCheck(graphOptions: GraphOptions): Promise<CheckResult> {
  const name = 'P1 lane rate: a braking −lane cancels its part';
  try {
    const seconds = 3;
    const render = async (withLane: boolean) => {
      const ctx = new OfflineAudioContext(1, SR * seconds, SR);
      const graph = new AudioGraph(ctx, graphOptions);
      graph.limiter.threshold.value = 0;
      graph.limiter.ratio.value = 1;
      const vocals = buffer(ctx, 20, noise(0.1));
      const mix = buffer(ctx, 20, (d) => d.set(vocals.getChannelData(0).map((v) => 2 * v)));
      const deck = new Deck(graph, { songId: 9, buffer: mix, analysis: fakeAnalysis({ songId: 9, bpm: 120, seconds: 20, hookBar: 1 }) });
      deck.lanes = { buffers: { vocals }, startSec: 0, scale: 2 };
      deck.start(0.0123456, 5.4321);
      const brake = { t0: 1.0001, t1: 1.8, from: 1, to: 0.02, curve: 'lin' } as const;
      return (await renderSuspended(ctx, [{
        at: 0.5,
        run: () => {
          const param = deck.param('rate');
          param?.setValueAtTime(brake.from, brake.t0);
          param?.linearRampToValueAtTime(brake.to, brake.t1);
          if (withLane) deck.playLane({ part: 'vocals', at: brake.t0 - 0.5, until: 2.5, direct: [[brake.t0 - 0.5, -1]], rate: brake });
        },
      }])).getChannelData(0);
    };
    const plain = await render(false);
    const cancelled = await render(true);
    const span = [Math.round(1.0 * SR), Math.round(1.75 * SR)];
    const rms = (d: Float32Array) => Math.sqrt(d.slice(span[0], span[1]).reduce((s, v) => s + v * v, 0) / (span[1] - span[0]));
    const db = 20 * Math.log10(Math.max(rms(cancelled), 1e-12) / Math.max(rms(plain), 1e-12));
    return { name, pass: db < -60, skipped: false, detail: `the voice left in the mix while it brakes: ${db.toFixed(1)} dB` };
  } catch (error) {
    return { name, pass: false, skipped: false, detail: String(error) };
  }
}

/** P3: the pre-verb of a click swells into its end, finite, as long as the reverb. */
export async function preverbCheck(): Promise<CheckResult> {
  const ctx = new OfflineAudioContext(1, SR, SR);
  const source = buffer(ctx, 3, (d) => {
    d[Math.round(1 * SR)] = 0.9;
  }, 2);
  const rt60 = 1.5;
  const swell = await renderPreverb(source, { fromSec: 1, durSec: 0.5, rt60, fadeInSec: 0.02 });
  const data = swell.getChannelData(0);
  const tenth = Math.floor(data.length / 10);
  const rmsOf = (a: number, b: number) => Math.sqrt(data.slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
  const rise = 20 * Math.log10(rmsOf(data.length - tenth, data.length) / Math.max(rmsOf(0, tenth), 1e-12));
  const finite = data.every((v) => Number.isFinite(v));
  const lengthOk = data.length === Math.floor(SR * rt60 * 1.2);
  return { name: 'P3 pre-verb render', pass: finite && lengthOk && rise > 30, skipped: false, detail: `${data.length} frames, last tenth ${rise.toFixed(1)} dB over the first, finite ${finite}` };
}

export async function measureLimiterLatency(graphOptions: GraphOptions): Promise<number> {
  const ctx = new OfflineAudioContext(1, SR, SR);
  const graph = new AudioGraph(ctx, graphOptions);
  const src = ctx.createBufferSource();
  src.buffer = buffer(ctx, 0.5, (d) => (d[Math.round(0.1 * SR)] = 0.5));
  src.connect(graph.musicBus);
  src.start(0);
  const out = (await ctx.startRendering()).getChannelData(0);
  let at = 0;
  let peak = 0;
  out.forEach((v, i) => {
    if (Math.abs(v) > peak) {
      peak = Math.abs(v);
      at = i;
    }
  });
  return ((at - Math.round(0.1 * SR)) / SR) * 1000;
}
