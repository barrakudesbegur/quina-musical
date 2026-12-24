// When each planned round should start and end (D672: "the schedule should be well done"). The plan keeps one length for
// all its rounds, `schedule.roundMinutes`, their average, because a plan with a key an older app doesn't know is refused
// whole. The rounds aren't alike, though: Quina 1 has the welcome and only songs nobody has heard tonight, the Desgraciat
// ends in half the songs. So the rounds' total (their count × the average) is shared out by how long each one is expected
// to take, and every planned time comes from here: Admin's, and the phones' Horari before the show's own forecast.
//
// The expected lengths are the engine's own: tests/planned-times.test.ts (apps/show) checks them against its forecast
// (plan/night.ts nightWalk) and its config, so a change to the Pace, the calibration or the allowances has to come here too.
import { breakSecAfter, plannedEndMs } from './out-of-play.ts';
import { roundSide, type RoundPlan, type SchedulePlan } from './plan.ts';
import type { RoundKind } from './vocabulary.ts';

/** What a round takes besides its songs, in seconds: the engine's Schedule starts from these (config.ts SCHEDULE). */
export const ROUND_ALLOWANCES_SEC = Object.freeze({
  /** The night's first intro, the welcome: 2025's took 5.3 min from the Game's start to the first song. */
  welcome: 300,
  /** Any other round's intro, to its first landing: the presenters' introduction, the Shuffle, the first Spin. */
  intro: 60,
  /** A Line's stop, on top of its song's slot (2025: 70–134 s with the song). None in the Desgraciat. */
  line: 100,
  /** The Bingo's Check (or the last card standing's) and the Celebration, to the Break (2025: 1.9–3.7 min). */
  finish: 150,
});

/** Songs a round is expected to last, with about the cards 2025 sold (190 normal, 151 especial). */
export const ROUND_SONGS: Readonly<Record<RoundKind, number>> = Object.freeze({ normal: 46, special: 47, desgraciat: 21 });

/**
 * Seconds from a song's landing to the next in «Auto», unsteered, as the engine really lands them: its slot (PACE_DEFAULT_SEC,
 * the Especial's own Pace) × the measured SCHEDULE_GAPS (the phrases, the late Phases' stretch, a Claim's room).
 */
export const LANDED_SONG_SEC: Readonly<Record<RoundKind, { repeat: number; firstPlay: number }>> = Object.freeze({
  normal: { repeat: 15.4, firstPlay: 18.7 },
  special: { repeat: 17.9, firstPlay: 23.1 },
  desgraciat: { repeat: 23.7, firstPlay: 30.4 },
});

/** Songs in a pool (D100): 2026's have 70 each. */
const POOL_SONGS = 70;

/** What the expected lengths read of a round. A side stands for its pool: every card type's side n is printed from pool n. */
type PlannedRound = Pick<RoundPlan, 'number' | 'kind'> & { side?: number };

/** Each round's expected length in seconds, from its intro to its Break, in play order: later rounds repeat more songs. */
export function expectedRoundSecs(rounds: readonly PlannedRound[]): number[] {
  const unplayed = new Map<number, number>();
  return rounds.map((round, i) => {
    const side = roundSide(round);
    const left = unplayed.get(side) ?? POOL_SONGS;
    const songs = ROUND_SONGS[round.kind];
    // Its Queue is a Shuffle of the whole pool, so its share of songs nobody has heard tonight is the pool's.
    const firstPlays = (songs * left) / POOL_SONGS;
    unplayed.set(side, left - firstPlays);
    const song = LANDED_SONG_SEC[round.kind];
    const gaps = songs - 1;
    const first = (firstPlays * gaps) / songs;
    const allowances = (i === 0 ? ROUND_ALLOWANCES_SEC.welcome : ROUND_ALLOWANCES_SEC.intro) + (round.kind === 'desgraciat' ? 0 : ROUND_ALLOWANCES_SEC.line) + ROUND_ALLOWANCES_SEC.finish;
    return allowances + first * song.firstPlay + (gaps - first) * song.repeat;
  });
}

type PlannedSchedule = { rounds: readonly PlannedRound[]; schedule: SchedulePlan };

/** Each round's planned length in minutes, in play order: `roundMinutes` on average, shared out by expectedRoundSecs. */
export function plannedRoundMinutes(plan: { rounds: readonly PlannedRound[]; schedule: Pick<SchedulePlan, 'roundMinutes'> }): number[] {
  const expected = expectedRoundSecs(plan.rounds);
  const total = expected.reduce((sum, sec) => sum + sec, 0);
  return expected.map((sec) => (sec / total) * plan.rounds.length * plan.schedule.roundMinutes);
}

/**
 * When each planned round starts (its intro; the night's first is the welcome, at the plan's start), and the night's end
 * (plannedEndMs). Null without a planned start.
 */
export function plannedTimes(plan: PlannedSchedule): { starts: Map<number, number>; endMs: number } | null {
  const endMs = plannedEndMs(plan);
  if (endMs === null || plan.schedule.startAtMs === null) return null;
  const minutes = plannedRoundMinutes(plan);
  const starts = new Map<number, number>();
  let at = plan.schedule.startAtMs;
  plan.rounds.forEach((round, i) => {
    starts.set(round.number, at);
    at += minutes[i]! * 60_000 + breakSecAfter(plan, round.number, 0) * 1000;
  });
  return { starts, endMs };
}

/** The `roundMinutes` that end the night at `endMs` (Admin's «Final previst»): any number, for the plan's check to judge.
 * Null without a planned start or rounds. */
export function roundMinutesForEnd(plan: PlannedSchedule, endMs: number): number | null {
  const none = plannedEndMs({ ...plan, schedule: { ...plan.schedule, roundMinutes: 0 } });
  return none === null ? null : (endMs - none) / 60_000 / plan.rounds.length;
}
