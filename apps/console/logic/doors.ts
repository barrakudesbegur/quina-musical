// The doors on the console (the user, 4 Dec 2026: "the time until the quina starts (6pm)"). Pure: the doors panel
// (BeforePanel) reads it. Whole minutes to the plan's start, rounded up as the Break's ring counts them; at it «Ara»;
// once past, how late, in the Drift chip's words («+3 min», formatDrift). The doors' voices that counted down beside it
// went on 5 Dec 2026: the presenters say those lines themselves.
import { formatDrift } from '../../../packages/rules/time.ts';

const MINUTE_MS = 60_000;

export type StartCountdown =
  /** Whole minutes to go, rounded up: «d'aquí a 42 min», the last one «1». */
  | { kind: 'ahead'; minutes: number }
  /** At the start, until the Drift chip would call it late. */
  | { kind: 'now' }
  /** Past it: the Drift chip's words («+3 min»). */
  | { kind: 'late'; drift: string };

export function startCountdown(startAtMs: number, nowMs: number): StartCountdown {
  const leftMs = startAtMs - nowMs;
  if (leftMs > 0) return { kind: 'ahead', minutes: Math.ceil(leftMs / MINUTE_MS) };
  const drift = formatDrift(-leftMs / 1000);
  return drift === formatDrift(0) ? { kind: 'now' } : { kind: 'late', drift };
}
