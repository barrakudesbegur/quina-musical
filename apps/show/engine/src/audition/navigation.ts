import { frameAt, zoomSpan, type Span } from './pictures.ts';

/** Wheel events for Chromium/Firefox, cumulative gesture scale on Safari. Only own gestures over the wave. */
export function navigation(node: HTMLCanvasElement, read: () => { view: Span; duration: number; move: (span: Span) => void }) {
  let scale = 0;
  function zoom(x: number, factor: number): void {
    const { view, duration, move } = read();
    const rect = node.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (x - rect.left) / rect.width));
    move(zoomSpan(view, duration, factor, fraction));
  }

  function wheel(e: WheelEvent): void {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? node.clientWidth : 1;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (!scale) zoom(e.clientX, Math.exp(e.deltaY * unit * 0.01));
      return;
    }
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (!dx || (!e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY))) return;
    e.preventDefault();
    const { view, duration, move } = read();
    const seconds = view.to - view.from;
    move(frameAt(duration, view.from + seconds * dx * unit / node.clientWidth, seconds, 0));
  }

  function gesture(event: Event): void {
    const e = event as MouseEvent & { scale: number };
    e.preventDefault();
    if (e.type === 'gesturestart') scale = 1;
    if (scale && e.type === 'gesturechange' && e.scale > 0) {
      zoom(e.clientX, scale / e.scale);
      scale = e.scale;
    }
    if (e.type === 'gestureend') scale = 0;
  }
  const controller = new AbortController();
  const options = { passive: false, signal: controller.signal };
  node.addEventListener('wheel', wheel, options);
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) node.addEventListener(type, gesture, options);
  return { destroy: () => controller.abort() };
}
