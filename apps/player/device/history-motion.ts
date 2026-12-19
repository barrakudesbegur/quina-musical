// Historial receives a new song. Translate rows into their new positions independently of
// the edge fade (scale), the short wave (transform) and the cards' icons (rotate).
import type { PulseGrid } from '../../../packages/rules/beat-glide.ts';

const ENTRY_MS = 300;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export interface HistoryAnchor {
  row: Element;
  top: number;
}

/** One read before the insert, independent of how many songs the round has played. */
export function historyAnchor(list: HTMLElement | undefined): HistoryAnchor | null {
  const row = list?.closest('.ara__view[data-active]') && list.firstElementChild;
  return row ? { row, top: row.getBoundingClientRect().top } : null;
}

export function landHistory(list: HTMLElement, before: HistoryAnchor | null, grid: PulseGrid | null): Animation[] {
  const scroller = list.closest<HTMLElement>('.player__scroll');
  const first = list.firstElementChild;
  if (!scroller || !first || !list.closest('.ara__view[data-active]')) return [];
  const top = first.getBoundingClientRect().top;
  const next = before?.row;
  const moved = before && next?.parentElement === list ? next.getBoundingClientRect().top - before.top : 0;
  // A reader down the list keeps the same song in place. Chrome may have already anchored it.
  if (before && before.top < 0 && scroller.scrollTop > 0) {
    if (Math.abs(moved) > 1) scroller.scrollTop += moved;
    return [];
  }

  const rows = [];
  for (const row of list.children) {
    if (row.getBoundingClientRect().top >= innerHeight) break;
    rows.push(row);
  }
  if (!rows.length) return [];
  const animations: Animation[] = [];
  const slide = { duration: ENTRY_MS, easing: EASE };
  if (top < innerHeight) {
    animations.push(first.animate([{ translate: '0 -12px', opacity: 0 }, { translate: '0 0', opacity: 1 }], slide));
  }
  if (Math.abs(moved) > 1) {
    for (const row of rows.slice(1)) animations.push(row.animate([{ translate: `0 ${-moved}px` }, { translate: '0 0' }], slide));
  }
  if (grid) {
    // Crest on the first beat after the entry starts settling. Each visible row follows
    // a quarter beat later, once. Avoid stretching the full list or replaying offscreen.
    const { anchorMs, periodMs } = grid;
    const now = performance.now();
    const crest = anchorMs + Math.ceil((now + 180 - anchorMs) / periodMs) * periodMs;
    const duration = Math.min(420, periodMs * .8);
    rows.forEach((row, i) => {
      animations.push(row.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.026)', offset: .4 }, { transform: 'scale(1)' }],
        { delay: crest - now + i * periodMs / 4 - .4 * duration, duration, easing: 'linear' },
      ));
    });
  }
  return animations;
}
