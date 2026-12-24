// The guide's «Horari» tab's demos (`?demo=hours…`): the whole of 27 December as planned (12 rounds, the long Descans
// after the Desgraciat, 6:00 to 10:00 pm), seen from different moments of the night. Each moment's times are written out in
// minutes since the plan's start, as the engine would have sent them; the plan's start is worked out from the page's load,
// so the clock agrees with them whatever the time is (at 9:04 pm, `hoursLate` reads like the real night).
import { comingRound, defaultCardType, type PlayedRound, type RoundKind, type ScheduleInfo } from '@quina/protocol';
import type { GamePlan } from '../plan.ts';

const MIN = 60_000;
const KINDS: readonly RoundKind[] = ['normal', 'normal', 'normal', 'normal', 'normal', 'desgraciat', 'normal', 'normal', 'normal', 'normal', 'normal', 'special'];
/** The plan's end, in minutes since its start: 12 × 17.5 + 10 × 2 + 10. */
const TARGET_MIN = 240;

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
  hoursDoors: { at: -40, played: [], coming: [0, 25, 44, 64, 82, 101, 123, 144, 164, 183, 202, 220], roundEnd: 23, end: 240, steer: { paceFactor: 1.02, breakSec: 125 } },
  /** In Quina 1, on time. */
  hoursFirst: { at: 14, played: [[1]], coming: [26, 45, 65, 83, 102, 124, 145, 165, 184, 203, 221], roundEnd: 24, end: 241, steer: { paceFactor: 1, breakSec: 120 } },
  /** In the short Break after Quina 3, 3 minutes early, with Auto on longer songs. */
  hoursEarly: {
    at: 60,
    played: [[0, 24], [25, 42], [43, 59]],
    coming: [62, 80, 99, 120, 141, 161, 180, 199, 218],
    roundEnd: 78,
    end: 237,
    steer: { paceFactor: 1.06, breakSec: 150 },
  },
  /** In Quina 7, 20 minutes late, with Auto as fast as it goes. */
  hoursLate: {
    at: 184,
    played: [[3, 30], [33, 54], [57, 79], [82, 101], [104, 122], [124, 137], [150, 172], [175]],
    coming: [195, 211, 227, 243],
    roundEnd: 193,
    end: 260,
    steer: { paceFactor: 0.7, breakSec: 60 },
  },
  /** In the long Descans, 8 minutes late. */
  hoursBreak: {
    at: 124,
    played: [[2, 26], [28, 47], [49, 69], [71, 89], [91, 109], [111, 121]],
    coming: [131, 151, 170, 189, 208, 228],
    roundEnd: 150,
    end: 248,
    steer: { paceFactor: 0.9, breakSec: 100 },
  },
  /** In Quina 3, 6 minutes late with a Ritme picked by hand. */
  hoursHand: { at: 58, played: [[2, 27], [29, 48], [51]], coming: [71, 90, 109, 131, 151, 171, 190, 209, 227], roundEnd: 69, end: 246, steer: { paceFactor: 0.95, breakSec: 110 }, hand: true },
  /** In the Especial, 5 minutes late. */
  hoursEspecial: {
    at: 234,
    played: [[2, 27], [29, 48], [50, 70], [72, 90], [92, 110], [112, 122], [132, 152], [154, 172], [174, 191], [193, 209], [211, 224], [226]],
    coming: [],
    roundEnd: 244,
    end: 245,
    steer: { paceFactor: 0.8, breakSec: null },
  },
  /** After the night, 9 minutes late. */
  hoursAfter: {
    at: 251,
    played: [[2, 27], [29, 48], [50, 70], [72, 90], [92, 110], [112, 122], [132, 152], [154, 172], [174, 191], [193, 209], [211, 224], [226, 249]],
    coming: [],
    roundEnd: 249,
    end: 249,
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
    schedule: { startAtMs: moment.noStart ? null : startOf(moment, now), roundMinutes: 17.5, intervalMinutes: 2, throws: [{ afterRound: 6, minutes: 10 }] },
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
