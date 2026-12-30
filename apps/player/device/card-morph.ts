// Animate the live card, without a document snapshot. The map and grid have the same reading order,
// but the grid reserves extra space below each cover for a title. Match the art to the tile's squares.
import { fitCard, type Box } from '../logic/card-morph.ts';
import { PLAYER_CONFIG } from '../config.ts';

const SPRING = 'linear(0, 0.18 6%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1)';
type Pair = { from: Box; to: Box };

export function morphCard(card: HTMLElement, tile: HTMLElement, closing: boolean): Animation[] {
  const piece = tile.querySelector('.card-tile__piece') ?? tile;
  const moves: { element: HTMLElement; transform: string }[] = [];
  const pair = (element: HTMLElement, to: Box, parent?: Pair) => {
    const bounds = { from: element.getBoundingClientRect(), to };
    const fit = fitCard(bounds.from, to, parent);
    if (!fit) return;
    moves.push({ element, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.sx}, ${fit.sy})` });
    return bounds;
  };
  const frame = pair(card, piece.getBoundingClientRect());
  if (!frame) return [];
  const part = (selector: string, other: string, parent: Pair) => {
    const element = card.querySelector<HTMLElement>(selector);
    const target = piece.querySelector(other);
    return element && target ? pair(element, target.getBoundingClientRect(), parent) : undefined;
  };
  const header = part('.player-card__header', '.card-tile__header', frame);
  if (header) {
    part('.player-card__header > .swatch', '.card-tile__header > .swatch', header);
    part('.player-card__count', '.card-tile__count', header);
    // The label fills all remaining space. Scale its text by type size so a short number keeps its shape.
    const text = card.querySelector<HTMLElement>('.player-card__name, .player-card__number');
    const label = piece.querySelector('.card-tile__label');
    if (text && label) {
      const box = label.getBoundingClientRect();
      const from = text.getBoundingClientRect();
      const scale = parseFloat(getComputedStyle(label).fontSize) / parseFloat(getComputedStyle(text).fontSize);
      const height = Math.min(box.height, from.height * scale);
      const top = box.top + (box.height - height) / 2;
      pair(text, { left: box.left, top, width: from.width * scale, height }, header);
      // On a named tile the number only appears as the header grows. Anchor it to the label's
      // trailing edge so the moving count never passes over it.
      const number = card.querySelector<HTMLElement>('.player-card__name + .player-card__number');
      if (number) {
        const width = number.getBoundingClientRect().width * scale;
        pair(number, { left: box.right - width, top, width, height }, header);
      }
    }
  }
  const grid = !tile.hasAttribute('data-stamped') && part('.card-grid', '.card-tile__map', frame);
  if (grid) {
    const slots = piece.querySelectorAll('.card-tile__cell');
    card.querySelectorAll<HTMLElement>('.card-cell__art').forEach((art, i) => {
      if (slots[i]) pair(art, slots[i].getBoundingClientRect(), grid);
    });
  }

  // All reads above, then all writes. Use the same duration for every layer so a quick close can
  // reverse them together. Only the geometry overshoots, never the artwork or the captions.
  const timing = { duration: closing ? 240 : PLAYER_CONFIG.tileOpenMs, fill: closing ? 'forwards' : 'backwards' } as const;
  const easing = !closing && CSS.supports('animation-timing-function', SPRING) ? SPRING : 'cubic-bezier(.2,.8,.2,1)';
  const animations = moves.map(({ element, transform }) => {
    const frames = [{ transform, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }];
    return element.animate(closing ? frames.reverse() : frames, { ...timing, easing });
  });
  if (grid) {
    // Let each title's normal (possibly marked) opacity be the other endpoint. Driving its
    // CSS transition every frame would make the title trail the cover as the card folds.
    for (const title of card.querySelectorAll('.card-cell__title')) {
      animations.push(title.animate(closing
        ? [{ opacity: 0, offset: 0.55 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.14, easing: 'cubic-bezier(.2,.8,.2,1)' }], timing));
    }
  }
  // A stamp or a Desgraciat scene has no matching slots. Reveal the moving face as it leaves
  // that tile. On a regular card the icons and marks stay visible throughout the reveal.
  const detail = grid ? '--card-detail' : 'opacity';
  const reveal = closing
    ? [{ [detail]: 1 }, { [detail]: 0, offset: grid ? 0.58 : 0.85 }, { [detail]: 0 }]
    : [{ [detail]: 0 }, { [detail]: 0, offset: 0.08 }, { [detail]: 1, offset: grid ? 0.5 : 0.32 }, { [detail]: 1 }];
  animations.push(card.animate(reveal, timing));
  return animations;
}
