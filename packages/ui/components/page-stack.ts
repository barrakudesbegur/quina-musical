// C5 · PageStack's pure part (PageStack.svelte; apps/player/ordering/COMPONENTS.md): what a change of the stack is,
// and the motion of each (ANIMATIONS.md › Ordering: `bar-push`, `bar-pop`, `order-sent`). The pages share their
// sheet's one scroller (so the sheet's pull-down hand-off keeps working), so a page that moves while another takes the
// scroller is drawn where it was: `scrollShift` is how far, as a transform.

/** How a stack changed: a page over the top one, one or more back, the top one swapped, or nothing on top. */
export type StackChange = 'none' | 'push' | 'pop' | 'replace';

/**
 * By the keys, bottom first: longer with the same pages under it is a push, shorter and a prefix of before is a pop,
 * any other change of the top is a replace (`order-sent`: Cistella → Order), and the same top is none.
 */
export function stackChange(before: readonly string[], after: readonly string[]): StackChange {
  if (before.at(-1) === after.at(-1)) return 'none';
  const prefix = (short: readonly string[], long: readonly string[]): boolean => short.every((key, i) => long[i] === key);
  if (after.length > before.length && prefix(before, after)) return 'push';
  if (after.length < before.length && prefix(after, before)) return 'pop';
  return 'replace';
}

/** One element's keyframes and timing. */
export interface PageMotion {
  readonly keyframes: Keyframe[];
  readonly durationMs: number;
  readonly easing: string;
}

export interface StackMotion {
  /** The page that comes on top (pushed, uncovered, or replacing). */
  readonly incoming: PageMotion;
  /** The page that goes (under, or away). */
  readonly outgoing: PageMotion;
  /** The ink veil over a page that goes under (push) or comes back (pop); null: none. */
  readonly veil: { readonly on: 'incoming' | 'outgoing'; readonly motion: PageMotion } | null;
}

/** The spec's curves, as the tokens give them (ANIMATIONS.md: `--ease-out`, `--dur-page`). */
export interface StackTiming {
  readonly easeOut: string;
  /** `--dur-page`: a push's slide. */
  readonly pageMs: number;
}

/** How far a page under the top one slides away (it stays visible at the left edge, darkened). */
export const UNDER_SHIFT = '-28%';
/** The veil's ink over a page under another. */
export const VEIL_OPACITY = 0.35;
/** A pop is a little quicker than a push (`bar-pop` 300 ms). */
export const POP_MS = 300;
/** `order-sent`: the old page lifts 24 px as the new one rises from 24 px below. */
export const REPLACE_MS = 280;
export const REPLACE_RISE_PX = 24;
/** Reduced motion: a crossfade of 160 ms or less (ANIMATIONS.md › Principles 5). */
export const FADE_MS = 160;

const shift = (x: string, y: number): string => `translate(${x}, ${String(y)}px)`;

/**
 * The motion of `change`. `outgoingY` and `incomingY`: where each page is drawn while the scroller moves for the other
 * (its scroll before, minus the scroller's now: `scrollShift`).
 */
export function stackMotion(change: Exclude<StackChange, 'none'>, reduced: boolean, timing: StackTiming, outgoingY: number, incomingY: number): StackMotion {
  if (reduced) {
    const still = (y: number, from: number, to: number): PageMotion => ({
      keyframes: [
        { opacity: from, transform: shift('0', y) },
        { opacity: to, transform: shift('0', y) },
      ],
      durationMs: FADE_MS,
      easing: 'linear',
    });
    return { incoming: still(incomingY, 0, 1), outgoing: still(outgoingY, 1, 0), veil: null };
  }
  const { easeOut, pageMs } = timing;
  switch (change) {
    case 'push':
      return {
        incoming: { keyframes: [{ transform: shift('100%', incomingY) }, { transform: shift('0', incomingY) }], durationMs: pageMs, easing: easeOut },
        outgoing: { keyframes: [{ transform: shift('0', outgoingY) }, { transform: shift(UNDER_SHIFT, outgoingY) }], durationMs: pageMs, easing: easeOut },
        veil: { on: 'outgoing', motion: { keyframes: [{ opacity: 0 }, { opacity: VEIL_OPACITY }], durationMs: pageMs, easing: easeOut } },
      };
    case 'pop':
      return {
        incoming: { keyframes: [{ transform: shift(UNDER_SHIFT, incomingY) }, { transform: shift('0', incomingY) }], durationMs: POP_MS, easing: easeOut },
        outgoing: { keyframes: [{ transform: shift('0', outgoingY) }, { transform: shift('100%', outgoingY) }], durationMs: POP_MS, easing: easeOut },
        veil: { on: 'incoming', motion: { keyframes: [{ opacity: VEIL_OPACITY }, { opacity: 0 }], durationMs: POP_MS, easing: easeOut } },
      };
    case 'replace':
      return {
        incoming: {
          keyframes: [
            { opacity: 0, transform: shift('0', incomingY + REPLACE_RISE_PX) },
            { opacity: 1, transform: shift('0', incomingY) },
          ],
          durationMs: REPLACE_MS,
          easing: easeOut,
        },
        outgoing: {
          keyframes: [
            { opacity: 1, transform: shift('0', outgoingY) },
            { opacity: 0, transform: shift('0', outgoingY - REPLACE_RISE_PX) },
          ],
          durationMs: REPLACE_MS,
          easing: easeOut,
        },
        veil: null,
      };
    default:
      return change satisfies never;
  }
}

/** Where a page is drawn while the scroller shows another: its own scroll before, against the scroller's now. */
export function scrollShift(pageScroll: number, scrollerNow: number): number {
  return scrollerNow - pageScroll;
}

/** `--dur-page` and friends as WAAPI takes them: «340ms» or «0.34s» in ms, else `fallback`. */
export function durationMs(value: string, fallback: number): number {
  const match = /^([\d.]+)(ms|s)$/u.exec(value.trim());
  if (match === null) return fallback;
  const n = Number(match[1]);
  return Number.isFinite(n) ? (match[2] === 's' ? n * 1000 : n) : fallback;
}
