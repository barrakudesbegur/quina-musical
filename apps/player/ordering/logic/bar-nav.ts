// The bar drawer's own pages (UX.md § 2.3): its root has two tabs, «Menú» and «Comandes», and pages push over it
// (a product, the Cistella, an order) and pop back, so the drawer is one sheet with pages inside, never sheets on
// sheets. ‹, Esc and the back gesture pop one page; ✕ closes the drawer from any page. Each page is a screen component
// (screens/, filled by the screen agents); PageStack (packages/ui) slides them. Pure.

export type BarTab = 'menu' | 'orders';

/** A page over the root's tabs. */
export type BarPage =
  /** A product's choices: a new line, or a cart line edited («Canvia», `lineId`). */
  | { readonly kind: 'product'; readonly entryId: string; readonly lineId: string | null }
  /** The Cistella: the cart and the checkout, one page. */
  | { readonly kind: 'cart' }
  /** One order: its number, its status, its lines. */
  | { readonly kind: 'order'; readonly orderId: string };

export type BarPageKind = BarPage['kind'];

export interface BarNav {
  readonly tab: BarTab;
  /** Over the root, bottom first; empty: the root shows. */
  readonly pages: readonly BarPage[];
}

/** Where the drawer opens (the corner, a review link, a push's `?order=`, the table link). */
export type BarTarget =
  /** The corner: Comandes while an order is open, else Menú. */
  | { readonly kind: 'auto' }
  | { readonly kind: 'tab'; readonly tab: BarTab }
  /** One order's page over Comandes (a push, the ready pill). */
  | { readonly kind: 'order'; readonly orderId: string }
  /** The Cistella over Menú. */
  | { readonly kind: 'cart' };

/** The root's key in PageStack. */
export const ROOT_KEY = 'root';

export function pageKey(page: BarPage): string {
  switch (page.kind) {
    case 'product':
      return `product:${page.entryId}:${page.lineId ?? ''}`;
    case 'cart':
      return 'cart';
    case 'order':
      return `order:${page.orderId}`;
    default:
      return page satisfies never;
  }
}

/** The drawer as it opens on `target`; `hasOpenOrder`: an order of this phone is awaiting payment, placed or ready. */
export function openBar(target: BarTarget, hasOpenOrder: boolean): BarNav {
  switch (target.kind) {
    case 'auto':
      return { tab: hasOpenOrder ? 'orders' : 'menu', pages: [] };
    case 'tab':
      return { tab: target.tab, pages: [] };
    case 'order':
      return { tab: 'orders', pages: [{ kind: 'order', orderId: target.orderId }] };
    case 'cart':
      return { tab: 'menu', pages: [{ kind: 'cart' }] };
    default:
      return target satisfies never;
  }
}

/** A page pushed over the top one (the same page already on top stays as it is). */
export function pushPage(nav: BarNav, page: BarPage): BarNav {
  const top = nav.pages.at(-1);
  return top !== undefined && pageKey(top) === pageKey(page) ? nav : { ...nav, pages: [...nav.pages, page] };
}

/** One page back (‹, Esc, the back gesture, «Afegeix» on the product page). */
export function popPage(nav: BarNav): BarNav {
  return nav.pages.length === 0 ? nav : { ...nav, pages: nav.pages.slice(0, -1) };
}

/** Back to the root's tab `tab`, every page gone («Veure el menú»). */
export function showTab(nav: BarNav, tab: BarTab): BarNav {
  return nav.tab === tab && nav.pages.length === 0 ? nav : { tab, pages: [] };
}

/**
 * One order's page over Comandes, from wherever the drawer is. The order just placed or paid takes the Cistella's
 * place (`order-sent`, a replace: ‹ then goes to Comandes, never back to the checkout); a push or the ready pill opens
 * it over Comandes.
 */
export function showOrder(nav: BarNav, orderId: string): BarNav {
  const top = nav.pages.at(-1);
  if (top?.kind === 'order' && top.orderId === orderId) return nav;
  return { tab: 'orders', pages: [{ kind: 'order', orderId }] };
}
