// Keep the full card map, labels and scroll geometry. Only instantiate the repeated
// decorative SVGs near the viewport. Use the actual scrolling panel with a generous
// lead in both directions so the next rows are ready before a flick reaches them.
type Listener = (visible: boolean) => void;
const listeners = new WeakMap<Element, Listener>();
const observers = new WeakMap<Element, IntersectionObserver>();

export function nearby(node: Element, listener: Listener): { destroy(): void } | void {
  const root = node.closest('.player__scroll');
  if (!root || typeof IntersectionObserver !== 'function') {
    listener(true);
    return;
  }
  const observer = observers.get(root) ?? new IntersectionObserver((entries) => {
    for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
  }, { root, rootMargin: '480px 0px' });
  observers.set(root, observer);
  listeners.set(node, listener);
  observer.observe(node);
  return {
    destroy() {
      observer.unobserve(node);
      listeners.delete(node);
    },
  };
}
