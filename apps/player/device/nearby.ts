// One observer for each scroll surface and lead distance. History needs time to mount
// its artwork. The tiles keep theirs in place and only need to start their animations.
type Listener = (visible: boolean) => void;

function within(rootMargin: string) {
  const listeners = new WeakMap<Element, Listener>();
  const observers = new WeakMap<Element, IntersectionObserver>();
  return (node: Element, listener: Listener): { destroy(): void } | void => {
    const root = node.closest('.player__scroll');
    if (!root || typeof IntersectionObserver !== 'function') {
      listener(true);
      return;
    }
    const observer = observers.get(root) ?? new IntersectionObserver((entries) => {
      for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
    }, { root, rootMargin });
    observers.set(root, observer);
    listeners.set(node, listener);
    observer.observe(node);
    return {
      destroy() {
        observer.unobserve(node);
        listeners.delete(node);
      },
    };
  };
}

export const nearby = within('480px 0px');
export const nearTile = within('72px 0px');
