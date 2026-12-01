/**
 * comandes's own venue rules for the phone (@comandes/domain › venue.ts): which icon a landmark shows. Every app that
 * draws the venue map (comandes's staff map, the player's table map) shows the same one. Pure.
 */

/** The icons a landmark can show. `pin` is for any other landmark, or one without an icon (see `landmarkIcon`). */
export const LANDMARK_ICONS = ['bar', 'stage', 'prizes', 'entrance', 'wc', 'pin'] as const;
export type LandmarkIcon = (typeof LANDMARK_ICONS)[number];

/** The words each icon answers to, in English (what the map builder saves) and in Catalan. */
const LANDMARK_ICON_WORDS: Readonly<Record<Exclude<LandmarkIcon, 'pin'>, readonly string[]>> = {
  bar: ['bar', 'barra'],
  stage: ['stage', 'escenari'],
  prizes: ['prizes', 'prize', 'premis', 'premi'],
  entrance: ['entrance', 'door', 'entrada', 'porta'],
  wc: ['wc', 'toilets', 'lavabo', 'lavabos'],
};

/**
 * Which icon a landmark shows: `bar`, `stage`, `prizes`, `entrance` or `wc` when its `icon` names one (in either
 * language, ignoring case and spaces), otherwise `pin`.
 */
export function landmarkIcon(icon: string | undefined): LandmarkIcon {
  const word = icon?.trim().toLocaleLowerCase('ca');
  if (word === undefined || word === '') return 'pin';
  for (const [kind, words] of Object.entries(LANDMARK_ICON_WORDS)) {
    if (words.includes(word) && isNamedIcon(kind)) return kind;
  }
  return 'pin';
}

function isNamedIcon(value: string): value is Exclude<LandmarkIcon, 'pin'> {
  return Object.hasOwn(LANDMARK_ICON_WORDS, value);
}
