// Horari's rows (D87's J2 look, board Mobil-B-J2; D150, D152; the user, 4 Dec 2026): the card-selling time first
// ("Venda de cartrons", the plan's `doorsAtMs`, only when it has one), the night's opening (round 1's intro, «Començar
// la nit»), the night's rounds in order, each planned Throw's break as a «Descans» after its round, with its minutes
// (numbered only when the plan has several), and the end of the night ("Fi").
//
// "The schedule should update in realtime with predictions, and the past events have the actual time they started,
// without the ~. It is always updating, even if the game starts late" (the user, 4 Dec 2026). So:
// - **Past and current rows** show when they really began, from the feed: the opening its intro's start (`introAtMs`,
//   or the intro on screen), a round its Shuffle (`startedAtMs`), a Descans its Break's start (`breakAtMs`, or the Break
//   on screen). One the feed has no time for (an older cloud) shows none, never a guess.
// - **Rows to come** show a "~" prediction, walked forward from the latest real moment: the opening lasts
//   OPENING_MINUTES, a round its share of the night's pace (@quina/protocol plannedRoundMinutes: Quina 1's new songs take
//   longer, the Desgraciat half), a Break its minutes (breakMinutes: the Interval, or a planned Throw's Descans), and the
//   Break on screen ends at its `guideEndMs` (the console moves it). Nothing is predicted before now: a late night, or
//   a round running long, pushes every row after it. Before anything happened, the opening is due at the plan's
//   `startAtMs`.
// - **The pace** is one average round, which every round to play takes its own share of, so no row is ever squeezed: it
//   is the one that makes the walk end when the cloud expects the night to (`gameEndMs`, the engine's own Schedule at
//   its real Pace and Drift, rounded to 5 minutes), within ROUND_RANGE.
//   The engine counts the night from the coming round's Shuffle, so the opening still to come is added to its end.
//   Without `gameEndMs` (an older cloud, no laptop yet), the plan's `roundMinutes`: before the night, the rows are then
//   Admin's planned times. Once the night began, «Fi» is the walk's end, so the rows and «Fi» tell one story even when
//   the cloud's end is out of range.
// The doors' row keeps the plan's time (the show doesn't record when the doors open): "~" while it's still to come, none
// once it's past or the opening began ("the times that are in the past should not have «~»", the user, 18 Dec 2026).
//
// **The engine's timetable** (`state.schedule`, the user, 18 Dec 2026: the forecast learns tonight's times and Auto
// steers towards the plan's end), when the cloud sends one, replaces the walk for the rows to come: each round not
// started yet at its start there, a Descans its minutes before the round after it, to the minute and never before now.
// Quina 1 starts there with its opening, which has its own row: Quina 1's comes OPENING_MINUTES after it, as in the walk.
// An older cloud or engine sends none, and the walk above stays.
// **«Fi»**: before the night begins (nobody pressed «Començar la nit» yet), the plan's «Final previst» (Admin's,
// `plannedEndMs`) rounded UP to the quarter hour, or the forecast's end so rounded once it's over END_SLACK_MS later (a
// plan that ends at 10:00 pm on the dot, with a forecast of 10:01, is still 10:00 pm) ("even if we actually plan to end
// at 9:55pm we should show the users a consistent 10pm. at least before the show starts, then we may show the exact time
// even if before 10pm", the user, 18 Dec 2026). Once it began, the forecast's end to the minute (or the walk's).
// Pure: the cloud's clock comes in as `nowMs`.
import { ROUND_ALLOWANCES_SEC, plannedRoundMinutes, roundSide } from '@quina/protocol';
import type { PublicPlan } from '../../../packages/ui/plan.ts';
import { breakMinutes, plannedEndMs } from '../../../packages/ui/plan.ts';
import type { PublicState, RoundKind } from '../feed/public.ts';
import { prizeRounds } from './view.ts';

/** Done (gold, ticked), going on now («Ara»), or still to come. */
export type TimelineState = 'done' | 'current' | 'next';

export type TimelineRow =
  /** The doors open and the cards go on sale (the plan's `doorsAtMs`). */
  | { kind: 'doors'; state: 'done' | 'next'; atMs: number; predicted: boolean }
  /** The night's opening: the first round's intro («Començar la nit»: the presenters, then the game explained). */
  | { kind: 'opening'; state: TimelineState; atMs: number | null; predicted: boolean }
  | {
      kind: 'round';
      number: number;
      roundKind: RoundKind;
      state: TimelineState;
      /** When it started, else when it should (`predicted`), else null. */
      atMs: number | null;
      predicted: boolean;
    }
  /**
   * A planned Throw's break after round `afterRound` («Descans»): `minutes` long (the plan's), `order` among the
   * night's `count` of them (numbered only when there are several).
   */
  | { kind: 'throw'; order: number; count: number; minutes: number; afterRound: number; state: TimelineState; atMs: number | null; predicted: boolean }
  /** The expected end of the night. Gone once the night is over: nobody knows when it really ended. */
  | { kind: 'end'; state: 'next'; atMs: number; predicted: true };

/**
 * The night's opening, from «Començar la nit» to Quina 1's Shuffle: the presenters, the game explained, round 1's
 * prizes (2025's took 5 minutes). It is part of Quina 1's planned length.
 */
export const OPENING_MINUTES = ROUND_ALLOWANCES_SEC.welcome / 60;

/** An average round's plausible length, in minutes: the pace fitted to the cloud's end stays in it. */
export const ROUND_RANGE = [8, 40] as const;

/** A round in play past its predicted end still has this long to go (its last songs and its Check). */
const LEFT_MS = 2 * 60_000;

const MIN = 60_000;

/** «Fi» before the night: rounded up to this (9:52 pm → 10:00 pm). */
export const END_ROUNDING_MS = 15 * MIN;
/** «Fi» before the night: a forecast at most this much past the plan's end is the plan's, not the next quarter hour's. */
export const END_SLACK_MS = 5 * MIN;

/** A forecast time as Horari shows it: to the minute. */
const toMinute = (ms: number): number => Math.round(ms / MIN) * MIN;

/** A round as the walk sees it. */
interface Walked {
  /** When it started (real) or should (predicted), or null. */
  startMs: number | null;
  started: boolean;
  /** When it ends (real: its Break's start) or should, or null. */
  endMs: number | null;
  /** When the Break after it began (real) or should (predicted), or null. */
  breakMs: number | null;
  breakReal: boolean;
}

export function timelineOf(plan: PublicPlan | null, state: PublicState | null, nowMs: number): TimelineRow[] {
  const rounds = prizeRounds(plan, state);
  if (!rounds.length) return [];
  const played = new Map((state?.rounds ?? []).map((r) => [r.number, r] as const));
  const after = state?.scene === 'after';
  const schedule = plan?.schedule;
  const throws = [...(schedule?.throws ?? [])].sort((a, b) => a.afterRound - b.afterRound);
  const first = rounds[0].number;
  const intro = state?.scene === 'roundStart' ? state.intro : null;
  const openingReal = played.get(first)?.introAtMs ?? (intro?.round === first ? (intro.sinceMs ?? null) : null);
  const openingState: TimelineState = played.has(first) ? 'done' : intro?.round === first ? 'current' : 'next';
  // "~" the plan's start, or now if that's past, until it begins.
  const openingDue = openingState === 'next' && schedule?.startAtMs != null ? Math.max(schedule.startAtMs, nowMs) : null;
  // Quina 1's Shuffle: the opening's length after it began, or after it's due.
  const firstShuffle =
    openingState === 'current' ? Math.max(nowMs, (openingReal ?? nowMs) + OPENING_MINUTES * MIN)
    : openingDue === null ? null
    : openingDue + OPENING_MINUTES * MIN;

  /** Each round's share of an average one (1). */
  const shares = plannedRoundMinutes({
    rounds: rounds.map((r) => ({ number: r.number, kind: r.kind, side: roundSide(plan?.rounds.find((p) => p.number === r.number) ?? {}) })),
    schedule: { roundMinutes: 1 },
  });
  /** The night walked at `unitMs`, an average round's length, for the rounds still to play. */
  const walk = (unitMs: number): Walked[] => {
    let cursor: number | null = firstShuffle;
    return rounds.map((round, i) => {
      const real = played.get(round.number);
      // Quina 1's length has the opening in it, which is already behind its Shuffle.
      const lengthMs = Math.max(0, shares[i] * unitMs - (i === 0 ? OPENING_MINUTES * MIN : 0));
      let startMs: number | null;
      let endMs: number | null;
      if (real) {
        startMs = real.startedAtMs;
        endMs = real.ended ? (real.breakAtMs ?? nowMs) : Math.max(nowMs + LEFT_MS, real.startedAtMs + lengthMs);
      } else {
        startMs = cursor === null ? null : Math.max(cursor, nowMs);
        endMs = startMs === null ? null : startMs + lengthMs;
      }
      const next = rounds[i + 1]?.number;
      const breakOn = state?.scene === 'interval' && state.interval?.nextRound === next ? state.interval : null;
      const breakReal = real?.breakAtMs ?? breakOn?.sinceMs ?? null;
      const breakMs = breakReal ?? endMs;
      // The next round's Shuffle: now, if its intro is on screen; the Break's end the console set, if in it; else this
      // Break's planned end.
      if (next !== undefined && intro?.round === next) cursor = nowMs;
      else if (breakOn) cursor = breakOn.guideEndMs;
      else cursor = breakMs === null || !schedule ? null : breakMs + breakMinutes(schedule, round.number) * MIN;
      return { startMs, started: real !== undefined, endMs, breakMs, breakReal: breakReal !== null };
    });
  };
  const lastEnd = (w: readonly Walked[]): number | null => w.at(-1)?.endMs ?? null;
  // The engine's end counts from the coming round's Shuffle, as the engine sees it: the opening's start (or now).
  const engineFrom = openingState === 'current' ? nowMs : openingDue;
  const openingLeftMs = firstShuffle !== null && engineFrom !== null ? firstShuffle - engineFrom : 0;
  const cloudEndMs = after || state?.gameEndMs == null ? null : state.gameEndMs + openingLeftMs;
  const walked = walk(paceOf(walk, lastEnd, cloudEndMs, (schedule?.roundMinutes ?? 0) * MIN));
  // The engine's timetable for the rounds to come, to the minute and never before now (none after the night).
  const forecast = after ? null : (state?.schedule ?? null);
  const forecastStart = new Map((forecast?.rounds ?? []).map((r) => [r.number, Math.max(toMinute(r.startMs), nowMs)] as const));
  const forecastRow = (number: number): number | undefined => {
    const at = forecastStart.get(number);
    return number === first && at !== undefined ? Math.max(at, firstShuffle ?? at) : at;
  };
  // Nothing has begun: no round played, «Benvinguda» not on.
  const begun = openingState !== 'next' || played.size > 0 || (state != null && state.scene !== 'before');

  const rows: TimelineRow[] = [];
  const doorsAtMs = schedule?.doorsAtMs;
  if (doorsAtMs != null) {
    const done = openingState !== 'next' || played.size > 0;
    rows.push({ kind: 'doors', state: done ? 'done' : 'next', atMs: doorsAtMs, predicted: !done && nowMs < doorsAtMs });
  }
  // A real time once it began (none from an older cloud); still to come, never after Quina 1's forecast start.
  const firstForecast = forecastStart.get(first);
  const openingAt = openingDue !== null && firstForecast !== undefined ? Math.min(openingDue, firstForecast) : openingDue;
  rows.push({ kind: 'opening', state: openingState, atMs: openingReal ?? openingAt, predicted: openingReal === null && openingAt !== null });
  rounds.forEach((round, i) => {
    const w = walked[i];
    const startMs = w.started ? w.startMs : (forecastRow(round.number) ?? w.startMs);
    rows.push({
      kind: 'round',
      number: round.number,
      roundKind: round.kind,
      state: round.state === 'done' || round.state === 'current' ? round.state : 'next',
      atMs: startMs,
      predicted: !w.started && startMs !== null,
    });
    const order = throws.findIndex((t) => t.afterRound === round.number) + 1;
    if (!order || !schedule) return;
    const next = rounds[i + 1]?.number;
    const over = next !== undefined && (played.has(next) || intro?.round === next);
    const on = !over && state?.scene === 'interval' && state.interval?.nextRound === next;
    const throwState: TimelineState = over || (after && played.get(round.number)?.ended === true) ? 'done' : on ? 'current' : 'next';
    const known = throwState === 'next' || w.breakReal;
    // While it's on, as long as its countdown: on a very late night Auto shortens it (6 minutes at the least).
    const live = on && state?.interval?.sinceMs !== undefined ? state.interval.guideEndMs - state.interval.sinceMs : null;
    const minutes = live === null ? breakMinutes(schedule, round.number) : Math.max(1, Math.round(live / MIN));
    // To come, with a forecast for the round after it: its planned minutes before that round.
    const nextForecast = next === undefined || w.breakReal ? undefined : forecastStart.get(next);
    const breakMs = nextForecast !== undefined ? Math.max(nextForecast - minutes * MIN, nowMs) : w.breakMs;
    rows.push({
      kind: 'throw',
      order,
      count: throws.length,
      minutes,
      afterRound: round.number,
      state: throwState,
      atMs: known ? breakMs : null,
      predicted: known && !w.breakReal && breakMs !== null,
    });
  });
  const liveEndMs = after ? null : forecast ? Math.max(toMinute(forecast.endMs), nowMs) : (lastEnd(walked) ?? state?.gameEndMs ?? null);
  const planEndMs = plan ? plannedEndMs(plan) : null;
  const endMs = liveEndMs === null || begun || planEndMs === null ? liveEndMs : upToQuarter(liveEndMs > planEndMs + END_SLACK_MS ? liveEndMs : planEndMs);
  if (endMs !== null) rows.push({ kind: 'end', state: 'next', atMs: endMs, predicted: true });
  return rows;
}

/** Up to the next quarter hour (a time on one stays): on epoch ms, as Begur's zone is whole hours off UTC. */
function upToQuarter(ms: number): number {
  return Math.ceil(ms / END_ROUNDING_MS) * END_ROUNDING_MS;
}

/**
 * An average round's length (ms) for the rounds still to play: the one in ROUND_RANGE whose walk ends at the cloud's end
 * (the walk's end grows with it, so a bisection finds it), the nearest bound when none does, or the plan's
 * `planMs` without a cloud's end.
 */
function paceOf(walk: (unitMs: number) => readonly Walked[], lastEnd: (w: readonly Walked[]) => number | null, cloudEndMs: number | null, planMs: number): number {
  if (cloudEndMs === null) return planMs;
  let lo = ROUND_RANGE[0] * MIN;
  let hi = ROUND_RANGE[1] * MIN;
  const endAt = (unitMs: number) => lastEnd(walk(unitMs));
  const loEnd = endAt(lo);
  const hiEnd = endAt(hi);
  if (loEnd === null || hiEnd === null) return planMs;
  if (loEnd >= cloudEndMs) return lo;
  if (hiEnd <= cloudEndMs) return hi;
  // Under a millisecond a round, so «Fi» lands on the cloud's end to the second.
  for (let i = 0; i < 48 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if ((endAt(mid) ?? cloudEndMs) < cloudEndMs) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** A row's key in a keyed list. */
export function timelineKey(row: TimelineRow): string {
  if (row.kind === 'round') return `round:${row.number}`;
  if (row.kind === 'throw') return `throw:${row.afterRound}`;
  return row.kind;
}
