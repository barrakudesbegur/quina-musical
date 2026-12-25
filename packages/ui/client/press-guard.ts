// One press belongs to the control it began on. A finger can still be down when the page changes under it: a hold
// confirms before it's let go (LongPressButton, TwoLevelButton), and its command swaps the layout; or the show moves on
// by itself mid-press. Lifting it, a browser gives the click to whatever is there by then (Chrome's touch: the control
// that took the button's place). This drops that click, in the capture phase and before any other listener, so no
// component has to think of it and no touch sound plays for it.
//
// Only a pointer's click with a known press is judged. A key's and assistive technology's bare click carry no press
// (`detail` 0), and neither does `element.click()`; a press that began on no control at all is left to the browser.

/** What a click activates. Hold buttons are buttons: their own click handler takes only bare clicks. */
const CONTROLS = 'a[href], button, input, select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="menuitem"]';
/** A click comes right after its press ends; one later than this is no part of it. */
const CLICK_AFTER_MS = 1000;

/** The control an event is on. A label's is its field, and a select's own button and options are the select. */
function controlAt(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const control = target.closest('select') ?? target.closest(CONTROLS);
  return control ?? target.closest<HTMLLabelElement>('label')?.control ?? null;
}

interface Press {
  id: number;
  control: Element | null;
  /** When it was let go; null while it's down. */
  endedAt: number | null;
}

/** Guard every press of the page; returns the unwiring. */
export function guardPresses(win: Window): () => void {
  /** The last press of each pointer that has one: fingers can overlap. */
  const presses = new Map<number, Press>();
  /** The press that ended last, for a browser whose click doesn't say its pointer (Safari's is a MouseEvent). */
  let last: Press | null = null;

  const down = (e: PointerEvent) => void presses.set(e.pointerId, { id: e.pointerId, control: controlAt(e.target), endedAt: null });
  const up = (e: PointerEvent) => {
    const press = presses.get(e.pointerId);
    if (!press) return;
    press.endedAt = e.timeStamp;
    last = press;
  };
  // A scroll or a system gesture took it: no click follows.
  const cancel = (e: PointerEvent) => void presses.delete(e.pointerId);

  const click = (e: MouseEvent) => {
    if (e.detail === 0) return;
    const press = 'pointerId' in e ? presses.get((e as PointerEvent).pointerId) : last;
    if (!press || press.endedAt === null || e.timeStamp - press.endedAt > CLICK_AFTER_MS) return;
    // One click per press: a label's second click, on its field, is a bare one or the same control's.
    presses.delete(press.id);
    if (last === press) last = null;
    const control = controlAt(e.target);
    if (press.control === null || control === null || control === press.control) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const capture = { capture: true } as const;
  win.addEventListener('pointerdown', down, { capture: true, passive: true });
  win.addEventListener('pointerup', up, { capture: true, passive: true });
  win.addEventListener('pointercancel', cancel, { capture: true, passive: true });
  win.addEventListener('click', click, capture);
  return () => {
    win.removeEventListener('pointerdown', down, capture);
    win.removeEventListener('pointerup', up, capture);
    win.removeEventListener('pointercancel', cancel, capture);
    win.removeEventListener('click', click, capture);
  };
}
