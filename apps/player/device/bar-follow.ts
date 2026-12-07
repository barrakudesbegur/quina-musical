// Keeps the home's bottom fade on the screen's bottom edge while Android's URL bar slides (home.css ›
// `.player__scroll`; the pure part is logic/bar-follow.ts). Chrome moves its bar as the home's scroll box scrolls (the
// box fills the screen, so Chrome treats it as the page's) and lays the page out again only once the finger lifts and
// the bar has finished; meanwhile the box rides with the page while the screen's bottom edge stays put, and the only
// live measure of the bar is `window.innerHeight`. So, from a touch (or a scroll: a fling goes on after the finger
// lifts) until the bar has been still for a moment, this writes `--home-bar-shift` on the box each frame, only when it
// changes (from `innerHeight` and the box's height, read once and again on a resize), and once more on each resize.
// At rest it is the same length the stylesheet gives (100lvh − 100dvh). Not while a drawer covers the home: its box
// doesn't scroll then, and a keyboard may change the visible height.

import { barShift, followStep } from '../logic/bar-follow.ts';

/** Follow the bar for `box` (the home's scroll box); `covered` says when a drawer covers it. Returns a stop. */
export function followBar(box: HTMLElement, covered: () => boolean): () => void {
  let frame = 0;
  let still = 0;
  let touching = false;
  let moved = false;
  let shift = -1;
  /** The box's height: the large viewport's, so it changes only with a resize (a turn of the phone). */
  let height = 0;

  const write = (): boolean => {
    const next = barShift(height, window.innerHeight);
    if (next === shift) return false;
    shift = next;
    box.style.setProperty('--home-bar-shift', `${next}px`);
    return true;
  };
  const tick = (): void => {
    const changed = write();
    const step = followStep(still, { touching, moved: moved || changed });
    moved = false;
    still = step.still;
    frame = step.going ? requestAnimationFrame(tick) : 0;
  };
  const wake = (): void => {
    if (covered()) return;
    if (!height) height = box.clientHeight;
    still = 0;
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const down = (): void => {
    touching = true;
    wake();
  };
  const up = (e: TouchEvent): void => {
    touching = e.touches.length > 0;
  };
  const scrolled = (): void => {
    moved = true;
    wake();
  };
  const resized = (): void => {
    height = box.clientHeight;
    if (!covered()) write();
  };

  addEventListener('touchstart', down, { passive: true, capture: true });
  addEventListener('touchend', up, { passive: true, capture: true });
  addEventListener('touchcancel', up, { passive: true, capture: true });
  addEventListener('resize', resized);
  box.addEventListener('scroll', scrolled, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('touchstart', down, { capture: true });
    removeEventListener('touchend', up, { capture: true });
    removeEventListener('touchcancel', up, { capture: true });
    removeEventListener('resize', resized);
    box.removeEventListener('scroll', scrolled);
    box.style.removeProperty('--home-bar-shift');
  };
}
