// The projector drum's agreed look (D294: board Abans-28nov-Projector-Joc, «THE AGREED LOOK»): about nine covers on a
// curved drum, each turned on its own a fixed step from the next, the ones away from the window darker. Pure: the
// drum view (render/drum.ts) turns and shades the cards with these numbers; render/drum.css draws the rest in the board's px (the
// 380 px card, the 980 px radius `--drum-radius`, the 1900 px perspective, the window and the pointer), scaled with
// the band.
//
// The drum's motion is not here: positions are in cards (the solver's, shared with the phones, D237/D277), so the
// look's step and radius change nothing of when or where a Spin lands.

export const DRUM_LOOK = Object.freeze({
  /** The angle between two neighbouring cards, in degrees (the board's 22°). */
  stepDeg: 22,
  /** How much darker a card is for each step it is from the window: brightness 1 − 0.16 × steps. */
  shadePerStep: 0.16,
  /**
   * How far each side of the window cards are drawn, in cards. The board draws four each side, the fourth almost
   * edge-on (88°); a card past 90° faces away (its back is hidden). Nine cards are always placed.
   */
  reach: 4.5,
});

/** A card in view: its index in the drum's order, and its signed distance from the window in cards. */
export interface CardInView {
  index: number;
  offset: number;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/**
 * The cards in view with the drum at `position` (in cards, any real number: the solver's), of `count` cards, each
 * once: those more than `reach` before the window and at most `reach` past it, the shortest way round. A small drum
 * (under ten cards) draws fewer, so no card ever shows on both sides of the window.
 */
export function cardsInView(position: number, count: number, reach: number = DRUM_LOOK.reach): CardInView[] {
  if (count <= 0 || !Number.isFinite(position)) return [];
  const r = Math.max(0.5, Math.min(reach, (count - 1) / 2));
  const cards: CardInView[] = [];
  for (let j = Math.floor(position - r) + 1; j <= Math.floor(position + r); j++) cards.push({ index: mod(j, count), offset: j - position });
  return cards;
}

/** How dark a card is at `offset` cards from the window: the opacity of a black layer over it (0 in the window). */
export function shadeAt(offset: number, perStep: number = DRUM_LOOK.shadePerStep): number {
  return Math.min(1, Math.abs(offset) * perStep);
}

/**
 * A card's place on the drum, as a CSS transform from the drum's axis (drum.css pushes the drum back by its radius,
 * `--drum-radius`): turned `offset` steps round the axis and out to the rim. At offset 0 it faces the window, flat, at
 * full size.
 */
export function cardTransform(offset: number, stepDeg: number = DRUM_LOOK.stepDeg): string {
  return `rotateY(${(offset * stepDeg).toFixed(3)}deg) translateZ(var(--drum-radius))`;
}

/** What a landing's knock does to the ring at its hardest: every cover away from the window at once, along the drum (a
 * share of its angle) and back (board px); the window and the cover in it jump out. */
export const KNOCK = Object.freeze({ spread: 0.13, back: 60, window: 0.11, cover: 0.09 });

/** `cardTransform` with the ring knocked `push` (0..1). */
export function knockedTransform(offset: number, push: number, stepDeg: number = DRUM_LOOK.stepDeg): string {
  const away = Math.min(1, Math.abs(offset));
  const angle = offset * stepDeg * (1 + KNOCK.spread * push);
  const scale = 1 + KNOCK.cover * push * (1 - away);
  return `rotateY(${angle.toFixed(3)}deg) translateZ(calc(var(--drum-radius) - ${(KNOCK.back * push * away).toFixed(2)} * var(--drum-unit))) scale(${scale.toFixed(4)})`;
}
