<script lang="ts">
  // An open order, big (UX.md § 4.6's «Ara»; COMPONENTS.md OrderCard): «El teu número» with the payment chip, the
  // number on its paper disc (what the bar calls out), the steps, the status line and the lines in one row with ›. A tap
  // anywhere on the card opens its Order page; the row's button is the card's one control (its click bubbles to the
  // card), named «Comanda 23: La barra ja la prepara. Obre-la». The steps follow the stream (`status-step`).
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import NumberDisc from '../../../../packages/ui/components/NumberDisc.svelte';
  import Panel from '../../../../packages/ui/components/Panel.svelte';
  import StatusSteps from '../../../../packages/ui/components/StatusSteps.svelte';
  import type { Order } from '../../../../packages/comandes/index.ts';
  import { lineSummary, orderSteps, orderTitle, paymentChip, statusLine, type OrderContext } from '../logic/order-view.ts';
  import { O } from '../strings.ts';

  interface Props {
    order: Order;
    context: OrderContext;
    onopen: () => void;
  }

  let { order, context, onopen }: Props = $props();

  const steps = $derived(orderSteps(order, context));
  const chip = $derived(paymentChip(order, context));
  const status = $derived(statusLine(order, context));
  const title = $derived(orderTitle(order));
  /** The number, «··» while a payment confirmed on this phone waits for it; no disc while it's still to pay. */
  const disc = $derived(order.number === undefined ? (context.paidHere ? { value: null } : null) : { value: String(order.number) });
</script>

<Panel class="order-card" padding="m" data-testid="order-card" data-status={order.status} onclick={onopen}>
  <div class="order-card__head">
    <p class="order-card__kicker">{disc === null ? title : O.yourNumber}</p>
    {#if chip}<Chip label={chip.label} color={chip.color} variant="solid" size="s" icon={chip.color === 'green' ? 'check' : null} />{/if}
  </div>
  {#if disc}
    <div class="order-card__number"><NumberDisc value={disc.value} size="l" /></div>
  {/if}
  {#if steps}
    <StatusSteps class="order-card__steps" steps={steps.steps} current={steps.current} color={steps.look.color} pattern={steps.look.pattern ?? 'none'} size="s" doneLabel={O.stepDone} />
  {/if}
  {#if status}
    {#key status}<p class="order-card__status">{status}</p>{/key}
  {/if}
  <Button
    class="order-card__open"
    color="navy"
    variant="plain"
    size="s"
    icon="chevron-right"
    label={lineSummary(order)}
    aria-label={O.orderCardLabel(title, status ?? '')}
  />
</Panel>

<style>
  @layer app {
  :global(.order-card) {
    display: grid;
    gap: var(--space-2);
    cursor: pointer;
  }

  .order-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .order-card__kicker {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--player-text-small, 0.9375rem);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-soft);
  }

  .order-card__number {
    display: grid;
    justify-items: center;
  }

  .order-card__status {
    margin: 0;
    font-weight: var(--font-weight-strong);
    text-wrap: pretty;
  }

  /* The status rises in as it changes (`status-step`'s text). */
  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .order-card__status {
      animation: player-rise-in 300ms var(--ease-out) both;
    }
  }

  :global(.order-card .order-card__open) {
    width: 100%;
  }
  }
</style>
