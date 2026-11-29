// The Break's timeline of the night (D308, D333, D339, D342; board Projector-Descans-D342, approved by D359): a ball per
// round in the plan's order, a normal round's Quina number in it, the Desgraciat's sad face, the Especial's star; a gold
// pill wrapping the played balls; the coming ball white, the rest transparent. The progress sits between the balls: in
// a break between rounds the pill ends halfway to the coming ball; in the long Descans (the break with the night's
// planned throw, D192) it wraps the last played ball and stops, and the wider gap after that ball stays clear. Pure:
// what the timeline says (`breakTimeline`) and where its pieces go in the box (`timelineLayout`).
import type { RoundKind } from '@quina/protocol';
import { quinaNumber, roundTitle, type GamePlan } from '../../../packages/ui/plan.ts';

export type BallState = 'done' | 'next' | 'todo';

export interface TimelineBall {
  /** The round's number in the plan. */
  number: number;
  kind: RoundKind;
  /** A normal round's Quina number (what the ball reads); null for the Especial and the Desgraciat (their icons). */
  quina: number | null;
  state: BallState;
  /** Its name, "Quina 4", "Quina del Desgraciat", "Quina Especial" (the ball's accessible name). */
  label: string;
  /** A planned throw follows this round (the long Descans): the gap after its ball is the wider one. */
  longGapAfter: boolean;
}

export interface BreakTimeline {
  balls: TimelineBall[];
  /** Where the pill ends: `half` halfway to the coming ball (a break between rounds), `ball` round the last played ball
   * (the long Descans). Null when nothing has been played yet. */
  pillEnd: 'half' | 'ball' | null;
}

/**
 * The night's timeline in the break before round `nextRound`: the rounds before it played, it coming, the rest to come.
 * The break is the long Descans when the plan has a throw after the last played round. Null without a plan.
 */
export function breakTimeline(plan: Pick<GamePlan, 'rounds' | 'schedule'> | null, nextRound: number): BreakTimeline | null {
  if (!plan || plan.rounds.length === 0) return null;
  const rounds = [...plan.rounds].sort((a, b) => a.number - b.number);
  const throwsAfter = new Set((plan.schedule.throws ?? []).map((t) => t.afterRound));
  const last = rounds.length - 1;
  const balls = rounds.map((r, i): TimelineBall => ({
    number: r.number,
    kind: r.kind,
    quina: quinaNumber(r, rounds),
    state: r.number < nextRound ? 'done' : r.number === nextRound ? 'next' : 'todo',
    label: roundTitle(r, plan),
    longGapAfter: i < last && throwsAfter.has(r.number),
  }));
  const played = balls.filter((b) => b.state === 'done');
  const lastPlayed = played.at(-1);
  const pillEnd = !lastPlayed ? null : lastPlayed.longGapAfter ? 'ball' : 'half';
  return { balls, pillEnd };
}

/** The timeline's sizes in the box, px (the board's: 84 px balls, 22 px gaps, the long Descans's gap 120 px, the pill
 * 8 px round the balls). */
export interface TimelineSizes {
  ball: number;
  gap: number;
  longGap: number;
  pillPad: number;
}

export interface TimelineLayout {
  /** Each ball's left edge, from the timeline's left (the pill's padding included, so the pill starts at 0). */
  x: number[];
  /** The whole timeline's width, the pill's padding either side included. */
  width: number;
  /** The pill's left and width, or null with nothing played. */
  pill: { left: number; width: number } | null;
  /** The thin line in each gap (never through a ball). */
  lines: { left: number; width: number }[];
}

export function timelineLayout(timeline: BreakTimeline, s: TimelineSizes): TimelineLayout {
  const { balls } = timeline;
  const x: number[] = [];
  let at = s.pillPad;
  balls.forEach((b, i) => {
    x.push(at);
    at += s.ball + (i < balls.length - 1 ? (b.longGapAfter ? s.longGap : s.gap) : 0);
  });
  const width = at + s.pillPad;
  const lines = balls.slice(0, -1).map((_, i) => ({ left: x[i] + s.ball, width: x[i + 1] - x[i] - s.ball }));
  const lastDone = balls.reduce((found, b, i) => (b.state === 'done' ? i : found), -1);
  let pill: TimelineLayout['pill'] = null;
  if (lastDone >= 0 && timeline.pillEnd) {
    const after = lastDone < balls.length - 1 ? x[lastDone + 1] - x[lastDone] - s.ball : 0;
    const end = timeline.pillEnd === 'ball' || after === 0 ? x[lastDone] + s.ball + s.pillPad : x[lastDone] + s.ball + after / 2;
    pill = { left: 0, width: end };
  }
  return { x, width, pill, lines };
}
