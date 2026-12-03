<script lang="ts">
  // The Comandes tab (agent H; UX.md § 4.6): «Ara», the open orders as big OrderCards, the newest first; «Abans», the
  // handed-over, cancelled and expired ones, compact, with «Repeteix» (or «Torna a demanar»). A cancel shows at once:
  // the order leaves «Ara» for «Abans» stamped. States: loading (two still skeleton cards), empty («Veure el menú»),
  // error (with «Torna-ho a provar»), and offline (the last known orders, marked stale, until the stream is back).
  import { SvelteMap } from 'svelte/reactivity';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import Panel from '../../../../packages/ui/components/Panel.svelte';
  import { ORDER } from '../actions.ts';
  import { Online, Ticker } from '../clock.svelte.ts';
  import OrderCard from '../components/OrderCard.svelte';
  import PastOrderRow from '../components/PastOrderRow.svelte';
  import { reorderFrom } from '../components/reorder.ts';
  import type { OrderContext } from '../logic/order-view.ts';
  import { O } from '../strings.ts';
  import type { ScreenProps } from './types.ts';

  let { store, nav, host, footer: _footer }: ScreenProps = $props();

  const ticker = new Ticker();
  const online = new Online();
  $effect(() => ticker.follow());
  $effect(() => online.follow());

  /** «Alguna cosa ja no hi és.» under a row whose reorder left something out. */
  const notes = new SvelteMap<string, string>();

  const contextOf = (orderId: string): OrderContext => ({ cancelling: store.cancelling.has(orderId), paidHere: store.paidHere.has(orderId), nowMs: ticker.now });

  const loading = $derived(store.orders.length === 0 && (store.ordersStatus === 'loading' || store.ordersStatus === 'idle'));
  const failed = $derived(store.orders.length === 0 && store.ordersStatus === 'error');
  /** What's shown may be behind: no connection, or the customer stream reconnecting. */
  const stale = $derived(store.orders.length > 0 && (!online.on || store.customerStream === 'retrying'));

  function reorder(orderId: string): void {
    const note = reorderFrom(store, nav, host, orderId);
    if (note === null) notes.delete(orderId);
    else notes.set(orderId, note);
  }
</script>

<div class="orders" data-testid="orders" data-stale={stale || undefined}>
  {#if stale}
    <Notice layout="strip" color="slate" icon="wifi-off" text={O.noConnection} />
  {/if}
  {#if loading}
    <p class="orders__note">{O.ordersLoading}</p>
    <!-- Still placeholders (`skeleton`: no shimmer, the drum owns motion). -->
    {#each [0, 1] as i (i)}
      <Panel class="orders__skeleton" border="dashed" shadow={false} aria-hidden="true">
        <span class="orders__bone orders__bone--disc"></span>
        <span class="orders__bone"></span>
        <span class="orders__bone orders__bone--short"></span>
      </Panel>
    {/each}
  {:else if failed}
    <Notice layout="box" color="red" icon="warning" text={O.ordersError} live="assertive">
      {#snippet trailing()}<Button {...ORDER.retry} onclick={() => void store.loadOrders()} />{/snippet}
    </Notice>
  {:else if store.orders.length === 0}
    <div class="orders__empty" data-testid="orders-empty">
      <p class="orders__empty-text">{O.ordersEmpty}</p>
      <Button {...ORDER.seeMenu} onclick={() => { nav.showTab('menu'); }} />
    </div>
  {:else}
    {#if store.openOrders.length > 0}
      <section class="orders__section" aria-label={O.ordersNowLabel}>
        <h3 class="orders__heading">{O.ordersNow}</h3>
        <ul class="orders__cards">
          {#each store.openOrders as order (order.id)}
            <li><OrderCard {order} context={contextOf(order.id)} onopen={() => { nav.push({ kind: 'order', orderId: order.id }); }} /></li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if store.pastOrders.length > 0}
      <section class="orders__section" aria-label={O.ordersBeforeLabel}>
        <h3 class="orders__heading">{O.ordersBefore}</h3>
        <ul class="orders__past">
          {#each store.pastOrders as order (order.id)}
            <PastOrderRow
              {order}
              context={contextOf(order.id)}
              cardEntryIds={store.cardEntryIds}
              note={notes.get(order.id) ?? null}
              onopen={() => { nav.push({ kind: 'order', orderId: order.id }); }}
              onreorder={() => { reorder(order.id); }}
            />
          {/each}
        </ul>
      </section>
    {/if}
    <p class="orders__note">{O.ordersThisPhone}</p>
  {/if}
</div>

<style>
  @layer app {
  .orders {
    display: grid;
    gap: var(--space-4);
    padding-block: var(--space-3) var(--space-5);
  }

  .orders[data-stale] .orders__section {
    opacity: 0.72;
  }

  .orders__section {
    display: grid;
    gap: var(--space-2);
  }

  /* «Ara», «Abans»: small labels in the text face (the user, 3 Dec: "londrina should not be used in small texts"). */
  .orders__heading {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--text-sm);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-text-soft);
  }

  .orders__cards,
  .orders__past {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .orders__past {
    gap: 0;
  }

  .orders__note,
  .orders__empty-text {
    margin: 0;
    color: var(--color-text-soft);
    text-wrap: pretty;
  }

  .orders__note {
    font-size: var(--text-sm);
  }

  .orders__empty {
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    padding-block: var(--space-6);
    text-align: center;
  }

  :global(.orders__skeleton) {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
  }

  .orders__bone {
    width: 70%;
    height: 0.875rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface-raised, rgb(255 255 255 / 0.08));
  }

  .orders__bone--disc {
    width: 6rem;
    height: 6rem;
  }

  .orders__bone--short {
    width: 45%;
  }
  }
</style>
