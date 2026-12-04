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
// - **Rows to come** show a "~" prediction, walked forward from the latest real moment as the plan paces the night: a
//   round lasts the plan's `roundMinutes`, a Break its minutes (breakMinutes), and the Break on screen ends at its
//   `guideEndMs` (the console moves it). Nothing is predicted before now: a late night pushes every row after it.
//   Before anything happened, the opening is due at the plan's `startAtMs`.
// - **The cloud's expected end** (`gameEndMs`, the engine's own Schedule at its real Pace, rounded to 5 minutes) is the
//   end row, and the rounds still to play stretch or shrink together to meet it (`fitRounds`), so the rows and «Fi»
//   tell one story. Without it, the end is the last round's predicted end.
// The doors' row keeps the plan's time (the show doesn't record when the doors open): "~" until the opening began.
// Pure: the cloud's clock comes in as `nowMs`.
import type { PublicPlan } from '../../../packages/ui/plan.ts';
import { breakMinutes } from '../../../packages/ui/plan.ts';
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

/** The rounds still to play may stretch to this much of their planned length to meet the cloud's end, or shrink to it. */
export const FIT_LIMITS = [0.5, 2] as const;

const MIN = 60_000;

/** A round as the walk sees it. */
interface Walked {
  /** When it started (real) or should (predicted), or null. */
  startMs: number | null;
  started: boolean;
  /** When the Break after it began (real) or should (predicted), or null. */
  breakMs: number | null;
  breakReal: boolean;
  /** Its planned time still to play (ms), at the plan's pace: what `fitRounds` scales. */
  toPlayMs: number;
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
  const openingReal = played.get(first)?.introAtMs ?? (intro?.round === first ? intro.sinceMs : undefined) ?? null;
  const openingAnchor = openingReal ?? schedule?.startAtMs ?? null;

  /** The night walked at `scale` × the plan's round length for what is still to play. */
  const walk = (scale: number): Walked[] => {
    const roundMs = (schedule?.roundMinutes ?? 0) * MIN;
    let cursor: number | null = openingAnchor;
    return rounds.map((round, i) => {
      const real = played.get(round.number);
      const started = real !== undefined;
      const startMs = started ? real.startedAtMs : cursor === null ? null : Math.max(cursor, nowMs);
      let toPlayMs = 0;
      let endMs: number | null = null;
      if (real?.ended) endMs = real.breakAtMs ?? nowMs;
      else if (started) {
        toPlayMs = Math.max(0, real.startedAtMs + roundMs - nowMs);
        endMs = nowMs + toPlayMs * scale;
      } else if (startMs !== null) {
        toPlayMs = roundMs;
        endMs = startMs + roundMs * scale;
      }
      const next = rounds[i + 1]?.number;
      const breakOn = state?.scene === 'interval' && state.interval?.nextRound === next ? state.interval : null;
      const breakReal = real?.breakAtMs ?? breakOn?.sinceMs ?? null;
      const breakMs = breakReal ?? endMs;
      // The next round's intro: now, if on screen; the Break's end the console set, if in it; else this Break's planned end.
      if (next !== undefined && intro?.round === next) cursor = nowMs;
      else if (breakOn) cursor = breakOn.guideEndMs;
      else cursor = breakMs === null || !schedule ? null : breakMs + breakMinutes(schedule, round.number) * MIN;
      return { startMs, started, breakMs, breakReal: breakReal !== null, toPlayMs };
    });
  };

  const plain = walk(1);
  const lastEnd = (w: readonly Walked[]): number | null => {
    const last = w.at(-1);
    if (!last || last.startMs === null) return null;
    return played.get(rounds[rounds.length - 1].number)?.ended ? null : last.started ? nowMs + last.toPlayMs : last.startMs + last.toPlayMs;
  };
  const endMs = after ? null : (state?.gameEndMs ?? lastEnd(plain));
  const scale = fitRounds(plain, lastEnd(plain), after ? null : (state?.gameEndMs ?? null));
  const walked = scale === 1 ? plain : walk(scale);

  const rows: TimelineRow[] = [];
  const openingState: TimelineState = played.has(first) ? 'done' : intro?.round === first ? 'current' : 'next';
  const doorsAtMs = schedule?.doorsAtMs;
  if (doorsAtMs != null) {
    const done = openingState !== 'next' || played.size > 0;
    rows.push({ kind: 'doors', state: done ? 'done' : 'next', atMs: doorsAtMs, predicted: !done });
  }
  // A real time once it began (none from an older cloud); "~" the plan's start, or now if that's past, until then.
  const openingDue = openingState === 'next' && openingAnchor !== null ? Math.max(openingAnchor, nowMs) : null;
  rows.push({ kind: 'opening', state: openingState, atMs: openingReal ?? openingDue, predicted: openingReal === null && openingDue !== null });
  rounds.forEach((round, i) => {
    const w = walked[i];
    rows.push({
      kind: 'round',
      number: round.number,
      roundKind: round.kind,
      state: round.state === 'done' || round.state === 'current' ? round.state : 'next',
      atMs: w.startMs,
      predicted: !w.started && w.startMs !== null,
    });
    const order = throws.findIndex((t) => t.afterRound === round.number) + 1;
    if (!order || !schedule) return;
    const next = rounds[i + 1]?.number;
    const over = next !== undefined && (played.has(next) || intro?.round === next);
    const on = !over && state?.scene === 'interval' && state.interval?.nextRound === next;
    const throwState: TimelineState = over || (after && played.get(round.number)?.ended === true) ? 'done' : on ? 'current' : 'next';
    const known = throwState === 'next' || w.breakReal;
    rows.push({
      kind: 'throw',
      order,
      count: throws.length,
      minutes: breakMinutes(schedule, round.number),
      afterRound: round.number,
      state: throwState,
      atMs: known ? w.breakMs : null,
      predicted: !w.breakReal && w.breakMs !== null,
    });
  });
  if (endMs !== null) rows.push({ kind: 'end', state: 'next', atMs: endMs, predicted: true });
  return rows;
}

/**
 * How much the rounds still to play stretch (>1) or shrink (<1) so the night ends at the cloud's expected end, within
 * FIT_LIMITS; 1 without an end to meet or anything left to play.
 */
function fitRounds(walked: readonly Walked[], plannedEndMs: number | null, cloudEndMs: number | null): number {
  if (plannedEndMs === null || cloudEndMs === null) return 1;
  const toPlayMs = walked.reduce((sum, w) => sum + w.toPlayMs, 0);
  if (toPlayMs <= 0) return 1;
  return Math.min(FIT_LIMITS[1], Math.max(FIT_LIMITS[0], 1 + (cloudEndMs - plannedEndMs) / toPlayMs));
}

/** A row's key in a keyed list. */
export function timelineKey(row: TimelineRow): string {
  if (row.kind === 'round') return `round:${row.number}`;
  if (row.kind === 'throw') return `throw:${row.afterRound}`;
  return row.kind;
}
