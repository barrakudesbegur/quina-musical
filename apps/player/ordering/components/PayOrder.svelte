<script lang="ts">
  // Paying an order that awaits its payment (UX.md § 3.5, § 4.7: «Pendent de pagar» with «Paga · 14,00 €»), for agent
  // H's Order page: «Com pagues?» with the Cistella's pay-now options (Apple Pay, Google Pay where they work, «Targeta»;
  // the pick is the store's, shared with the Cistella), and the same pay area (PayArea: the picked wallet's button or
  // ours, the card form, the legal lines, the failure), paying this order's balance through `createOnlinePayment`,
  // never placing another. Paid: «Pagada ✓» at once (the store's `paidHere`), the `paid` cue and buzz; the page follows the order.
  // Mount it while the order is `awaitingPayment`: <PayOrder {store} {host} orderId={order.id} amountCents={order.money.balanceCents} />
  import { untrack } from 'svelte';
  import RadioCardGroup from '../../../../packages/ui/components/RadioCardGroup.svelte';
  import { haptic, tick } from '../haptics.ts';
  import { payAction } from '../logic/checkout.ts';
  import { shownMethod, type PayMethod } from '../logic/pay-method.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { PayFlow } from '../pay/flow.svelte.ts';
  import type { OrderingHost } from '../screens/types.ts';
  import { O } from '../strings.ts';
  import CardForm from './CardForm.svelte';
  import PayArea from './PayArea.svelte';
  import PayMethodCards from './PayMethodCards.svelte';

  interface Props {
    store: OrderingStore;
    host: OrderingHost;
    orderId: string;
    /** What the order still owes (`order.money.balanceCents`). */
    amountCents: number;
  }

  let { store, host, orderId, amountCents }: Props = $props();
  const uid = $props.id();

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

  const method = $derived(shownMethod(store.payMethod, flow.wallets));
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
      method,
      totalCents: flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents,
    }),
  );
  const showCard = $derived(method === 'card');

  function pickMethod(picked: PayMethod): void {
    haptic('pick');
    store.setPayMethod(picked);
  }
</script>

{#snippet card()}
  {#if showCard}
    <div inert={flow.phase.kind === 'working'}><CardForm {flow} /></div>
  {/if}
{/snippet}

<div class="pay-order" data-testid="pay-order">
  <section class="pay-order__methods" aria-labelledby="{uid}-pay" use:tick={'.radio-card'} inert={flow.phase.kind === 'working'}>
    <h3 class="pay-order__heading" id="{uid}-pay">{O.payTitle}</h3>
    <RadioCardGroup labelledby="{uid}-pay">
      <PayMethodCards wallets={flow.wallets} picked={method} minimumNote={null} onpick={pickMethod} />
    </RadioCardGroup>
  </section>
  <PayArea
    {flow}
    {action}
    totalCents={flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents}
    event={store.event}
    walletsWanted={true}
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
      gap: var(--space-4);
    }

    .pay-order__methods {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      /* The wallets' marks and the card's icon take one width, so the labels line up. */
      --radio-card-icon-slot: 2.875rem;
    }

    /* As the Cistella's section headings: a small label in the text face. */
    .pay-order__heading {
      margin: 0;
      font-family: var(--font-body);
      font-size: var(--text-sm);
      font-weight: var(--font-weight-strong);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-wrap: balance;
    }
  }
</style>
