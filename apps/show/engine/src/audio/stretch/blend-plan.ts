// The Blend's plan, ported from tools/prep/stretch.py (section, find_hook, plan, the render's anchors and request
// block) and steps/tempo_match.py (choose_multiple): which bars of B, at which tempo multiple, where every source
// downbeat lands on A's constant grid, and the time map. Pure; the same numbers as Python's, operation for
// operation (tests/blend-plan.test.ts checks them against stretch.py on real songs).
import type { StemsMeta, StemWindow } from '../../analysis.ts';
import { round6, roundHalfEven } from './numeric.ts';

export const SAMPLE_RATE = 48000;
/** Pre- and post-roll, in beats. */
export const PAD_BEATS = 0.25;
/** Extra source cut around the section, and rendered around each sliced bar. */
export const CONTEXT_SEC = 0.25;
/** The most a direct stretch may change B's speed (tempo_match.MAX_STRETCH). */
export const MAX_STRETCH = 0.15;
const MULTIPLES = [1, 0.5, 2] as const;

/** A plan that can't be rendered: no such hook, no bar around it, or no tempo multiple within reach. */
export class BlendPlanError extends Error {}

/** The analysis fields the plan reads (tools/prep/analyze.py's data/analysis/<id>.json). */
export interface BlendAnalysis {
  songId: number;
  source: { durationSec: number };
  tempo: { bpm: number };
  beats: number[];
  downbeats: number[];
  /** Each downbeat's index in `beats`. */
  downbeatBeatIndex: number[];
  hooks: { id: string; downbeatIndex?: number | null; downbeatSec?: number }[];
}

type JsonObject = { readonly [key: string]: unknown };
const isRecord = (x: unknown): x is JsonObject => typeof x === 'object' && x !== null;
const isNumbers = (x: unknown): x is number[] => Array.isArray(x) && x.every((v) => typeof v === 'number' && Number.isFinite(v));

/** The analysis, typed, or an Error naming the field the plan can't use. */
export function checkBlendAnalysis(a: unknown): BlendAnalysis {
  const problem = !isRecord(a) ? 'not an object'
    : !Number.isInteger(a.songId) ? 'songId'
    : !isRecord(a.source) || typeof a.source.durationSec !== 'number' ? 'source.durationSec'
    : !isRecord(a.tempo) || typeof a.tempo.bpm !== 'number' ? 'tempo.bpm'
    : !isNumbers(a.beats) ? 'beats'
    : !isNumbers(a.downbeats) ? 'downbeats'
    : !isNumbers(a.downbeatBeatIndex) || a.downbeatBeatIndex.length !== a.downbeats.length ? 'downbeatBeatIndex'
    : !Array.isArray(a.hooks) || !a.hooks.every((h) => isRecord(h) && typeof h.id === 'string') ? 'hooks'
    : null;
  if (problem) throw new Error(`analysis ${isRecord(a) ? String(a.songId) : '?'}: ${problem}`);
  return a as unknown as BlendAnalysis; // every field the plan reads was checked above
}

export function findHook(analysis: BlendAnalysis, hookId: string): BlendAnalysis['hooks'][number] {
  const hook = analysis.hooks.find((h) => h.id === hookId);
  if (!hook) throw new BlendPlanError(`song ${analysis.songId} has no hook ${hookId} (hooks: ${analysis.hooks.map((h) => h.id).join(', ')})`);
  return hook;
}

/** The section's source downbeats (clamped to the song), their beat counts and local tempo (stretch.py section()). */
export interface Section {
  k0: number;
  k1: number;
  /** Bars before the hook, and after it, as clamped. */
  bars: number;
  afterBars: number;
  downbeats: number[];
  beatsPerBar: number[];
  totalBeats: number;
  localBpm: number;
  beats: number[];
}

export function section(analysis: BlendAnalysis, hook: BlendAnalysis['hooks'][number], bars: number, afterBars: number): Section {
  const { downbeats, downbeatBeatIndex: beatIndex, beats } = analysis;
  const k = hook.downbeatIndex;
  if (k == null) throw new BlendPlanError(`hook ${hook.id} has no downbeat`);
  const k0 = Math.max(0, k - bars);
  const k1 = Math.min(downbeats.length - 1, k + afterBars);
  if (k1 - k0 < 1) throw new BlendPlanError(`hook ${hook.id}: no complete bar around the hook`);
  const db = downbeats.slice(k0, k1 + 1);
  const idx = beatIndex.slice(k0, k1 + 1);
  const beatsPerBar = idx.slice(1).map((b, i) => b - idx[i]);
  const totalBeats = beatsPerBar.reduce((a, b) => a + b, 0);
  const localBpm = (60.0 * totalBeats) / (db[db.length - 1] - db[0]);
  return { k0, k1, bars: k - k0, afterBars: k1 - k, downbeats: db, beatsPerBar, totalBeats, localBpm, beats: beats.slice(beatIndex[k0], beatIndex[k1] + 1) };
}

export type TempoMode = 'direct' | 'half' | 'double';

/** How B's beat relates to A's (tempo_match.choose_multiple): `ratio` is the speed ratio, target / source. */
export interface TempoChoice {
  multiple: number;
  ratio: number;
  ok: boolean;
  mode: TempoMode;
  effectiveBpm: number;
  limit: number;
}

/** |ratio − 1| ≤ limit, with a hair of float tolerance (tempo_match.within). */
const within = (ratio: number, limit: number) => Math.abs(ratio - 1.0) <= limit + 1e-9;
const MODES: Record<number, TempoMode> = { 1: 'direct', 0.5: 'half', 2: 'double' };

/** Direct whenever it is inside `limit`; half or double only when direct is outside and they are inside; else the closest, not ok. */
export function chooseMultiple(sourceBpm: number, targetBpm: number, limit: number = MAX_STRETCH): TempoChoice {
  const options = MULTIPLES.map((m) => {
    const ratio = (targetBpm * m) / sourceBpm;
    return { multiple: m, ratio, ok: within(ratio, limit) };
  });
  let chosen = options[0];
  if (!chosen.ok) {
    const inside = options.slice(1).filter((o) => o.ok);
    chosen = inside[0] ?? { ...options.reduce((best, o) => (Math.abs(Math.log(o.ratio)) < Math.abs(Math.log(best.ratio)) ? o : best)), ok: false };
  }
  return { ...chosen, mode: MODES[chosen.multiple], effectiveBpm: targetBpm * chosen.multiple, limit };
}

/** Everything about a render except the audio (stretch.py plan()); seconds of B's file, and of the output. */
export interface BlendPlan {
  songId: number;
  hookId: string;
  /** Where the hook is in B's file: on its downbeat, or on another beat of the bar (a hook placed there). */
  hookSrcSec: number;
  section: Section;
  choice: TempoChoice;
  effectiveBpm: number;
  /** One output beat, in seconds. */
  beatOut: number;
  /** The section's downbeats in the output, on the constant grid; output 0 is `startSrc`. */
  outDownbeats: number[];
  outEnd: number;
  startSrc: number;
  endSrc: number;
  /** [outputSec, sourceSec] pairs, linear in between. */
  timeMap: [outSec: number, srcSec: number][];
  /** The output's beats, on the constant grid. (stretch.py's mappedBeats, the analysis beats through the map, only
   * feed its warning about a crooked grid, so they are not ported.) */
  gridBeats: number[];
}

export function blendPlan(analysis: BlendAnalysis, hookId: string, toBpm: number, bars: number, afterBars: number, maxStretch: number = MAX_STRETCH): BlendPlan {
  const hook = findHook(analysis, hookId);
  const sec = section(analysis, hook, bars, afterBars);
  const choice = chooseMultiple(sec.localBpm, toBpm, maxStretch);
  if (!choice.ok) {
    throw new BlendPlanError(`song ${analysis.songId} at ${sec.localBpm.toFixed(2)} BPM can't reach ${toBpm} BPM within ±${Math.round(maxStretch * 100)}% ` +
      `(closest: ${choice.mode} time, ratio ${choice.ratio.toFixed(4)})`);
  }
  const effectiveBpm = choice.effectiveBpm;
  const beatOut = 60.0 / effectiveBpm;
  const db = sec.downbeats;
  const bpb = sec.beatsPerBar;
  const last = db.length - 1;
  const duration = analysis.source.durationSec;
  // Output downbeats sit on the constant grid; the pads use the first and last bar's ratio.
  const preOut = PAD_BEATS * beatOut;
  const cumulative = [0];
  for (const b of bpb) cumulative.push(cumulative[cumulative.length - 1] + b);
  const grid = cumulative.map((c) => preOut + beatOut * c);
  const srcBeatFirst = (db[1] - db[0]) / bpb[0];
  const srcBeatLast = (db[last] - db[last - 1]) / bpb[bpb.length - 1];
  const preSrc = Math.min(PAD_BEATS * srcBeatFirst, db[0]);
  const postSrc = Math.min(PAD_BEATS * srcBeatLast, duration - db[last]);
  const ratioFirst = (grid[1] - grid[0]) / (db[1] - db[0]);
  const ratioLast = (grid[last] - grid[last - 1]) / (db[last] - db[last - 1]);
  const startSrc = db[0] - preSrc;
  const endSrc = db[last] + postSrc;
  const out0 = grid[0] - preSrc * ratioFirst;
  const outDownbeats = grid.map((o) => o - out0); // if the pre-roll was clamped at the song start, output 0 is still startSrc
  const outEnd = outDownbeats[last] + postSrc * ratioLast;
  const timeMap: [number, number][] = [[0.0, startSrc], ...outDownbeats.map((o, i): [number, number] => [o, db[i]]), [outEnd, endSrc]];
  const gridBeats = Array.from({ length: sec.totalBeats + 1 }, (_, i) => outDownbeats[0] + beatOut * i);
  return {
    songId: analysis.songId, hookId, hookSrcSec: hook.downbeatSec ?? db[sec.bars], section: sec, choice, effectiveBpm, beatOut, outDownbeats, outEnd, startSrc, endSrc, timeMap, gridBeats,
  };
}

/**
 * The render's sample positions (stretch.py render()): the section [startSample, endSample) of B's file, the cut
 * [a0, a1) with one more context than the bars use, and the anchors (span start, the interior downbeats, span end)
 * in the cut (`src`, fractional samples) and in the output (`out`, from 0 to the output's length).
 */
export interface BlendAnchors {
  startSample: number;
  endSample: number;
  a0: number;
  a1: number;
  src: number[];
  out: number[];
}

export function blendAnchors(plan: BlendPlan): BlendAnchors {
  const startSample = Math.floor(plan.startSrc * SAMPLE_RATE);
  const endSample = Math.ceil(plan.endSrc * SAMPLE_RATE);
  const context = Math.round(CONTEXT_SEC * SAMPLE_RATE) + 1;
  const a0 = startSample - context;
  const a1 = endSample + context;
  const db = plan.section.downbeats;
  const interior = db.slice(1, -1);
  return {
    startSample, endSample, a0, a1,
    src: [plan.startSrc, ...interior, plan.endSrc].map((s) => s * SAMPLE_RATE - a0),
    out: [0.0, ...plan.outDownbeats.slice(1, -1), plan.outEnd].map((o) => o * SAMPLE_RATE),
  };
}

/** The stored stem window covering samples [startSample, endSample) of the song: windows may overlap, and the one that
 * ends last has the most context after the section (what a window lacks of it reads as silence). */
export function stemsWindowFor(meta: StemsMeta, startSample: number, endSample: number): StemWindow | null {
  const end = (w: StemWindow) => w.startSample + w.lengthSamples;
  return meta.windows.filter((w) => w.startSample <= startSample && endSample <= end(w))
    .reduce<StemWindow | null>((best, w) => (best && end(best) >= end(w) ? best : w), null);
}

/** Where the requested bars sit in the render (stretch.py _request_block) for a render of exactly these bars. */
export interface BlendRequestBlock {
  mode: TempoMode;
  tempoMultiple: number;
  targetBeatSec: number;
  startSec: number;
  firstDownbeatSec: number;
  hookSec: number;
  endSec: number;
  /** The output's length, in seconds (meta.output.durationSec). */
  durationSec: number;
}

/** Where a moment of B's file sounds in the output. */
function outputAt({ timeMap }: BlendPlan, srcSec: number): number {
  const i = Math.max(0, Math.min(timeMap.length - 2, timeMap.findLastIndex(([, src]) => src <= srcSec)));
  const [[o0, s0], [o1, s1]] = [timeMap[i], timeMap[i + 1]];
  return o1 === o0 || s1 === s0 ? o0 : o0 + ((srcSec - s0) / (s1 - s0)) * (o1 - o0);
}

/** A hook this near its downbeat is on it. */
const ON_DOWNBEAT_SEC = 0.002;

export function requestBlock(plan: BlendPlan, toBpm: number): BlendRequestBlock {
  const sec = plan.section;
  const downbeatsSec = plan.outDownbeats.map(round6);
  const durationSec = round6(roundHalfEven(plan.outEnd * SAMPLE_RATE) / SAMPLE_RATE);
  const first = downbeatsSec[0];
  const endDownbeat = downbeatsSec[sec.bars + sec.afterBars];
  const pad = PAD_BEATS * plan.beatOut;
  return {
    mode: plan.choice.mode, tempoMultiple: plan.choice.multiple, targetBeatSec: 60.0 / toBpm,
    startSec: round6(Math.max(0.0, first - pad)), firstDownbeatSec: first, hookSec: round6(Math.abs(plan.hookSrcSec - sec.downbeats[sec.bars]) <= ON_DOWNBEAT_SEC ? plan.outDownbeats[sec.bars] : outputAt(plan, plan.hookSrcSec)),
    endSec: round6(Math.min(durationSec, endDownbeat + pad)), durationSec,
  };
}
