// When a round's stickers land at its intro (ANIMATIONS.md `sticker-beats`; the user, 25 Dec 2026: "it takes 2 seconds to
// start... should start sooner"): on the beats of the intro's own music, from the first one once its name is up. Pure:
// tests/ui/stage/sticker-beats.test.ts.
import type { MusicSteps } from './music-steps.ts';

export const STICKER_BEATS = Object.freeze({
  /** The name is up this long after its scene comes on: it is still rising, and read. */
  nameUpMs: 250,
  /** A sticker needs this long to come down onto its beat. */
  leadMs: 110,
  /** The last one lands within this of the first: one a beat, or two or four when there are more. */
  withinMs: 3800,
  /** With no music yet, the first page comes on by itself this long after its scene. */
  ownMs: 480,
  /** One closer than this to its landing goes on, whatever the music does. */
  underWayMs: 150,
});

/** The landing times of `count` stickers on `music`'s beats, the first no sooner than `fromMs`. */
export function stickerBeats(count: number, fromMs: number, nowMs: number, { at, stepMs }: Pick<MusicSteps, 'at' | 'stepMs'>): number[] {
  const share = [1, 1 / 2, 1 / 4].find((s) => (count - 1) * s * stepMs <= STICKER_BEATS.withinMs) ?? 1 / 4;
  const from = at + (Math.max(fromMs, nowMs + STICKER_BEATS.leadMs) - nowMs) / stepMs;
  // From a whole beat: the halves are only for the ones after it.
  const first = Math.ceil(from - 1e-6);
  return Array.from({ length: count }, (_, i) => nowMs + (first + i * share - at) * stepMs);
}
