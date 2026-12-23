// The part of a song the zoomed timeline shows: panning, zooming at the pointer, and following the playhead.
export interface Span { from: number; to: number }

const MIN_SPAN_SEC = 2;
export const lengthOf = (view: Span): number => view.to - view.from;

/** `seconds` of a song with the time `anchor` at `fraction` of the width, kept inside the song. */
export function spanAt(duration: number, anchor: number, seconds: number, fraction: number): Span {
  const size = Math.min(duration, Math.max(MIN_SPAN_SEC, seconds));
  const from = Math.max(0, Math.min(duration - size, anchor - fraction * size));
  return { from, to: from + size };
}

export const panned = (view: Span, duration: number, bySec: number): Span => spanAt(duration, view.from + bySec, lengthOf(view), 0);

/** Zoomed by `factor` with the time under the pointer staying under it. */
export const zoomed = (view: Span, duration: number, factor: number, fraction: number): Span =>
  spanAt(duration, view.from + fraction * lengthOf(view), lengthOf(view) * factor, fraction);

export const shows = (view: Span, sec: number): boolean => sec >= view.from && sec <= view.to;

/** Where a followed playhead turns the page, and where it is on the new one. */
const TURN_AT = 0.92;
const TURN_TO = 0.12;

/** The view that keeps the playhead in sight: a page at a time, so what is being dragged or aimed at stays still. */
export function following(view: Span, duration: number, playhead: number): Span {
  const at = (playhead - view.from) / lengthOf(view);
  if (at >= 0 && at <= TURN_AT) return view;
  const next = spanAt(duration, playhead, lengthOf(view), TURN_TO);
  return next.from === view.from ? view : next;
}

/** The view with `sec` in sight: as it is when it's well inside, else with it in the middle. */
export function showing(view: Span, duration: number, sec: number): Span {
  const at = (sec - view.from) / lengthOf(view);
  return at > 0.05 && at < 0.95 ? view : spanAt(duration, sec, lengthOf(view), 0.5);
}

/** The ruler's step: the first round one that leaves room for its labels. */
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60];
export const rulerStep = (secPerPx: number, minPx = 64): number => STEPS.find((s) => s / secPerPx >= minPx) ?? 60;

export const clockText = (sec: number, decimals = 1): string => {
  const unit = 10 ** decimals;
  const tenths = Math.round(sec * unit);
  const whole = Math.floor(tenths / unit / 60);
  return `${whole}:${((tenths - whole * 60 * unit) / unit).toFixed(decimals).padStart(decimals ? decimals + 3 : 2, '0')}`;
};

/**
 * Sideways scroll pans, a pinch or ⌘ and scroll zooms at the pointer. A pinch is a wheel with Control held in Chrome
 * and Firefox, and gesture events in Safari. Plain vertical scroll is left alone.
 */
export function wheelNavigation(node: HTMLElement, on: { pan: (fraction: number) => void; zoom: (factor: number, fraction: number) => void }): () => void {
  let scale = 0;
  const fractionAt = (clientX: number): number => {
    const box = node.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - box.left) / box.width));
  };
  function wheel(e: WheelEvent): void {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientWidth : 1;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (!scale) on.zoom(Math.exp(e.deltaY * unit * 0.01), fractionAt(e.clientX));
      return;
    }
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (!dx || (!e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY))) return;
    e.preventDefault();
    on.pan((dx * unit) / node.clientWidth);
  }
  function gesture(event: Event): void {
    const e = event as MouseEvent & { scale: number }; // Safari's GestureEvent has no type
    e.preventDefault();
    if (e.type === 'gesturestart') scale = 1;
    else if (e.type === 'gestureend') scale = 0;
    else if (scale && e.scale > 0) {
      on.zoom(scale / e.scale, fractionAt(e.clientX));
      scale = e.scale;
    }
  }
  const controller = new AbortController();
  const options = { passive: false, signal: controller.signal };
  node.addEventListener('wheel', wheel, options);
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) node.addEventListener(type, gesture, options);
  return () => controller.abort();
}
