// «Repeteix» and «Torna a demanar» on a past order (UX.md § 3.3, § 3.6; ANIMATIONS.md `reorder`): its lines back in the
// cart as the menu has them now, then the Cistella over Comandes, one tap from ordering again. Lines no longer on sale
// are left out («Alguna cosa ja no hi és.»); with none left, the cart stays as it was and the row says so.
import { haptic } from '../haptics.ts';
import type { OrderingStore } from '../model.svelte.ts';
import type { BarNavigator, OrderingHost } from '../screens/types.ts';
import { O } from '../strings.ts';

/** Refill the cart from `orderId` and open the Cistella; the note for the order's row, or null. */
export function reorderFrom(store: OrderingStore, nav: BarNavigator, host: OrderingHost, orderId: string): string | null {
  const { added, skipped } = store.reorder(orderId);
  if (added === 0) {
    haptic('refused');
    return O.reorderPartial;
  }
  haptic('add');
  host.cue('cartLand');
  nav.push({ kind: 'cart' });
  return skipped > 0 ? O.reorderPartial : null;
}
