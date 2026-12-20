// Shared by every slider step, including the rehearsal and sound check.
export function repeatStep(nudge: () => void) {
  return (node: HTMLButtonElement) => {
    const scope = new AbortController();
    let key = '',
      pointer: number | null = null,
      timer: ReturnType<typeof setTimeout>,
      repeated = false,
      start = 0;
    function stop() {
      clearTimeout(timer);
      key = '';
      pointer = null;
      node.removeAttribute('data-held');
    }
    function cycle() {
      if (node.disabled || !node.isConnected || document.hidden) {
        stop();
        return;
      }
      repeated = true;
      nudge();
      const elapsed = performance.now() - start;
      timer = setTimeout(cycle, Math.max(20, 72 - (elapsed - 320) * 0.052));
    }
    function begin() {
      repeated = false;
      start = performance.now();
      node.setAttribute('data-held', '');
      timer = setTimeout(cycle, 320);
    }
    function on<K extends keyof HTMLElementEventMap>(
      el: EventTarget,
      event: K,
      cb: (e: HTMLElementEventMap[K]) => void,
      opt: AddEventListenerOptions = {},
    ) {
      el.addEventListener(event, cb as EventListener, { signal: scope.signal, ...opt });
    }
    on(node, 'pointerdown', (e) => {
      if (e.button !== 0 || !e.isPrimary || node.disabled || key || pointer !== null) return;
      pointer = e.pointerId;
      node.setPointerCapture(pointer);
      begin();
    });
    on(node, 'pointermove', (e) => {
      if (pointer !== e.pointerId) return;
      const r = node.getBoundingClientRect();
      if (e.clientX < r.left - 7 || e.clientX > r.right + 7 || e.clientY < r.top - 7 || e.clientY > r.bottom + 7) {
        repeated = true;
        node.releasePointerCapture(pointer);
        stop();
      }
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      on(node, name, (e) => {
        if (pointer === e.pointerId) stop();
      });
    on(node, 'keydown', (e) => {
      if (!['Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      if (e.repeat || key || pointer !== null) return;
      key = e.key;
      begin();
    });
    on(node, 'keyup', (e) => {
      if (e.key !== key) return;
      e.preventDefault();
      stop();
      if (!repeated && !node.disabled) nudge();
    });
    on(
      node,
      'click',
      (e) => {
        if (repeated && e.detail > 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        repeated = false;
      },
      { capture: true },
    );
    on(node, 'contextmenu', (e) => e.preventDefault());
    on(window, 'blur', stop);
    on(node, 'blur', stop);
    document.addEventListener('visibilitychange', stop, { signal: scope.signal });
    return () => {
      stop();
      scope.abort();
    };
  };
}
