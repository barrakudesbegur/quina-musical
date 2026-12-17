// The phone's Heat: the engine's samples as the feed brings them (`PublicState.heat`, the latest), kept for the round in
// play and eased with the projector's own rules (packages/rules/heat.ts), so the phone's bulbs show the projector's Heat
// at the same moments (7 Dec 2026, the user: "on the player app the light bulbs show always blue, they should have
// same temperature as projector"). Once the round is over they cool down to the calm glow: the feed keeps the round's last
// sample until the next round starts, so it is the scene that says so. Pure.
import { HEAT_CALM, HEAT_COOL_MS, heatAt, heatInScene, heatOnScene } from '../../../packages/rules/heat.ts';
import type { PublicHeat, PublicState } from '../feed/public.ts';

/** How many samples a phone keeps: enough for every ease still under way. */
export const HEAT_KEEP = 6;

/** A sample on the phone: the engine's, or the phone's own cool-down at the round's end (`cool`). */
export type PhoneHeat = PublicHeat & { cool?: true };

/**
 * The samples after a new state (the last one said scene `from`): none when the feed has no Heat (before the Game, or
 * a new round's start, which the cloud clears as the projector drops the last round's); its latest added once; and
 * the round back from a Check or a Celebration shows the Heat it has now, as the projector does (heatOnScene).
 * Out of the round (heatInScene) the feed's Heat is the last round's: one ease of the phone's own takes the bulbs from
 * where they are to the calm glow, and no other counts. A phone opened there has none: calm at once.
 */
export function nextHeatSamples(samples: readonly PhoneHeat[], from: PublicState['scene'] | null, state: PublicState, nowMs: number): readonly PhoneHeat[] {
  const h = state.heat;
  const last = samples.at(-1);
  if (!heatInScene(state.scene)) {
    if (!last || last.cool) return samples;
    return [...samples, { value: HEAT_CALM, fromMs: nowMs, toMs: nowMs + HEAT_COOL_MS, cool: true as const }].slice(-HEAT_KEEP);
  }
  if (!h) return samples.length ? [] : samples;
  // A round on again: the next one's first sample starts from the cooled bulbs; the same round's (the Break undone) is
  // its Heat as it was.
  if (last?.cool) return h.fromMs > last.fromMs ? [...samples, h].slice(-HEAT_KEEP) : [h];
  // The same sample (its value and start; a settled one has an earlier end): kept as it is.
  const kept = last && last.value === h.value && last.fromMs === h.fromMs ? samples : [...samples, h].slice(-HEAT_KEEP);
  return heatOnScene(kept, from, state.scene, nowMs);
}

/** The Heat to show at `nowMs` (null: none yet, the calm decoration), from the projector's calm glow as it does. */
export const heatShown = (samples: readonly PhoneHeat[], nowMs: number): number | null => (samples.length ? heatAt(samples, nowMs, HEAT_CALM) : null);
