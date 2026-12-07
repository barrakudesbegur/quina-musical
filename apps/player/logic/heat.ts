// The phone's Heat: the engine's samples as the feed brings them (`PublicState.heat`, the latest), kept for the round in
// play and eased with the projector's own rules (packages/rules/heat.ts), so the phone's bulbs show the projector's Heat
// at the same moments (7 Dec 2026, the user: "on the player app the light bulbs show always blue, they should have
// same temperature as projector"). Pure.
import { HEAT_CALM, heatAt, heatOnScene } from '../../../packages/rules/heat.ts';
import type { PublicHeat, PublicState } from '../feed/public.ts';

/** How many samples a phone keeps: enough for every ease still under way. */
export const HEAT_KEEP = 6;

/**
 * The samples after a new state (the last one said scene `from`): none when the feed has no Heat (before the Game, or
 * a new round's start, which the cloud clears as the projector drops the last round's); its latest added once; and
 * the round back from a Check or a Celebration shows the Heat it has now, as the projector does (heatOnScene).
 */
export function nextHeatSamples(samples: readonly PublicHeat[], from: PublicState['scene'] | null, state: PublicState, nowMs: number): readonly PublicHeat[] {
  const h = state.heat;
  if (!h) return samples.length ? [] : samples;
  const last = samples.at(-1);
  // The same sample (its value and start; a settled one has an earlier end): kept as it is.
  const kept = last && last.value === h.value && last.fromMs === h.fromMs ? samples : [...samples, h].slice(-HEAT_KEEP);
  return heatOnScene(kept, from, state.scene, nowMs);
}

/** The Heat to show at `nowMs` (null: none yet, the calm decoration), from the projector's calm glow as it does. */
export const heatShown = (samples: readonly PublicHeat[], nowMs: number): number | null => (samples.length ? heatAt(samples, nowMs, HEAT_CALM) : null);
