// The night's timeline: when each order starts (steady ordering, with a burst at each break), and the dice.

export interface PlanOptions {
  readonly minutes: number;
  /** When each break starts, in minutes from the start. */
  readonly breaks: readonly number[];
  readonly breakMinutes: number;
  /** Orders in each break. */
  readonly burst: number;
  /** Orders an hour outside the breaks. */
  readonly steady: number;
}

export type Random = () => number;

/** mulberry32: small, good enough, and the same night again with the same seed. */
export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const between = (random: Random, min: number, max: number): number => min + random() * (max - min);

export function pick<T>(random: Random, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('Nothing to pick from');
  return item;
}

/** The orders' start times, in ms from the start, in order. A burst is front-loaded: most order as the break starts. */
export function orderTimes(options: PlanOptions, random: Random): number[] {
  const end = options.minutes * 60_000;
  const breakMs = options.breakMinutes * 60_000;
  const breaks = options.breaks.map((minute) => minute * 60_000).filter((at) => at < end);
  const times: number[] = [];
  if (options.steady > 0) {
    const mean = 3_600_000 / options.steady;
    for (let at = -Math.log(1 - random()) * mean; at < end; at += -Math.log(1 - random()) * mean) {
      if (!breaks.some((start) => at >= start && at < start + breakMs)) times.push(at);
    }
  }
  for (const start of breaks) {
    for (let index = 0; index < options.burst; index += 1) {
      const at = start + random() ** 1.6 * breakMs;
      if (at < end) times.push(at);
    }
  }
  return times.sort((a, b) => a - b);
}

/** `60,125.5` → [60, 125.5]; null when it isn't a list of minutes. */
export function parseBreaks(value: string): number[] | null {
  if (value.trim() === '') return [];
  const minutes = value.split(',').map((part) => (part.trim() === '' ? Number.NaN : Number(part)));
  return minutes.every((minute) => Number.isFinite(minute) && minute >= 0) ? minutes.sort((a, b) => a - b) : null;
}
