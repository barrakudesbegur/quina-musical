// Animate the live card, without a document snapshot. The map and the grid have the
// same columns and reading order, so one transform moves all 12 slots in lockstep.
import { fitCard, type Box } from '../logic/card-morph.ts';
import { PLAYER_CONFIG } from '../config.ts';

const SPRING = 'linear(0, 0.18 6%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1)';

export function morphCard(card: HTMLElement, tile: HTMLElement, closing: boolean): Animation[] {
  const piece = tile.querySelector('.card-tile__piece') ?? tile;
  const animations: Animation[] = [];
  const moves: { element: HTMLElement; transform: string }[] = [];
  const pair = (element: HTMLElement, target: Element, parent?: { from: Box; to: Box }) => {
    const bounds = { from: element.getBoundingClientRect(), to: target.getBoundingClientRect() };
    const fit = fitCard(bounds.from, bounds.to, parent);
    if (!fit) return;
    moves.push({ element, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.sx}, ${fit.sy})` });
    return bounds;
  };
  const frame = pair(card, piece);
  if (!frame) return [];
  const part = (selector: string, other: string, parent: { from: Box; to: Box }) => {
    const element = card.querySelector<HTMLElement>(selector);
    const target = piece.querySelector(other);
    return element && target ? pair(element, target, parent) : undefined;
  };
  const header = part('.player-card__header', '.card-tile__header', frame);
  if (header) {
    part('.player-card__header > .swatch', '.card-tile__header > .swatch', header);
    part(card.querySelector('.player-card__name') ? '.player-card__name' : '.player-card__number', '.card-tile__label', header);
    part('.player-card__count', '.card-tile__count', header);
  }
  part('.card-grid', '.card-tile__map', frame);
  // All reads above, then all writes. The spring overshoots only on opening.
  const easing = !closing && CSS.supports('animation-timing-function', SPRING) ? SPRING : 'cubic-bezier(.2,.8,.2,1)';
  for (const { element, transform } of moves) {
    const frames = [{ transform, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }];
    animations.push(element.animate(closing ? frames.reverse() : frames, {
      duration: closing ? 240 : PLAYER_CONFIG.tileOpenMs, easing, fill: closing ? 'forwards' : 'none',
    }));
  }
  return animations;
}
