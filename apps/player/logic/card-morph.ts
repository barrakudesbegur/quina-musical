// `tile-open`'s morph (the user, 4 Dec, B12: "The expand/collapse card animation, uses generic fade scale. i want that
// the elements actually morph so they are the same: song slots, frame, icon, header, label, number"): the parts a tile
// and its opened card share, each a view transition's shared element, so each travels and resizes from its place in
// one to its place in the other. Which part pairs with which is here (pure); device/card-morph.ts finds and names them.

/** The parts a tile and its card have, in the order they are named (`number`: a named card's «#123», D622). */
export const MORPH_PARTS = ['frame', 'header', 'mark', 'label', 'count', 'number'] as const;
export type MorphPart = (typeof MORPH_PARTS)[number];

/** A part's view-transition-name (one tile or card is named at a time, so the names are fixed). */
export const partName = (part: MorphPart): string => `card-${part}`;
export const cellName = (index: number): string => `card-cell-${index}`;

/**
 * The names for a tile and a card with `cells` song slots each: the six parts, then one per slot, in the card's
 * reading order (a tile's map and a card's grid list their slots in the same order). Slots one side lacks (a card
 * whose data hasn't loaded shows no grid) get no name, and simply fade with the frame.
 */
export function morphNames(tileCells: number, cardCells: number): string[] {
  const cells = Math.min(tileCells, cardCells);
  return [...MORPH_PARTS.map(partName), ...Array.from({ length: cells }, (_, i) => cellName(i))];
}

/** The tile's words (a named card's name, or «#57» with no name) become the card's name when it has one, else its
 *  number; a named card's «#123» on the tile becomes the card's «#123» beside its name (`number`, D622). */
export const labelTarget = (named: boolean): 'name' | 'number' => (named ? 'name' : 'number');
