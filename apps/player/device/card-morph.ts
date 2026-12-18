// `tile-open`'s morph, the DOM side (logic/card-morph.ts says what pairs): finds a tile's and an opened card's shared
// parts and runs the change between them as one view transition, each pair named on its side only while that side is
// the one on screen (a name must be unique in each snapshot), the names gone once it ends.
import { MORPH_PARTS, cellName, labelTarget, morphNames, partName, type MorphPart } from '../logic/card-morph.ts';

export interface MorphSide {
  parts: Partial<Record<MorphPart, HTMLElement>>;
  cells: HTMLElement[];
}

const one = (root: Element, selector: string): HTMLElement | undefined => root.querySelector<HTMLElement>(selector) ?? undefined;

/** A tile's parts (CardTile: its piece, header, swatch, words (a named card's name), number, count, map cells). */
export function tileSide(tile: HTMLElement): MorphSide {
  return {
    parts: {
      frame: one(tile, '.card-tile__piece'),
      header: one(tile, '.card-tile__header'),
      mark: one(tile, '.card-tile__header > .swatch'),
      label: one(tile, '.card-tile__name') ?? one(tile, '.card-tile__label'),
      count: one(tile, '.card-tile__count'),
      number: one(tile, '.card-tile__number'),
    },
    cells: [...tile.querySelectorAll<HTMLElement>('.card-tile__cell')],
  };
}

/** An opened card's parts (PlayerCard and its CardGrid). */
export function cardSide(card: HTMLElement): MorphSide {
  const named = card.querySelector('.player-card__name') !== null;
  return {
    parts: {
      frame: one(card, '.player-card'),
      header: one(card, '.player-card__header'),
      mark: one(card, '.player-card__header > .swatch'),
      label: one(card, labelTarget(named) === 'name' ? '.player-card__name' : '.player-card__number'),
      count: one(card, '.player-card__count'),
      number: named ? one(card, '.player-card__number') : undefined,
    },
    cells: [...card.querySelectorAll<HTMLElement>('.card-grid__cell')],
  };
}

/** Names a side's parts (or takes the names away), pairing `cells` slots with the other side's. */
function name(side: MorphSide, cells: number, on: boolean): void {
  for (const part of MORPH_PARTS) side.parts[part]?.style.setProperty('view-transition-name', on ? partName(part) : '');
  side.cells.forEach((cell, i) => cell.style.setProperty('view-transition-name', on && i < cells ? cellName(i) : ''));
}

/**
 * Runs `update` (which swaps one side for the other in the DOM) as a morph from `from` to the side `to` finds once it
 * has run. Resolves once the transition has finished (or at once, with no view transitions).
 */
export async function morph(from: MorphSide, update: () => void, to: () => MorphSide | null): Promise<void> {
  const root = document.documentElement;
  const now: { side: MorphSide | null; cells: number } = { side: null, cells: 0 };
  name(from, from.cells.length, true);
  root.dataset.transition = 'card-morph';
  const transition = document.startViewTransition(() => {
    name(from, from.cells.length, false);
    update();
    now.side = to();
    if (!now.side) return;
    now.cells = morphNames(from.cells.length, now.side.cells.length).length - MORPH_PARTS.length;
    name(now.side, now.cells, true);
  });
  await transition.finished.catch(() => undefined);
  if (now.side) name(now.side, now.cells, false);
  if (root.dataset.transition === 'card-morph') delete root.dataset.transition;
}
