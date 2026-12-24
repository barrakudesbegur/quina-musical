// The guide's «Horari» tab (NightHours.svelte): the night's rounds with their times, the Breaks between them, whether the
// night is on time and what Auto does about it. Every time is the engine's: `schedule.played` (the rounds as they went),
// `schedule.roundEndMs` (the header's flag), `schedule.gameEndMs` (its moon) and `schedule.night` (the target, Auto's
// steer and the starts to come: `coming`, which agree with the flag and the moon). Nothing is forecast here. Pure: the snapshot and the plan come in.
import { outOfPlayOf, type RoundKind, type ShowState } from '@quina/protocol';
import { nearestMinute } from '../../../packages/rules/time.ts';
import { roundAt, type GamePlan } from '../../../packages/ui/plan.ts';
import { autoPace, type AutoBend } from './pace-panel.ts';
import { NIGHT_ON_TIME_SEC, autoOutOfRoom, nightDriftChip, type DriftTone } from './status.ts';

/** Over, going on now, or still to come. */
export type RowState = 'done' | 'now' | 'next';

export interface RoundRow {
  kind: 'round';
  number: number;
  roundKind: RoundKind;
  state: RowState;
  /** Its intro's start: real once it began, else expected; null when nobody knows it. */
  startMs: number | null;
  /** The round going on: when its Quina should come, or came (`won`); null for the others. */
  endMs: number | null;
  won: boolean;
  /** A round over: how long it took, its Celebration included, in whole minutes; null when unknown. */
  tookMin: number | null;
}

export interface BreakRow {
  kind: 'break';
  afterRound: number;
  state: RowState;
  /** A planned Throw's Break: the night's long one. */
  long: boolean;
  /** How long it took, or how long it is: whole minutes. Null for a short one to come (Auto sets it as it starts). */
  minutes: number | null;
}

export type NightRow = RoundRow | BreakRow;

type Snap = Pick<ShowState, 'schedule' | 'winners' | 'outOfPlay' | 'scene' | 'intro' | 'interval' | 'round' | 'queue'>;

const MIN = 60_000;
const wholeMinutes = (ms: number): number => Math.max(1, Math.round(ms / MIN));

/** The night's rounds in the plan's order, a Break between each two; none without a plan. */
export function nightRows(state: Snap, plan: GamePlan | null): NightRow[] {
  const rounds = plan?.rounds ?? [];
  const out = outOfPlayOf(state, plan);
  const now = out === null ? state.round.number : state.scene === 'roundStart' ? (out.next?.number ?? null) : null;
  /** The last round over: an engine that doesn't send `played`, or a round resumed by hand, says no more of them. */
  const last = out === null ? state.round.number - 1 : (out.previous ?? 0);
  const breakAfter = state.scene === 'interval' ? (out?.previous ?? null) : null;
  const played = new Map((state.schedule.played ?? []).map((r) => [r.number, r] as const));
  const night = state.schedule.night;
  const coming = new Map((night?.coming ?? night?.public.rounds ?? []).map((r) => [r.number, r.startMs] as const));
  const won = now !== null && out === null && state.winners.some((w) => w.round === now && w.kind !== 'line' && w.atMs >= state.round.startedAtMs);

  const rows: NightRow[] = [];
  for (const [i, { number, kind }] of rounds.entries()) {
    const real = played.get(number);
    const rowState: RowState = number === now ? 'now' : real || number <= last ? 'done' : 'next';
    rows.push({
      kind: 'round',
      number,
      roundKind: kind,
      state: rowState,
      startMs: rowState === 'next' ? (coming.get(number) ?? null) : (real?.startMs ?? (rowState === 'now' ? (state.intro?.sinceMs ?? null) : null)),
      endMs: rowState !== 'now' ? null : won ? state.schedule.roundEndMs : nearestMinute(state.schedule.roundEndMs),
      won: rowState === 'now' && won,
      tookMin: rowState === 'done' && real?.startMs != null && real.endMs !== null ? wholeMinutes(real.endMs - real.startMs) : null,
    });
    const next = rounds[i + 1];
    if (!next) break;
    const thrown = plan?.schedule.throws?.find((t) => t.afterRound === number);
    const nextReal = played.get(next.number);
    const breakState: RowState = breakAfter === number ? 'now' : nextReal || next.number === now || next.number <= last ? 'done' : 'next';
    const took = real?.endMs != null && nextReal?.startMs != null ? wholeMinutes(nextReal.startMs - real.endMs) : null;
    const countdown = breakState === 'now' && state.interval ? wholeMinutes(state.interval.guideEndMs - (state.interval.sinceMs ?? state.interval.guideEndMs)) : null;
    rows.push({ kind: 'break', afterRound: number, state: breakState, long: thrown !== undefined, minutes: breakState === 'done' ? took : breakState === 'now' ? countdown : (thrown?.minutes ?? null) });
  }
  return rows;
}

/** The rows in two columns: the second starts at the long Break nearest the middle of the night, else at its middle. */
export function nightColumns(rows: readonly NightRow[]): [NightRow[], NightRow[]] {
  const half = rows.length / 2;
  const long = rows.flatMap((r, i) => (r.kind === 'break' && r.long && Math.abs(i - half) < rows.length / 5 ? [i] : [])).sort((a, b) => Math.abs(a - half) - Math.abs(b - half))[0];
  const at = long ?? Math.max(0, rows.findIndex((r, i) => r.kind === 'round' && i >= half));
  return [rows.slice(0, at), rows.slice(at)];
}

/** How far off the night is: whole minutes, as the header's Drift chip counts them. */
export interface NightDrift {
  tone: DriftTone;
  way: 'onTime' | 'late' | 'early';
  minutes: number;
}

export interface NightEnd {
  /** The night is over: `endMs` is when it ended. */
  over: boolean;
  endMs: number;
  /** The plan's end and how far the night is from it; null without a start in the plan (or an engine that has none). */
  target: { endMs: number; drift: NightDrift } | null;
}

export function nightEnd(state: Snap): NightEnd {
  const { schedule } = state;
  const chip = nightDriftChip(schedule);
  const sec = schedule.gameDriftSec ?? 0;
  const way = Math.abs(sec) < NIGHT_ON_TIME_SEC ? 'onTime' : sec > 0 ? 'late' : 'early';
  return {
    over: state.scene === 'after',
    endMs: nearestMinute(schedule.gameEndMs),
    target: schedule.night && chip ? { endMs: schedule.night.targetEndMs, drift: { tone: chip.tone, way, minutes: Math.round(Math.abs(sec) / 60) } } : null,
  };
}

/** What «Auto» does about the night: off (a Pace picked by hand), or its songs and the next short Break. */
export type AutoNote =
  | { kind: 'hand' }
  | {
      kind: 'auto';
      /** The coming songs: shorter, longer, or as recommended (null). */
      songs: Exclude<AutoBend, { kind: 'own' }> | null;
      /** The round on screen goes at its own Pace: Auto never steers it. */
      own: 'desgraciat' | 'special' | null;
      /** The next Break Auto sets, in s, and whether a long one comes before it; null: none left. */
      nextBreak: { sec: number; afterLong: boolean } | null;
      /** Late, with Auto as fast as it goes. */
      spent: boolean;
    };

/** Null when there's nothing to say: no target to aim at (no start in the plan), or the night is over. */
export function autoNote(state: Snap & Pick<ShowState, 'pace'>, plan: GamePlan | null): AutoNote | null {
  const night = state.schedule.night;
  if (!night || state.scene === 'after') return null;
  if (!night.steer) return { kind: 'hand' };
  const out = outOfPlayOf(state, plan);
  const at = out === null ? state.round.number : (out.next?.number ?? null);
  const round = at === null ? null : roundAt(plan, at, out === null ? state.round.kind : (out.next?.kind ?? 'normal'));
  const bend = autoPace(state.pace, state.schedule, 'normal').bend;
  const songs = bend && bend.kind !== 'own' ? bend : null;
  const { breakSec } = night.steer;
  return {
    kind: 'auto',
    songs,
    own: round && round.kind !== 'normal' && state.scene !== 'interval' ? round.kind : null,
    nextBreak: breakSec === null ? null : { sec: breakSec, afterLong: plan?.schedule.throws?.some((t) => t.afterRound === at) ?? false },
    spent: (state.schedule.gameDriftSec ?? 0) >= NIGHT_ON_TIME_SEC && autoOutOfRoom(night.steer),
  };
}

/** How far a coming start has to move from the minute shown before it changes, so a time near a minute's edge doesn't flicker. */
export const STEADY_MS = 45_000;

/** The minute to show for a coming start: the nearest one, or `shown` while the time is still close to it; never one gone by. */
export function steadyMinute(ms: number, shown: number | undefined, nowMs: number): number {
  const minute = shown !== undefined && Math.abs(ms - shown) < STEADY_MS ? shown : nearestMinute(ms);
  return Math.max(minute, Math.floor(nowMs / MIN) * MIN);
}
