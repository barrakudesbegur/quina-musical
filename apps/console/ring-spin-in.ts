// The DOM side of the `ring-spin-in` motion (ANIMATIONS.md, the user's F17): when a Spin starts, the «+7 s» at the
// now-playing ring's bottom-right (the coming Spin's length) flies into the ring's centre, growing, and is the
// countdown to the landing from there. NowRing measures the corner before the screen changes (`boxOf`) and, once the
// centre is drawn, calls `flyIn` on it (transforms only; logic/next-to-now.ts growFrom has the maths). Never throws;
// with reduced motion, or without the Web Animations API, the countdown just appears in the centre (the ring's own
// `ring-state` fade).
import { parseCssDurationMs } from '../../packages/ui/components/hold/long-press.ts';
import { growFrom, type Box } from './logic/next-to-now.ts';

/** Used only when the `--dur-ring-spin-in` token can't be read. */
const FALLBACK_MS = 400;

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** The ring's new centre flies in from where the corner's «+7 s» was. */
export function flyIn(el: HTMLElement, from: Box): void {
  try {
    if (typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { dx, dy, scale } = growFrom(from, boxOf(el));
    const style = getComputedStyle(el);
    const duration = parseCssDurationMs(style.getPropertyValue('--dur-ring-spin-in'), FALLBACK_MS);
    // Opacity held at 1 over the flight: the centre's own fade-in (`ring-state`) would hide it as it leaves the corner.
    el.animate(
      [
        { transformOrigin: '50% 50%', transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 1 },
        { transformOrigin: '50% 50%', transform: 'none', opacity: 1 },
      ],
      { duration, easing: style.getPropertyValue('--ease-out').trim() || 'ease-out' },
    );
  } catch {
    // Motion is a bonus: the countdown is already in its place.
  }
}
