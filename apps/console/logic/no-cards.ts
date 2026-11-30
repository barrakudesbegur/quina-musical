// No cards in play for the round (D335, U244). Without valid cards in play (sold cards of the round's card type and
// side) the engine makes no Phase guess: the Phase stays early and the Heat is null. The console says so twice:
// - the header's Heat meter is switched off and reads «Sense cartrons en joc» (`heatMeterLook`);
// - the red alert banner «Cap cartró en joc per a aquesta quina» shows while a round is in play or about to be
//   shuffled (`noCardsWarning`); a tap on it opens the menu at «Cartrons venuts».
// Pure.
import { roundCardType, roundSide, type IntroInfo, type ShowScene } from '@quina/protocol';
import type { CatalogCard } from '../../../packages/ui/data/catalog.ts';
import { validCards } from './future.ts';

/** How the header's Heat meter looks: empty and unnamed while no round is in play (F73: before the night, D365 after
 * it, as at the doors; the header shows none in a Break or at an intro, F67), switched off (no valid cards in play for
 * the round), or on. */
export type HeatMeterLook = 'empty' | 'off' | 'on';

/** `inPlay`: a round is in play (protocol roundInPlay); `validCount`: the engine's valid cards in play for it
 * (`cards.validCount`). */
export function heatMeterLook(inPlay: boolean, validCount: number): HeatMeterLook {
  if (!inPlay) return 'empty';
  return validCount > 0 ? 'on' : 'off';
}

/** The scenes the banner can show in: a round introduced (its Shuffle next), shuffled, in play, or in a Check. */
const ROUND_SCENES: ReadonlySet<ShowScene> = new Set(['roundStart', 'play', 'check']);

export interface NoCardsInput {
  scene: ShowScene;
  /** The round being introduced (`roundStart` before its Shuffle; the engine's round is still the last one). */
  intro: Pick<IntroInfo, 'kind' | 'cardType' | 'side'> | null;
  /** The engine's valid cards in play for the round it plays (`cards.validCount`). */
  validCount: number;
  /** The cards in play (the engine's `cards.inPlay`, parsed); null when none are entered. */
  inPlay: ReadonlySet<number> | null;
  /** The printed cards (cards.json), or null until they load. */
  printed: ReadonlyMap<number, CatalogCard> | null;
}

/**
 * The banner shows: a round is in play, or about to be shuffled, and no valid cards are in play for it (none entered,
 * or only other card types' numbers). The round the engine plays has its own count; the round being introduced is
 * counted here from the printed cards, by its card type and side (unknown until they load: no banner yet; it shows
 * once the round is shuffled, from the engine's count).
 */
export function noCardsWarning({ scene, intro, validCount, inPlay, printed }: NoCardsInput): boolean {
  if (!ROUND_SCENES.has(scene)) return false;
  if (scene !== 'roundStart' || !intro) return validCount === 0;
  if (!inPlay) return true;
  if (!printed) return false;
  return validCards(printed, inPlay, roundCardType(intro), roundSide(intro)).length === 0;
}
