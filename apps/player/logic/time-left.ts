// The time left to a start, in words, for the countdowns before the night and in a Break (Countdown.svelte). Under a
// day it's the minutes and hours the projector and the console use («12 min», «1 h 20 min»: formatMinutes). Further
// away it's whole days, then whole calendar months (the user, 18 Dec 2026: "if it is several days, it shows it in
// hours. would be nice it showed just days when far away (and months if even further)"). Days and months are counted
// down, never up, so «Falten 2 dies» means at least two full days. Pure, for the tests.
import { formatMinutes, minutesLeft } from '../../../packages/rules/time.ts';

const DAY_MS = 24 * 60 * 60_000;

/** The words, given in the player's strings: «1 dia», «3 dies», «1 mes», «2 mesos». */
export interface TimeLeftWords {
  days: (n: number) => string;
  months: (n: number) => string;
}

/** Whole calendar months from `now` to `at` (never past `at`), in local time. */
export function wholeMonths(atMs: number, nowMs: number): number {
  const at = new Date(atMs);
  const now = new Date(nowMs);
  let months = (at.getFullYear() - now.getFullYear()) * 12 + (at.getMonth() - now.getMonth());
  const stepped = new Date(now);
  stepped.setMonth(now.getMonth() + months);
  if (stepped.getTime() > atMs) months -= 1;
  return Math.max(0, months);
}

/** The time left in words, or null once the start has come (the caller shows its «done» text). */
export function timeLeftWords(atMs: number | null | undefined, nowMs: number, words: TimeLeftWords): string | null {
  const minutes = minutesLeft(atMs, nowMs);
  if (minutes <= 0 || atMs === null || atMs === undefined) return null;
  const leftMs = atMs - nowMs;
  if (leftMs < DAY_MS) return formatMinutes(minutes);
  const months = wholeMonths(atMs, nowMs);
  if (months >= 1) return words.months(months);
  return words.days(Math.floor(leftMs / DAY_MS));
}
