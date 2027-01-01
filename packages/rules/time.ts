// Time helpers shared by the screens. Devices share epoch-ms timestamps, never an audio clock (ADR 0002),
// so a screen on another device corrects its own clock by an estimated offset before it computes a
// countdown. Pure apart from the `now` that callers pass in.

/**
 * Estimates the offset between this device's clock and the sender's. Feed it every message that carries
 * the sender's time (`state.atMs`, the public feed's `nowMs`) together with the local time it arrived.
 * One-way latency makes each sample read slightly behind. So it keeps the largest offset of recent samples,
 * which is the one with the least delay.
 */
export class ClockOffset {
  private samples: number[] = [];
  private readonly keep: number;

  constructor(keep = 8) {
    this.keep = keep;
  }

  /** A new connection can have a different sender or a corrected clock. */
  reset(): void {
    this.samples.length = 0;
  }

  /** `senderMs`: the sender's clock in the message; `localMs`: Date.now() when it arrived. */
  add(senderMs: number, localMs: number): void {
    if (!Number.isFinite(senderMs) || !Number.isFinite(localMs)) return;
    this.samples.push(senderMs - localMs);
    if (this.samples.length > this.keep) this.samples.shift();
  }

  /** Milliseconds to add to the local clock to read the sender's (0 before any sample). */
  get offsetMs(): number {
    return this.samples.length ? Math.max(...this.samples) : 0;
  }

  /** The sender's clock now, from a local `Date.now()`. */
  now(localMs: number): number {
    return localMs + this.offsetMs;
  }
}

/**
 * A page's clock against the relay's by round trips (`clock.ping` / `clock.pong`, D277, plan §1.3): each sample is
 * the page's clock when it asked and when the answer came, and the relay's clock in the answer. The relay read its
 * clock somewhere in between, so the sample with the shortest round trip pins it best: its offset is the relay's
 * clock minus the round trip's midpoint, off by at most half that round trip (on this laptop, a fraction of a ms).
 * Keeps the best of the last `keep` samples, so a clock that changes (another device's, M6) is followed.
 */
export class RoundTripClock {
  private samples: { rttMs: number; offsetMs: number }[] = [];
  private readonly keep: number;

  constructor(keep = 16) {
    this.keep = keep;
  }

  /** `sentMs` and `receivedMs`: this page's clock when the ping left and the pong arrived; `relayMs`: the relay's in the pong. */
  add(sentMs: number, relayMs: number, receivedMs: number): void {
    if (![sentMs, relayMs, receivedMs].every(Number.isFinite) || receivedMs < sentMs) return;
    this.samples.push({ rttMs: receivedMs - sentMs, offsetMs: relayMs - (sentMs + receivedMs) / 2 });
    if (this.samples.length > this.keep) this.samples.shift();
  }

  /** How many samples it has (none: the offset is 0, the same clock). */
  get count(): number {
    return this.samples.length;
  }

  /** The best sample: the shortest round trip kept, or null before any. */
  get best(): { rttMs: number; offsetMs: number } | null {
    return this.samples.reduce<{ rttMs: number; offsetMs: number } | null>((b, s) => (!b || s.rttMs < b.rttMs ? s : b), null);
  }

  /** Milliseconds to add to this page's clock to read the relay's (0 before any sample). */
  get offsetMs(): number {
    return this.best?.offsetMs ?? 0;
  }

  /** The relay's clock now, from this page's clock. */
  now(localMs: number): number {
    return localMs + this.offsetMs;
  }
}

/** Whole seconds left until `atMs` (never negative), or null. */
export function secondsLeft(atMs: number | null | undefined, nowMs: number): number | null {
  if (atMs === null || atMs === undefined) return null;
  return Math.max(0, Math.ceil((atMs - nowMs) / 1000));
}

/**
 * Whole minutes left until `atMs`, rounded up, so the last minute reads 1 (the user's F31, 29 Nov: "dont show "<1"
 * simply "1" min"); 0 once it's reached, or with no time.
 */
export function minutesLeft(atMs: number | null | undefined, nowMs: number): number {
  if (atMs === null || atMs === undefined || !Number.isFinite(atMs)) return 0;
  return Math.max(0, Math.ceil((atMs - nowMs) / 60_000));
}

/**
 * A rough time left in words, from whole minutes: «12 min», «1 h 20 min», «2 h» (the user, 7 Dec 2026: "before start:
 * falten xx:xx should say minutes or something"). The countdowns to a start are guides (the presenters start by hand),
 * so they never tick seconds.
 */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** "m:ss" for a countdown. */
export function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The night's place (Begur): every clock time on every screen is its time there, whatever time zone the device is set
 * to (a phone from abroad, a laptop left on another zone), so the start, the ends and the schedule agree everywhere.
 */
export const NIGHT_TIME_ZONE = 'Europe/Madrid';

/** A wall-clock time at the night's place: month 1–12, hour 0–23. */
export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const NIGHT_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: NIGHT_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** The wall-clock time at the night's place of an epoch-ms moment. */
export function nightWallTime(ms: number): WallTime {
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(NIGHT_PARTS.formatToParts(ms).find((p) => p.type === type)?.value ?? 0);
  return { year: part('year'), month: part('month'), day: part('day'), hour: part('hour') % 24, minute: part('minute'), second: part('second') };
}

/**
 * The epoch-ms moment a wall-clock time at the night's place names (the inverse of nightWallTime): the zone's offset
 * there, checked once more across a daylight-saving change. An hour the spring change skips reads as the one after it.
 */
export function fromNightWallTime(w: WallTime): number {
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  let ms = asUtc;
  for (let i = 0; i < 2; i++) {
    const seen = nightWallTime(ms);
    ms = asUtc - (Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second) - ms);
  }
  return ms;
}

/** A clock time at the night's place split for display: "10:14" and "pm". 12-hour clock, as the user asked for every
 * screen. */
export interface ClockParts {
  time: string;
  period: 'am' | 'pm';
}

/** The parts of a clock time at the night's place, or null without a time. Midnight is "12:00 am", noon "12:00 pm". */
export function clockParts(ms: number | null | undefined): ClockParts | null {
  if (!ms) return null;
  const { hour: h, minute } = nightWallTime(ms);
  return { time: `${h % 12 || 12}:${String(minute).padStart(2, '0')}`, period: h < 12 ? 'am' : 'pm' };
}

/** "10:14 pm", 12-hour clock time at the night's place, or "—". */
export function formatClock(ms: number | null | undefined): string {
  const parts = clockParts(ms);
  return parts ? `${parts.time} ${parts.period}` : '—';
}

/** An expected time to the nearest minute, as formatDrift rounds: the night's shown end less the plan's is the shown Drift. */
export function nearestMinute(ms: number): number {
  return Math.round(ms / 60_000) * 60_000;
}

/** Drift for presenters: "a l'hora", "+3 min" (late) or "−2 min" (early). */
export function formatDrift(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || Math.abs(sec) < 30) return "a l'hora";
  const min = Math.round(Math.abs(sec) / 60);
  const sign = sec > 0 ? '+' : '−';
  if (min < 60) return `${sign}${min} min`;
  return `${sign}${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/** An end time rounded to 5 minutes (what phones may see). */
export function roundTo5Min(ms: number): number {
  const step = 5 * 60 * 1000;
  return Math.round(ms / step) * step;
}
