/**
 * WebKit dismisses a popover at pointer-up and can then dispatch the same tap
 * to a control beneath its dimmer. Consume that gesture, leaving native
 * dismissal and the FX direction keys intact. A new press always starts fresh.
 */
export function guardPickerDismissal(node: HTMLElement) {
  const scope = new AbortController();
  const options = { capture: true, signal: scope.signal };
  let outside = false;
  window.addEventListener(
    'pointerdown',
    (event) => {
      outside = false;
      if (!('showPopover' in HTMLElement.prototype) || !node.matches(':popover-open')) return;
      if (!matchMedia('(max-width:680px)').matches) return;
      const target = event.target;
      if (!(target instanceof Element) || node.contains(target)) return;
      if (target.closest('.fxkey')?.getAttribute('popovertarget') === node.id) return;
      outside = true;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    options,
  );
  window.addEventListener(
    'click',
    (event) => {
      if (!outside || event.detail === 0) return;
      outside = false;
      event.stopImmediatePropagation();
      event.preventDefault();
    },
    options,
  );
  return () => scope.abort();
}
