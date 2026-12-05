// What the compact order pill fits in its slot (UX.md § 5.2; OrderPill.svelte draws it): the sticker on its disc at the
// start, the status word in the middle, the order's number at the end. The word steps down from 15 to 11 px to fit
// beside the sticker; where it can't, the slot decides what goes:
// - a ✓ or ✕ disc (handed over, cancelled, expired) stays: it is the moment at a glance (the user asked for it, 4 Dec:
//   "in the order pill when it has a icon such as check or x ... think about a diferent method"), and the word goes;
// - the line's sticker steps out (`tight`) and the word takes its room (the user, 4 Dec: "It is very empty in the
//   center. We could show the status");
// - where even that doesn't fit the word, the sticker stays without it; only where the sticker and the number can't
//   both fit (a 360 px phone with «+1» beside the pill) does the number sit alone in the middle.
// The number always shows. Pure: OrderPill measures the texts (the canvas's metrics) and hands them in.
//
// Each step's size and letter-spacing live here only (OrderPill draws the word with them), so the word is measured with
// the spacing it is drawn with, whatever the word before it had (the stale fit of 5 Dec: «Cancel·lada» was hidden at
// 360 px after most moments but shown after «A la barra!», and «A punt» ran 1.4 px past its box after «Gaudeix!»).

/** The word's size steps, largest first: rem, and its letter-spacing in em. */
export const PILL_WORD_STEPS = Object.freeze([
  { fit: '', rem: 0.9375, spacingEm: 0.01 },
  { fit: 'm', rem: 0.8125, spacingEm: 0.01 },
  { fit: 's', rem: 0.75, spacingEm: 0 },
  { fit: 'xs', rem: 0.6875, spacingEm: -0.01 },
] as const);

export type PillWordStep = (typeof PILL_WORD_STEPS)[number];
/** The step the word is drawn at, or 'none': no room for it (the pill's name still says it all). */
export type PillWordFit = PillWordStep['fit'] | 'none';

/** The compact pill's lengths beside the word, px (OrderPill's CSS, compact): 3 px border each side, 4 px inset, the 44
 *  px disc, 6 px gaps, 12 px at the end; without the disc, the word starts 12 px in. */
export const PILL_BESIDE_WORD = Object.freeze({ withSticker: 2 * 3 + (4 + 44 + 6) + 6 + 12, tight: 2 * 3 + 12 + 6 + 12 });
/** What the sticker and the number need with no word: the disc's room up to its gap, and the end. */
const STICKER_AND_NUMBER = 2 * 3 + (4 + 44 + 6) + 12;

export interface PillFitInput {
  /** The compact pill's width, px. */
  readonly width: number;
  /** The number's box, px (0 with no number). */
  readonly numberRoom: number;
  /** A ✓ or ✕ disc in the sticker's place. */
  readonly marked: boolean;
}

export interface PillFit {
  readonly fit: PillWordFit;
  /** The sticker steps out (the word, or the number alone, takes its room). */
  readonly tight: boolean;
  /** The step drawn (its size and spacing), or null for none. */
  readonly step: PillWordStep | null;
}

/** The fit, from the word's width at each step (`wordWidth`: px with that step's spacing; null: can't measure yet). */
export function pillWordFit({ width, numberRoom, marked }: PillFitInput, wordWidth: (step: PillWordStep) => number | null): PillFit {
  const pick = (room: number): PillWordStep | null => PILL_WORD_STEPS.find((step) => (wordWidth(step) ?? Infinity) <= room) ?? null;
  const beside = pick(width - PILL_BESIDE_WORD.withSticker - numberRoom);
  if (beside !== null) return { fit: beside.fit, tight: false, step: beside };
  const stickerFits = width - STICKER_AND_NUMBER - numberRoom >= 0;
  if (marked && stickerFits) return { fit: 'none', tight: false, step: null };
  const alone = pick(width - PILL_BESIDE_WORD.tight - numberRoom);
  if (alone !== null) return { fit: alone.fit, tight: true, step: alone };
  return stickerFits ? { fit: 'none', tight: false, step: null } : { fit: 'none', tight: true, step: null };
}
