// Suspense (GLOSSARY): a transition the presenters hold open on purpose. Pure functions, like the planner:
// - openSuspense: the outgoing song A plays on under the build (Q9, the user's (b) of 3 Dec: no phrase loop), which
//   grows bar by bar on A's own downbeats; if A reaches its end it starts again, its Repeat (plan/repeat.ts). Without A's
//   phrases to count (nothing playing, or no landed hook) A exits on one of its downbeats and the build runs on B's grid
//   instead, without B itself.
// - suspenseBar: one bar of the build: riser, snare roll and heartbeat kicks, more intense the longer it runs;
//   over A, A thins out too (its high-pass climbs, it dips a little). Each bar is self-contained, so the
//   build can stop at any bar line.
// - suspenseTease: over A, a Decoy tease of one of the songs the drum hovers over (GLOSSARY: Decoy): its hook,
//   low-passed, in the second bar of one of A's phrases, cut by a tape stop before the phrase's last bar. A tease never
//   counts.
// - releaseSuspense: the final bar (the Suspense recipe's build, with its silence) and the landing: over A on the end
//   of one of A's phrases (A leaves by an exit move in that last bar, and B lands on A's phrase boundary, as a Spin
//   does), else on the next free bar line of B's grid. An ordinary Plan, so the show lands it like any other.
import { DECOYS, PLANNER, SUSPENSE } from '../config.ts';
import { EXITS, RECIPES, pick, ramp, sfx, synth } from './recipes.ts';
import { deckTimeline, hookGrid, dbToGain, type DeckClock } from './timeline.ts';
import { resumeSec, type RepeatSeam } from './repeat.ts';
import { pickHook } from './hooks.ts';
import { classicLanding, impactName } from './landing.ts';
import { LOOKAHEAD_SEC, eventStart, signatureLayer, trimDbFor, type IncomingSong, type OutgoingSong, type Plan, type PlanError, type PlanSummary } from './planner.ts';
import type { Analysis, Hook } from '../analysis.ts';
import type { PhaseEffects } from '../config.ts';
import type { DecoyEvent, ExitName, PlanEvent } from './recipes.ts';
import type { TrioOpen } from './trio.ts';

const AFTER_DUCK = PLANNER.afterDuckSec;
const DECLICK_SEC = PLANNER.declickSec;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The outgoing song as a Suspense over it needs it: its Repeat's seam, and when its next seam comes (the show's clock). */
export type SuspenseA = OutgoingSong & { repeat: { seam: RepeatSeam; firstAt: number } };

export interface SuspenseRequest {
  /** AudioContext currentTime at the press. */
  now: number;
  A: SuspenseA | null;
  B: IncomingSong;
  phase: PhaseEffects;
  rng: () => number;
  history?: readonly PlanSummary[];
  /** Land this hook instead of picking one. */
  hookOverride?: Hook | null;
}

/** One bar of A under the build: its downbeat on the clock, that downbeat's index in the song (−1: a bar where A has no
 * downbeat, in a stretch of it without a beat, such as its quiet end and its intro around a seam), and the pass of A's
 * Repeat it is in (0: the one playing as the Suspense opened). */
export interface ABar {
  at: number;
  index: number;
  run: number;
}

/** A Suspense over A: A plays on under the build (Q9), Repeating if it reaches its end. */
export interface SuspenseOverA {
  songId: number;
  analysis: Analysis;
  /** Its phrases (SUSPENSE.phraseBars bars) count from the hook it landed on. */
  landedDownbeatIndex: number;
  rate: number;
  /** A's clock in each pass: the first as the Suspense opened, each later one from a seam (its cut's moment, when the
   * song is a crossfade past its first sound). */
  runs: DeckClock[];
  /** The build's bars on A's own downbeats: bar k starts at `bars[k].at`, ends at `bars[k + 1].at`. Where A has no
   * downbeat for over a bar and a half (its quiet end and intro around a seam, a song left playing in its tail), bars
   * of A's length fill the stretch. Far enough ahead for any release. */
  bars: ABar[];
  /** One of A's phrases on the clock as the Suspense opened: a tease's hover lasts about that long. */
  phraseSec: number;
}

/** An open Suspense. Times are AudioContext seconds. */
export interface SuspenseOpen {
  phase: PhaseEffects;
  spinStart: number;
  /** Where the loop starts: A's exit downbeat, or a moment after the press when nothing plays. */
  loopStart: number;
  /** B's grid at the hook: the loop's bar and beat. */
  bar: number;
  beat: number;
  bpb: number;
  hook: Hook;
  exit: ExitName | null;
  exitIndex: number | null;
  /** A's exit, if A was playing: it stops at `stopAt`; until `exitStart` a cancel can keep it. */
  a: { songId: number; stopAt: number; exitStart: number } | null;
  /** A's duck and exit (and the whoosh). */
  events: PlanEvent[];
  /** Over A (A plays on), or null: A left, and the build runs on B's grid. */
  overA: SuspenseOverA | null;
  /** Three songs that could be the next one (plan/trio.ts): A stopped, and the looks take the build's place. */
  trio?: TrioOpen;
}

/** Start a Suspense: A exits on its first downbeat that leaves room for the exit move after the duck. */
export function openSuspense({ now, A, B, phase, rng, history = [], hookOverride = null }: SuspenseRequest): SuspenseOpen | PlanError {
  const spinStart = now + LOOKAHEAD_SEC;
  // Out of a Suspense a song lands on its best hook (D643).
  const hook = hookOverride || pickHook(B.analysis, { bestHookOnly: true }, history, { minTailSec: 12 });
  if (!hook) return { error: 'noHook' };
  const grid = hookGrid(B.analysis, hook);
  const events: PlanEvent[] = [sfx('whoosh', spinStart, phase.dress.whooshDb)];
  // A plays on: the build starts on its first downbeat after the duck and follows A's downbeats.
  const over = A ? overA(A, spinStart + AFTER_DUCK, now + SUSPENSE.autoReleaseSec) : null;
  if (A && over) {
    const bar = over.phraseSec / SUSPENSE.phraseBars;
    const bpb = A.analysis.tempo?.beatsPerBar || 4;
    return { phase, spinStart, loopStart: over.bars[0].at, bar, beat: bar / bpb, bpb, hook, exit: null, exitIndex: null, a: null, events, overA: over };
  }
  if (A) {
    const tl = deckTimeline(A.analysis, A.deck, A.landedDownbeatIndex);
    const lastExit = history.map((h) => h.exit).filter(Boolean).pop();
    const exits = SUSPENSE.exits.filter((x) => x !== lastExit);
    const exit: ExitName = pick(exits.length ? exits : SUSPENSE.exits, rng);
    const level = dbToGain(phase.duckDb ?? -3);
    for (const d of tl.downbeatsBetween(spinStart + AFTER_DUCK, spinStart + 30)) {
      const lead = EXITS[exit].lead(tl, d.index);
      if (d.ctxTime - lead < spinStart + AFTER_DUCK) continue;
      if (tl.posAt(d.ctxTime) > tl.durationSec - 0.25) break;
      const out = EXITS[exit].build({ A: { tl, level }, i: d.index, end: d.ctxTime, rng, bars: 1, tailBeats: 2 });
      events.push(ramp('A.gain', spinStart, spinStart + 0.4, 1, level, 'lin'), ...out.events);
      return {
        phase, spinStart, loopStart: d.ctxTime, ...grid, hook, exit, exitIndex: d.index, events,
        a: { songId: A.songId, stopAt: out.aStopAt, exitStart: d.ctxTime - lead }, overA: null,
      };
    }
    // No downbeat left in A (it is about to end): it fades under the whoosh and the loop starts.
    const end = spinStart + AFTER_DUCK + 0.6;
    events.push(ramp('A.gain', spinStart, end, 1, 0.0001, 'lin'));
    return { phase, spinStart, loopStart: end, ...grid, hook, exit: null, exitIndex: null, events, a: { songId: A.songId, stopAt: end + 0.05, exitStart: spinStart }, overA: null };
  }
  return { phase, spinStart, loopStart: spinStart + 0.3, ...grid, hook, exit: null, exitIndex: null, events, a: null, overA: null };
}

/** How many of A's phrase ends a Suspense over A needs ahead of its auto-release: one of them always has room to land on. */
const LANDINGS_AHEAD = 3;
/** Never more passes of A than this (a song of a few seconds, or one with no downbeats to count). */
const MAX_RUNS = 16;
const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Where bar `b` of A sits in its phrase (0: the phrase's first bar), counted from the hook A landed on; −1 for a bar
 * with no downbeat of A. */
const phraseBar = (over: Pick<SuspenseOverA, 'landedDownbeatIndex'>, b: ABar) => (b.index < 0 ? -1 : mod(b.index - over.landedDownbeatIndex, SUSPENSE.phraseBars));
/** A stretch of A longer than this many of its bars (its median one, or the one ending on the next downbeat, the longer)
 * with no downbeat (around a seam, before its first here) is filled with bars of A's length. */
const FILL_AFTER_BARS = 1.5;

/** Bar `m` can be a landing: it starts one of A's phrases, and the final bar before it is in the same pass of A. */
const landsOn = (over: Pick<SuspenseOverA, 'landedDownbeatIndex' | 'bars'>, m: number) =>
  m >= 1 && m < over.bars.length && phraseBar(over, over.bars[m]) === 0 && over.bars[m - 1].run === over.bars[m].run;

/**
 * A under the build: its downbeats on its clock from `from` on, pass after pass of its Repeat (each from its first sound
 * at the seam the show schedules), until LANDINGS_AHEAD of its phrase ends lie after `until`. Null without a landed
 * hook to count phrases from, or when A's downbeats can't give them (a song with no beat grid to speak of).
 */
function overA(A: SuspenseA, from: number, until: number): SuspenseOverA | null {
  const landed = A.landedDownbeatIndex;
  if (landed == null) return null;
  const { analysis, deck } = A;
  const { seam, firstAt } = A.repeat;
  const rate = deck.rate || 1;
  const downbeats = analysis.downbeats;
  const barSec = analysis.tempo.barSecMedian / rate;
  const over: SuspenseOverA = { songId: A.songId, analysis, landedDownbeatIndex: landed, rate, runs: [{ startCtx: deck.startCtx, offset: deck.offset, rate }], bars: [], phraseSec: 0 };
  /** The pass of A playing at `t`. */
  const runAt = (t: number) => over.runs.findLastIndex((run, r) => r === 0 || run.startCtx <= t + 1e-9);
  let ahead = 0;
  let last = from; // where the bars reach: the build may start here
  const add = (bar: ABar) => {
    // A stretch with no downbeat of A (before its first one here, or around a seam): bars of A's length up to this one,
    // the first one from `from`. Its own downbeats one after another are its bars, however long.
    const gap = bar.at - last;
    const prev = over.bars.at(-1);
    const own = (bar.index > 0 ? downbeats[bar.index] - downbeats[bar.index - 1] : (downbeats[1] ?? 0) - downbeats[0]) / rate;
    if (gap > FILL_AFTER_BARS * Math.max(barSec, own) && !(prev && prev.run === bar.run && prev.index === bar.index - 1)) {
      const n = Math.round(gap / barSec);
      for (let q = over.bars.length ? 1 : 0; q < n; q++) {
        const at = last + (q * gap) / n;
        over.bars.push({ at, index: -1, run: runAt(at) });
      }
    }
    over.bars.push(bar);
    last = bar.at;
    if (bar.at > until && landsOn(over, over.bars.length - 1)) ahead++;
  };
  for (let r = 0; ahead < LANDINGS_AHEAD && r < MAX_RUNS; r++) {
    const run = over.runs[r];
    const seamAt = r === 0 ? firstAt : run.startCtx + (seam.cutSec - run.offset) / rate;
    over.runs.push({ startCtx: seamAt, offset: resumeSec(seam), rate });
    for (let i = 0; i < downbeats.length && ahead < LANDINGS_AHEAD; i++) {
      const at = run.startCtx + (downbeats[i] - run.offset) / rate;
      if (downbeats[i] < run.offset - 1e-9 || at < from - 1e-9) continue;
      if (at >= seamAt - 1e-9 || downbeats[i] >= seam.cutSec) break;
      add({ at, index: i, run: r });
    }
  }
  if (ahead < LANDINGS_AHEAD || over.bars.length <= SUSPENSE.phraseBars) return null;
  // One phrase as it opens: its first bars, when they are A's own downbeats on one pass.
  const opening = over.bars.slice(0, SUSPENSE.phraseBars + 1);
  over.phraseSec = opening.every((b) => b.index >= 0 && b.run === opening[0].run) ? opening.at(-1)!.at - opening[0].at : SUSPENSE.phraseBars * barSec;
  return over;
}

/**
 * A Spin turned into a Suspense after A's exit had started (D177): A can't come back, so its exit plays out as the Spin
 * planned it, and the build runs on B's grid from where A's move ends (S2: where the bridge would start), without B.
 * Nothing new is scheduled before then: the runtime cuts the rest of the Spin there (`fromSpin.cutAt`). B lands on
 * `hook` (its best, D643), whichever hook the Spin had picked.
 */
export function suspenseFromExit({ now, plan, B, hook, phase }: { now: number; plan: Pick<Plan, 'spinStart' | 'exitAt' | 'exit' | 'exitIndex' | 'a'>; B: IncomingSong; hook: Hook; phase: PhaseEffects }): SuspenseOpen {
  return {
    phase, spinStart: plan.spinStart, loopStart: Math.max(plan.exitAt, now + LOOKAHEAD_SEC), ...hookGrid(B.analysis, hook), hook,
    exit: plan.exit, exitIndex: plan.exitIndex, a: plan.a, events: [], overA: null,
  };
}

/** How intense bar `k` of the loop is: 0 at the start, 1 after SUSPENSE.rampSec. */
export function suspenseIntensity(open: SuspenseOpen, k: number): number {
  return clamp((k * open.bar) / SUSPENSE.rampSec, 0, 1);
}

/**
 * Where the build's bar `k` starts and ends (k = 0 at loopStart): over A, on A's own downbeats as it plays on (`pass`:
 * the pass of its Repeat; `j`: the bar of its phrase), else on B's even grid. Past the bars worked out (never reached:
 * they reach past the auto-release), on at A's bar.
 */
export function barSpan(open: SuspenseOpen, k: number): { t0: number; t1: number; pass: number; j: number } {
  const over = open.overA;
  if (!over) return { t0: open.loopStart + k * open.bar, t1: open.loopStart + (k + 1) * open.bar, pass: 0, j: k };
  const last = over.bars.length - 1;
  const at = (m: number) => (m <= last ? over.bars[m].at : over.bars[last].at + (m - last) * open.bar);
  const bar = over.bars[Math.min(k, last)];
  return { t0: at(k), t1: at(k + 1), pass: bar.run, j: k <= last ? phraseBar(over, bar) : mod(phraseBar(over, bar) + k - last, SUSPENSE.phraseBars) };
}

/** Over A: A's high-pass (Hz) and level as the build reaches intensity `u`. */
const aThin = (u: number) => ({ hpf: 20 * (SUSPENSE.aHpfTopHz / 20) ** u, gain: dbToGain(SUSPENSE.aDipDb * u) });

/** Bar `k` of the loop (k = 0 starts at loopStart). Every event ends by the bar line. */
export function suspenseBar(open: SuspenseOpen, k: number): PlanEvent[] {
  const { bpb, phase } = open;
  const { t0, t1 } = barSpan(open, k);
  const beat = (t1 - t0) / bpb; // this bar's own beat (over A its bars follow A's downbeats)
  const u = suspenseIntensity(open, k);
  const loud = { early: -14, mid: -12, late: -10, final: -8 }[phase.name] ?? -12;
  const stages = u < 0.34 ? [1, 0.5] : u < 0.67 ? [0.5, 0.25] : [0.25, 0.125];
  const beats = Array.from({ length: bpb }, (_, j) => t0 + j * beat);
  const events: PlanEvent[] = [
    synth('riser', { t0, t1, fromHz: 500 + 600 * u, toHz: 2500 + 6500 * u, fromDb: loud - 26 + 6 * u, toDb: loud - 10 + 6 * u, tone: true }),
    synth('snareRoll', { t0, t1, beat, pitchTo: (phase.snarePitch ?? 5) * (0.4 + 0.6 * u), stages, velFrom: 40 + 40 * u, velTo: 70 + 50 * u }),
    // A heartbeat: the first beat only at first, every beat once it builds.
    synth('kicks', { times: u < 0.5 ? beats.filter((_, j) => j % 2 === 0) : beats, level: 0.25 + 0.5 * u }),
  ];
  if (k % 4 === 3) events.push(synth('swell', { t0: t1 - 2 * beat, t1, peakDb: loud - 6 + 4 * u }));
  if (open.overA) {
    // A thins out as the build grows over it: its high-pass climbs, its level dips a little.
    const from = aThin(u);
    const to = aThin(suspenseIntensity(open, k + 1));
    events.push(ramp('A.hpf', t0, t1, from.hpf, to.hpf, 'exp'), ramp('A.gain', t0, t1, from.gain, to.gain, 'lin'));
  }
  return events;
}

/** A song the drum hovers over, teased over A. */
export interface TeaseSource {
  songId: number;
  analysis: Analysis;
  hook: Hook;
}

/**
 * Over A, bar `k` brings a Decoy tease (GLOSSARY: Decoy) of `song`: its hook, low-passed, from half a beat into the
 * bar, cut by a tape stop before the phrase's last bar so the build keeps it. A tease never counts.
 * @returns null when bar `k` is not the second bar of one of A's phrases, a seam of A's Repeat comes before that
 * phrase's last bar, or the tease would not fit
 */
export function suspenseTease(open: SuspenseOpen, k: number, song: TeaseSource): { events: PlanEvent[]; at: number; until: number } | null {
  const over = open.overA;
  if (!over || k < 1) return null;
  const { t0, j } = barSpan(open, k);
  if (j !== 1) return null;
  const last = over.bars[k + SUSPENSE.phraseBars - 2];
  if (!last || last.run !== over.bars[k].run || last.index !== over.bars[k].index + SUSPENSE.phraseBars - 2) return null;
  const lastBar = last.at;
  const at = t0 + open.beat / 2;
  const cutAt = Math.min(at + DECOYS.maxSec, lastBar - DECOYS.cutSec);
  if (cutAt - at < DECOYS.minSec) return null;
  const pickup = Math.min(song.hook.pickupSec || 0, song.hook.downbeatSec);
  const tease: DecoyEvent = {
    kind: 'decoy', songId: song.songId, at, offset: song.hook.downbeatSec - pickup, cutAt, cutSec: DECOYS.cutSec,
    gainDb: SUSPENSE.teaseGainDb + clamp(song.hook.gainToTargetDb ?? song.analysis.loudness?.gainToTargetDb ?? 0, -12, 6), lpfHz: SUSPENSE.teaseLpfHz,
  };
  return { events: [tease, sfx(DECOYS.cutSfx, cutAt + DECOYS.cutSec * 0.6, -8)], at, until: lastBar };
}

/** The bar line the loop has reached at `at` (bars whose start is before it). */
export function barsBefore(open: SuspenseOpen, at: number): number {
  return Math.max(0, Math.ceil((at - open.loopStart) / open.bar - 1e-9));
}

export interface ReleaseRequest {
  open: SuspenseOpen;
  /** AudioContext time of the release. */
  releaseAt: number;
  /** The first loop bar not yet scheduled: the final bar can start there at the earliest. */
  firstFreeBar: number;
  B: IncomingSong;
  rng: () => number;
  id?: string | null;
}

/**
 * Release: the final bar, then B lands. Over A, on the end of the first of A's phrases whose last bar is still free and
 * at least SUSPENSE.minReleaseLeadSec away: A leaves by an exit move in that bar, and B lands on A's phrase boundary.
 * Otherwise on B's grid, on the first free bar line that far away.
 */
export function releaseSuspense(request: ReleaseRequest): Plan {
  return request.open.overA ? releaseOverA(request, request.open.overA) : releaseOnGrid(request);
}

function releaseOverA({ open, releaseAt, firstFreeBar, B, rng, id = null }: ReleaseRequest, over: SuspenseOverA): Plan {
  const { hook, phase } = open;
  const pickup = Math.min(hook.pickupSec || 0, hook.downbeatSec);
  const lead = Math.min(hook.downbeatSec, pickup + DECLICK_SEC);
  const gB = hookGrid(B.analysis, hook);
  const ready = releaseAt + SUSPENSE.minReleaseLeadSec;
  const gapBeats = pickup > gB.beat ? 0 : pick(phase.gapBeats, rng);
  const exit: ExitName = pick(SUSPENSE.exits, rng);
  /** A's clock in the pass of bar `m`, so its exit move sits on its own downbeats. */
  const clockOf = (m: number) => deckTimeline(over.analysis, over.runs[over.bars[m].run], over.landedDownbeatIndex);
  // The first of A's phrase ends that leaves room after `ready` for A's exit, the final bar and B's start, all in bars
  // not yet scheduled (the build stops scheduling bars at the release), with A's exit inside one pass of its Repeat.
  const freeFrom = Math.max(ready, barSpan(open, firstFreeBar).t0);
  const fits = (m: number) => {
    const { at: T, index, run } = over.bars[m];
    const exitStart = T - pickup - gapBeats * gB.beat - EXITS[exit].lead(clockOf(m), index);
    return Math.min(over.bars[m - 1].at, exitStart, T - lead) >= freeFrom - 1e-9 && (run === 0 || exitStart >= over.runs[run].startCtx - 1e-9);
  };
  const landings = over.bars.map((_, m) => m).filter((m) => landsOn(over, m));
  // openSuspense keeps LANDINGS_AHEAD of them past the auto-release, so one always fits; the last one else.
  const m = landings.find(fits) ?? landings.at(-1)!;
  const tl = clockOf(m);
  const i = over.bars[m].index;
  const k = m - 1;
  const { t0: finalBar, t1: T } = barSpan(open, k);
  const beatA = (T - finalBar) / open.bpb;
  const pickupAt = T - pickup;
  const gapStart = pickupAt - gapBeats * gB.beat;
  const bStart = T - lead;
  const level = aThin(suspenseIntensity(open, k)).gain;
  const out = EXITS[exit].build({ A: { tl, level }, i, end: gapStart, rng, bars: 1, tailBeats: 2 });
  const exitStart = gapStart - EXITS[exit].lead(tl, i);
  const recipe = RECIPES.SUSPENSE;
  const grid = { bar: T - finalBar, beat: beatA, bpb: open.bpb };
  const built = recipe.build({ A: null, i: null, e: finalBar, T, pickupAt, gapStart, bStart, tease: false, teaseStems: null, gB: grid, phase, rng, exit: null, blend: null });
  const events = [...out.events, ...built.events];
  const signature = signatureLayer({ shape: 'S2', tl: null, A: null, B, gB, spinStart: releaseAt, e: finalBar, T, pickupAt, keysMatch: false, teased: false, phase, rng });
  if (signature) events.push(signature);
  return {
    id, kind: 'suspense', recipe: recipe.id, recipeName: recipe.name, family: recipe.family, shape: recipe.shape, exit, variant: null,
    phase: phase.name, now: releaseAt, spinStart: open.spinStart, T, D: T - open.spinStart,
    window: { dMin: 0, dTarget: T - open.spinStart, dMax: T - open.spinStart },
    exitAt: exitStart, exitIndex: i, landIndex: i, bridgeBars: 0, gapBeats, teaseBars: 0, entrance: null, teaseStyle: null, blend: null,
    signature: signature ? { deck: signature.deck, id: signature.id, at: signature.at, rate: signature.rate } : null,
    landing: 'cymbal', impact: impactName(classicLanding(phase)), layers: [], phraseClass: tl.phraseClass(i), relaxed: false, cost: null, candidates: 0,
    hook: { id: hook.id, tag: hook.tag, downbeatSec: hook.downbeatSec, downbeatIndex: hook.downbeatIndex, pickupSec: pickup, bar: gB.bar, beat: gB.beat },
    a: { songId: over.songId, stopAt: out.aStopAt, exitStart },
    leave: null,
    b: { songId: B.songId, startCtx: bStart, offset: hook.downbeatSec - lead, rate: 1, lead, trimDb: trimDbFor(B.analysis, hook), bpm: B.analysis.tempo?.bpm },
    events: events.sort((x, y) => eventStart(x) - eventStart(y)),
  };
}

/** Release on B's grid (A left as the Suspense opened): the final bar on the first free bar line, then B lands. */
function releaseOnGrid({ open, releaseAt, firstFreeBar, B, rng, id = null }: ReleaseRequest): Plan {
  const { hook, bar, beat, phase } = open;
  const pickup = Math.min(hook.pickupSec || 0, hook.downbeatSec);
  const lead = Math.min(hook.downbeatSec, pickup + DECLICK_SEC);
  // The final bar must not be a loop bar already scheduled, and both it and B's start (a long pickup can
  // begin before the final bar) need a moment after the release to be scheduled.
  const ready = releaseAt + SUSPENSE.minReleaseLeadSec;
  const m = Math.max(firstFreeBar, barsBefore(open, ready), barsBefore(open, ready + lead - bar));
  const finalBar = open.loopStart + m * bar;
  const T = finalBar + bar;
  const gapBeats = pickup > beat ? 0 : pick(phase.gapBeats, rng);
  const pickupAt = T - pickup;
  const gapStart = pickupAt - gapBeats * beat;
  const bStart = T - lead;
  const gB = { bar, beat, bpb: open.bpb };
  const recipe = RECIPES.SUSPENSE;
  const built = recipe.build({ A: null, i: null, e: finalBar, T, pickupAt, gapStart, bStart, tease: false, teaseStems: null, gB, phase, rng, exit: null, blend: null });
  const events = [...built.events];
  const signature = signatureLayer({ shape: 'S2', tl: null, A: null, B, gB, spinStart: releaseAt, e: finalBar, T, pickupAt, keysMatch: false, teased: false, phase, rng });
  if (signature) events.push(signature);
  return {
    id,
    kind: 'suspense',
    recipe: recipe.id,
    recipeName: recipe.name,
    family: recipe.family,
    shape: recipe.shape,
    exit: open.exit,
    variant: null,
    phase: phase.name,
    now: releaseAt,
    spinStart: open.spinStart,
    T,
    D: T - open.spinStart,
    window: { dMin: 0, dTarget: T - open.spinStart, dMax: T - open.spinStart },
    exitAt: open.loopStart,
    exitIndex: open.exitIndex,
    // B lands on its own loop's grid after A has gone, not on a bar of A.
    landIndex: null,
    bridgeBars: m + 1,
    gapBeats,
    teaseBars: 0,
    entrance: null,
    teaseStyle: null,
    blend: null,
    signature: signature ? { deck: signature.deck, id: signature.id, at: signature.at, rate: signature.rate } : null,
    landing: 'cymbal',
    impact: impactName(classicLanding(phase)),
    layers: [],
    phraseClass: null,
    relaxed: false,
    cost: null,
    candidates: 0,
    hook: { id: hook.id, tag: hook.tag, downbeatSec: hook.downbeatSec, downbeatIndex: hook.downbeatIndex, pickupSec: pickup, bar, beat },
    // A left when the Suspense opened (its exit is in the opening events).
    a: null,
    leave: null,
    b: { songId: B.songId, startCtx: bStart, offset: hook.downbeatSec - lead, rate: 1, lead, trimDb: trimDbFor(B.analysis, hook), bpm: B.analysis.tempo?.bpm },
    events: events.sort((x, y) => eventStart(x) - eventStart(y)),
  };
}
