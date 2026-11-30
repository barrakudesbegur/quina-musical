// When the Break ends (the user's F31, F51): the console moves its end by minutes or sets it to a clock time at the
// night's place (a native time field), and sends the result (`intervalEnd`, which the engine takes as the guide's end,
// D391's rule: a tap per step is the press, so each one changes the show at once); beside them, a small ring with the
// minutes left, as the projector's. Pure: the Break and the clock come in as arguments.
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

/** The end as a native time field's value («22:15»: 24-hour, at the night's place; the field shows it the device's way). */
export function timeFieldValue(ms: number): string {
  const { hour, minute } = nightWallTime(ms);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** A time field's value («22:15», «22:15:30») as an hour and minute, or null when it's empty or not a time. */
export function readTimeField(value: string): { hour: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

/**
 * The ring beside the end (F51), as the projector's Break ring (F31): the minutes left, whole minutes rounded up (the
 * last one reads 1), or null once the time is up («Ara»); and the share left, 1 → 0 from the Break's start to its end.
 */
export function breakRing(interval: Pick<IntervalInfo, 'sinceMs' | 'guideEndMs'>, nowMs: number): { minutes: number | null; left: number } {
  const leftMs = interval.guideEndMs - nowMs;
  const span = interval.guideEndMs - interval.sinceMs;
  const left = span > 0 ? Math.min(1, Math.max(0, leftMs / span)) : 0;
  return { minutes: leftMs > 0 ? Math.ceil(leftMs / MINUTE_MS) : null, left: Math.round(left * 1000) / 1000 };
}
