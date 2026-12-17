<script lang="ts">
  // Paying an order that awaits its payment (UX.md § 3.5, § 4.7: «Pendent de pagar» with «Paga · 14,00 €»), for agent
  // H's Order page: «Com pagues?» with the Cistella's pay-now options (PayMethods' row: Apple Pay, Google Pay where they
  // work, «Targeta»; the pick is the store's, shared with the Cistella), «Qui ven i condicions», and the same pay area
  // (PayArea: the picked wallet's button with the amount, or ours, the card form; PayTrouble: the failure in the
  // flow, under the methods), paying this order's
  // balance through `createOnlinePayment`,
  // never placing another. Paid: «Pagada ✓» at once (the store's `paidHere`), the `paid` cue and buzz; the page follows the order.
  // On a Redsys event (P6; § 7.5) the ways are the bank's: the Bizum panel with its two buttons, or the one to the bank's
  // page. While a Bizum request waits (`view`), BizumWait takes their place, the ways under its «No m'arriba».
  // Mount it while the order is `awaitingPayment`, but not while the bank's payment is being confirmed:
  // <PayOrder {store} {host} {view} nowMs={…} orderId={order.id} amountCents={order.money.balanceCents} onlegal={nav.openLegal} />
  import { untrack } from 'svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import { haptic, tick } from '../haptics.ts';
  import { formatBizumPhone } from '../../../../packages/comandes/index.ts';
  import { payWay, type BankView } from '../logic/bank-pay.ts';
  import { bankActions, payAction, payTroubleText } from '../logic/checkout.ts';
  import { shownMethod, walletsSettled, type PayChoice } from '../logic/pay-method.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { BizumForm } from '../pay/bizum-form.svelte.ts';
  import { PayFlow } from '../pay/flow.svelte.ts';
  import type { OrderingHost } from '../screens/types.ts';
  import { O } from '../strings.ts';
  import BankFallback from './BankFallback.svelte';
  import BizumPanel from './BizumPanel.svelte';
  import BizumWait from './BizumWait.svelte';
  import CardForm from './CardForm.svelte';
  import PayArea from './PayArea.svelte';
  import PayMethods from './PayMethods.svelte';
  import PayTrouble from './PayTrouble.svelte';
  import SaleInfoLink from './SaleInfoLink.svelte';

  interface Props {
    store: OrderingStore;
    host: OrderingHost;
    orderId: string;
    /** What the order still owes (`order.money.balanceCents`). */
    amountCents: number;
    /** Where the bank's payment stands (logic/bank-pay.ts): waiting for Bizum, lapsed, failed; null: nothing tried. */
    view: BankView | null;
    /** The page's clock, a second at a time while a request waits. */
    nowMs: number;
    /** «Qui ven i condicions»: the legal texts over the drawer (the navigator's `openLegal`). */
    onlegal: () => void;
  }

  let { store, host, orderId, amountCents, view, nowMs, onlegal }: Props = $props();
  const uid = $props.id();

  /** Who takes the payment now (a manager can switch it live): Stripe on this page, or the bank. */
  const way = $derived(payWay(store.event, store.bankFallback));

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
    const event = way.kind === 'bank' ? null : store.event;
    untrack(() => void flow.load(event));
  });
  $effect(() => {
    flow.syncAmount();
  });

  // ---- on Redsys (P6) --------------------------------------------------------------------------------------------
  const form = new BizumForm(untrack(() => store));
  const waiting = $derived(view?.kind === 'waiting' ? view : null);
  /** «No m'arriba», open until another request goes. */
  let helpOpen = $state(false);
  const bank = $derived(
    way.kind !== 'bank'
      ? null
      : bankActions({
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
          bizum: way.bizum,
          again: waiting !== null ? 'resend' : view === null ? null : 'retry',
          totalCents: flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents,
        }),
  );
  const sentTo = $derived.by(() => {
    const kept = store.bizumPhoneNow(nowMs);
    return kept === null ? null : formatBizumPhone(kept);
  });

  async function payBank(): Promise<void> {
    if (bank?.primary.kind !== 'go') return;
    haptic('pick');
    if (way.kind !== 'bank' || !way.bizum) {
      await flow.payOnBank();
      return;
    }
    const phone = form.phoneToSend();
    if (phone === null) return;
    const next = await flow.payWithBizum(phone);
    form.answered(next);
    if (next?.kind === 'wait') helpOpen = false;
    if (next?.kind === 'providerChanged') haptic('warning');
  }

  async function payCardOnBank(): Promise<void> {
    haptic('pick');
    const next = await flow.payOnBank();
    if (next?.kind === 'providerChanged') haptic('warning');
  }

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

  function pickMethod(picked: PayChoice): void {
    if (picked === 'later') return;
    haptic('pick');
    store.setPayMethod(picked);
  }
</script>

{#snippet card()}
  {#if showCard}
    <div inert={flow.phase.kind === 'working'}><CardForm {flow} /></div>
  {/if}
{/snippet}

{#snippet bankWays()}
  {#if way.kind === 'bank' && bank !== null}
    {#if way.bizum}<BizumPanel {form} busy={flow.phase.kind === 'working'} titled={false} onsubmit={() => void payBank()} />{/if}
    <PayTrouble text={payTroubleText('off', flow.failure)} />
    <PayArea
      {flow}
      action={bank.primary}
      walletsWanted={false}
      letGo={false}
      resumed={0}
      lock
      second={bank.card}
      line={bank.line}
      focusSecond={form.toCard}
      onorder={() => void payBank()}
      onsecond={() => void payCardOnBank()}
      onletgo={() => {
        // «Cancel·la la comanda» is the Order page's own.
      }}
    />
  {/if}
{/snippet}

{#snippet stripeWays()}
  <section class="pay-order__methods" aria-labelledby="{uid}-pay" use:tick={'.choice-cards__card'} inert={flow.phase.kind === 'working'}>
    <SectionTitle id="{uid}-pay" label={O.payTitle} />
    {#if store.bankFallback}<BankFallback />{/if}
    <PayMethods wallets={flow.wallets} settled={walletsSettled(flow.wallets, flow.stripeState)} picked={method} minimumNote={null} later={null} now={true} labelledby="{uid}-pay" onpick={pickMethod} />
    <PayTrouble text={payTroubleText(flow.stripeState, flow.failure)} />
    <SaleInfoLink onopen={onlegal} />
  </section>
  <PayArea
    {flow}
    {action}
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
{/snippet}

<div class="pay-order" data-testid="pay-order">
  {#if waiting !== null && !store.bankFallback}
    <!-- The request is in the bank's app, whoever takes the next try: the ways wait under «No m'arriba». -->
    <BizumWait
      deadlineMs={waiting.deadlineMs}
      {nowMs}
      phone={sentTo}
      {helpOpen}
      onhelp={() => {
        haptic('pick');
        helpOpen = !helpOpen;
      }}
      help={way.kind === 'bank' ? bankWays : stripeWays}
    />
  {:else if way.kind === 'bank'}
    <!-- One button to the bank's page needs no title of its own: it says it all. -->
    <section class="pay-order__methods" data-bank aria-label={way.bizum ? O.bizumTitle : O.payTitle}>
      {#if way.bizum}<SectionTitle label={O.bizumTitle} />{/if}
      {@render bankWays()}
      <SaleInfoLink onopen={onlegal} />
    </section>
  {:else}
    {@render stripeWays()}
  {/if}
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
    }

    /* The bank's ways: the number, then its buttons, a step apart. */
    .pay-order__methods[data-bank] {
      gap: var(--space-3);
    }

    .pay-order__methods :global(.sale-info) {
      justify-self: start;
      margin-inline-start: calc(-1 * var(--space-3));
    }
  }
</style>
