// `flyTo`: an item flies into the cart (ANIMATIONS.md › Ordering `add-fly`, `reorder`; COMPONENTS.md › Motion
// helper). A clone of `from` (a row's StickerImage) lifts off in a fixed, aria-hidden layer inside the open dialog, so
// it's in the top layer with the drawer, and flies in an arc to `to` (the cart bar's count disc, SummaryBar's
// `element`) with the Web Animations API; the geometry is fly-path.ts's. The source never moves. It resolves when the
// clone lands ('landed': the caller plays `cartLand` and bumps the bar), or at once with 'skipped' when it doesn't fly:
// reduced motion, four clones already in the air (the phones' budget: a fifth tap just bumps the bar), or no target.
import { motionAllowed, motionToken } from './allowed.ts';
import { FLY, flyPlan, flyTracks } from './fly-path.ts';

export interface FlyOptions {
  /** What flies: a clone of it lifts off its place. */
  readonly from: Element;
  /** Where it lands, or how to find it once `waitMs` has passed (the cart bar may still be rising: `cart-bar-in`). */
  readonly to: Element | (() => Element | null);
  /** How far it rises above the higher end first, px (FLY.rise). */
  readonly arc?: number;
  /** The flight's length; the `--dur-fly` token by default. */
  readonly durationMs?: number;
  /** No flight; the page's own rule by default (`motionAllowed`: the media query and the phone's `data-motion`). */
  readonly reduced?: boolean;
  /** The clone hovers this long before it flies (120 ms while the cart bar rises into place). */
  readonly waitMs?: number;
}

export type FlyResult = 'landed' | 'skipped';

let inFlight = 0;

/** A duration token's value in ms ('520ms', '0.52s'), or null. */
function tokenMs(el: Element, name: string): number | null {
  const text = getComputedStyle(el).getPropertyValue(name).trim();
  const value = parseFloat(text);
  if (!Number.isFinite(value)) return null;
  return text.endsWith('ms') ? value : text.endsWith('s') ? value * 1000 : null;
}

/** The fixed layer the clones fly in: one per host (the open dialog, else the page), made on the first flight. */
function layerIn(host: Element): HTMLElement {
  const found = Array.from(host.children).find((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('fly-layer'));
  if (found) return found;
  const layer = document.createElement('div');
  layer.className = 'fly-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  layer.style.cssText = 'position:fixed;inset:0;z-index:2147483000;overflow:visible;pointer-events:none;contain:layout style';
  host.append(layer);
  return layer;
}

/** Strip what a copy must not keep: ids (they'd be duplicated) and anything focusable. */
function quiet(clone: Element): void {
  for (const el of [clone, ...Array.from(clone.querySelectorAll('[id], [tabindex], a, button, input'))]) {
    el.removeAttribute('id');
    el.setAttribute('tabindex', '-1');
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function flyTo(options: FlyOptions): Promise<FlyResult> {
  const { from, to, arc = FLY.rise, waitMs = 0 } = options;
  const reduced = options.reduced ?? !motionAllowed(from);
  if (reduced || inFlight >= FLY.maxInFlight || !from.isConnected) return 'skipped';
  inFlight++;
  const host = from.closest('dialog[open]') ?? document.body;
  const layer = layerIn(host);
  const start = from.getBoundingClientRect();
  const clone = from.cloneNode(true);
  // The two nested boxes of the arc (fly-path.ts), and the clone's own box, which shrinks, turns and fades.
  const across = document.createElement('div');
  const down = document.createElement('div');
  const body = document.createElement('div');
  try {
    if (!(clone instanceof Element)) return 'skipped';
    quiet(clone);
    const origin = layer.getBoundingClientRect();
    Object.assign(across.style, { position: 'absolute', left: `${String(start.x - origin.x)}px`, top: `${String(start.y - origin.y)}px`, width: `${String(start.width)}px`, height: `${String(start.height)}px` });
    down.style.cssText = 'position:absolute;inset:0';
    body.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;transform-origin:50% 50%';
    body.append(clone);
    down.append(body);
    across.append(down);
    layer.append(across);
    if (waitMs > 0) await wait(waitMs);
    const target = typeof to === 'function' ? to() : to;
    if (target?.isConnected !== true) return 'skipped';
    const plan = flyPlan(start, target.getBoundingClientRect(), layer.getBoundingClientRect(), arc);
    const durationMs = options.durationMs ?? tokenMs(from, '--dur-fly') ?? FLY.durationMs;
    const easeOut = motionToken(from, '--ease-out', 'ease-out');
    const tracks = flyTracks(plan, { durationMs, easeOut });
    const timing: KeyframeAnimationOptions = { duration: durationMs, fill: 'forwards' };
    const flights = [
      across.animate(tracks.x, timing),
      down.animate(tracks.y, timing),
      body.animate(tracks.shrink, timing),
      body.animate(tracks.fade, timing),
    ];
    await Promise.all(flights.map((a) => a.finished));
    return 'landed';
  } catch {
    // A flight cancelled under it (the drawer closed): nothing landed.
    return 'skipped';
  } finally {
    across.remove();
    if (layer.childElementCount === 0) layer.remove();
    inFlight--;
  }
}
