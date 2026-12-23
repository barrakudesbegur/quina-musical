// A drag from a pointer press: the moves from where it started, in CSS pixels, until it's let go. A press that barely
// moves is a click. Escape, or the browser taking the pointer away, puts everything back.
const CLICK_PX = 3;

export interface Drag {
  move: (dx: number, e: PointerEvent) => void;
  /** Let go after moving. */
  drop: () => void;
  cancel: () => void;
  /** Let go where it was pressed. */
  click?: () => void;
}

export function startDrag(e: PointerEvent, drag: Drag): void {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const node = e.currentTarget as HTMLElement;
  const { clientX, pointerId } = e;
  let moving = false;
  node.setPointerCapture(pointerId);
  const over = new AbortController();
  const end = (): void => {
    over.abort();
    if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
  };
  const { signal } = over;
  node.addEventListener('pointermove', (m) => {
    const dx = m.clientX - clientX;
    moving ||= Math.abs(dx) >= CLICK_PX;
    if (moving) drag.move(dx, m);
  }, { signal });
  node.addEventListener('pointerup', () => {
    end();
    if (moving) drag.drop();
    else drag.click?.();
  }, { signal });
  node.addEventListener('pointercancel', () => {
    end();
    drag.cancel();
  }, { signal });
  window.addEventListener('keydown', (k) => {
    if (k.key !== 'Escape') return;
    k.stopPropagation();
    end();
    drag.cancel();
  }, { signal, capture: true });
}
