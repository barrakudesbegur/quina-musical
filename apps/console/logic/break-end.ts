// When the Break ends (the user's F31): the console moves its end by minutes or sets it to a clock time at the night's
// place, and sends the result (`intervalEnd`, which the engine takes as the guide's end, D391's rule: a tap per step is
// the press, so each one changes the show at once). Pure: the Break and the clock come in as arguments.
import { INTERVAL_END_MAX_SEC, type IntervalInfo } from '@quina/protocol';
import { fromNightWallTime, nightWallTime } from '../../../packages/rules/time.ts';

/** The steps the console offers, in minutes: −5, −1, +1, +5. */
export const BREAK_END_STEPS = [-5, -1, 1, 5] as const;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Inside what the engine takes: from the Break's start to INTERVAL_END_MAX_SEC after it. */
function within(interval: Pick<IntervalInfo, 'sinceMs'>, ms: number): number {
  return Math.min(interval.sinceMs + INTERVAL_END_MAX_SEC * 1000, Math.max(interval.sinceMs, Math.round(ms)));
}

/**
 * The end moved by `minutes`. Later counts from now once the Break has run over (+1 is a minute from now, not one more
 * minute in the past); earlier never goes before now unless the end already has (−1 while it runs ends it at most now).
 */
export function shiftBreakEnd(interval: Pick<IntervalInfo, 'sinceMs' | 'guideEndMs'>, minutes: number, nowMs: number): number {
  const end = interval.guideEndMs;
  const step = minutes * MINUTE_MS;
  const moved = minutes > 0 ? Math.max(end, nowMs) + step : end > nowMs ? Math.max(end + step, nowMs) : end + step;
  return within(interval, moved);
}

/**
 * The end at a clock time at the night's place (`hour` 0–23): of the moments with that time (yesterday's, today's,
 * tomorrow's), the one nearest the current end, so a Break that runs past midnight takes tomorrow's «12:10 am».
 */
export function breakEndAt(interval: Pick<IntervalInfo, 'sinceMs' | 'guideEndMs'>, hour: number, minute: number): number {
  const day = nightWallTime(interval.guideEndMs);
  const today = fromNightWallTime({ ...day, hour, minute, second: 0 });
  const options = [today - DAY_MS, today, today + DAY_MS].map((ms) => fromNightWallTime({ ...nightWallTime(ms), hour, minute, second: 0 }));
  const nearest = options.reduce((a, b) => (Math.abs(b - interval.guideEndMs) < Math.abs(a - interval.guideEndMs) ? b : a));
  return within(interval, nearest);
}

/** A clock time on the console's 12-hour clock (D-wide: am/pm): the picker's hour 1–12, minute and period. */
export interface Clock12 {
  hour: number;
  minute: number;
  period: 'am' | 'pm';
}

export function clock12(ms: number): Clock12 {
  const { hour, minute } = nightWallTime(ms);
  return { hour: hour % 12 || 12, minute, period: hour < 12 ? 'am' : 'pm' };
}

/** The 24-hour hour of a 12-hour clock time: 12 am is 0, 12 pm is 12. */
export function hour24({ hour, period }: Pick<Clock12, 'hour' | 'period'>): number {
  return (hour % 12) + (period === 'pm' ? 12 : 0);
}
