// The cart bar's link with what lands in it (ANIMATIONS.md › Ordering `add-fly`, `cart-bump`, `reorder`): one per
// store, shared by the Menú's cart bar (CartBar.svelte, which draws it and gives its count disc as the target) and the
// screens that add (a row's «+», «Repeteix», the product page's «Afegeix», which may have popped away by the time its
// sticker lands). A flight lands in the bar's count disc, then the bar bumps and the `cartLand` cue plays; without a
// flight (reduced motion, four already in the air, no bar) the bar bumps and the cue plays at once.
import { flyTo, type FlyResult } from '../../../../packages/ui/motion/fly.ts';
import type { OrderingStore } from '../model.svelte.ts';
import type { OrderingHost } from '../screens/types.ts';

/** How long a flight waits for a cart bar that is still rising into place (`cart-bar-in`). */
export const BAR_RISE_WAIT_MS = 120;

export class CartBarLink {
  /** Bumped at each landing: SummaryBar's `bump` (`cart-bump`). */
  bump = $state(0);
  /** The bar's count disc while the bar is drawn (SummaryBar's `element`); not reactive. */
  target: HTMLElement | null = null;

  /** The bar is on screen now (a flight needn't wait for it to rise). */
  get shown(): boolean {
    return this.target?.isConnected === true;
  }

  /**
   * `from` (a sticker) flies into the bar. `waitMs`: the bar is about to rise (the cart was empty, or the page that
   * shows it is coming back). `cue`: play `cartLand` at the landing (a reorder plays it once, at its last).
   */
  async fly(from: Element, host: Pick<OrderingHost, 'cue'>, options: { readonly waitMs?: number; readonly cue?: boolean } = {}): Promise<FlyResult> {
    const result = await flyTo({ from, to: () => this.target, waitMs: options.waitMs ?? (this.shown ? 0 : BAR_RISE_WAIT_MS) });
    this.bump += 1;
    if (options.cue ?? true) host.cue('cartLand');
    return result;
  }
}

const links = new WeakMap<OrderingStore, CartBarLink>();

/** The store's cart bar link (one per store: a new event starts a new one). */
export function cartBarOf(store: OrderingStore): CartBarLink {
  let link = links.get(store);
  if (link === undefined) {
    link = new CartBarLink();
    links.set(store, link);
  }
  return link;
}
