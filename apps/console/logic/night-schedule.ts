// The guide's «Horari» tab (NightHours.svelte): the night's rounds with their times and how far each start is from the
// plan's (protocol planned-times.ts), the long Descans, how the night will end and what Auto does about it. Every other time is
// the engine's: `schedule.played` (the rounds as they went),
// `schedule.roundEndMs` (the header's flag), `schedule.gameEndMs` (its moon) and `schedule.night` (the target, Auto's
// steer and the starts to come: `coming`, which agree with the flag and the moon). Nothing is forecast here. Pure: the snapshot and the plan come in.
import { outOfPlayOf, plannedTimes, type RoundKind, type ShowState } from '@quina/protocol';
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
  /** Its start in the plan (protocol planned-times.ts); null without a start in the plan. */
  plannedMs: number | null;
  /** The round going on: when its Quina should come, or came (`won`); null for the others. */
  endMs: number | null;
  won: boolean;
  /** The short Break going on leads to it. */
  afterBreakNow: boolean;
}

/** The night's long Break, a planned Throw's. The short ones are only the lines between two rounds. */
export interface BreakRow {
  kind: 'break';
  afterRound: number;
  state: RowState;
  /** How long it took, or how long it is: whole minutes; null when unknown. */
  minutes: number | null;
}

export type NightRow = RoundRow | BreakRow;

type Snap = Pick<ShowState, 'schedule' | 'winners' | 'outOfPlay' | 'scene' | 'intro' | 'interval' | 'round' | 'queue'>;

const MIN = 60_000;
const wholeMinutes = (ms: number): number => Math.max(1, Math.round(ms / MIN));

/** The night's rounds in the plan's order, with its long Breaks among them; none without a plan. */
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
  const planned = plan ? plannedTimes(plan)?.starts : null;
  const won = now !== null && out === null && state.winners.some((w) => w.round === now && w.kind !== 'line' && w.atMs >= state.round.startedAtMs);
  const thrown = (number: number) => plan?.schedule.throws?.find((t) => t.afterRound === number);

  const rows: NightRow[] = [];
  for (const [i, { number, kind }] of rounds.entries()) {
    const real = played.get(number);
    const before = rounds[i - 1]?.number;
    const rowState: RowState = number === now ? 'now' : real || number <= last ? 'done' : 'next';
    rows.push({
      kind: 'round',
      number,
      roundKind: kind,
      state: rowState,
      startMs: rowState === 'next' ? (coming.get(number) ?? null) : (real?.startMs ?? (rowState === 'now' ? (state.intro?.sinceMs ?? null) : null)),
      plannedMs: planned?.get(number) ?? null,
      endMs: rowState !== 'now' ? null : won ? state.schedule.roundEndMs : nearestMinute(state.schedule.roundEndMs),
      won: rowState === 'now' && won,
      afterBreakNow: before !== undefined && before === breakAfter && !thrown(before),
    });
    const next = rounds[i + 1];
    const long = thrown(number);
    if (!next || !long) continue;
    const nextReal = played.get(next.number);
    const breakState: RowState = breakAfter === number ? 'now' : nextReal || next.number === now || next.number <= last ? 'done' : 'next';
    const took = real?.endMs != null && nextReal?.startMs != null ? wholeMinutes(nextReal.startMs - real.endMs) : null;
    const countdown = state.interval ? wholeMinutes(state.interval.guideEndMs - (state.interval.sinceMs ?? state.interval.guideEndMs)) : null;
    rows.push({ kind: 'break', afterRound: number, state: breakState, minutes: breakState === 'done' ? took : breakState === 'now' ? countdown : long.minutes });
  }
  return rows;
}

/** A stretch of rounds in two columns, read down the first and then the second, or a long Break across both. */
export type NightBlock = { kind: 'rounds'; columns: [RoundRow[], RoundRow[]] } | { kind: 'break'; row: BreakRow };

export function nightBlocks(rows: readonly NightRow[]): NightBlock[] {
  const blocks: NightBlock[] = [];
  let stretch: RoundRow[] = [];
  const close = (): void => {
    const half = Math.ceil(stretch.length / 2);
    if (half) blocks.push({ kind: 'rounds', columns: [stretch.slice(0, half), stretch.slice(half)] });
    stretch = [];
  };
  for (const row of rows) {
    if (row.kind === 'round') stretch.push(row);
    else {
      close();
      blocks.push({ kind: 'break', row });
    }
  }
  close();
  return blocks;
}

/** A round's start against the plan's: whole minutes, and whether time was lost on the way there from the round before. */
export interface StartDelta {
  way: 'onTime' | 'late' | 'early';
  minutes: number;
  /** Two minutes or more later against the plan than the round before (a speedrun timer's «losing time», without its
   *  seconds); false where it holds or wins time back. */
  losing: boolean;
}

/** A round's start as the tab shows it. */
export interface ShownStart {
  atMs: number;
  delta: StartDelta | null;
}

/**
 * Each round's shown start and how far it is from the plan's. The coming ones keep the minute in `shown` until their
 * forecast really moves (steadyMinute), and say nothing while they are on time: only what is off the plan needs a word.
 * Under two minutes, as the header's Drift chip, is on time.
 */
export function shownStarts(rows: readonly NightRow[], shown: Map<number, number>, nowMs: number): Map<number, ShownStart> {
  const out = new Map<number, ShownStart>();
  let before = 0;
  for (const row of rows) {
    if (row.kind !== 'round' || row.startMs === null) continue;
    const coming = row.state === 'next';
    const atMs = coming ? steadyMinute(row.startMs, shown.get(row.number), nowMs) : row.startMs;
    if (coming) shown.set(row.number, atMs);
    if (row.plannedMs === null) {
      out.set(row.number, { atMs, delta: null });
      continue;
    }
    const minutes = Math.round((atMs - row.plannedMs) / MIN);
    const way = Math.abs(minutes) * 60 < NIGHT_ON_TIME_SEC ? 'onTime' : minutes > 0 ? 'late' : 'early';
    out.set(row.number, { atMs, delta: coming && way === 'onTime' ? null : { way, minutes: Math.abs(minutes), losing: (minutes - before) * 60 >= NIGHT_ON_TIME_SEC } });
    before = minutes;
  }
  return out;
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
