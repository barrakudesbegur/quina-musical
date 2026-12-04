// A burst of confetti over the whole screen (ANIMATIONS.md › Ordering `order-number`, `order-pill-beat`; the user, 4 Dec:
// "the order animation confeti looskbad. it is tiny. please use a proper confeti/particle library"): canvas-confetti
// (1.9.4, ~4 kB gzip, ISC) on one canvas the size of the screen, made on first use and kept. The canvas is a manual
// popover, so it draws in the top layer over any open drawer (a modal <dialog>); it's shown again for every burst, so it
// lands over a drawer opened since, and hidden once nothing flies. iOS before 18.3 has no popover: there the canvas goes
// into the drawer the burst starts in (or the page), fixed over it, so the confetti still shows over that drawer.
// Decorative: no focus, no taps (pointer-events none), `aria-hidden`. Reduced motion: no burst (the library's own
// check, and the callers' motion/allowed.ts).
import confetti from 'canvas-confetti';

/** How big a burst is: `big` (an order placed, all of it handed over, a pickup ready), `small` (news), `puff` (a reminder). */
export type BurstSize = 'big' | 'small' | 'puff';

/** Where it starts, in the viewport's CSS pixels, and the palette's custom properties it reads its colours from. */
export interface BurstOptions {
  readonly x: number;
  readonly y: number;
  readonly size: BurstSize;
  /** The custom properties to read (`--color-gold`, …); their values are read from `from`'s computed style. */
  readonly colors: readonly string[];
  /** The element whose computed style holds the colours (the phone's `.player`, so a palette override applies). */
  readonly from: Element;
}

/** The night's confetti: the palette's bright colours and the paper (NumberDisc's old 14 pieces had the same). */
export const CONFETTI_COLORS: readonly string[] = Object.freeze(['--color-gold', '--color-orange', '--color-green', '--color-cyan', '--color-pink', '--color-snow']);

interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly fire: confetti.CreateTypes;
  /** The canvas is a popover (in the top layer), or a plain fixed canvas where there are none. */
  readonly popover: boolean;
  flying: number;
}

let layer: Layer | null = null;

/** The page has popovers (Chrome 114, Safari 17; iOS from 18.3: modern-web-guidance's Baseline, packages/ui/baseline.ts). */
const popovers = (): boolean => 'showPopover' in HTMLElement.prototype;

function makeLayer(): Layer {
  const canvas = document.createElement('canvas');
  const popover = popovers();
  if (popover) canvas.setAttribute('popover', 'manual');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'confetti-burst';
  // Inline: a popover's UA styles (a centred, bordered box) undone, the whole viewport, never a target.
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100dvh',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: '2147483647',
  });
  document.body.append(canvas);
  // On the main thread: a burst is short (under 3 s) and rare.
  const fire = confetti.create(canvas, { resize: true, useWorker: false, disableForReducedMotion: true });
  return { canvas, fire, popover, flying: 0 };
}

/** A colour the canvas understands (`#rrggbb`), whatever syntax the custom property holds (oklch, a hex, a name). */
function hexOf(value: string, probe: CanvasRenderingContext2D): string | null {
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#000';
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = probe.getImageData(0, 0, 1, 1).data;
  if (a === 0) return null;
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function paletteOf(from: Element, names: readonly string[]): string[] {
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (probe === null) return [];
  const style = getComputedStyle(from);
  return names.flatMap((name) => {
    const value = style.getPropertyValue(name).trim();
    const hex = value === '' ? null : hexOf(value, probe);
    return hex === null ? [] : [hex];
  });
}

/** The shots of one burst: a fan from the point, and for a big one two more from the screen's lower corners. */
function shotsOf(size: BurstSize, origin: { x: number; y: number }): confetti.Options[] {
  switch (size) {
    case 'big':
      return [
        { origin, particleCount: 110, spread: 100, startVelocity: 48, scalar: 1.15, ticks: 260 },
        { origin: { x: 0, y: 1 }, angle: 60, particleCount: 55, spread: 55, startVelocity: 62, scalar: 1.05, ticks: 260 },
        { origin: { x: 1, y: 1 }, angle: 120, particleCount: 55, spread: 55, startVelocity: 62, scalar: 1.05, ticks: 260 },
      ];
    case 'small':
      return [{ origin, angle: 90, particleCount: 60, spread: 80, startVelocity: 34, scalar: 0.95, ticks: 200 }];
    case 'puff':
      return [
        { origin, angle: 120, particleCount: 18, spread: 40, startVelocity: 26, scalar: 0.85, ticks: 160 },
        { origin, angle: 60, particleCount: 18, spread: 40, startVelocity: 26, scalar: 0.85, ticks: 160 },
      ];
    default:
      return size satisfies never;
  }
}

/** One burst from (x, y). Resolves when its last piece has landed (or at once when the browser can't draw it). */
export async function burstConfetti(options: BurstOptions): Promise<void> {
  if (typeof document === 'undefined') return;
  layer ??= makeLayer();
  const here = layer;
  if (here.popover) {
    // On top of the top layer: hidden and shown again, so it draws over a drawer opened since the last burst.
    if (here.canvas.matches(':popover-open')) here.canvas.hidePopover();
    here.canvas.showPopover();
  } else {
    // No popover: inside the drawer the burst starts in (a modal dialog draws over everything outside it), or the page.
    const parent = options.from.closest('dialog') ?? document.body;
    if (here.canvas.parentElement !== parent) parent.append(here.canvas);
  }
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const origin = { x: Math.min(1, Math.max(0, options.x / width)), y: Math.min(1, Math.max(0, options.y / height)) };
  const colors = paletteOf(options.from, options.colors);
  here.flying += 1;
  try {
    await Promise.all(shotsOf(options.size, origin).map((shot) => here.fire({ ...shot, ...(colors.length > 0 ? { colors } : {}), disableForReducedMotion: true, zIndex: 0 })));
  } finally {
    here.flying -= 1;
    if (here.flying === 0 && here.popover && here.canvas.matches(':popover-open')) here.canvas.hidePopover();
  }
}

/** A burst from an element's centre (the order number's disc, the pill). */
export function burstFrom(element: Element, size: BurstSize, colors: readonly string[] = CONFETTI_COLORS): Promise<void> {
  const box = element.getBoundingClientRect();
  return burstConfetti({ x: box.left + box.width / 2, y: box.top + box.height / 2, size, colors, from: element });
}
