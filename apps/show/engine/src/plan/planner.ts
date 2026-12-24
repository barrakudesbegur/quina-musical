// The transition planner: a pure function from (analysis, deck state, phase, history) to a plan of
// timed events plus the landing time T. Only scheduler.ts touches Web Audio, so this runs in Node tests.
//
// Two shapes:
//  S1 "ride A, then land": T is one of A's downbeats; A's exit move ends at T (minus pickup and gap).
//  S2 "exit, bridge, land": A exits on its downbeat e; a build of N bars on B's grid fills [e, T],
//     so T = e + N·barB. B's timeline is the clock during the bridge, so the riser, roll and B's
//     low-passed Tease are phase-locked to the hook without any time-stretching.
// The Spin window (dMin, dTarget, dMax) comes from the Pace (pace.ts); the phase sets the effects.
import { EXITS, RECIPES, THEATRICAL, DEFAULT_WEIGHTS, NO_CAPS, familyGroup, ramp, set, sfx, SILENT, pick, eventStart } from './recipes.ts';
import { deckTimeline, hookGrid, dbToGain } from './timeline.ts';
import { pickHook } from './hooks.ts';
import { SPIN_LIMITS, spinWindow } from './pace.ts';
import { startBeats, startMaterial } from './starts.ts';
import type { LeaveMove } from './starts.ts';
import { carryBeat, grooveBed, plainBeat, planEntrance } from './entrance.ts';
import type { Entrance } from './entrance.ts';
import { compatible } from './keys.ts';
import { cutLine, finishLine, lineCost, voiceGoneAt } from './lines.ts';
import type { Lines } from './lines.ts';
import { chooseLanding, impactName, preverbEvent } from './landing.ts';
import type { ImpactKind } from './landing.ts';
import { gapChopSlices, ghostLayer, scratchMove } from './layers.ts';
import { freshNumber, freshWeights, memoryOf, recency } from './variety.ts';
import { weightedPick } from '../rng.ts';
import { ENTRANCE, LINES, PLANNER, LAYERING, MOVES, SIGNATURES, STARTS, STEMS, VARIETY, VOCALS } from '../config.ts';
import type { Analysis, Hook, SignatureKind } from '../analysis.ts';
import type { PhaseEffects, PhaseName } from '../config.ts';
import type { KeyInfo } from './keys.ts';
import type { SpinWindow } from './pace.ts';
import type { DeckClock, HookGrid, PhraseClass, Timeline } from './timeline.ts';
import type { BridgePattern } from './bridges.ts';
import type { LandingStyle } from './landing.ts';
import type { ChopSource, LayerName, RiffSource } from './layers.ts';
import type { Memory, Remembered } from './variety.ts';
import type {
  BlendLayer, Caps, ExitName, LanePart, LaneWindow, OutgoingDeck, PlanEvent, PreverbSource, Recipe, RecipeFamily, RecipeId, RecipeShape,
  RecipeVariant, SignatureEvent, StemBars, StemName,
} from './recipes.ts';

export const LOOKAHEAD_SEC = PLANNER.lookaheadSec;
const DECLICK_SEC = PLANNER.declickSec;
const AFTER_DUCK = PLANNER.afterDuckSec;
const PHRASE_COST = PLANNER.phraseCost;
const DRIFT_COST_PER_SEC = PLANNER.driftCostPerSec;
/** Most moves fade A over their last beat: its voice is gone half a beat before they end. */
const DEFAULT_VOICE_LEAD = (tl: Timeline, i: number): number => tl.beatAt(i) / 2;
/** Moves whose silence is the point: no beat is carried through their gap. */
const STOPS: ReadonlySet<RecipeFamily> = new Set(['stop', 'powerdown', 'pitch']);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** RECIPES by any string: phase weights and history entries may name a recipe that does not exist (yet). */
const RECIPE_LOOKUP: Readonly<Partial<Record<string, Recipe>>> = RECIPES;

/** The song that is playing when Next is pressed. */
export interface OutgoingSong {
  songId: number;
  analysis: Analysis;
  deck: DeckClock;
  landedDownbeatIndex?: number | null;
  /** Its approved Signatures whose audio is decoded (runtime SignatureStore). */
  signatures?: readonly SignatureSource[] | null;
  /** Its stem lanes (P1), decoded around the hook it landed on (runtime StemStore.laneSummary). */
  lanes?: LaneCoverage | null;
  /** Its stems' per-bar levels (data/stems `bars`), by downbeat index. */
  stemBars?: StemBars | null;
  /** Its sung sentences (data/stems `lines`): it finishes the one it's in. */
  lines?: Lines | null;
  /** Its hooks' keys, by hook id (data/keys). */
  keys?: Readonly<Record<string, KeyInfo>> | null;
}

/** The part of a song its decoded stem lanes cover, in song seconds, and the parts they can play. */
export interface LaneCoverage {
  fromSec: number;
  toSec: number;
  parts: readonly LanePart[];
}

/** An approved, decoded Signature as the planner sees it (analysis.ts SignatureMeta, without the audio). */
export interface SignatureSource {
  id: string;
  kind: SignatureKind;
  durationSec: number;
  /** Where its first downbeat (or a shout's attack) is in its file. */
  anchorSec: number;
  beats: number;
  bpm: number;
  gainDb: number;
}

/**
 * The song to land. `stems` lists, per hook id, the stems decoded around that hook (runtime StemStore);
 * `blend` is B's render stretched to A's tempo for one hook (runtime BlendStore), if ready.
 */
export interface IncomingSong {
  songId: number;
  analysis: Analysis;
  stems?: Readonly<Record<string, { readonly parts: readonly StemName[]; readonly groove?: boolean }>> | null;
  blend?: BlendSource | null;
  /** Its approved Signatures whose audio is decoded (runtime SignatureStore). */
  signatures?: readonly SignatureSource[] | null;
  /** Its stems' per-bar levels (data/stems `bars`), by downbeat index. */
  stemBars?: StemBars | null;
  /** Hook ids whose pre-verb swell is rendered (P3, runtime PreverbStore). */
  preverbs?: readonly string[] | null;
  /** Hook ids whose pre-verb is also rendered from the vocal stem (D12 from B's voice). */
  vocalPreverbs?: readonly string[] | null;
  /** Its hooks' keys, by hook id (data/keys). */
  keys?: Readonly<Record<string, KeyInfo>> | null;
  /** Its sung sentences (data/stems `lines`): a quick start may open with the one into its hook. */
  lines?: Lines | null;
}

/**
 * B's bars before a hook, stretched onto a constant grid at A's tempo (tools/prep/stretch.py). Times are in
 * the rendered file: `hookSec` is the hook downbeat, `barSec` the grid's bar. `bass` = B's bass may layer
 * too (tempos within ±4% and compatible keys); `vocals` = B's stretched voice is decoded and may sing over A
 * (D16: the same rule as the bass).
 */
export interface BlendSource {
  aSongId: number;
  hookId: string;
  toBpm: number;
  hookSec: number;
  firstDownbeatSec: number;
  barSec: number;
  bass: boolean;
  vocals?: boolean;
}

/**
 * P5: B starts at this rate and climbs exponentially to its own rate by `until` (D14's tape start, ending on the
 * pickup). The plan's `startCtx` and `offset` stay the clock B lands on (where it would be had it run at its
 * rate all along), so its hook still sounds at T; the Deck works out the real start offset.
 */
export interface PowerUp {
  from: number;
  until: number;
}

/** A landing candidate. `blend`: where B's stretched layer goes, for S3. */
export interface Candidate {
  T: number;
  i: number | null;
  /** A's bar where B lands (S2: the exit downbeat plus the bridge's bars); null without A. */
  land: number | null;
  e: number;
  phraseClass: PhraseClass | null;
  cost: number | null;
  lead: number;
  n: number;
  teaseBars: number;
  relaxed: boolean;
  blend: BlendLayer | null;
  /** It takes A's voice away in the middle of a sentence nothing can finish. */
  cuts: boolean;
}

/** The search stops at this landing: it cuts no sentence of A's, or only plain bars are left to look at. */
const goodEnough = (found: Candidate | null, phraseOnly: boolean): boolean => found != null && !(found.cuts && phraseOnly);

/** One sweep of the landing search: the Spin lengths it tries, and whether only phrase boundaries count. */
interface SearchPass {
  window: readonly [number, number];
  phraseOnly: boolean;
  /** True when the window is the Spin's limits rather than the Pace's. */
  relaxed: boolean;
  /** S2 bridge lengths: the Phase's, those up to the Phase's longest (a slower B's bars still reach A's
   * boundary in one), or any (1–4 bars). */
  bridges: 'phase' | 'shorter' | 'any';
}

/** How far A's real bars may drift from the render's constant grid over the blend. */
const MAX_BLEND_DRIFT_SEC = 0.03;

/**
 * What the planner remembers of an earlier landing, oldest first (show.ts keeps these, from `summarize`): the
 * song and hook it landed (hook rotation), and what it sounded like (plan/variety.ts, the rotation memory). Typed
 * loosely (string, not RecipeId) because the history is kept outside the planner.
 */
export interface PlanSummary extends Remembered {
  songId: number;
  hookId: string;
}

/** A plan's summary, typed by the transition vocabulary (what `summarize` returns). */
export interface PlanMemory extends PlanSummary {
  recipe: RecipeId;
  family: RecipeFamily;
  exit: ExitName | null;
}

/**
 * A successful plan: the landing time T, the recipe and its timed events, and how to start B.
 * Times are AudioContext seconds.
 */
export interface Plan {
  id: string | null;
  /** 'next' unless the caller says otherwise. */
  kind: string;
  recipe: RecipeId;
  recipeName: string;
  family: RecipeFamily;
  shape: RecipeShape;
  /** The exit move, for S2 recipes with A playing. */
  exit: ExitName | null;
  variant: RecipeVariant | null;
  phase: PhaseName;
  /** The press. */
  now: number;
  spinStart: number;
  /** The landing: B's hook downbeat sounds and the drum locks. */
  T: number;
  /** T − spinStart, the Spin's length. */
  D: number;
  window: { dMin: number; dTarget: number; dMax: number };
  /** Where A's move ends (S2: where the bridge starts). */
  exitAt: number;
  /** A's exit downbeat; null in the opener and FADE fallbacks. */
  exitIndex: number | null;
  /** A's bar where B lands, counted like A's downbeats (S2: exitIndex + bridgeBars); null without A. */
  landIndex: number | null;
  /** S2 bridge length in B's bars (0 for S1 and FADE). */
  bridgeBars: number;
  /** Silence before the pickup, in B's beats. */
  gapBeats: number;
  teaseBars: number;
  /** B's rise over its hook's lead-in: when it's first heard, and whether A still plays under it. */
  entrance: { from: number; kind: Entrance['kind'] } | null;
  /** How B is teased before landing, if it is. */
  teaseStyle: 'stems' | 'lpf' | null;
  /** The R8 layer, if any. */
  blend: { bars: number; bass: boolean; at: number; fileAt: number; toBpm: number } | null;
  /** The Signature layered into this transition, if any: B's call before it lands, or A's echoing out. */
  signature: { deck: 'A' | 'B'; id: string; at: number; rate: number } | null;
  /** The landing layer (plan/landing.ts). */
  landing: LandingStyle;
  /** The impact's samples by name ('dry' for a dry landing). */
  impact: string;
  /** Layers of B decorating the recipe (D9's Ghost Tease and its voice, D5's riff bed, a gap chop or scratch). */
  layers: readonly LayerName[];
  /** Where the landing sits in A's phrases (of `landIndex`). */
  phraseClass: PhraseClass | null;
  /** How much of A's sentence is lost, in seconds; null when it ends or is finished over the transition. */
  cutsLineSec?: number | null;
  /** Vocals across it (VOCALS): B's sudden vocal entry, or A's line answered by B's; null otherwise. */
  vocal?: 'entry' | 'callResponse' | null;
  /** True when no candidate fit the Pace window and SPIN_LIMITS was used. */
  relaxed: boolean;
  /** Null in the fallbacks. */
  cost: number | null;
  candidates: number;
  hook: { id: string; tag: string; downbeatSec: number; downbeatIndex: number; pickupSec: number; bar: number; beat: number };
  /** A quick start: how the music playing (no song) leaves, over `sec` from `at`; null when nothing plays, or in a build. */
  leave: { move: LeaveMove; at: number; sec: number } | null;
  /** Null when nothing was playing. */
  a: { songId: number; stopAt: number; exitStart: number } | null;
  b: { songId: number; startCtx: number; offset: number; rate: number; lead: number; trimDb: number; bpm: number; powerUp?: PowerUp | null };
  /** Sorted by start time. */
  events: PlanEvent[];
}

/** The planner could not plan: B has no usable hook. */
export interface PlanError {
  error: 'noHook';
}

/** What chooseRecipe weighs. */
export interface RecipeChoice {
  /** A is still sounding when the spin starts. */
  hasA: boolean;
  phase: PhaseEffects;
  history?: readonly PlanSummary[];
  rng: () => number;
  /** Used when implemented and possible (at runtime an unknown id is ignored). */
  override?: RecipeId | null;
  /** What this transition could layer (B's render, A's stem lanes, B's vocals); none when left out. */
  caps?: Caps;
  /** Factors on the Phase's weights for this pair (VOCALS: a sudden vocal entry, call and response). */
  factors?: Readonly<Record<string, number>> | null;
  /** Types the user turned down into this hook (Hook.avoid): never drawn. */
  avoid?: readonly string[];
}

/** What fills an S1 gap of at least a beat: D11's one-beat chop or D19's one-beat scratch. */
export type GapLayerKind = 'chop' | 'scratch';

/**
 * Variants a test or the audition page may force (never the show): the landing, R7's bridge, a recipe's variant,
 * the Ghost and its voice, the riff bed, a gap layer, the pre-verb's source. Each wins only when it is possible.
 */
export interface PlanForce {
  landing?: LandingStyle | null;
  /** What hits on the landing. */
  impact?: ImpactKind | null;
  /** Keep (true) or drop (false) an S1 or S3 move's riser, whatever the Phase's dress draws. */
  riser?: boolean | null;
  /** The exit move of an S2 recipe, when it is one of the recipe's exits. */
  exit?: ExitName | null;
  bridge?: BridgePattern | null;
  variant?: string | null;
  ghost?: boolean | null;
  ghostVoice?: boolean | null;
  riff?: boolean | null;
  gapLayer?: GapLayerKind | null;
  /** The silence before B, in its beats (the draw's otherwise). */
  gapBeats?: number | null;
  preverbSource?: PreverbSource | null;
}

/** What planTransition needs. */
export interface PlanRequest {
  /** AudioContext currentTime at the press. */
  now: number;
  /** The playing song, or null when nothing plays. */
  A: OutgoingSong | null;
  B: IncomingSong;
  /** A PHASES entry. */
  phase: PhaseEffects;
  /** From pace.ts spinWindow (default: a 14 s Pace). */
  spin?: SpinWindow | null;
  /**
   * With no song leaving (or one that has just run out): a quick start (plan/starts.ts) instead of the long build, and
   * the music that plays, to leave with a move: a track (a fail song, Pausa's) or the winner's song. Left out for a
   * round's first song.
   */
  quickStart?: { music: 'track' | 'song' | null } | null;
  /** Previous plans' summaries. */
  history?: readonly PlanSummary[];
  /** Seeded random. */
  rng: () => number;
  /** Force a recipe when it is implemented and possible. */
  recipeOverride?: RecipeId | null;
  /** Force variants (tests). */
  force?: PlanForce | null;
  /** Land this hook instead of picking one from `history` (the show gives it: its choice counts the whole Game's
   * landings, D643). */
  hookOverride?: Hook | null;
  /** Copied to the plan ('next' by default). */
  kind?: string;
  /** Copied to the plan. */
  id?: string | null;
}

// Loudness: hook LUFS → target. songs.json `volume` was the old player's manual loudness fix; stacking it
// on LUFS normalization double-compensates (YMCA is −7.9 LUFS with volume 1.77), so it is off by default.
/** @returns dB */
export function trimDbFor(analysis: Analysis, hook: Hook): number {
  const gain = hook.gainToTargetDb ?? analysis.loudness?.gainToTargetDb ?? 0;
  const volume = PLANNER.useLegacyVolume ? analysis.volume || 1 : 1;
  return clamp(gain, PLANNER.trimLimitsDb[0], PLANNER.trimLimitsDb[1]) + 20 * Math.log10(volume);
}

/** True when the recipe can play with what this transition has (an opener only plays S2 recipes). */
export function possible(recipe: Recipe, hasA: boolean, caps: Caps): boolean {
  if (!recipe.implemented || recipe.shape === 'S0' || (!hasA && recipe.shape !== 'S2') || (recipe.start && hasA)) return false;
  return recipe.needs?.(caps) ?? true;
}

/**
 * The recipe: the Phase's weights for what this transition can play, the recipes and families of the last
 * transitions turned down (plan/variety.ts), then the hard rules: never one family three times in a row, two
 * theatrical moves never back to back, a cooldown waits its turn. Without A (a build from silence) one of the
 * Phase's openers (VARIETY.openers), or of its quick starts (VARIETY.starts), under the same rules.
 */
export function chooseRecipe({ hasA, phase, history = [], rng, override = null, caps = NO_CAPS, factors = null, avoid = [] }: RecipeChoice): Recipe {
  const forced = override && RECIPES[override];
  if (forced && possible(forced, hasA, caps)) return forced;
  const memory = memoryOf(history);
  const families = memory.families.map((f) => (f == null ? f : familyGroup(f)));
  const last = history[history.length - 1];
  const lastTwo = history.slice(-2);
  const table = hasA ? phase.weights : caps.start ? VARIETY.starts[phase.name] : VARIETY.openers[phase.name];
  const many = Object.keys(table).length > 1;
  const weights: Partial<Record<RecipeId, number>> = {};
  for (const [id, w] of Object.entries(table)) {
    // The weights may name a recipe that does not exist (yet): the lookup can miss.
    const recipe = RECIPE_LOOKUP[id];
    if (!recipe || !possible(recipe, hasA, caps) || avoid.includes(id)) continue;
    let weight = w * (factors?.[id] ?? 1);
    if (recipe.start) weight *= recency(id, memory.starts, VARIETY.start);
    else if (many) weight *= recency(id, memory.recipes, VARIETY.recipe) * recency(familyGroup(recipe.family), families, VARIETY.family);
    if (many && id !== 'R10' && THEATRICAL.has(id) && last && THEATRICAL.has(last.recipe)) weight = 0;
    // Never one family (the spiral counts as an echo) three times in a row.
    if (many && lastTwo.length === 2 && lastTwo.every((h) => familyGroup(h.family) === familyGroup(recipe.family))) weight = 0;
    // A gimmick (D2) waits its turn.
    if (recipe.cooldown && history.slice(-recipe.cooldown).some((h) => h.recipe === id)) weight = 0;
    weights[recipe.id] = weight; // RECIPES are keyed by their id, so this is `id`, typed
  }
  if (!hasA) return RECIPES[weightedPick(weights, rng) ?? (caps.start ? 'E9' : phase.name === 'final' ? 'R10' : 'R7')];
  // DEFAULT_WEIGHTS are all positive, so a recipe is always drawn; with every one of them turned down, the Slam cut plays.
  const usual = Object.fromEntries(Object.entries(DEFAULT_WEIGHTS).filter(([id]) => !avoid.includes(id)));
  return RECIPES[weightedPick(weights, rng) ?? weightedPick<RecipeId>(usual, rng) ?? 'R1'];
}

/**
 * The exit move for an S2 recipe, the ways A left in the last transitions turned down (an R7 echo-out right
 * after R2's echo sounds like the same move).
 * @returns null when the recipe has no exit moves
 */
function chooseExit(recipe: Recipe, memory: Memory, rng: () => number): ExitName | null {
  if (!recipe.exits) return null;
  const weights: Partial<Record<ExitName, number>> = {};
  for (const x of recipe.exits) weights[x] = 1;
  return weightedPick(freshWeights<ExitName>(weights, memory.moves, VARIETY.move), rng) ?? pick(recipe.exits, rng);
}

/** Variants that say how A left (an S1 or S3 move's own exit), as `moveOf` reports them. */
const HEARD_VARIANTS: ReadonlySet<string> = new Set(['echo', 'wash', 'throw', 'vocalThrow', 'freeze', 'brake', 'spinback', 'stab']);

/**
 * How A left, as heard: the S2 exit; else the S1 or S3 move's exit when its variant names one (R8's echo or
 * wash, R5's brake or spinback, R2's freeze or vocal throw), else its family (gate, spiral, roll, hits…).
 * @returns null without A, unless a quick start's music left with a move
 */
export function moveOf(plan: Pick<Plan, 'a' | 'exit' | 'variant' | 'family' | 'leave'>): string | null {
  if (!plan.a) return plan.leave?.move ?? null;
  if (plan.exit) return plan.exit;
  const kind = plan.variant?.kind;
  if (kind && HEARD_VARIANTS.has(kind)) return kind === 'vocalThrow' ? 'throw' : kind;
  return plan.family;
}

/** The flavour of a plan's first riser: 'noise', or 'tone' (the synth's default adds a climbing saw); null without one. */
function riserOf(events: readonly PlanEvent[]): string | null {
  for (const e of events) if (e.kind === 'synth' && e.name === 'riser') return e.params.tone === false ? 'noise' : 'tone';
  return null;
}

/** What the planner remembers of a plan once it has landed (show.ts keeps these as its history). */
export function summarize(plan: Plan): PlanMemory {
  const start = RECIPES[plan.recipe].start != null; // no build to remember
  const s2 = plan.shape === 'S2' && !start;
  const pattern = plan.variant?.kind;
  const bars = plan.variant?.bars;
  return {
    recipe: plan.recipe,
    family: plan.family,
    exit: plan.exit,
    songId: plan.b.songId,
    hookId: plan.hook.id,
    move: moveOf(plan),
    landing: plan.landing,
    impact: plan.impact,
    riser: riserOf(plan.events),
    // R7 reports its bridge pattern; the other S2 builds play the classic roll.
    bridge: s2 ? (plan.recipe === 'R7' && typeof pattern === 'string' ? pattern : 'roll') : null,
    bridgeBars: s2 ? plan.bridgeBars : null,
    bars: !s2 && typeof bars === 'number' ? bars : null,
    gapBeats: plan.gapBeats,
    ...(start ? { start } : {}),
  };
}

/**
 * The Phase's dress over a recipe's events: an S1 or S3 move keeps its riser only when `keepRiser` (drawn at the
 * Phase's chance; early moves are mostly clean), and every riser sits at the Phase's level. An S2 build keeps
 * its riser, which is the build.
 */
function dress(events: readonly PlanEvent[], recipe: Recipe, phase: PhaseEffects, keepRiser: boolean, force: boolean | null): PlanEvent[] {
  const keep = recipe.shape === 'S2' || (force ?? keepRiser);
  const db = phase.dress.riserDb;
  return events.flatMap((e): PlanEvent[] => {
    if (e.kind !== 'synth' || e.name !== 'riser') return [e];
    if (!keep) return [];
    return db === 0 ? [e] : [{ ...e, params: { ...e.params, fromDb: e.params.fromDb + db, toDb: e.params.toDb + db } }];
  });
}

export function planTransition({ now, A, B, phase, spin = null, quickStart = null, history = [], rng, recipeOverride = null, hookOverride = null, kind = 'next', id = null, force = null }: PlanRequest): Plan | PlanError {
  const spinStart = now + LOOKAHEAD_SEC;
  const minStart = spinStart + AFTER_DUCK;
  let win = spin ?? spinWindow({ pace: 14, phase: phase.name });
  const hook = hookOverride || pickHook(B.analysis, phase, history, { minTailSec: Math.min(12, (win.slot ?? 14) + 2) });
  if (!hook) return { error: 'noHook' };
  const gB = hookGrid(B.analysis, hook);
  const hookPickup = clamp(hook.pickupSec || 0, 0, hook.downbeatSec);

  // A is usable only if it is still sounding when the spin starts.
  let tl: Timeline | null = null;
  if (A) {
    tl = deckTimeline(A.analysis, A.deck, A.landedDownbeatIndex);
    if (tl.posAt(spinStart) > tl.durationSec - 0.5) tl = null;
  }
  const duckLevel = dbToGain(phase.duckDb ?? -3);

  const { caps, blend, teaseStems } = transitionCaps(A, B, hook, tl);
  // No song leaving, mid-round: a quick start, whatever the Pace.
  if (!tl && quickStart) {
    win = { slot: win.slot, dTarget: STARTS.targetSec, dMin: STARTS.minSec, dMax: STARTS.maxSec };
    caps.start = startMaterial({ gB, hook, stems: B.stems?.[hook.id], bars: B.stemBars, lines: B.lines, leaveSec: quickStart.music ? STARTS.leaveSec.stop : STARTS.atOnceSec });
  }
  const aState: OutgoingDeck | null = tl ? { tl, level: duckLevel, bars: A?.stemBars ?? null, rate: A?.deck.rate ?? 1 } : null;
  const memory = memoryOf(history);
  // Vocals across the transition: B's singer comes in suddenly at its hook, or A's line is answered by B's.
  const vocal = tl && A ? vocalContext(A, B, hook, tl, spinStart + SPIN_LIMITS[0], spinStart + SPIN_LIMITS[1]) : null;
  const factors = vocal === 'entry' ? VOCALS.entryWeights : vocal === 'callResponse' ? VOCALS.callWeights : null;
  let recipe = chooseRecipe({ hasA: Boolean(tl), phase, history, rng, override: recipeOverride, caps, factors, avoid: hook.avoid });
  let exit = chooseExit(recipe, memory, rng);
  if (force?.exit && recipe.exits?.includes(force.exit)) exit = force.exit;
  // B's rise over its lead-in (plan/entrance.ts): over A's last bars, or on its own once A has left early enough.
  const leadInSec = Math.min(hook.leadInSec ?? 0, hook.downbeatSec, win.dMax * ENTRANCE.mostOfSpin);
  const beatA = tl && A ? A.analysis.tempo.barSecMedian / tl.bpb : 0;
  const leadInFor = (r: Recipe) => (STOPS.has(r.family) ? Math.min(leadInSec, ENTRANCE.afterStopBeats * gB.beat) : leadInSec);
  const entranceAt = (r: Recipe, T: number, floor: number, ownDrumsPlay = Boolean(r.start?.playsDrums)): Entrance | null => (r.shape === 'S3' || r.ownsEntrance ? null : planEntrance({
    leadInSec: leadInFor(r), T, floor, tempoRatio: r.shape === 'S1' && tl && A ? A.analysis.tempo.bpm / B.analysis.tempo.bpm : null, beatA, beatB: gB.beat, parts: teaseStems, ownDrumsPlay,
  }));
  /** How long before B's hook A must be gone and B stands alone: its pickup, or the lead-in it plays on its own grid. */
  const pickupFor = (r: Recipe): number => {
    const x = entranceAt(r, 0, -Infinity);
    return x ? Math.max(0, -x.aOutBy) : hookPickup;
  };
  // Silence before the hit, never when the pickup is long (the first syllable must not clip); some recipes
  // want at least a little (D2's crowd gap, D11's breath after the chops). It varies, away from the last gaps.
  const drawnGap = hookPickup > gB.beat ? 0 : freshNumber(vocal === 'entry' ? VOCALS.entryGapBeats : phase.gapBeats, memory.gaps, VARIETY.gap, rng);
  const gapBeatsFor = (r: Recipe) => (r.start || pickupFor(r) > gB.beat || (r.shape === 'S2' && entranceAt(r, 0, -Infinity)) ? 0 : roomFor(r, force?.gapBeats ?? Math.max(drawnGap, r.minGapBeats?.(phase.name) ?? 0)));
  /** B's lead-in covers the gap: never a silence longer than it, a hole before B is heard. */
  const roomFor = (r: Recipe, gap: number) => (r.shape === 'S1' && entranceAt(r, 0, -Infinity) ? Math.min(gap, (leadInFor(r) / gB.beat) * 0.75) : gap);
  // A Tease from B's own stems when they cover this hook; otherwise a low-passed one, less often.
  // A low-passed Tease is B itself: never with a lead-in, which is B itself too.
  const teaseChance = teaseStems?.includes('drums') ? phase.stemTease ?? phase.tease ?? 0 : leadInSec >= ENTRANCE.minSec ? 0 : phase.tease ?? 0;
  const leadFor = (r: Recipe, teaseBars: number) => clamp(Math.max(hookPickup, teaseBars * gB.bar, entranceAt(r, 0, -Infinity) ? leadInFor(r) : 0), 0, hook.downbeatSec);
  /** A's stem lanes cover [t0, t1]. */
  const lanesCover = (t0: number, t1: number) => Boolean(caps.aLanes && caps.aLanes.from <= t0 + 1e-9 && caps.aLanes.to >= t1 - 1e-9);

  let candidateCount = 0;
  // The landing goes on one of A's phrase boundaries (4 or 8 bars from the hook A landed on) when one is in
  // reach: first in the Pace's window, then anywhere in the Spin's limits (a manual Next waits up to 11 s for
  // one), and only then on a plain bar.
  const passes: readonly SearchPass[] = [
    { window: [win.dMin, win.dMax], phraseOnly: true, relaxed: false, bridges: 'phase' },
    { window: SPIN_LIMITS, phraseOnly: true, relaxed: true, bridges: 'shorter' },
    { window: [win.dMin, win.dMax], phraseOnly: false, relaxed: false, bridges: 'phase' },
    { window: SPIN_LIMITS, phraseOnly: false, relaxed: true, bridges: 'any' },
  ];
  // An S2 bridge as long as the last builds costs a little more, and every length gets a small random cost, so
  // the builds' lengths vary rather than follow the tempo alone.
  const bridgeJitter = [1, 2, 3, 4].map(() => VARIETY.bridgeBarsJitter * rng());
  const bridgeCost = (n: number) => (bridgeJitter[n - 1] ?? 0) +
    VARIETY.bridgeBarsCost.reduce((sum, c, k) => sum + (memory.bridgeBars[memory.bridgeBars.length - 1 - k] === n ? c : 0), 0);

  /** Call and response: a landing (or an S2 exit) right after a sung bar of A answers its line. */
  const aVocals = A?.stemBars?.vocals;
  const answers = (index: number) => (vocal === 'callResponse' && aVocals && (aVocals[index - 1] ?? -120) >= VOCALS.onDb ? VOCALS.callCost : 0);

  /** A landing whose move ends at `end` takes A's voice away about here, in A's own seconds, and may cut its sentence. */
  const cutsLine = (r: Recipe, x: ExitName | null, index: number, end: number, T: number): number => {
    if (!tl || !A?.lines) return 0;
    const gone = end - (r.voiceLeadSec ?? DEFAULT_VOICE_LEAD)(tl, index, x, phase.name);
    // A roll repeats the voice itself: nothing can sing on over it.
    const canFinish = (!STOPS.has(r.family) || r.aLaneParts?.includes('vocals')) && r.family !== 'roll' && x !== 'roll' && lanesCover(gone - LINES.takeOverSec, gone) && Boolean(caps.aLanes?.parts.includes('vocals'));
    return lineCost(A.lines, tl.posAt(gone), canFinish ? T - LINES.beforeLandingSec - gone : 0);
  };

  /** Where the sentence A is singing at `t` ends, when its voice alone can get there before B lands; `t` when it can't. */
  const sungTo = (T: number) => (t: number): number => {
    const line = tl && cutLine(A?.lines, tl.posAt(t));
    if (!line || !caps.aLanes?.parts.includes('vocals')) return t;
    const end = t + line.left / (A?.deck.rate ?? 1);
    return line.left <= LINES.finishSec && end <= T - LINES.beforeLandingSec && end + LINES.ringSec <= caps.aLanes.to ? end : t;
  };

  /**
   * The best landing for a recipe: S1 lands on one of A's downbeats; S2 bridges on B's grid; S3 blends
   * B's stretched bars under A's last bars and lands on an A downbeat. Recipes playing A's stem lanes land
   * only where the lanes cover their move.
   */
  function search(r: Recipe, x: ExitName | null): Candidate | null {
    if (!tl) return null;
    let found: Candidate | null = null;
    const gap = gapBeatsFor(r) * gB.beat;
    const pickup = pickupFor(r);
    if (r.shape === 'S1' || r.shape === 'S3') {
      const lead = leadFor(r, 0);
      for (const { window: [dMin, dMax], phraseOnly, relaxed } of passes) {
        for (const d of tl.downbeatsBetween(spinStart + dMin, spinStart + dMax)) {
          const phraseClass = tl.phraseClass(d.index);
          if (phraseOnly && phraseClass === 'bar') continue;
          const T = d.ctxTime;
          const gapStart = T - pickup - gap;
          if (T - lead - DECLICK_SEC < spinStart + 0.05) continue;
          if (tl.posAt(gapStart) > tl.durationSec - 0.25) continue;
          let blendAt: BlendLayer | null = null;
          if (r.shape === 'S3') {
            blendAt = blendStart(d.index, T);
            if (!blendAt) continue;
            // A leaves by an echo or a wash that ends with the gap's start: before a long pickup it would start before the Spin.
            if (gapStart - Math.max(EXITS.echo.lead(tl, d.index), EXITS.wash.lead(tl, d.index)) < minStart) continue;
            if (r.aLaneParts && !lanesCover(T - tl.barAt(d.index), gapStart + 0.1)) continue;
          } else {
            const aLead = r.aLeadSec(tl, d.index, null, phase.name);
            if (gapStart - aLead < minStart) continue;
            if (r.aLaneParts && !lanesCover(gapStart - aLead, gapStart + 0.1)) continue;
          }
          if (r.fits && aState && !r.fits(aState, d.index)) continue;
          candidateCount++;
          const line = cutsLine(r, x, d.index, gapStart, T);
          const cost = DRIFT_COST_PER_SEC * Math.abs(T - spinStart - win.dTarget) + PHRASE_COST[phraseClass] - answers(d.index) + line;
          if (!found || cost < (found.cost ?? Infinity)) found = { T, i: d.index, land: d.index, e: gapStart, phraseClass, cost, lead, n: 0, teaseBars: 0, relaxed, blend: blendAt, cuts: line >= LINES.cutCost };
        }
        // One that cuts A's sentence goes on looking at the phrase ends further on, never at plain bars for it.
        if (goodEnough(found, phraseOnly)) break;
      }
    } else if (r.shape === 'S2') {
      const wantsTease = rng() < teaseChance && !r.noTease;
      for (const { window: [dMin, dMax], phraseOnly, relaxed, bridges } of passes) {
        const lengths = bridges === 'phase' ? phase.bridgeBars : bridges === 'shorter' ? [1, 2, 3, 4].filter((n) => n <= Math.max(...phase.bridgeBars)) : [1, 2, 3, 4];
        const bridgeOptions = lengths.filter((n) => n >= (r.minBridgeBars ?? 0));
        for (const d of tl.downbeatsBetween(minStart, spinStart + dMax)) {
          const e = d.ctxTime;
          if (e - r.aLeadSec(tl, d.index, x, phase.name) < minStart) continue;
          if (tl.posAt(e) > tl.durationSec - 0.25) continue;
          for (const n of bridgeOptions) {
            // Best, B lands where A's bar `d.index + n` would have started: the bridge takes A's last bars and
            // the landing keeps A's phrases. Else A completes its phrase and the build comes after it (a B far
            // slower or faster than A cannot reach A's boundary in whole bars).
            const atLanding = tl.phraseClass(d.index + n);
            const phraseClass = atLanding !== 'bar' ? atLanding : tl.phraseClass(d.index);
            if (phraseOnly && phraseClass === 'bar') continue;
            const T = e + n * gB.bar;
            const D = T - spinStart;
            if (D < dMin || D > dMax) continue;
            const gapStart = T - pickup - gap;
            if (gapStart - e < 0.5) continue;
            const teaseBars = wantsTease ? n : 0;
            const lead = leadFor(r, teaseBars);
            if (T - lead - DECLICK_SEC < spinStart + 0.05) continue;
            candidateCount++;
            const line = cutsLine(r, x, d.index, e, T);
            const cost = DRIFT_COST_PER_SEC * Math.abs(D - win.dTarget) + PHRASE_COST[phraseClass] + bridgeCost(n) + (atLanding === 'bar' ? PLANNER.phraseAtExitCost : 0) - answers(d.index) + line;
            if (!found || cost < (found.cost ?? Infinity)) found = { T, i: d.index, land: d.index + n, e, phraseClass, cost, lead, n, teaseBars, relaxed, blend: null, cuts: line >= LINES.cutCost };
          }
        }
        // One that cuts A's sentence goes on looking at the phrase ends further on, never at plain bars for it.
        if (goodEnough(found, phraseOnly)) break;
      }
    }
    return found;
  }

  /**
   * Where B's stretched layer starts for a landing on A's downbeat `index` (at T): as many whole A bars
   * before T as the render holds, starting after the spin-start duck, with A's real bars matching the
   * render's constant grid (else the drums would flam).
   */
  function blendStart(index: number, T: number): BlendLayer | null {
    if (!blend || !tl || !A) return null;
    const downbeats = A.analysis.downbeats;
    const fileBars = Math.floor((blend.hookSec - blend.firstDownbeatSec) / blend.barSec + 1e-6);
    for (let k = Math.min(fileBars, LAYERING.renderBars); k >= LAYERING.minBars; k--) {
      if (index - k < 0) break;
      const at = tl.ctxAt(downbeats[index - k]);
      if (at < minStart) continue;
      if (Math.abs(T - at - k * blend.barSec) > MAX_BLEND_DRIFT_SEC) continue;
      return { at, fileAt: blend.hookSec - (T - at), bars: k, bass: blend.bass };
    }
    return null;
  }

  let best = search(recipe, exit);
  if (best?.cuts && !recipeOverride) {
    // The drawn type would cut A in the middle of a sentence: others are drawn until one lets it finish.
    const tried: string[] = [...(hook.avoid ?? []), recipe.id];
    for (let k = 0; k < LINES.otherTypes; k++) {
      const r = chooseRecipe({ hasA: true, phase, history, rng, caps, factors, avoid: tried });
      if (tried.includes(r.id)) break;
      tried.push(r.id);
      const x = chooseExit(r, memory, rng);
      const found = search(r, x);
      if (!found || found.cuts) continue;
      [recipe, exit, best] = [r, x, found];
      break;
    }
  }
  if (!best && tl) {
    // Nothing fits this recipe (e.g. A's bars are irregular here): another real move before the bare fade.
    const fallbacks: Recipe[] = [];
    if (recipe.shape === 'S3' || recipe.aLaneParts || recipe.minBridgeBars || recipe.fits) {
      fallbacks.push(chooseRecipe({ hasA: true, phase, history, rng, caps: { ...caps, blend: false, blendVocals: false, aLanes: null }, factors, avoid: hook.avoid }));
    }
    const usual = [RECIPES.R7, RECIPES.R2, RECIPES.R1];
    const liked = usual.filter((r) => !hook.avoid?.includes(r.id));
    fallbacks.push(...(liked.length ? liked : usual));
    for (const r of fallbacks) {
      if (r === recipe) continue;
      const x = chooseExit(r, memory, rng);
      const found = search(r, x);
      if (found) {
        recipe = r;
        exit = x;
        best = found;
        break;
      }
    }
  }
  const wantsTease = recipe.shape === 'S2' && rng() < teaseChance; // the opener's Tease

  let leave: Plan['leave'] = null;
  if (!best && caps.start && recipe.start) {
    // A quick start: nothing sets the clock, so the hook lands where the song's own beats (or its sentence) want it.
    exit = null;
    const { start } = recipe;
    const moves: readonly LeaveMove[] = quickStart?.music === 'song' && start.leave.some((m) => m !== 'rewind') ? ['stop'] : start.leave;
    const fresh = moves.filter((m) => m !== memory.leaves[memory.leaves.length - 1]);
    const move = pick(fresh.length ? fresh : moves, rng);
    if (quickStart?.music) leave = { move, at: spinStart, sec: STARTS.leaveSec[move] };
    const heardAfter = leave?.sec ?? STARTS.atOnceSec;
    const e = spinStart + heardAfter;
    // Cut dead, the start is heard half a second sooner: a longer one then, when the song has it.
    const own = startBeats(gB, heardAfter) * gB.beat;
    if (own <= Math.min(caps.start.runSec, hook.downbeatSec)) caps.start = { ...caps.start, spanSec: own };
    const span = start.spanSec?.(caps.start) ?? caps.start.spanSec;
    best = { T: e + span, i: null, land: null, e, phraseClass: null, cost: null, lead: start.runsIn ? span : leadFor(recipe, 0), n: Math.round((span / gB.bar) * 2) / 2, teaseBars: 0, relaxed: false, blend: null, cuts: false };
  } else if (!best && !tl) {
    // Opener (nothing playing): a build from silence on B's grid, ending at the target duration.
    if (recipe.shape !== 'S2') recipe = phase.name === 'final' ? RECIPES.R10 : RECIPES.R7;
    exit = null;
    const T = spinStart + win.dTarget;
    const n = clamp(Math.floor((win.dTarget - 0.4) / gB.bar), 1, 4);
    const e = Math.max(spinStart + 0.1, T - n * gB.bar);
    const teaseBars = wantsTease ? 1 : 0;
    best = { T, i: null, land: null, e, phraseClass: null, cost: null, lead: leadFor(recipe, teaseBars), n, teaseBars, relaxed: false, blend: null, cuts: false };
  } else if (!best) {
    // A has no usable downbeat in the window (near its end, no grid): fade it under a swell, then land.
    recipe = RECIPES.FADE;
    exit = null;
    const T = spinStart + win.dTarget;
    best = { T, i: null, land: null, e: T - pickupFor(recipe) - gapBeatsFor(recipe) * gB.beat, phraseClass: null, cost: null, lead: leadFor(recipe, 0), n: 0, teaseBars: 0, relaxed: false, blend: null, cuts: false };
  }

  const { T, i, e, n, teaseBars } = best;
  const gapBeats = gapBeatsFor(recipe);
  const pickup = pickupFor(recipe);
  const pickupAt = T - pickup;
  // A stem Tease plays B's own drums under the build: the lead-in then leaves them to it.
  const teasesDrums = recipe.shape === 'S2' && teaseBars > 0 && Boolean(teaseStems?.includes('drums'));
  // A start is heard for a moment before B rises over it.
  const entrance = entranceAt(recipe, T, recipe.start ? e + STARTS.alone * (T - e) : recipe.shape === 'S2' ? Math.max(e, spinStart + 0.05) : spinStart + 0.05, teasesDrums || Boolean(recipe.start?.playsDrums));
  const gapStart = pickupAt - gapBeats * gB.beat;
  const events: PlanEvent[] = [];
  let finishesLine = false;
  if (tl) events.push(ramp('A.gain', spinStart, spinStart + 0.4, 1, duckLevel, 'lin'));
  events.push(sfx('whoosh', spinStart, phase.dress.whooshDb));

  // The landing layer: the reverse cymbal, a dry landing, B's pre-verb (when it is rendered and A is cut low,
  // gone, or in a compatible key by then), or D14's tape start (B powering up inside a silent gap, never after a
  // low-passed Tease or under a Blend; most often after a stop).
  const keysMatch = keysAgree(A, B, hook);
  const runsIn = Boolean(recipe.start?.runsIn);
  const preverbFits = !entrance && !runsIn && Boolean(B.preverbs?.includes(hook.id)) &&
    (!tl || recipe.shape === 'S2' || gapBeats >= MOVES.preverb.clearGapBeats || Boolean(recipe.aClearsLows) || keysMatch);
  // A stem Tease plays from B's stems on B's clock, so B may still power up after it; a low-passed one plays B itself
  // (landB plays the stems when they hold the drums and more than a beat fits before the gap).
  const stemTease = teaseBars > 0 && Boolean(teaseStems?.includes('drums')) && gapStart - (T - best.lead) > gB.beat;
  const tapeRoom = recipe.shape === 'S3' || recipe.start || entrance || (teaseBars > 0 && !stemTease)
    ? 0
    : Math.min(gapBeats * gB.beat - 0.02, pickupAt - (tl ? minStart : spinStart + 0.1), hook.downbeatSec - pickup);
  const tapeBoost = ['stop', 'powerdown', 'hits'].includes(recipe.family) ? MOVES.tape.afterStop : 1;
  const lastOrchestra = history.findLastIndex((h) => h.impact?.includes('orchestra-hit'));
  const landing = chooseLanding({
    phase, rng, preverb: preverbFits, tape: tapeRoom >= MOVES.tape.minSec, tapeBoost, force: force?.landing ?? null,
    // The open landing filters B itself: never under a Blend (B's stretched layer is already in).
    open: recipe.shape !== 'S3' && !entrance && !runsIn,
    forceImpact: force?.impact ?? null, recent: { styles: memory.landings, impacts: memory.impacts },
    sinceOrchestra: lastOrchestra < 0 ? Infinity : history.length - lastOrchestra,
  });
  const vocalPreverb = Boolean(B.vocalPreverbs?.includes(hook.id)) && singsAtHook(B, hook);
  const preverbSource: PreverbSource = vocalPreverb ? (force?.preverbSource ?? (landing.style === 'preverb' && rng() < MOVES.preverb.vocalsChance ? 'vocals' : 'mix')) : 'mix';
  const preverb = landing.style === 'preverb'
    ? preverbEvent({ hookId: hook.id, pickupAt, minStart: tl ? minStart : spinStart + 0.1, gB, phase, rng, source: preverbSource })
    : null;
  if (landing.style === 'preverb' && !preverb) {
    // No room for the pre-verb: the Phase's lighter plain landing instead (early, dry without samples).
    const styles = MOVES.landing.weights[phase.name];
    landing.style = styles.dry >= styles.cymbal ? 'dry' : 'cymbal';
    if (landing.style === 'dry' && landing.impact === 'samples') Object.assign(landing, { impact: 'sub', samples: [] });
  }

  // Where B starts: a declick before its lead, or (tape) inside the gap with its rate climbing to the pickup.
  let lead: number;
  let powerUp: PowerUp | null = null;
  if (landing.style === 'tape') {
    const d = Math.min(pick(MOVES.tape.durSec, rng), tapeRoom);
    lead = pickup + d;
    powerUp = { from: MOVES.tape.fromRate, until: pickupAt };
  } else if (recipe.start?.powerUpSec && caps.start) {
    lead = best.lead;
    powerUp = { from: MOVES.tape.fromRate, until: T - lead + recipe.start.powerUpSec(caps.start) };
  } else {
    lead = best.lead + Math.min(DECLICK_SEC, Math.max(0, hook.downbeatSec - best.lead));
  }
  const bStart = T - lead;

  // D5: B's riff looping under R7's bridge, when it has an approved riff on its grid (never under a low-passed Tease).
  // Its draw is made for every riff host, so a plan that does not loop a riff is the same with or without Signatures.
  const riffDraw = recipe.riffHost ? rng() : 1;
  const riffSrc = recipe.riffHost ? riffSource(B, gB) : null;
  const riff = riffSrc && gapStart - e >= MOVES.riff.minBars * gB.bar && (teaseBars === 0 || stemTease) &&
    (force?.riff ?? riffDraw < MOVES.riff.chance[phase.name]) ? riffSrc : null;

  const built = recipe.build({
    A: aState, i, e, T, pickupAt, gapStart, bStart, teaseFrom: powerUp ? T - best.lead : bStart, tease: teaseBars > 0, teaseStems, gB, phase, rng,
    exit, blend: best.blend, minStart, aLanes: caps.aLanes, chop: caps.chop, riff, landing, memory, entrance, sungTo: sungTo(T),
    start: caps.start && recipe.start ? { material: caps.start, hookSec: hook.downbeatSec } : null,
    force: force ? { bridge: force.bridge ?? null, variant: force.variant ?? null } : null,
  });
  const teaseStyle = teaseBars > 0 ? (built.events.some((x) => x.kind === 'stems') ? 'stems' : 'lpf') : null;
  events.push(...dress(built.events, recipe, phase, rng() < phase.dress.riser, force?.riser ?? null));
  if (preverb) events.push(preverb);
  // A's sentence, finished by its voice alone when the move takes the song a little before its end.
  let cut: Plan['cutsLineSec'] = null;
  if (tl && A?.lines && aState) {
    const gone = voiceGoneAt(events, spinStart + 0.41, built.aStopAt ?? e);
    const line = cutLine(A.lines, tl.posAt(gone));
    if (line) {
      const until = sungTo(T)(gone);
      const finish = until > gone ? finishLine({ gone, until, level: aState.level, lanes: caps.aLanes, events }) : [];
      events.push(...finish);
      cut = finish.length ? null : line.left;
      if (finish.length) finishesLine = true;
    }
  }
  // The room keeps a beat: under a build, B's own drums (its bars before the hook, or the hook's groove looping when those
  // have none); through the gap of a move that ends on A's grid, A's drums alone. The stops keep their silence: it's the gag.
  const layers: LayerName[] = [...(built.layers ?? []), ...(finishesLine ? ['line' as const] : [])];
  if (recipe.shape === 'S2' && !riff && !teaseStyle && !recipe.noTease) {
    const from = Math.max(e, minStart);
    const bed = B.stems?.[hook.id]?.groove ? grooveBed({ from, T: pickupAt, hookSec: hook.downbeatSec, gB }) : null;
    events.push(...(bed ? [bed] : plainBeat({ from, T: pickupAt, gB })));
    layers.push(bed ? 'groove' : 'plainBeat');
  } else if (recipe.shape === 'S1' && aState && i != null && entrance?.kind !== 'handoff' && !STOPS.has(recipe.family)) {
    const beat = carryBeat({ from: gapStart, T: pickupAt, level: aState.level, lanes: caps.aLanes, bars: aState.bars, index: i });
    events.push(...beat);
    if (beat.length) layers.push('beat');
  }
  let usesBSignature = Boolean(built.usesBSignature);

  // A one-beat chop or scratch of B's first syllable in an S1 gap of at least a beat, after a move that leaves its
  // gap silent (not with the tape start or the pre-verb, which live in the gap too). A forced Ghost Tease (D9) keeps B's
  // voice for itself: no chop or scratch is drawn then, so a lucky draw can't crowd it out.
  let gapUsed = false;
  if (tl && recipe.shape === 'S1' && recipe.gapHost && caps.chop && !entrance && landing.style !== 'tape' && landing.style !== 'preverb' &&
    gapBeats >= MOVES.gapLayer.minGapBeats - 1e-9) {
    const kind = force?.gapLayer ?? (force?.ghost ? null : rng() < MOVES.gapLayer.chance[phase.name] ? weightedPick(MOVES.gapLayer.kinds, rng) : null);
    const chop = caps.chop;
    const layer = kind === 'chop'
      ? gapChopSlices({ source: chop, pickupAt, gB, phase: phase.name, signatureDb: phase.signatureDb, rng })
      : kind === 'scratch'
        ? scratchMove({ source: chop, pickupAt, from: pickupAt - gB.beat, beats: 1, gB, phase: phase.name, signatureDb: phase.signatureDb, rng })?.event ?? null
        : null;
    if (layer) {
      events.push(layer);
      layers.push(kind === 'chop' ? 'gapChop' : 'gapScratch');
      gapUsed = true;
      if (chop.from === 'signature') usesBSignature = true;
    }
  }

  // D9's Ghost Tease decorates moves that leave the reverb alone when B's vocals are decoded: A's last bars (S1),
  // or the bridge's last bars (S2, unless A washes out or B's riff is the bed). One voice of B at a time.
  const ghostFits = recipe.ghostHost && !entrance && !gapUsed && !layers.includes('riff') &&
    (recipe.shape === 'S1' ? tl != null && i != null : recipe.shape === 'S2' && exit !== 'wash');
  if (ghostFits && teaseStems?.includes('vocals')) {
    const wants = force?.ghost ?? rng() < MOVES.ghost.chance[phase.name];
    // B's stems start STEMS.leadSec before its hook: the ghost stays inside them.
    const stemsFrom = T - (hook.downbeatSec - Math.max(0, hook.downbeatSec - STEMS.leadSec)) + STEMS.laneMarginSec;
    const bar = recipe.shape === 'S1' && tl && i != null ? tl.barAt(i) : gB.bar;
    const from = recipe.shape === 'S2' ? Math.max(e, tl ? minStart : spinStart + 0.1) : minStart;
    const ghost = wants
      ? ghostLayer({
          T, pickupAt, gapStart, gB, bar, minStart: Math.max(from, stemsFrom), phase: phase.name, rng, keysMatch,
          voice: force?.ghostVoice ?? null,
        })
      : null;
    if (ghost) {
      events.push(...ghost.events);
      layers.push('ghost');
      if (ghost.voice) layers.push('ghostVoice');
    }
  }

  // A hard cut rings out: A's last beat in the reverb, over B's first ones, when nothing else plays in it.
  if (recipe.shape === 'S1' && recipe.ghostHost && aState && i != null && !layers.includes('ghost')) {
    const cfg = ENTRANCE.tail;
    const beat = aState.tl.beatAt(i);
    const outAt = Math.max(T, pickupAt) + cfg.outBeats * gB.beat;
    events.push(
      set('reverb.return', gapStart - beat, 1), ramp('A.reverbSend', gapStart - beat, gapStart - 0.02, 0, cfg.send, 'lin'), set('A.reverbSend', gapStart + 0.02, 0),
      ramp('reverb.return', Math.max(pickupAt, gapStart + 0.05), outAt, 1, SILENT, 'lin'), set('reverb.return', outAt + 1, 1),
    );
  }

  // B's Signature is cut where B itself starts with a tape start (it powers up in the gap).
  const signature = recipe.start ? null : signatureLayer({
    shape: recipe.id === 'FADE' ? 'S0' : recipe.shape, tl, A, B, gB, spinStart, e, T,
    pickupAt: entrance ? entrance.from : powerUp ? bStart : pickupAt, keysMatch, teased: teaseBars > 0, phase, rng, skipB: usesBSignature,
    chance: vocal === 'entry' ? Math.min(1, phase.signature * VOCALS.entrySignature) : phase.signature,
  });
  if (signature) events.push(signature);
  events.sort((x, y) => eventStart(x) - eventStart(y));
  // When A's exit move starts (after the spin-start duck): until then, a cancelled Spin can keep A.
  const aEvents = events.filter((x) => (('target' in x && x.target.startsWith('A.')) || ('deck' in x && x.deck === 'A')) && eventStart(x) > spinStart + 0.41);

  return {
    id,
    kind,
    recipe: recipe.id,
    recipeName: recipe.name,
    family: recipe.family,
    shape: recipe.shape,
    exit,
    variant: built.variant ?? null,
    phase: phase.name,
    now,
    spinStart,
    T,
    D: T - spinStart,
    window: { dMin: win.dMin, dTarget: win.dTarget, dMax: win.dMax },
    exitAt: e,
    exitIndex: i,
    landIndex: best.land,
    bridgeBars: n,
    gapBeats,
    teaseBars,
    entrance: entrance ? { from: entrance.from, kind: entrance.kind } : null,
    teaseStyle,
    // A candidate only gets a blend layer when B's render (`blend`) is there.
    blend: best.blend && blend ? { bars: best.blend.bars, bass: best.blend.bass, at: best.blend.at, fileAt: best.blend.fileAt, toBpm: blend.toBpm } : null,
    signature: signature ? { deck: signature.deck, id: signature.id, at: signature.at, rate: signature.rate } : null,
    landing: landing.style,
    impact: impactName(landing),
    layers,
    phraseClass: best.phraseClass,
    cutsLineSec: cut,
    vocal,
    relaxed: Boolean(best.relaxed),
    cost: best.cost,
    candidates: candidateCount,
    hook: {
      id: hook.id,
      tag: hook.tag,
      downbeatSec: hook.downbeatSec,
      downbeatIndex: hook.downbeatIndex,
      pickupSec: hookPickup,
      bar: gB.bar,
      beat: gB.beat,
    },
    leave,
    // tl is only set when A is.
    a: tl && A
      ? { songId: A.songId, stopAt: built.aStopAt ?? T + 0.05, exitStart: Math.min(built.aStopAt ?? T, ...aEvents.map(eventStart)) }
      : null,
    b: {
      songId: B.songId,
      startCtx: bStart,
      offset: hook.downbeatSec - lead,
      rate: 1,
      lead,
      trimDb: trimDbFor(B.analysis, hook),
      bpm: B.analysis.tempo?.bpm,
      powerUp,
    },
    events,
  };
}

/**
 * What this pair can layer at this hook (which recipes are possible: the transition playground asks too), with what it is
 * made of: B's stretched render, and the stems decoded around the hook. `tl`: A's clock, null when A is not sounding.
 */
export function transitionCaps(A: OutgoingSong | null, B: IncomingSong, hook: Hook, tl: Timeline | null): { caps: Caps; blend: BlendSource | null; teaseStems: readonly StemName[] | null } {
  // The beat-matched Blend needs B's stretched render for this hook at this A's tempo (runtime BlendStore).
  const blend = tl && A && B.blend && B.blend.hookId === hook.id && B.blend.aSongId === A.songId ? B.blend : null;
  const teaseStems = B.stems?.[hook.id]?.parts ?? null;
  const caps: Caps = {
    blend: Boolean(blend),
    aLanes: laneWindow(A, tl),
    chop: chopSource(B, hook, Math.min(hook.pickupSec || 0, hook.downbeatSec), teaseStems),
    blendVocals: Boolean(blend?.vocals) && singsBeforeHook(B, hook, teaseStems),
    start: null,
  };
  return { caps, blend, teaseStems };
}

/**
 * Where A's stem lanes may play, in context time: inside what is decoded (less a margin), and only while A runs
 * at rate 1 (a lane must stay sample-locked to A's main source).
 */
function laneWindow(A: OutgoingSong | null, tl: Timeline | null): LaneWindow | null {
  if (!A?.lanes || !tl || (A.deck.rate ?? 1) !== 1 || !A.lanes.parts.length) return null;
  const from = tl.ctxAt(A.lanes.fromSec + STEMS.laneMarginSec);
  const to = tl.ctxAt(A.lanes.toSec - STEMS.laneMarginSec);
  return to > from ? { from, to, parts: A.lanes.parts } : null;
}

/**
 * D11's grain: B must sing at its hook (its vocal stem is decoded there, and its vocals bar is loud enough when
 * known); the grain is the vocal stem from its pickup (Signatures are instrumental since the user's first listen).
 */
function chopSource(B: IncomingSong, hook: Hook, pickup: number, parts: readonly StemName[] | null): ChopSource | null {
  if (!parts?.includes('vocals')) return null;
  const vocalsDb = B.stemBars?.vocals?.[hook.downbeatIndex];
  if (vocalsDb != null && vocalsDb < MOVES.chop.minVocalsDb) return null;
  return { from: 'stem', offset: hook.downbeatSec - pickup };
}

/** B sings in the bars before its hook (D16's voice): its vocals bars when known, else its decoded stems there. */
function singsBeforeHook(B: IncomingSong, hook: Hook, parts: readonly StemName[] | null): boolean {
  const bars = B.stemBars?.vocals;
  if (!bars?.length) return Boolean(parts?.includes('vocals'));
  const before = bars.slice(Math.max(0, hook.downbeatIndex - STEMS.teaseBarsChecked), hook.downbeatIndex);
  return before.length > 0 && before.reduce((a, b) => a + b, 0) / before.length >= MOVES.acapella.minVocalsDb;
}

/** B sings at its hook (D12 from its voice): its vocals bar there when known; unknown counts as singing. */
function singsAtHook(B: IncomingSong, hook: Hook): boolean {
  const db = B.stemBars?.vocals?.[hook.downbeatIndex];
  return db == null || db >= MOVES.chop.minVocalsDb;
}

/**
 * D5's riff: B's first approved riff Signature that sits on B's grid at its hook with at most a slight resample
 * (SIGNATURES.maxRateShift), looped in whole bars of B.
 */
function riffSource(B: IncomingSong, gB: HookGrid): RiffSource | null {
  for (const s of B.signatures ?? []) {
    if (s.kind !== 'riff' || s.bpm <= 0) continue;
    const rate = 60 / gB.beat / s.bpm;
    const bars = Math.round(s.beats / gB.bpb);
    if (Math.abs(rate - 1) > SIGNATURES.maxRateShift || bars < 1) continue;
    return { id: s.id, anchorSec: s.anchorSec, durationSec: s.durationSec, bars, rate, gainDb: s.gainDb };
  }
  return null;
}

/**
 * Vocals across the transition (VOCALS): 'entry' when B's singer comes in suddenly at its hook (silent in the two
 * bars before, singing on the downbeat); 'callResponse' when B sings at its hook and A sings in the bars it may
 * leave in (from `from` to `to`, context time); null otherwise, or without the stems' bar levels.
 */
export function vocalContext(A: OutgoingSong, B: IncomingSong, hook: Hook, tl: Timeline, from: number, to: number): 'entry' | 'callResponse' | null {
  const b = B.stemBars?.vocals;
  if (!b) return null;
  const k = hook.downbeatIndex;
  if ((b[k] ?? -120) < VOCALS.onDb) return null;
  if (k >= 2 && Math.max(b[k - 1] ?? -120, b[k - 2] ?? -120) <= VOCALS.offDb) return 'entry';
  const a = A.stemBars?.vocals;
  const sung = a ? tl.downbeatsBetween(from, to).map((d) => a[d.index - 1] ?? -120) : [];
  return sung.length && sung.reduce((x, y) => x + y, 0) / sung.length >= VOCALS.onDb ? 'callResponse' : null;
}

/** A's landed hook and B's hook have compatible keys, confidently enough to layer melodic parts. Unknown counts as not. */
function keysAgree(A: OutgoingSong | null, B: IncomingSong, hook: Hook): boolean {
  if (!A?.keys || !B.keys) return false;
  const aHook = A.analysis.hooks.find((h) => h.downbeatIndex === A.landedDownbeatIndex);
  const aKey = aHook ? A.keys[aHook.id] : undefined;
  const bKey = B.keys[hook.id];
  return Boolean(aKey && bKey && compatible(aKey, bKey, { minConfidence: LAYERING.minKeyConfidence }));
}

/** What signatureLayer needs from planTransition. `shape` S0 means a fallback with no grid to place on. */
export interface SignatureArgs {
  shape: RecipeShape;
  tl: Timeline | null;
  A: OutgoingSong | null;
  B: IncomingSong;
  gB: { bar: number; beat: number };
  spinStart: number;
  /** S2: A's exit downbeat, where the bridge on B's grid starts; opener: the build's start. */
  e: number;
  /** The landing: B's hook downbeat. */
  T: number;
  /** Where B itself is first heard (its pickup, or its tape start): the Signature is faded out there. */
  pickupAt: number;
  /** A's and B's keys agree (a Signature over A needs it). */
  keysMatch: boolean;
  /** B is teased itself before it lands: its own build would double it. */
  teased: boolean;
  phase: PhaseEffects;
  rng: () => number;
  /** The recipe already plays one of B's Signatures (D5's riff bed). */
  skipB?: boolean;
  /** The chance of a Signature (default the Phase's; higher before a sudden vocal entry). */
  chance?: number;
}

/**
 * At most one approved Signature of B per transition (chance `phase.signature`): its intro riff, the build into
 * its chorus or its chorus's instrumental line, teased just before it lands (GLOSSARY: Signature; never a vocal
 * line, never after the landing). It ends on the landing, so its last bar runs into B's hook downbeat (a build is
 * B's own way into its chorus), and is faded out where B itself is first heard.
 * - On B's own grid over an S2 bridge or an opener build (resampled to B's tempo at its hook by at most
 *   SIGNATURES.maxRateShift), from the bridge's start at the earliest.
 * - Over A (S1, S3) only when it matches A's tempo within SIGNATURES.maxRateShift and the keys agree.
 * Never before the spin-start duck; when its head does not fit, it comes in later, as long as SIGNATURES.minFit
 * of it plays. A build is skipped when B is teased itself (the same bars twice). Draws from `rng` only when B has
 * Signatures, so plans without any are unchanged.
 */
export function signatureLayer({ shape, tl, A, B, gB, spinStart, e, T, pickupAt, keysMatch, teased, phase, rng, skipB = false, chance = phase.signature }: SignatureArgs): SignatureEvent | null {
  const sigs = skipB ? [] : B.signatures ?? [];
  if (shape === 'S0' || !sigs.length || !(rng() < chance)) return null;
  const minStart = spinStart + AFTER_DUCK;
  for (const s of shuffled(sigs, rng)) {
    if (s.bpm <= 0 || (teased && s.kind === 'build')) continue;
    const own = (s.beats * 60) / s.bpm; // its length at its own tempo
    // Its first downbeat: its last bar ends on the landing (over A, on A's own downbeat that many bars back).
    let at: number;
    const onB = shape === 'S2' || !tl || !A;
    if (onB) at = T - (own * gB.beat * s.bpm) / 60;
    else {
      if (!keysMatch) continue;
      const land = tl.downbeatsBetween(T - 1e-6, T + 1e-6)[0];
      const first = land ? A.analysis.downbeats[land.index - Math.round(s.beats / tl.bpb)] : undefined;
      if (first == null) continue;
      at = tl.ctxAt(first);
    }
    const length = T - at;
    const rate = own / length;
    if (!(length > 0) || Math.abs(rate - 1) > SIGNATURES.maxRateShift) continue;
    const startAt = at - s.anchorSec / rate;
    const from = Math.max(startAt, onB ? Math.max(minStart, e) : minStart);
    const until = Math.min(startAt + s.durationSec / rate, pickupAt);
    if (until - from < SIGNATURES.minFit * length) continue;
    return {
      kind: 'signature', deck: 'B', id: s.id, at, anchorSec: s.anchorSec, rate, gainDb: s.gainDb + phase.signatureDb, until, echo: 0,
      ...(from > startAt + 1e-9 ? { from } : {}),
    };
  }
  return null;
}

function shuffled<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export { SILENT, SPIN_LIMITS, eventStart };
