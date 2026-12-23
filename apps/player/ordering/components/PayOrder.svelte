<script lang="ts">
  // How an order still owing is paid (UX.md § 3.5, § 4.7), for the Order page, with the Cistella's «Com pagues?»
  // (PayChoices: the same cards and groups; 18 Dec, comandes 142fbdc):
  // - one that awaits its payment («Falta pagar-la»: the bank's page left without paying, a card declined): the way last
  //   used picked first, else Bizum; «Efectiu» (with «Amb què pagaràs?») or «Datàfon» shows «Pagar quan me la portin»
  //   («Pagar en recollir-la») in its panel, which sends it to the bar now (`payOrderAtHandover` with its
  //   `handoverPayment`; 17 Dec, the user: "i couldnt mark edit the order to pay later or change payment method");
  // - one placed to pay at the handover (on hold or not), changeable until it's paid: what they said is picked («Efectiu»
  //   for cash, «Datàfon» for the card, nothing if they never said). «Efectiu» or «Datàfon» saves at once (`PUT
  //   …/handover-payment`, shown before comandes answers), the notes and coins 700 ms after the last tap; «Bizum» or
  //   «Targeta» opens that payment right in its panel («Pagar 12,50 €» · «amb Bizum»), and nothing saves until it's paid.
  // The button lives in the picked card's panel (PayArea: the picked wallet's button with the amount, or ours; the card
  // form; PayTrouble: the failure), paying this order's balance (`createOnlinePayment`, the bank's `payment-redirect` or
  // `bizum-request`), never placing another. Paid: «Pagada ✓» at once (the store's `paidHere`), the `paid` cue and buzz;
  // the page follows the order. While a Bizum request waits (`view`), BizumWait takes their place, the ways under its «No
  // m'arriba». Mount it while the order can be paid, not while the bank's payment is being confirmed:
  // <PayOrder {store} {host} {order} {view} nowMs={…} onlegal={nav.openLegal} />
  import { untrack } from 'svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import { haptic } from '../haptics.ts';
  import { collectedWhereTheyAre, formatBizumPhone, openUnpaidBalances, type Order, type PaymentChoice, type SentHandoverPayment } from '../../../../packages/comandes/index.ts';
  import { bankLock, payAction, payFirstNote, payOptions, payTroubleText } from '../logic/checkout.ts';
  import { asksCash, cashFrom, cashPayment, handoverPaymentOf, NO_CASH, type CashCount } from '../logic/handover-payment.ts';
  import { keepsCards, keptCardSpoken, payWay, type BankView } from '../logic/bank-pay.ts';
  import { typesCards } from '../logic/card-frame.ts';
  import { isLater, shownChoice, walletsSettled, type ChoiceRules, type PayCard, type PayChoice, type PayMethod } from '../logic/pay-method.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { BizumForm } from '../pay/bizum-form.svelte.ts';
  import { PayFlow } from '../pay/flow.svelte.ts';
  import { TypedCardForm } from '../pay/typed-card.svelte.ts';
  import type { OrderingHost } from '../screens/types.ts';
  import { O } from '../strings.ts';
  import BankFallback from './BankFallback.svelte';
  import BizumPanel from './BizumPanel.svelte';
  import BizumWait from './BizumWait.svelte';
  import CardForm from './CardForm.svelte';
  import CashPicker from './CashPicker.svelte';
  import KeptCardPanel from './KeptCardPanel.svelte';
  import PayArea from './PayArea.svelte';
  import PayChoices from './PayChoices.svelte';
  import PayTrouble from './PayTrouble.svelte';
  import SaleInfoLink from './SaleInfoLink.svelte';

  interface Props {
    store: OrderingStore;
    host: OrderingHost;
    /** The order: what it owes (`money.balanceCents`), and whether it can still go to the bar to pay at the handover. */
    order: Order;
    /** Where the bank's payment stands (logic/bank-pay.ts): waiting for Bizum, lapsed, failed; null: nothing tried. */
    view: BankView | null;
    /** The page's clock, a second at a time while a request waits. */
    nowMs: number;
    /** «Qui ven i condicions»: the legal texts over the drawer (the navigator's `openLegal`). */
    onlegal: () => void;
  }

  let { store, host, order, view, nowMs, onlegal }: Props = $props();
  const uid = $props.id();
  const amountCents = $derived(order.money.balanceCents);
  const awaiting = $derived(order.status === 'awaitingPayment');

  /** Who takes the payment now (a manager can switch it live): Stripe on this page, the bank, or nobody. */
  const way = $derived(payWay(store.event, store.bankFallback));
  /** The bank keeps cards (Redsys pay-by-reference): «Recorda-la per a la propera», and paying with the card kept. */
  const keeps = $derived(way.kind === 'bank' && keepsCards(store.event, store.bankFallback));
  /** «Targeta» pays with the card kept (none kept, or «Una altra targeta»: the bank's page). */
  const keptCard = $derived(keeps && store.savedCard !== null && !store.otherCard ? store.savedCard : null);
  /** The card typed on this page, in Redsys's frame (`redsys.cardForm`): null where it can't be, so the bank's page takes it. */
  const typedForm = new TypedCardForm(untrack(() => store));
  const cardHere = $derived(way.kind === 'bank' && typesCards(store.event, store.bankFallback) && typedForm.phase !== 'failed' ? typedForm : null);

  const flow = new PayFlow({
    store: untrack(() => store),
    host: untrack(() => host),
    place: null,
    amount: () => amountCents,
    walletLines: () => [],
    initial: untrack(() => ({ kind: 'unpaid', orderId: order.id, amountCents: order.money.balanceCents, failure: null })),
    onDone: () => {
      // The order's page follows the order from here (paid, sent to the bar, or a payment Stripe is finishing).
    },
    onRefused: () => {
      // Nothing is placed here: an order's payment is never refused as an order.
    },
    pageHref: () => location.href,
  });

  $effect(() => flow.start());
  $effect(() => {
    const event = way.kind === 'stripe' ? store.event : null;
    untrack(() => void flow.load(event));
  });
  $effect(() => {
    flow.syncAmount();
  });

  // ---- «Com pagues?» --------------------------------------------------------------------------------------------
  const options = $derived(payOptions(store.event, amountCents, undefined, way));
  /** «Efectiu» and «Datàfon»: while it awaits its payment where the event takes it, and always on one placed to pay at the handover. */
  const rules = $derived<ChoiceRules>({ way, wallets: flow.wallets, nowBlocked: false, later: awaiting ? options.later : order.paymentChoice === 'atHandover' });
  const said = $derived(store.handoverPaymentOf(order));
  /** On an order placed already: a way to pay now tapped here (nothing saved until it's paid). */
  let nowPick = $state<PayChoice | null>(null);
  const picked = $derived.by((): PayChoice | null => {
    if (awaiting) return shownChoice(store.payPick, rules);
    if (nowPick !== null) return shownChoice(nowPick, rules);
    return said?.method === 'cash' ? 'cash' : said?.method === 'card' ? 'terminal' : null;
  });
  const payment = $derived<PaymentChoice>(picked !== null && isLater(picked) ? 'atHandover' : 'payNow');
  const method = $derived<PayMethod | null>(picked !== null && !isLater(picked) ? picked : null);
  const handover = $derived<'delivery' | 'pickup'>(order.handover.kind === 'pickup' ? 'pickup' : 'delivery');
  const comesToThem = $derived(collectedWhereTheyAre(order.handover));
  const onlyCards = $derived(order.lines.every((line) => line.kind === 'menuEntry' && store.cardEntryIds.includes(line.menuEntryId)));
  const firstNote = $derived(
    payFirstNote(store.event, { totalCents: amountCents, openUnpaidBalances: openUnpaidBalances(store.orders), onlyCards }, collectedWhereTheyAre(order.handover)),
  );

  function pick(choice: PayChoice): void {
    haptic('pick');
    flow.pickedAnother();
    if (awaiting) {
      store.setPayPick(choice);
      return;
    }
    if (!isLater(choice)) {
      nowPick = choice;
      store.setPayPick(choice);
      return;
    }
    // Placed already: how they'll pay at the handover is saved at once, and used.
    nowPick = null;
    store.usedPay(choice);
    void say(choice === 'terminal' ? { method: 'card' } : cashPayment(cashCount, amountCents));
  }

  /** «Amb què pagaràs?», as the event says (`askCashAmount`): before ordering on one left unpaid, else on its page. */
  const askCash = $derived(asksCash(store.event?.askCashAmount, awaiting ? 'beforeOrdering' : 'orderPage'));

  // ---- placed already: how they'll pay at the handover, saved --------------------------------------------------
  /** The notes and coins: as set on this visit, else from the order's total. */
  const cashCount = $derived(store.cashSaid[order.id] ?? cashFrom(said, amountCents));
  /** A change of the notes and coins saves this long after the last tap, so a run of taps sends one total. */
  const SAVE_AFTER_MS = 700;
  let refused = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: SentHandoverPayment | null = null;

  async function say(payment: SentHandoverPayment): Promise<void> {
    refused = null;
    const answer = await store.setHandoverPayment(order.id, payment);
    if (!answer.ok) {
      haptic('refused');
      refused = answer.refusal === 'notSent' ? O.notSent : O.failed;
    }
  }

  function flush(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const next = pending;
    pending = null;
    if (next !== null) void say(next);
  }

  function counted(count: CashCount): void {
    if (awaiting) {
      store.setCashDraft(count);
      return;
    }
    store.setCashSaid(order.id, count);
    pending = cashPayment(count, amountCents);
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_AFTER_MS);
  }

  // Leaving the page with a change not sent yet: it goes now.
  $effect(() => () => {
    flush();
  });

  // ---- Bizum, and «No m'arriba» ----------------------------------------------------------------------------------
  const form = new BizumForm(untrack(() => store));
  const waiting = $derived(view?.kind === 'waiting' ? view : null);
  /** «No m'arriba», open until another request goes. */
  let helpOpen = $state(false);
  const sentTo = $derived.by(() => {
    const kept = store.bizumPhoneNow(nowMs);
    return kept === null ? null : formatBizumPhone(kept);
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
      payment,
      handoverReady: true,
      waitS: 0,
      way,
      stripe: flow.stripeState,
      method,
      totalCents: flow.phase.kind === 'unpaid' ? flow.phase.amountCents : amountCents,
      page: 'order',
      handover,
      again: waiting !== null ? 'resend' : view === null ? null : 'retry',
      kept: keptCard === null ? null : keptCardSpoken(keptCard),
    }),
  );
  const showCard = $derived(way.kind === 'stripe' && payment === 'payNow' && method === 'card');

  async function pay(): Promise<void> {
    if (action.kind === 'reload') {
      void flow.load(store.event);
      return;
    }
    if (action.kind !== 'go') return;
    // A payment started here (or the order sent to the bar) is the way used.
    if (picked !== null) store.usedPay(picked);
    if (picked !== null && isLater(picked)) {
      await flow.sendToBar(handoverPaymentOf(picked, askCash ? store.cashDraft : NO_CASH, amountCents));
      return;
    }
    if (way.kind !== 'bank') {
      await flow.payWithCard();
      return;
    }
    haptic('pick');
    if (method !== 'bizum') {
      // The card kept pays from here, or the card typed here; else the bank's page. Kept for later when the player ticked the box (offered only while none is kept, D632).
      const save = keeps && store.savedCard === null && store.saveCardTicked;
      const next = keptCard !== null ? await flow.payWithKeptCard() : cardHere !== null ? await flow.payWithTypedCard(cardHere, save) : await flow.payOnBank(save);
      if (next?.kind === 'providerChanged') haptic('warning');
      return;
    }
    const phone = form.phoneToSend();
    if (phone === null) return;
    const next = await flow.payWithBizum(phone);
    form.answered(next);
    if (next?.kind === 'wait') helpOpen = false;
    if (next?.kind === 'providerChanged') haptic('warning');
  }
</script>

{#snippet card()}
  {#if showCard}
    <div inert={flow.phase.kind === 'working'}><CardForm {flow} /></div>
  {/if}
{/snippet}

{#snippet bizum()}
  <BizumPanel {form} busy={flow.phase.kind === 'working'} onsubmit={() => void pay()} />
{/snippet}

{#snippet area()}
  <PayArea
    {flow}
    {action}
    walletsWanted={way.kind === 'stripe' && payment === 'payNow'}
    letGo={false}
    resumed={0}
    lock={bankLock(way, payment)}
    onorder={() => void pay()}
    onletgo={() => {
      // «Cancel·la la comanda» is the Order page's own.
    }}
    {card}
  />
{/snippet}

{#snippet panel(at: PayCard)}
  {#if at === 'bizum'}{@render bizum()}{/if}
  {#if at === 'card' && (keeps || cardHere !== null)}<KeptCardPanel {store} busy={flow.phase.kind === 'working'} {keeps} form={cardHere} />{/if}
  {#if at === 'cash' && askCash}<CashPicker {amountCents} count={awaiting ? store.cashDraft : cashCount} onchange={counted} />{/if}
  <!-- The button: paying now; on an order left unpaid, sending it to the bar. On one placed, the handover cards save as tapped. -->
  {#if awaiting || !isLater(at)}{@render area()}{/if}
{/snippet}

{#snippet ways()}
  <section class="pay-order__methods" aria-labelledby="{uid}-pay" inert={flow.phase.kind === 'working'}>
    <SectionTitle id="{uid}-pay" label={O.payTitle} />
    {#if store.bankFallback && way.kind === 'stripe'}<BankFallback />{/if}
    <PayChoices
      {rules}
      settled={walletsSettled(flow.wallets, way.kind === 'stripe' ? flow.stripeState : 'off')}
      {picked}
      {comesToThem}
      minimum={null}
      {firstNote}
      labelledby="{uid}-pay"
      onpick={pick}
      {panel}
      focusCard={form.toCard}
      cardSaid={cardHere !== null || (keeps && store.savedCard !== null)}
    />
    <!-- Nothing picked yet (the wallets still answering, whose elements live in the pay area): the area waits here. -->
    {#if picked === null && awaiting}{@render area()}{/if}
    <PayTrouble text={payTroubleText(way.kind === 'stripe' && payment === 'payNow' ? flow.stripeState : 'off', flow.failure)} />
    {#if refused !== null}<Notice layout="box" color="red" icon="warning" live="assertive" text={refused} data-anim="notice-drop" />{/if}
    <SaleInfoLink onopen={onlegal} />
  </section>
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
      help={ways}
    />
  {:else}
    {@render ways()}
  {/if}
</div>

<style>
  @layer app {
    .pay-order {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .pay-order__methods {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    .pay-order__methods :global(.sale-info) {
      justify-self: start;
      margin-inline-start: calc(-1 * var(--space-3));
    }

  }
</style>
