// A burst of confetti over the whole screen (ANIMATIONS.md › Ordering `order-number`, `order-pill-beat`; the user, 4 Dec:
// "the order animation confeti looskbad. it is tiny. please use a proper confeti/particle library"): canvas-confetti
// (1.9.4, ~4 kB gzip, ISC) on a canvas the size of the screen. The canvas lives in the topmost open drawer (a modal
// <dialog>: everything outside it would draw under it), or in the page with none open, one per place, made on first use
// and kept as long as that place is. It's a manual popover, shown once and never hidden: one shown from the page is
// drawn under any drawer opened after it, and nested in the drawer it sits in the top layer over it, with no hiding and
// showing again around each burst, and it goes with the drawer. (Hiding a manual popover doesn't close a
// `closedby="any"` drawer in Chrome 158: checked 4 Dec, so this isn't about that.) iOS before 18.3 has no popover: there
// it's a plain canvas fixed over the drawer.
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
}

/** One canvas per place: the page, or a drawer (it goes with the drawer). */
const layers = new WeakMap<Element, Layer>();

/** Where a burst draws now: the topmost open modal drawer, else the page. */
function hostNow(): Element {
  const modal = [...document.querySelectorAll('dialog')].filter((dialog) => dialog.matches(':modal'));
  return modal.at(-1) ?? document.body;
}

/** The page has popovers (Chrome 114, Safari 17; iOS from 18.3: modern-web-guidance's Baseline, packages/ui/baseline.ts). */
const popovers = (): boolean => 'showPopover' in HTMLElement.prototype;

function makeLayer(host: Element): Layer {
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
  host.append(canvas);
  if (popover) canvas.showPopover();
  // On the main thread: a burst is short (under 3 s) and rare.
  const fire = confetti.create(canvas, { resize: true, useWorker: false, disableForReducedMotion: true });
  return { canvas, fire };
}

/**
 * A colour canvas-confetti can take (`#rrggbb`), from a 2D context's `fillStyle` after it was given the custom property's
 * value: the canvas normalises any sRGB syntax (a hex, a name, rgb(), hsl()) to `#rrggbb`. Anything else it hands back
 * as written (oklch(), a colour with alpha): null, left out (the palette's tokens are hex, tokens.css). Pure.
 */
export function hexOf(normalised: string): string | null {
  return /^#[0-9a-f]{6}$/u.test(normalised) ? normalised : null;
}

/**
 * The palette's colours. Through the context's `fillStyle`, never by drawing a pixel and reading it back: the first
 * getImageData of a page warms the canvas's raster path, 27 ms at 4x CPU, in the frame the burst starts (5 Dec).
 */
function paletteOf(from: Element, names: readonly string[]): string[] {
  const probe = document.createElement('canvas').getContext('2d');
  if (probe === null) return [];
  const style = getComputedStyle(from);
  return names.flatMap((name) => {
    const value = style.getPropertyValue(name).trim();
    if (value === '') return [];
    probe.fillStyle = '#000';
    probe.fillStyle = value;
    const hex = hexOf(String(probe.fillStyle));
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
  const host = hostNow();
  const here = layers.get(host) ?? makeLayer(host);
  layers.set(host, here);
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const origin = { x: Math.min(1, Math.max(0, options.x / width)), y: Math.min(1, Math.max(0, options.y / height)) };
  const colors = paletteOf(options.from, options.colors);
  await Promise.all(shotsOf(options.size, origin).map((shot) => here.fire({ ...shot, ...(colors.length > 0 ? { colors } : {}), disableForReducedMotion: true, zIndex: 0 })));
}

/** A burst from an element's centre (the order number's disc, the pill). */
export function burstFrom(element: Element, size: BurstSize, colors: readonly string[] = CONFETTI_COLORS): Promise<void> {
  const box = element.getBoundingClientRect();
  return burstConfetti({ x: box.left + box.width / 2, y: box.top + box.height / 2, size, colors, from: element });
}
