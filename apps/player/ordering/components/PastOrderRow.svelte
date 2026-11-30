<script lang="ts">
  // A past order in «Abans» (UX.md § 4.6, § 3.6; COMPONENTS.md PastOrderRow): «21 · Lliurada · 9:47 pm», its lines in
  // one row, and «Repeteix» (or «Torna a demanar» for an expired or cancelled one). A cancelled or expired order is
  // greyed and says why. Its first line is the link that opens the order; «Repeteix» sits at the row's end.
  import Button from '../../../../packages/ui/components/Button.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import type { Order } from '../../../../packages/comandes/index.ts';
  import { ORDER } from '../actions.ts';
  import { isStopped, lineSummary, orderActions, orderTitle, pastMeta, statusLine, type OrderContext } from '../logic/order-view.ts';

  interface Props {
    order: Order;
    context: OrderContext;
    cardEntryIds: readonly string[];
    /** A line no longer on sale was left out of the reorder («Alguna cosa ja no hi és.»). */
    note: string | null;
    onopen: () => void;
    onreorder: () => void;
  }

  let { order, context, cardEntryIds, note, onopen, onreorder }: Props = $props();

  const stopped = $derived(isStopped(order, context));
  const reorder = $derived(orderActions(order, context, cardEntryIds).reorder);
  const why = $derived(stopped ? statusLine(order, context) : null);
  const meta = $derived(pastMeta(order, context));
</script>

<li class="past-order" data-testid="past-order" data-status={order.status} data-stopped={stopped || undefined}>
  <div class="past-order__text">
    <TextLink class="past-order__open" label={meta} aria-label={`${orderTitle(order)}: ${meta}`} onclick={onopen} />
    <p class="past-order__lines">{lineSummary(order)}</p>
    {#if why}<p class="past-order__why">{why}</p>{/if}
    {#if note}<p class="past-order__note" role="status">{note}</p>{/if}
  </div>
  {#if reorder}
    <Button class="past-order__again" {...ORDER[reorder]} onclick={onreorder} />
  {/if}
</li>

<style>
  @layer app {
  /* The text and «Repeteix» share a row while both fit; a longer button («Torna a demanar») wraps under the text, at
     the end. */
  .past-order {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    min-height: 4.5rem;
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--color-line-soft, rgb(255 255 255 / 0.12));
  }

  .past-order__text {
    display: grid;
    flex: 1 1 11rem;
    min-width: 0;
    gap: 0.125rem;
  }

  .past-order[data-stopped] .past-order__text {
    opacity: 0.72;
  }

  :global(.past-order .past-order__open) {
    justify-self: start;
  }

  :global(.past-order .past-order__again) {
    flex: none;
    width: auto;
    margin-inline-start: auto;
  }

  .past-order__lines,
  .past-order__why,
  .past-order__note {
    margin: 0;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .past-order__why,
  .past-order__note {
    font-size: var(--text-sm);
    color: var(--color-text-soft);
  }
  }
</style>
