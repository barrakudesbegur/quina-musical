// The Pace row (the user's approved console, 19 Dec 2026): Auto's exact Pace (the slider's mark, and its handle while
// Auto is on), Auto's recommendation on its button, and the slider's stops and steps. Pure: the snapshot's Pace and
// Schedule and the round's kind come in.
import { PACE_PRESETS_SEC, PACE_STEPS_SEC, paceStepSec, type PaceInfo, type RoundKind, type ScheduleInfo } from '@quina/protocol';
import type { IconName } from '../../../packages/ui/components/types.ts';
import { DEFAULT_PACE_SEC } from './engine-rules.ts';

/** The drawn stops, slow on the left (Lucide's snail, turtle, walker, car-front and rocket: packages/ui/icons/line.ts). */
export const PACE_STOP_ICONS: Readonly<Record<(typeof PACE_PRESETS_SEC)[number], IconName>> = {
  30: 'snail',
  21: 'turtle',
  17: 'person-walking',
  14: 'car-front',
  11: 'rocket',
};
/** The stops left → right (slowest first). */
export const PACE_STOPS_SEC: readonly number[] = [...PACE_PRESETS_SEC].sort((a, b) => b - a);
/** Every value a presenter's pick settles on, left → right: the stops and the sub-steps between them. */
export const PACE_RAIL_STEPS_SEC: readonly number[] = [...PACE_STEPS_SEC].reverse();

/** What Auto does to the Pace: shorter songs (late: «↑ 6%»), longer ones (early: «↓ 5%»), or the round's own Pace
 *  (the Especial, the Desgraciat: the lock). */
export type AutoBend = { kind: 'faster' | 'slower'; pct: number } | { kind: 'own' };

export interface AutoPace {
  /** Auto's exact Pace now, in s: the round's recommended one with the night's steering (13,2 s), never snapped. */
  sec: number;
  /** Its recommendation, or null when it changes nothing. */
  bend: AutoBend | null;
}

/**
 * Auto's exact Pace and its recommendation, on or off. The recommended Pace (`pace.defaultSec`: 14 s, the Especial's
 * 17 s) times the night's steer: `steer` in Auto, `wouldSteer` with a Pace picked by hand (what Auto would do). The
 * Especial and the Desgraciat are never steered: their own Pace, the lock. Without the night's target, the round's
 * own nudge in Auto (none by hand).
 */
export function autoPace(pace: PaceInfo, schedule: Pick<ScheduleInfo, 'night'>, kind: RoundKind): AutoPace {
  const base = pace.defaultSec ?? DEFAULT_PACE_SEC;
  if (kind !== 'normal') return { sec: base, bend: { kind: 'own' } };
  const night = schedule.night;
  const factor = night ? ((pace.auto ? night.steer : night.wouldSteer) ?? null)?.paceFactor ?? 1 : pace.auto ? pace.nudge : 1;
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const pct = Math.round((1 - f) * 100);
  return { sec: base * f, bend: pct === 0 ? null : { kind: pct > 0 ? 'faster' : 'slower', pct: Math.abs(pct) } };
}

/** Where the slider's handle sits: at Auto's exact Pace while Auto is on (no snapping), else at the Pace picked. */
export function handleSec(pace: PaceInfo, auto: AutoPace): number {
  return pace.auto ? auto.sec : pace.sec;
}

/** The next stop or sub-step from where the handle is, slower (`-1`, ‹, the laptop's +) or faster (`1`, ›, its −);
 *  null at that end. */
export function paceStep(pace: PaceInfo, auto: AutoPace, direction: -1 | 1): number | null {
  return paceStepSec(handleSec(pace, auto), direction < 0 ? 'slower' : 'faster');
}
