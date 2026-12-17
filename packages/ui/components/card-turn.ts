// CardTurn's DOM for the projector (plain TS): the same markup as CardTurn.svelte, so both share card-turn.css.
import type { CardTurn } from '../data/card-turn.ts';
import './card-turn.css';

/** The card's cells, as printed: 3 Lines of 4. */
export const CARD_TURN_CELLS = 12;

/** A normal card turning over: `set(turn)` gives it the type's pastel and its two printed headings. Decorative: the
 * words beside it say it. */
export function cardTurnElement(className = ''): { root: HTMLElement; set(turn: CardTurn): void } {
  const el = (cls: string, ...children: HTMLElement[]): HTMLElement => {
    const node = document.createElement('div');
    node.className = cls;
    node.append(...children);
    return node;
  };
  const face = (name: 'from' | 'to') => {
    const heading = el('card-turn__heading');
    const root = el('card-turn__face', heading, el('card-turn__cells', ...Array.from({ length: CARD_TURN_CELLS }, () => el('card-turn__cell'))));
    root.dataset.face = name;
    return { root, heading };
  };
  const from = face('from');
  const to = face('to');
  const root = el(`card-turn ${className}`.trim(), el('card-turn__card', from.root, to.root));
  root.setAttribute('aria-hidden', 'true');
  return {
    root,
    set(turn) {
      if (root.style.getPropertyValue('--type-color') !== turn.color) root.style.setProperty('--type-color', turn.color);
      if (from.heading.textContent !== turn.from) from.heading.textContent = turn.from;
      if (to.heading.textContent !== turn.to) to.heading.textContent = turn.to;
    },
  };
}
