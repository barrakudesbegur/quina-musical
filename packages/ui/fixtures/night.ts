// The guide's «Horari» tab's demos (`?demo=hours…`): the whole of 27 December as planned (12 rounds, the long Descans
// after the Desgraciat, 6:00 to 9:52 pm), seen from different moments of the night. Each moment's times are written out in
// minutes since the plan's start, as the engine would have sent them; the plan's start is worked out from the page's load,
// so the clock agrees with them whatever the time is (at 8:52 pm, `hoursLate` reads like the real night).
import { comingRound, defaultCardType, type PlayedRound, type RoundKind, type ScheduleInfo } from '@quina/protocol';
import type { GamePlan } from '../plan.ts';

const MIN = 60_000;
const KINDS: readonly RoundKind[] = ['normal', 'normal', 'normal', 'normal', 'normal', 'desgraciat', 'normal', 'normal', 'normal', 'normal', 'normal', 'special'];
/** The plan's end, in minutes since its start: 12 × 16 + 10 × 3 + 10. */
const TARGET_MIN = 232;

/** A moment of the night, in minutes since the plan's start. */
export interface NightMoment {
  /** Now. */
  at: number;
  /** The rounds begun: their start and end (none yet for the one going on). */
  played: readonly (readonly [start: number, end?: number])[];
  /** The starts of the rounds still to come, as the consoles have them (the phones', without the Queue, 2 minutes before). */
  coming: readonly number[];
  /** The expected win of the round going on, or of the one after a Break. */
  roundEnd: number;
  end: number;
  steer: { paceFactor: number; breakSec: number | null };
  /** A Pace picked by hand: `steer` is only what Auto would do. */
  hand?: boolean;
  /** No start in the plan: the engine sends no target, no steer and no starts. */
  noStart?: boolean;
}

export const NIGHT_MOMENTS = {
  /** At the doors, 40 minutes before the start. */
  hoursDoors: { at: -40, played: [], coming: [0, 22, 41, 60, 79, 98, 113, 132, 151, 170, 189, 208], roundEnd: 19, end: 231, steer: { paceFactor: 1.02, breakSec: 190 } },
  /** In Quina 1, on time. */
  hoursFirst: { at: 14, played: [[1]], coming: [24, 43, 61, 79, 97, 113, 132, 151, 170, 189, 208], roundEnd: 20, end: 233, steer: { paceFactor: 1, breakSec: 180 } },
  /** In Quina 7, 20 minutes late, with Auto as fast as it goes. */
  hoursLate: {
    at: 172,
    played: [[3, 26], [30, 50], [54, 75], [78, 96], [98, 117], [119, 131], [144, 163], [165]],
    coming: [184, 200, 216, 232],
    roundEnd: 181,
    end: 252,
    steer: { paceFactor: 0.8, breakSec: 60 },
  },
  /** In the long Descans, 8 minutes late. */
  hoursBreak: {
    at: 121,
    played: [[2, 23], [26, 44], [48, 66], [68, 85], [88, 105], [107, 118]],
    coming: [128, 145, 162, 179, 196, 213],
    roundEnd: 143,
    end: 240,
    steer: { paceFactor: 0.88, breakSec: 115 },
  },
  /** In Quina 3, 6 minutes late with a Ritme picked by hand. */
  hoursHand: { at: 55, played: [[2, 24], [28, 45], [49]], coming: [67, 86, 105, 119, 138, 157, 176, 195, 214], roundEnd: 65, end: 238, steer: { paceFactor: 0.93, breakSec: 140 }, hand: true },
  /** In the Especial, 5 minutes late. */
  hoursEspecial: {
    at: 226,
    played: [[2, 23], [26, 44], [48, 66], [68, 85], [88, 105], [107, 118], [128, 144], [146, 161], [163, 180], [182, 198], [200, 215], [217]],
    coming: [],
    roundEnd: 236,
    end: 237,
    steer: { paceFactor: 0.8, breakSec: null },
  },
  /** After the night, 9 minutes late. */
  hoursAfter: {
    at: 243,
    played: [[2, 23], [26, 44], [48, 66], [68, 85], [88, 105], [107, 118], [128, 144], [146, 161], [163, 180], [182, 198], [200, 217], [219, 241]],
    coming: [],
    roundEnd: 241,
    end: 241,
    steer: { paceFactor: 0.8, breakSec: null },
  },
  /** In Quina 3 of a plan with no start time. */
  hoursNoStart: { at: 55, played: [[2, 24], [28, 45], [49]], coming: [], roundEnd: 65, end: 238, steer: { paceFactor: 1, breakSec: null }, noStart: true },
} as const satisfies Record<string, NightMoment>;

export type NightMomentName = keyof typeof NIGHT_MOMENTS;
export const isNightMoment = (name: string | null): name is NightMomentName => name !== null && Object.hasOwn(NIGHT_MOMENTS, name);

/** The plan's start seen from `now`, on the minute. */
const startOf = (moment: NightMoment, now: number): number => (Math.floor(now / MIN) - moment.at) * MIN;

/** The 27 December plan for a moment seen at `now`, its prizes and the rest from the sample plan (`like`). */
export function nightPlan(name: NightMomentName, now: number, like: GamePlan): GamePlan {
  const moment: NightMoment = NIGHT_MOMENTS[name];
  return {
    ...like,
    rounds: KINDS.map((kind, i) => ({ ...(like.rounds.find((r) => r.kind === kind) ?? like.rounds[0]!), number: i + 1, kind, cardType: defaultCardType(kind), side: kind === 'special' || (kind === 'normal' && i > 5) ? 2 : 1 })),
    schedule: { startAtMs: moment.noStart ? null : startOf(moment, now), roundMinutes: 16, intervalMinutes: 3, throws: [{ afterRound: 6, minutes: 10 }] },
  };
}

/** The state's Schedule at that moment. */
export function nightSchedule(name: NightMomentName, now: number): ScheduleInfo {
  const moment: NightMoment = NIGHT_MOMENTS[name];
  const t0 = startOf(moment, now);
  const at = (min: number): number => t0 + min * MIN;
  const played = moment.played.map(([start, end], i): PlayedRound => ({ number: i + 1, startMs: at(start), endMs: end === undefined ? null : at(end) }));
  const base = { roundEndMs: at(moment.roundEnd), gameEndMs: at(moment.end), roundDriftSec: 0, played };
  const starts = (off: number) => moment.coming.map((start, i) => ({ number: KINDS.length - moment.coming.length + 1 + i, startMs: at(start + off) }));
  if (moment.noStart) return { ...base, gameDriftSec: null, night: null };
  return {
    ...base,
    gameDriftSec: (moment.end - TARGET_MIN) * 60,
    night: {
      targetEndMs: at(TARGET_MIN),
      steeredEndMs: at(moment.end),
      steer: moment.hand ? null : { ...moment.steer },
      wouldSteer: moment.hand ? { ...moment.steer } : null,
      public: { rounds: starts(-2), endMs: at(moment.end - 2) },
      coming: starts(0),
    },
  };
}

/** The round begun last at that moment, and the one after it. */
export function nightRounds(name: NightMomentName, now: number, plan: GamePlan) {
  const moment: NightMoment = NIGHT_MOMENTS[name];
  const number = moment.played.length;
  return { current: number ? { ...comingRound(plan, number)!, startedAtMs: startOf(moment, now) + moment.played[number - 1]![0] * MIN } : null, next: comingRound(plan, number + 1) };
}
