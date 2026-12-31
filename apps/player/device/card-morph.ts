// Animate the live card, without a document snapshot. The map and grid have the same reading order,
// but the grid reserves extra space below each cover for a title. Match the art to the tile's squares.
import { fitCard, type Box } from '../logic/card-morph.ts';
import { PLAYER_CONFIG } from '../config.ts';

const SPRING = 'linear(0, 0.035 3%, 0.18 7%, 0.5 15%, 0.78 25%, 0.94 36%, 1.02 47%, 1.03 55%, 1.01 68%, 1)';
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
      const left = box.left + (text.matches('.player-card__number') ? parseFloat(getComputedStyle(label).paddingLeft) : 0);
      pair(text, { left, top, width: from.width * scale, height }, header);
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

  let zoom = 1;
  let slotRadius = 0;
  let slotLine = 0;
  if (grid) {
    const slots = piece.querySelectorAll('.card-tile__cell');
    card.querySelectorAll<HTMLElement>('.card-cell__art').forEach((art, i) => {
      if (!slots[i]) return;
      const slot = pair(art, slots[i].getBoundingClientRect(), grid);
      if (slot && i === 0) {
        const edge = getComputedStyle(slots[i]);
        zoom = slot.from.width / slot.to.width;
        slotRadius = parseFloat(edge.borderTopLeftRadius) * zoom;
        slotLine = parseFloat(edge.borderLeftWidth) * zoom;
      }
    });
  }

  // Measure the ring's drawn path. Its container includes the glow and empty space for
  // a moving strip of dashes. Scale the ring without changing the strip's pitch.
  const tileRing = piece.querySelector('.card-tile__ring rect');
  const cardRing = card.querySelector('.card-cell__run rect');
  const ratio = tileRing && cardRing && cardRing.getBoundingClientRect().width / tileRing.getBoundingClientRect().width;
  const ring = tileRing && ratio && Number.isFinite(ratio) ? {
    scale: zoom / ratio,
    radius: parseFloat(getComputedStyle(tileRing).rx) * ratio,
    width: parseFloat(getComputedStyle(tileRing).strokeWidth) * ratio,
  } : null;

  // Matching boxes alone halves the ink at the handoff. Counter-scale the corners and drop,
  // filling the gap between the scaled border and the header with an inset stroke (no reflow).
  const panel = card.querySelector<HTMLElement>('.player-card');
  const edge = getComputedStyle(piece);
  const sx = frame.from.width / frame.to.width;
  const sy = frame.from.height / frame.to.height;
  const radius = parseFloat(edge.borderTopLeftRadius);
  const drop = tile.getBoundingClientRect().bottom - (frame.to.top + frame.to.height);
  const inset = parseFloat(edge.borderLeftWidth) * (Math.max(sx, sy) - 1);
  const compact = {
    borderRadius: `${radius * sx}px / ${radius * sy}px`,
    boxShadow: `0 ${drop * sy}px var(--color-shadow), inset 0 0 0 ${inset}px var(--color-line)`,
  };

  // All reads above, then all writes. Use the same duration for every layer so a quick close can
  // reverse them together. Only the geometry overshoots, never the artwork or the captions.
  const timing = { duration: closing ? 240 : PLAYER_CONFIG.tileOpenMs, fill: closing ? 'forwards' : 'backwards' } as const;
  const easing = !closing && CSS.supports('animation-timing-function', SPRING) ? SPRING : 'cubic-bezier(.3,.15,.25,1)';
  // The actual tile owns the stripes, running ring and final pixel grid. Exchange faces
  // while they coincide. A fade during travel would double the marks and the frame.
  const handoff = closing ? 0.75 : 0.13;
  const travel = (element: HTMLElement, small: Keyframe, full: Keyframe) => {
    if (!grid) return element.animate(closing ? [full, small] : [small, full], { ...timing, easing });
    const frames = closing
      ? [{ ...full, easing }, { ...small, offset: handoff }, small]
      : [small, { ...small, offset: handoff, easing }, full];
    return element.animate(frames, timing);
  };
  const animations = moves.map(({ element, transform }) =>
    travel(element, { transform, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }));
  if (grid) {
    if (panel) animations.push(travel(panel, compact, {
      borderRadius: 'var(--radius-lg)',
      boxShadow: 'var(--shadow-piece), inset 0 0 0 0 var(--color-line)',
    }));
    animations.push(card.animate(closing
      ? [{ opacity: 1 }, { opacity: 1, offset: handoff }, { opacity: 0 }]
      : [{ opacity: 0 }, { opacity: 1, offset: handoff }, { opacity: 1 }], timing));
    if (ring) {
      card.style.setProperty('--ring-scale', String(ring.scale));
      card.style.setProperty('--tile-path-radius', `${ring.radius}px`);
      card.style.setProperty('--tile-path-width', `${ring.width}px`);
    }
    card.style.setProperty('--slot-radius', `${slotRadius}px`);
    card.style.setProperty('--slot-line', `${slotLine}px`);
    // Keep the text out of the way until its cover clears the caption area.
    // Let each title's normal (possibly marked) opacity be the other endpoint. Driving its
    // CSS transition every frame would make the title trail the cover as the card folds.
    for (const title of card.querySelectorAll('.card-cell__title')) {
      animations.push(title.animate(closing
        ? [{ opacity: 0, offset: 0.17 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.36, easing: 'cubic-bezier(.2,.8,.2,1)' }], timing));
    }
  }
  // A stamp or a Desgraciat scene has no matching slots. Reveal the moving face as it leaves
  // that tile. On a regular card the icons and marks stay visible throughout the reveal.
  const detail = grid ? '--card-detail' : 'opacity';
  const reveal = closing
    ? [{ [detail]: 1 }, { [detail]: 0, offset: grid ? 0.58 : 0.85 }, { [detail]: 0 }]
    : [{ [detail]: 0 }, { [detail]: 0, offset: grid ? 0.18 : 0.08 }, { [detail]: 1, offset: grid ? 0.5 : 0.32 }, { [detail]: 1 }];
  animations.push(card.animate(reveal, timing));
  return animations;
}
