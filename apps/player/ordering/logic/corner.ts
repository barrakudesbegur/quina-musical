// The «Barra» corner's live state (UX.md § 4.1, § 5.1): one thing at a time, the most important first. An open order
// (the one closest to done: logic/orders.ts liveOrder) over the cart's count, over nothing. Its badge's look comes from
// actions.ts (ORDER_BADGE), its accessible name from strings.ts. Pure.
import type { Order } from '../../../../packages/comandes/index.ts';
import { ORDER_BADGE, type OrderBadgeLook } from '../actions.ts';
import { SHELL_O as O } from '../strings-shell.ts';
import { orderProgress } from './line-progress.ts';
import { liveStateOf, type LiveState } from './orders.ts';

export type BarBadge =
  | { readonly kind: 'none' }
  | { readonly kind: 'cart'; readonly count: number }
  | {
      readonly kind: 'order';
      readonly state: LiveState;
      readonly number: number | null;
      readonly orderId: string;
      /** Only a part is ready or on its way (comandes ADR 0010): «una part llesta». The look is the same. Set only then. */
      readonly part?: true;
    };

export const NO_BADGE: BarBadge = Object.freeze({ kind: 'none' });

/** What the corner shows for the live order (or null) and the cart's count. */
export function barBadge(live: Order | null, cartCount: number): BarBadge {
  const state = live === null ? null : liveStateOf(live);
  if (live !== null && state !== null) {
    const part = (state === 'ready' || state === 'onItsWay') && orderProgress(live).partial;
    return { kind: 'order', state, number: live.number ?? null, orderId: live.id, ...(part ? { part: true } : {}) };
  }
  return cartCount > 0 ? { kind: 'cart', count: cartCount } : NO_BADGE;
}

/** The corner's accessible name: «Barra», «Barra: 3 a la cistella», «Barra: comanda 23, llesta» (or «una part llesta»). */
export function barCornerLabel(badge: BarBadge): string {
  switch (badge.kind) {
    case 'none':
      return O.cornerBar;
    case 'cart':
      return O.cornerBarCart(badge.count);
    case 'order': {
      const word = badge.part !== true ? badge.state : badge.state === 'ready' ? 'partReady' : badge.state === 'onItsWay' ? 'partOnItsWay' : badge.state;
      return O.cornerBarOrder(badge.number, word);
    }
    default:
      return badge satisfies never;
  }
}

/** The badge as CornerButton draws it (its `badge` prop: a NumberDisc), or null for none. */
export function barBadgeLook(badge: BarBadge): (OrderBadgeLook & { readonly text: string }) | null {
  switch (badge.kind) {
    case 'none':
      return null;
    case 'cart':
      return { ...ORDER_BADGE.cart, text: String(badge.count) };
    case 'order': {
      const look = ORDER_BADGE[badge.state];
      // An order awaiting payment has no number yet: its disc says «!».
      return { ...look, text: badge.state === 'toPay' ? '!' : badge.number === null ? '··' : String(badge.number) };
    }
    default:
      return badge satisfies never;
  }
}

/**
 * The badge while an order's ready moment waits for the game's quiet (UX.md § 5.4): still the placed order it was, so
 * its green comes with the kick (`corner-ready` flips the disc to its new look).
 */
export function heldBadge(badge: BarBadge, held: ReadonlySet<string>): BarBadge {
  return badge.kind === 'order' && badge.state === 'ready' && held.has(badge.orderId) ? { ...badge, state: 'placed' } : badge;
}

/** A change worth the corner's kick (`corner-ready`): an order that wasn't ready is ready now. */
export function becameReady(previous: BarBadge, next: BarBadge): boolean {
  return next.kind === 'order' && next.state === 'ready' && !(previous.kind === 'order' && previous.orderId === next.orderId && previous.state === 'ready');
}
