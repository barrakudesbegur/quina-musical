// The «Barra» corner's badge (UX.md § 4.1, § 5.1): only the cart's count. The live order pill between the corners owns
// the orders (logic/pill.ts; the user, 3 Dec: "the Barra corner's badge shows ONLY the cart count; the pill owns the
// order"), so the same update is never in two places. Its look comes from actions.ts (ORDER_BADGE), its accessible
// name from strings-shell.ts. Pure.
import { ORDER_BADGE, type OrderBadgeLook } from '../actions.ts';
import { SHELL_O as O } from '../strings-shell.ts';

export type BarBadge = { readonly kind: 'none' } | { readonly kind: 'cart'; readonly count: number };

export const NO_BADGE: BarBadge = Object.freeze({ kind: 'none' });

/** What the corner shows for the cart's count. */
export function barBadge(cartCount: number): BarBadge {
  return cartCount > 0 ? { kind: 'cart', count: cartCount } : NO_BADGE;
}

/** The corner's accessible name: «Barra», «Barra: 3 a la cistella». */
export function barCornerLabel(badge: BarBadge): string {
  return badge.kind === 'cart' ? O.cornerBarCart(badge.count) : O.cornerBar;
}

/** The badge as CornerButton draws it (its `badge` prop: a NumberDisc), or null for none. */
export function barBadgeLook(badge: BarBadge): (OrderBadgeLook & { readonly text: string }) | null {
  return badge.kind === 'cart' ? { ...ORDER_BADGE.cart, text: String(badge.count) } : null;
}
