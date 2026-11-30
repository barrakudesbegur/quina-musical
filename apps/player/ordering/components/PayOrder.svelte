<script lang="ts">
  // Paying an order that awaits its payment (UX.md § 3.5, § 4.7: «Pendent de pagar» with «Paga · 14,00 €»), for agent
  // H's Order page: the same pay area as the Cistella's (PayArea: the wallet's button and «Paga amb targeta», the card
  // form, the legal lines, the failure), paying this order's balance through `createOnlinePayment`, never placing
  // another. Paid: «Pagada ✓» at once (the store's `paidHere`), the `paid` cue and buzz; the page follows the order.
  // Mount it while the order is `awaitingPayment`: <PayOrder {store} {host} orderId={order.id} amountCents={order.money.balanceCents} />
  import { untrack } from 'svelte';
  import { cardShown, payAction } from '../logic/checkout.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { PayFlow } from '../pay/flow.svelte.ts';
  import type { OrderingHost } from '../screens/types.ts';
  import CardForm from './CardForm.svelte';
  import PayArea from './PayArea.svelte';

  interface Props {
    store: OrderingStore;
    host: OrderingHost;
    orderId: string;
    /** What the order still owes (`order.money.balanceCents`). */
    amountCents: number;
  }

  let { store, host, orderId, amountCents }: Props = $props();

  const flow = new PayFlow({
    store: untrack(() => store),
    host: untrack(() => host),
    place: null,
    amount: () => amountCents,
    walletLines: () => [],
    initial: untrack(() => ({ kind: 'unpaid', orderId, amountCents, failure: null })),
    onDone: () => {
      // The order's page follows the order from here (paid, or still awaiting a payment Stripe is finishing).
    },
    onRefused: () => {
      // Nothing is placed here: an order's payment is never refused as an order.
    },
    pageHref: () => location.href,
  });

  $effect(() => flow.start());
  $effect(() => {
    const event = store.event;
    untrack(() => void flow.load(event));
  });
  $effect(() => {
    flow.syncAmount();
  });

  const action = $derived(
    payAction({
      phase: flow.phase,
      placing: null,
      online: flow.online,
      block: null,
      menuReady: true,
      orderable: true,
      cardIssue: false,
      payment: 'payNow',
      handoverReady: true,
      waitS: 0,
      stripe: flow.stripeState,
      wallet: flow.wallet,
      cardOpen: flow.cardOpen,
      totalCents: flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents,
    }),
  );
  const showCard = $derived(cardShown('payNow', flow.wallet, flow.cardOpen));
</script>

{#snippet card()}
  {#if showCard}
    <div inert={flow.phase.kind === 'working'}><CardForm {flow} /></div>
  {/if}
{/snippet}

<div class="pay-order" data-testid="pay-order">
  <PayArea
    {flow}
    {action}
    totalCents={flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents}
    event={store.event}
    walletWanted={flow.online}
    letGo={false}
    resumed={0}
    onorder={() => {
      if (action.kind === 'reload') void flow.load(store.event);
      else void flow.payWithCard();
    }}
    onletgo={() => {
      // «Cancel·la la comanda» is the Order page's own.
    }}
    {card}
  />
</div>

<style>
  @layer app {
    .pay-order {
      display: grid;
    }
  }
</style>
