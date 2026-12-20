// One try of the transition playground, apart from the sound: when the show would press Next after A landed on its hook
// (its auto-advance, show.ts autoPressAfter), what it would ask the planner then (show.ts planInto), and the part of it
// to hear. tests/transition-playground.test.ts holds both to the show's own machine.
import type { PhaseName } from '@quina/protocol';
import type { Analysis, Hook } from '../analysis.ts';
import { ENGINE, PACE, PHASES } from '../config.ts';
import { alignedPress, autoPressAt, slotSec, spinWindow } from '../plan/pace.ts';
import { LOOKAHEAD_SEC, type BlendSource, type IncomingSong, type PlanRequest, type PlanSummary, type SignatureSource } from '../plan/planner.ts';
import type { RecipeId } from '../plan/recipes.ts';
import { deckTimeline } from '../plan/timeline.ts';
import { seededRandom } from '../rng.ts';

/** A song of the pair, with the hook it lands on. */
export interface PairSong {
  id: number;
  analysis: Analysis;
  hook: Hook;
  auditionVoice?: boolean;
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
    history,
    rng: seededRandom(seed),
    recipeOverride: asked,
    // The review's explicit overlap audition. Normal show draws stay probabilistic.
    ...(asked === 'R1' && b.auditionVoice && b.hook.voiceSec != null ? { force: { ghost: true, ghostVoice: true } } : {}),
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

/** How much of A to hear before the press: a few seconds, or all of it from its landing. */
export type LeadIn = 'short' | 'whole';
export const SHORT_LEAD_SEC = 4;

/** The second after A's landing at which a try starts to sound. */
export const heardFrom = (press: number, lead: LeadIn): number => (lead === 'whole' ? 0 : Math.max(0, press - SHORT_LEAD_SEC));

/** B plays on this long after it lands, then the try ends. */
export const AFTER_LANDING_SEC = 12;
