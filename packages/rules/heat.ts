// Heat on screen: how hot the round looks. The engine's Heat is already blurred so it never tells how many
// songs are left, and it publishes it as `heat.sample` events {value, fromMs, toMs} that start a random
// 4–15 s after a change, so the display never moves at a landing (a confirmed Line's and a Check's go out at once:
// the screen has moved off the round by then). The projector and the phones both ease through those same samples
// with `heatAt`, from the same calm value before a round's first one, so they show the same Heat.
// Pure: the clock is passed in.
import type { ShowScene } from '@quina/protocol';

export interface HeatSample {
  /** The target value, 0..1. */
  value: number;
  /** When the easing towards it starts (epoch ms). */
  fromMs: number;
  /** When it arrives. */
  toMs: number;
}

/** The Heat shown before a round's first sample starts (the projector and the phones alike): a calm glow. */
export const HEAT_CALM = 0.2;

/** How long the bulbs take to cool from the round's Heat to the calm glow once the round is over. */
export const HEAT_COOL_MS = 6000;

/**
 * Whether the bulbs show a Heat in this scene: only while a round is on (GLOSSARY.md: only a round in play has one).
 * In the Break, the next round's Intro, the end and the doors they are calm decoration (17 Dec 2026, the user: "when a
 * round ends and i'm in the break or end, the light bulbs still show fire, they should cool down animation").
 */
export const heatInScene = (scene: ShowScene): boolean => scene === 'play' || scene === 'check' || scene === 'celebration';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * The displayed Heat at `nowMs`, from samples in any order. `initial` is the value before the first sample. A sample
 * that starts while the one before it is still easing takes over from where that one got to.
 */
export function heatAt(samples: readonly HeatSample[], nowMs: number, initial = 0): number {
  const sorted = [...samples].sort((a, b) => a.fromMs - b.fromMs);
  let value = clamp01(initial);
  for (const [i, s] of sorted.entries()) {
    if (nowMs <= s.fromMs) break;
    const next = sorted[i + 1];
    const until = next && next.fromMs < nowMs ? next.fromMs : nowMs;
    if (until >= s.toMs || s.toMs <= s.fromMs) {
      value = clamp01(s.value);
      continue;
    }
    value = value + (clamp01(s.value) - value) * smooth((until - s.fromMs) / (s.toMs - s.fromMs));
  }
  return value;
}

/**
 * The samples as the screen moves from scene `from` to `to`: when the round comes back from a Check or a Celebration,
 * every ease under way is finished, so the garland shows the round's Heat as it is now, never the end of a change it
 * went through off the round (7 Dec 2026, the user: "lights still have the old tempetature after a check on the first
 * song"). The same on the projector and the phones. Any other move keeps them (the same array). The projector has a
 * scene of its own for the night's Welcome.
 */
export function heatOnScene<S extends HeatSample>(samples: readonly S[], from: ShowScene | 'welcome' | null, to: ShowScene | 'welcome', nowMs: number): readonly S[] {
  if (to !== 'play' || (from !== 'check' && from !== 'celebration')) return samples;
  return samples.map((s) => (s.fromMs <= nowMs && nowMs < s.toMs ? { ...s, toMs: nowMs } : s));
}
