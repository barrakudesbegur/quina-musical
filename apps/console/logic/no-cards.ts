// No cards in play for the round (D335, U244). Without valid cards in play (sold cards of the round's card type and
// side) the engine makes no Phase guess: the Phase stays early and the Heat is null. The header's Heat meter is then
// switched off and reads «Sense cartrons en joc» (`heatMeterLook`).
// Pure.
import type { ShowScene } from '@quina/protocol';

/** How the header's Heat meter looks: before the night (no round yet), switched off (no valid cards in play for the
 * round), or on. */
export type HeatMeterLook = 'before' | 'off' | 'on';

/** `validCount`: the engine's valid cards in play for the round it plays (`cards.validCount`). */
export function heatMeterLook(scene: ShowScene, validCount: number): HeatMeterLook {
  if (scene === 'before') return 'before';
  return validCount > 0 ? 'on' : 'off';
}
