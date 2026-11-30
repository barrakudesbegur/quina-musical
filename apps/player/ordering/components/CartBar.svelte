<script lang="ts">
  // The cart bar (UX.md § 2.3, § 12; ANIMATIONS.md › Ordering `cart-bar-in`, `cart-bump`, `total-tick`): the Menú's
  // sticky footer while the cart has something, a SummaryBar with the count and the total (both roll), opening the
  // Cistella. Its count disc is where the flying stickers land (cart-bar.svelte.ts), and it bumps at each landing. It
  // rises into place as it appears (SummaryBar's own `cart-bar-in`); the Menú's {#if} drops it away. The cart's live
  // region says «3 coses, 14,00 €» half a second after the last change. With the bar closed (eventNotOpen) it's greyed.
  import SummaryBar from '../../../../packages/ui/components/SummaryBar.svelte';
  import { euro } from '../logic/money.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';
  import { cartBarOf } from './cart-bar.svelte.ts';

  interface Props {
    store: OrderingStore;
    onopen: () => void;
  }

  let { store, onopen }: Props = $props();

  /** The live region's wait after the last change (UX.md § 12). */
  const ANNOUNCE_MS = 500;

  const link = $derived(cartBarOf(store));
  const count = $derived(store.cartView.count);
  const total = $derived(euro(store.cartView.totalCents));
  const closed = $derived(store.block?.kind === 'eventNotOpen');
  let disc: HTMLElement | undefined = $state();
  let announced = $state('');

  $effect(() => {
    const el = disc;
    const here = link;
    if (el === undefined) return;
    here.target = el;
    return () => {
      if (here.target === el) here.target = null;
    };
  });

  $effect(() => {
    const words = O.cartStatus(count, total);
    const timer = setTimeout(() => {
      announced = words;
    }, ANNOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  });
</script>

<div class="cart-bar" data-testid="cart-bar">
  <SummaryBar
    count={String(count)}
    label={O.cart}
    amount={total}
    bump={link.bump}
    disabled={closed}
    aria-label={O.cartLabel(count, total)}
    bind:element={disc}
    onclick={onopen}
  />
  <span class="visually-hidden" role="status">{announced}</span>
</div>

<style>
  @layer app {
    .cart-bar {
      display: grid;
    }
  }
</style>
