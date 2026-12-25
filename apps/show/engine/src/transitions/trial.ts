// One transition tried in the hook editor, apart from the sound: when the show would press Next after A landed on its hook
// (its auto-advance, show.ts autoPressAfter), what it would ask the planner then (show.ts planInto), and the part of it
// to hear. tests/transition-trial.test.ts holds both to the show's own machine.
import type { PhaseName } from '@quina/protocol';
import type { Analysis, Hook } from '../analysis.ts';
import { ENGINE, PACE, PHASES } from '../config.ts';
import { alignedPress, autoPressAt, slotSec, spinWindow } from '../plan/pace.ts';
import { LOOKAHEAD_SEC, type BlendSource, type IncomingSong, type Plan, type PlanError, type PlanRequest, type PlanSummary, type SignatureSource } from '../plan/planner.ts';
import { eventStart } from '../plan/events.ts';
import type { RecipeId } from '../plan/recipes.ts';
import { deckTimeline } from '../plan/timeline.ts';
import { seededRandom } from '../rng.ts';

/** A song of the pair, with the hook it lands on. */
export interface PairSong {
  id: number;
  analysis: Analysis;
  hook: Hook;
}

/** What is asked of the planner: the same draw (`seed`) with the same of the rest plans the same transition. */
export interface Ask {
  asked: RecipeId | null;
  phase: PhaseName;
  /** The Pace of the song playing: a first play's is already its longer one (show.ts songPace). */
  pace: number;
  seed: number;
  /** The transitions before it the show would remember (it turns down what it just played). */
  history: readonly PlanSummary[];
}

/** What the stores have decoded for the pair (the machine's env). */
export interface Decoded {
  stems: (id: number) => IncomingSong['stems'];
  signatures: (id: number) => readonly SignatureSource[];
  blend: (aSongId: number, hookId: string) => BlendSource | null;
}

/** The machine's plan request for Next pressed at `now`, A's song second `offset` heard at context time `startCtx`. */
export function tryRequest(a: PairSong, b: PairSong, { asked, phase, pace, seed, history }: Ask, clock: { startCtx: number; offset: number }, now: number, decoded: Decoded): PlanRequest {
  const playsOn = clock.startCtx + a.analysis.source.durationSec - clock.offset > now + ENGINE.minOutgoingTailSec;
  return {
    now,
    A: playsOn ? { songId: a.id, analysis: a.analysis, deck: { ...clock, rate: 1 }, landedDownbeatIndex: a.hook.downbeatIndex, signatures: decoded.signatures(a.id) } : null,
    B: { songId: b.id, analysis: b.analysis, stems: decoded.stems(b.id), blend: playsOn ? decoded.blend(a.id, b.hook.id) : null, signatures: decoded.signatures(b.id) },
    hookOverride: b.hook,
    phase: PHASES[phase],
    spin: spinWindow({ pace, phase }),
    quickStart: { music: false },
    history,
    rng: seededRandom(seed),
    recipeOverride: asked,
    kind: 'next',
    id: 'try',
  };
}

/** Seconds after A's landing at which auto-advance presses Next: timed for a landing on A's phrase nearest the slot. */
export function pressAfterLanding(analysis: Analysis, hook: Hook, { pace, phase }: { pace: number; phase: PhaseName }): number {
  const timing = { pace, phase };
  const slot = slotSec(timing);
  const deck = { startCtx: 0, offset: hook.downbeatSec };
  const aligned = alignedPress({
    grid: deckTimeline(analysis, deck, hook.downbeatIndex), idealLandAt: slot, slot,
    dTarget: Math.min(spinWindow(timing).dTarget, PACE.alignedSpinMaxSec), earliestPress: PACE.minSoloSec,
    latestLand: analysis.source.durationSec - hook.downbeatSec - PACE.endMarginSec, lookaheadSec: LOOKAHEAD_SEC,
  });
  return aligned?.pressAt ?? Math.max(0, autoPressAt({ landedAt: 0, ...timing }));
}

/** What is asked of a transition. The same draw into the same hook is the same transition. */
export interface Draw {
  phase: PhaseName;
  seed: number;
  /** The type to bring back, or null for the show's own choice. */
  type: RecipeId | null;
  /** The transitions before it the show would remember (it turns down what it just played). */
  history: readonly PlanSummary[];
}

/** What is heard to change first: A starting to leave, B coming in (its layers too), or a build starting. The
 * whoosh as the drum starts and A's little duck under it don't count. */
export function firstChange(plan: Plan): number {
  const others = plan.events.filter((e) => ('deck' in e && e.deck === 'B') || (e.kind === 'synth' && ['claps', 'snareRoll', 'kicks'].includes(e.name)));
  return Math.min(plan.b.startCtx, plan.a?.exitStart ?? plan.exitAt, ...others.map(eventStart));
}

/** A try plays from this long before the first thing that changes… */
const PRE_ROLL_SEC = 4;
export const previewStart = (plan: Plan): number => Math.max(0, firstChange(plan) - PRE_ROLL_SEC);
/** …to this long after B lands. */
export const AFTER_LANDING_SEC = 12;

/**
 * The plan of a draw: the show's own choice; or, to hear a transition again (`type`), the same draw with that type asked
 * for only when the change to the hook would now make the show choose another. Asked for always, the rest of the draw
 * would come out different.
 */
export function drawPlan(plan: (asked: RecipeId | null) => Plan | PlanError, type: RecipeId | null): Plan {
  const planned = (asked: RecipeId | null): Plan => {
    const drawn = plan(asked);
    if ('error' in drawn) throw new Error('this hook is too near the end of the song to land on');
    return drawn;
  };
  const chosen = planned(null);
  return type && chosen.recipe !== type ? planned(type) : chosen;
}
