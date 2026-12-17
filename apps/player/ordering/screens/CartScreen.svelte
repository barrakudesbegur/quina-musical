<script lang="ts">
  // The Cistella (agent G; UX.md § 4.5, § 3.1–§ 3.6, § 3.9, § 7, § 8; the user's 4 Dec review): the cart and the
  // checkout on one page.
  // - The lines (CartLine): the name and the generic name under it, the total, ✎ and the stepper, each line's problem
  //   with its fix. Under them the total, «IVA inclòs» quieter, and «Qui ven i condicions», which opens the legal texts
  //   in their own drawer ("we can simply put a info link button that moves that info to a separate drawer").
  // - «Com t'ho donem?»: two cards side by side, each with its sticker («Te la portem»: a tray carried; «A la barra»:
  //   taken from the counter), as a kiosk's eat-in / take-away ("2 options side to side, each with a … medium svg").
  // - «On et trobem?» (D499, every order says where the player is; 4 Dec: "where are you sitting or where can we find
  //   you", no indent, no extra label under «A la barra»): the location line, prefilled from the phone's saved table or
  //   place, «Tria on ets ›» with nowhere saved; it opens the table map. With nowhere saved the order button says
  //   «Digues on ets», and a tap on it scrolls to the line, focuses it and rings it red for 1 s.
  // - «Com et cridem? · opcional»: its label reads as the sections' titles.
  // - «Com pagues?»: one row (PayMethods): Apple Pay, Google Pay (each where it works on this phone), «Targeta», «En
  //   rebre-ho» (only where the event allows unpaid orders; disabled with its reason past the limits). The default is
  //   Apple Pay, else Google Pay, else the card (logic/pay-method.ts). The card form opens under it with «Targeta».
  //   On a Redsys event (P6; § 7.5): two picture cards instead, «Paga ara» and «En rebre-ho» (PayWhen), with «Paga amb
  //   Bizum» under them (BizumPanel) when comandes takes Bizum's requests; the footer has Bizum's button over the card's,
  //   or the one to the bank's page. If the bank can't take it, Stripe's row is back with a note (BankFallback).
  // - The footer (PayArea): only the action, always with the amount, over the sheet's fade.
  // The choices are the phone's (the store keeps them for the next order). The order is placed with one tap (or the
  // wallet's sheet); a refusal keeps the cart and shows what to fix; a wrong card brings the card form into view and
  // focuses it; a payment that fails keeps the order, and the next attempt pays that same order. Placed or paid, the
  // Order page takes this page's place (`order-sent`).
  import { untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { cubicIn, cubicOut } from 'svelte/easing';
  import type { AnimationConfig } from 'svelte/animate';
  import type { TransitionConfig } from 'svelte/transition';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import ChoiceCards from '../../../../packages/ui/components/ChoiceCards.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import DestinationLine from '../components/DestinationLine.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { LIMITS, type PaymentChoice } from '../../../../packages/comandes/index.ts';
  import BankFallback from '../components/BankFallback.svelte';
  import BizumPanel from '../components/BizumPanel.svelte';
  import CardForm from '../components/CardForm.svelte';
  import CartLine from '../components/CartLine.svelte';
  import PayArea from '../components/PayArea.svelte';
  import PayMethods from '../components/PayMethods.svelte';
  import PayTrouble from '../components/PayTrouble.svelte';
  import PayWhen from '../components/PayWhen.svelte';
  import SaleInfoLink from '../components/SaleInfoLink.svelte';
  import { haptic, tick } from '../haptics.ts';
  import { payWay, paysNow } from '../logic/bank-pay.ts';
  import { lineMax, type CartView } from '../logic/cart.ts';
  import {
    bankActions,
    blockNotice,
    cleanText,
    handoverInput,
    laterBlockText,
    lineProblem,
    minutesLeft,
    NO_REFUSALS,
    optionName,
    payAction,
    payOptions,
    payTroubleText,
    priceNotice,
    refusalView,
    refusedLine,
    shownPayment,
    unpaidOrderFor,
    variantName,
    waitingOrder,
    walletLines,
    type HandoverChoice,
    type LineFix,
    type LineProblem,
    type Missing,
    type NoticeView,
    type PayRefusals,
  } from '../logic/checkout.ts';
  import { euro } from '../logic/money.ts';
  import { shownMethod, walletsSettled, type PayChoice } from '../logic/pay-method.ts';
  import type { OrderRefusal } from '../logic/place.ts';
  import type { PlaceInput } from '../model.svelte.ts';
  import { BizumForm } from '../pay/bizum-form.svelte.ts';
  import { PayFlow } from '../pay/flow.svelte.ts';
  import { O } from '../strings.ts';
  import type { ScreenProps } from './types.ts';

  let { store, nav, host, footer }: ScreenProps = $props();

  const uid = $props.id();

  // ---- the choices (the store keeps them for next time) -----------------------------------------------------------
  let name = $state(untrack(() => store.checkout.name));
  /** What comandes refused that this phone's lists may not know yet (`unpaidLimitReached`, `amountTooLow`). */
  let payRefusals = $state.raw<PayRefusals>(NO_REFUSALS);

  const handover = $derived(store.checkout.handover);
  /** The location line's words: the saved table («A la taula …» while its label is on its way), the place, or «Tria on ets». */
  const destinationText = $derived.by(() => {
    const destination = store.destination;
    if (destination === null) return O.pickWhere;
    return destination.kind === 'place' ? destination.place : O.atTable(store.tableLabel ?? '…');
  });
  /**
   * «Com t'ho donem?»'s two cards, each with its line drawing in the card's own ink (4 Dec, the user: "i expected
   * somethign monocolor … nor the hand on the right one"): a waiter carrying a tray; a person walking to the bar.
   */
  const HANDOVER_CARDS = [
    { id: 'delivery', label: O.deliver, picture: { kind: 'icon', icon: 'tray-hand' } },
    { id: 'pickup', label: O.atBar, picture: { kind: 'icon', icon: 'pint-hand' } },
  ] as const;
  /** Who takes «Paga ara» now: Stripe on this page, the bank (P6), or nobody. A manager can switch it live. */
  const way = $derived(payWay(store.event, store.bankFallback));
  const options = $derived(payOptions(store.event, store.orders, store.cartView.totalCents, payRefusals, way));
  const payment = $derived(shownPayment(store.checkout.payment, options));

  function placeInput(): PlaceInput | null {
    const handoverNow = handoverInput(store.checkout.handover, store.destination);
    if (handoverNow === null || payment === null) return null;
    const who = cleanText(name, LIMITS.customerName);
    return { handover: handoverNow, paymentChoice: payment, customerName: who === '' ? null : who };
  }

  function pickHandover(choice: HandoverChoice): void {
    haptic('pick');
    store.setCheckout({ handover: choice });
  }

  function pickPayment(choice: PaymentChoice): void {
    haptic('pick');
    store.setCheckout({ payment: choice });
  }

  /** Apple Pay, Google Pay or «Targeta»: paying now, that way (the bottom button follows: `pay-swap`); or «En rebre-ho». */
  function pickMethod(choice: PayChoice): void {
    if (choice === 'later') {
      pickPayment('atHandover');
      return;
    }
    store.setPayMethod(choice);
    pickPayment('payNow');
  }

  function saveTexts(): void {
    store.setCheckout({ name: cleanText(name, LIMITS.customerName) });
  }

  // ---- paying ------------------------------------------------------------------------------------------------------
  const flow = new PayFlow({
    store: untrack(() => store),
    host: untrack(() => host),
    place: placeInput,
    amount: () => store.cartView.totalCents,
    walletLines: () => walletLines(store.cartView.lines),
    initial: { kind: 'idle' },
    onDone: (orderId) => {
      nav.showOrder(orderId);
    },
    onRefused: refused,
    pageHref: () => location.href,
  });

  $effect(() => flow.start());
  $effect(() => {
    // Stripe.js only where Stripe takes the payment (the bank's fall back loads it then).
    const event = way.kind === 'bank' ? null : store.event;
    untrack(() => void flow.load(event));
  });
  $effect(() => {
    flow.syncAmount();
  });

  /** The lines shown: frozen from the tap until the order's page takes over (placing empties the cart). */
  let frozen = $state.raw<CartView | null>(null);
  $effect.pre(() => {
    const kind = flow.phase.kind;
    untrack(() => {
      if (kind === 'working' || kind === 'done') frozen ??= store.cartView;
      else frozen = null;
    });
  });
  const view = $derived(frozen ?? store.cartView);
  const empty = $derived(view.lines.length === 0);
  const working = $derived(flow.phase.kind === 'working' || flow.phase.kind === 'done');
  /** An order placed from this cart and still to pay: its choices are made. */
  const unpaid = $derived(flow.phase.kind === 'unpaid' ? flow.phase : null);

  // The order this cart already placed and hasn't paid (the drawer closed mid-payment, the app reopened): pay that one.
  // A cart changed since goes back to placing a new order; an order paid meanwhile opens its page.
  $effect(() => {
    const phase = flow.phase;
    const cart = store.cart;
    const orders = store.orders;
    untrack(() => {
      if (phase.kind !== 'idle' && phase.kind !== 'unpaid') return;
      const order = unpaidOrderFor(cart, orders);
      if (phase.kind === 'idle') {
        // Being paid on the bank's side already (P6: a Bizum request waiting, a payment confirmed): its page says so.
        if (order !== null && paysNow(store.bankViewOf(order, Date.now()))) nav.showOrder(order.id);
        else if (order !== null) flow.adopt({ kind: 'unpaid', orderId: order.id, amountCents: order.money.balanceCents, failure: null });
        return;
      }
      if (order?.id === phase.orderId) return;
      const mine = store.order(phase.orderId);
      if (mine !== null && (mine.status === 'placed' || mine.status === 'ready' || mine.status === 'handedOver')) {
        nav.showOrder(mine.id);
        return;
      }
      flow.adopt(order === null ? { kind: 'idle' } : { kind: 'unpaid', orderId: order.id, amountCents: order.money.balanceCents, failure: null });
    });
  });

  // ---- refusals and notices ----------------------------------------------------------------------------------------
  let refusalNotice = $state.raw<NoticeView | null>(null);
  /** `rateLimited` with an order of this phone still waiting for its payment: the notice points to it. */
  let waitingId = $state<string | null>(null);
  /** The line a refusal pointed at, with what it said and its fix. */
  let refusedAt = $state.raw<{ readonly lineId: string; readonly problem: LineProblem } | null>(null);
  let waitS = $state(0);
  let resumedShown = $state(false);
  let resumed = $state(0);

  function refused(refusal: OrderRefusal): void {
    const shown = refusalView(refusal, {
      entry: (id) => store.entry(id)?.name ?? O.unavailable,
      variant: (entryId, variantId) => variantName(store.entry(entryId), variantId),
      option: (entryId, optionId) => optionName(store.entry(entryId), optionId),
    });
    if (refusal.kind === 'busy') return;
    // The bank can't take it: «Com pagues?» says so over Stripe's ways (BankFallback).
    if (refusal.kind === 'providerChanged') haptic('warning');
    refusalNotice = shown.notice;
    refusedAt = refusedLine(refusal, store.cartView.lines);
    waitingId = refusal.kind === 'rateLimited' ? (waitingOrder(store.orders)?.id ?? null) : null;
    if (shown.laterRefused) {
      payRefusals = { ...payRefusals, laterRefused: true };
      store.setCheckout({ payment: 'payNow' });
    }
    if (shown.minimumCents !== null) payRefusals = { ...payRefusals, minimumCents: shown.minimumCents };
    if (shown.waitS > 0) waitS = shown.waitS;
  }

  // `rateLimited`: the button counts down.
  $effect(() => {
    if (waitS <= 0) return;
    const timer = setTimeout(() => (waitS -= 1), 1000);
    return () => {
      clearTimeout(timer);
    };
  });

  // A changed cart is a new order: the last refusal's words go.
  let cartSeen = untrack(() => store.cart);
  $effect(() => {
    const cart = store.cart;
    if (cart === cartSeen) return;
    cartSeen = cart;
    untrack(() => {
      if (refusalNotice?.look === 'error') refusalNotice = null;
      refusedAt = null;
      waitingId = null;
    });
  });

  // Paused, then open again: «Ja pots demanar!» for 3 s, and the button pops (`ordering-resumed`).
  let blockSeen = untrack(() => store.block?.kind ?? null);
  $effect(() => {
    const kind = store.block?.kind ?? null;
    if (kind === blockSeen) return;
    const was = blockSeen;
    blockSeen = kind;
    untrack(() => {
      if (refusalNotice !== null && refusalNotice.look !== 'error') refusalNotice = null;
      if (was === 'orderingPaused' && kind === null) {
        resumedShown = true;
        resumed += 1;
      }
    });
  });
  $effect(() => {
    if (!resumedShown) return;
    const timer = setTimeout(() => (resumedShown = false), 3000);
    return () => {
      clearTimeout(timer);
    };
  });

  const notice = $derived<NoticeView | null>(
    refusalNotice ??
      (resumedShown ? { text: O.resumed, look: 'resumed' } : null) ??
      blockNotice(store.block, store.event?.status ?? null) ??
      priceNotice(view.lines),
  );
  const NOTICE_LOOK = {
    error: { layout: 'box', color: 'red', live: 'assertive', icon: 'warning' },
    // Notes, not strips: a strip is one line with an ellipsis, and these words must be read whole at 360 px.
    paused: { layout: 'note', color: 'slate', live: 'polite', icon: null },
    closed: { layout: 'note', color: 'slate', live: 'polite', icon: null },
    resumed: { layout: 'note', color: 'green', live: 'polite', icon: 'check' },
  } as const;

  // «Caduca d'aquí a 12 min» for the order left unpaid, read again every 30 s.
  let now = $state(Date.now());
  $effect(() => {
    if (unpaid === null) return;
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => {
      clearInterval(timer);
    };
  });
  const pendingMinutes = $derived(unpaid === null ? null : minutesLeft(store.order(unpaid.orderId)?.expiresAt, now));

  // The order button tapped while something above is missing or wrong (4 Dec, the user: "when i click paga, if there's
  // a mistake it should scroll to the wrong inputs"): nowhere saved, the destination line; a line that can't be ordered
  // as it is, the first one, its fix focused. It comes into view smoothly, takes the focus and gets the missing pick's
  // red ring for 1 s (as `choice-pick`'s missing group).
  const RING_MS = 1000;
  let destinationLine: HTMLButtonElement | undefined = $state();
  let linesBox: HTMLElement | undefined = $state();
  /** What wears the red ring now: the destination line, or a cart line (its id). */
  let ringed = $state.raw<{ readonly kind: 'place' } | { readonly kind: 'line'; readonly lineId: string } | null>(null);
  let ringTimer: ReturnType<typeof setTimeout> | null = null;
  /** The first line that can't be ordered as it is (its reason and fix show under it). */
  const firstProblem = $derived(view.lines.find((lineView) => lineProblem(lineView, store.cart, refusedAt?.lineId === lineView.line.id ? refusedAt.problem : null) !== null)?.line.id ?? null);

  function bringIn(target: HTMLElement, focus: HTMLElement): void {
    target.scrollIntoView({ block: 'center', behavior: motionAllowed(target) ? 'smooth' : 'auto' });
    focus.focus({ preventScroll: true });
  }

  function showMissing(missing: Missing): void {
    switch (missing) {
      case 'place':
        if (destinationLine !== undefined) bringIn(destinationLine, destinationLine);
        ringed = { kind: 'place' };
        break;
      case 'line': {
        const lineId = firstProblem;
        if (lineId === null) return;
        const line = linesBox?.querySelector<HTMLElement>(`[data-line-id="${CSS.escape(lineId)}"]`);
        const fixControl = line?.querySelector<HTMLElement>('[data-testid="cart-line-fix"]');
        if (line && fixControl) bringIn(line, fixControl);
        ringed = { kind: 'line', lineId };
        break;
      }
      default:
        missing satisfies never;
    }
    if (ringTimer !== null) clearTimeout(ringTimer);
    ringTimer = setTimeout(() => {
      ringed = null;
      ringTimer = null;
    }, RING_MS);
  }
  $effect(() => () => {
    if (ringTimer !== null) clearTimeout(ringTimer);
  });
  // Somewhere saved: the ring has nothing left to say.
  $effect(() => {
    if (store.destination !== null && ringed?.kind === 'place') ringed = null;
  });

  // ---- the action ----------------------------------------------------------------------------------------------------
  /** Paying now: chosen, or an order placed from this cart that's still to pay. */
  const payNow = $derived(payment === 'payNow' || unpaid !== null);
  /** How: the player's pick this visit while it works here, else Apple Pay, Google Pay or the card (null: still asking). */
  const method = $derived(shownMethod(store.payMethod, flow.wallets));
  const action = $derived(
    payAction({
      phase: flow.phase,
      placing: store.placing?.state ?? null,
      online: flow.online,
      block: store.block,
      menuReady: store.menu !== null,
      orderable: view.orderable,
      cardIssue: view.cardIssue,
      payment,
      handoverReady: handoverInput(store.checkout.handover, store.destination) !== null,
      waitS,
      stripe: payNow ? flow.stripeState : 'off',
      method,
      totalCents: unpaid?.amountCents ?? view.totalCents,
    }),
  );
  const showCard = $derived(way.kind !== 'bank' && payNow && method === 'card');

  // ---- paying on Redsys (P6) ---------------------------------------------------------------------------------------
  const form = new BizumForm(untrack(() => store));
  /** The bank's buttons (logic/checkout.ts), or null: Stripe's as ever. */
  const bank = $derived(
    way.kind !== 'bank'
      ? null
      : bankActions({
          phase: flow.phase,
          placing: store.placing?.state ?? null,
          online: flow.online,
          block: store.block,
          menuReady: store.menu !== null,
          orderable: view.orderable,
          cardIssue: view.cardIssue,
          payment,
          handoverReady: handoverInput(store.checkout.handover, store.destination) !== null,
          waitS,
          bizum: way.bizum,
          again: null,
          totalCents: unpaid?.amountCents ?? view.totalCents,
        }),
  );
  /** An order placed from this cart pays now, and only now: with Bizum, the panel is the section. */
  const bizumAlone = $derived(way.kind === 'bank' && way.bizum && (unpaid !== null || !options.later) && options.nowMinimumCents === null);
  const bizumShown = $derived(way.kind === 'bank' && way.bizum && payNow);

  /** The last refusal's words go and the choices are kept, as another tap pays. */
  function beforePaying(): void {
    store.acknowledgePrices();
    refusalNotice = null;
    refusedAt = null;
    waitingId = null;
    saveTexts();
  }

  /** The bank's primary button, and the phone keyboard's «Envia» in the Bizum panel. */
  async function payOnBank(): Promise<void> {
    // The keyboard's send key on a button that can't go: what's missing, as a tap shows it.
    if (bank?.primary.kind === 'blocked' && bank.primary.missing !== null) showMissing(bank.primary.missing);
    if (bank?.primary.kind !== 'go') return;
    if (!payNow) {
      order();
      return;
    }
    haptic('pick');
    if (!bizumShown) {
      await payCardOnBank();
      return;
    }
    const phone = form.phoneToSend();
    if (phone === null) return;
    beforePaying();
    const next = await flow.payWithBizum(phone);
    // Sent: the order's page takes over as the panel is (the number kept shows there).
    if (next?.kind !== 'wait') form.answered(next);
    if (next?.kind === 'providerChanged') haptic('warning');
  }

  /** The card on the bank's page: «Pagar amb targeta», or the one button without Bizum. */
  async function payCardOnBank(): Promise<void> {
    beforePaying();
    const next = await flow.payOnBank();
    if (next?.kind === 'providerChanged') haptic('warning');
  }

  function order(): void {
    if (action.kind === 'reload') {
      void flow.load(store.event);
      return;
    }
    if (action.kind !== 'go') return;
    beforePaying();
    if (flow.phase.kind === 'idle' && payment === 'atHandover') {
      const input = placeInput();
      if (input !== null) void flow.placeLater(input);
      return;
    }
    void flow.payWithCard();
  }

  async function letGo(): Promise<void> {
    if (await flow.letGo()) refusalNotice = null;
  }

  function fix(lineId: string, entryId: string, change: LineFix): void {
    switch (change.kind) {
      case 'remove':
        haptic('step');
        store.remove(lineId);
        return;
      case 'keep':
        haptic('step');
        store.setQuantity(lineId, change.quantity);
        return;
      case 'edit':
        nav.push({ kind: 'product', entryId, lineId });
        return;
      default:
        change satisfies never;
    }
  }

  // ---- the footer --------------------------------------------------------------------------------------------------
  $effect(() => {
    footer(empty ? null : payFooter);
    return () => {
      footer(null);
    };
  });

  // The cart's live region (§ 12): «3 coses, 14,00 €», 500 ms after the last change.
  let announced = $state('');
  $effect(() => {
    const text = empty ? '' : O.cartStatus(view.count, euro(view.totalCents));
    const timer = setTimeout(() => (announced = text), 500);
    return () => {
      clearTimeout(timer);
    };
  });

  // ---- motion ------------------------------------------------------------------------------------------------------
  /** line-remove: the line slides 24 px to the left and fades. */
  function lineOut(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 0 };
    return { duration: 180, easing: cubicIn, css: (t, u) => `translate: ${(-24 * u).toFixed(1)}px 0; opacity: ${t.toFixed(3)}` };
  }

  /** …then the lines under it slide up into its place (FLIP). */
  function lineMove(node: Element, rects: { from: DOMRect; to: DOMRect }): AnimationConfig {
    return motionAllowed(node) ? flip(node, rects, { duration: 240, easing: cubicOut }) : { duration: 0 };
  }
</script>

{#snippet payFooter()}
  <PayArea
    {flow}
    action={bank?.primary ?? action}
    walletsWanted={bank === null && (options.now || unpaid !== null)}
    lock={bank !== null && payNow}
    second={bank?.card ?? null}
    line={bank?.line ?? null}
    focusSecond={form.toCard}
    onsecond={() => {
      haptic('pick');
      void payCardOnBank();
    }}
    letGo={unpaid !== null && !working}
    {resumed}
    onorder={() => {
      if (bank === null) order();
      else void payOnBank();
    }}
    onletgo={() => void letGo()}
    onmissing={showMissing}
  />
{/snippet}

<div class="cart-screen" data-testid="cart-screen">
  <p class="visually-hidden" role="status">{announced}</p>
  {#if notice !== null}
    {@const look = NOTICE_LOOK[notice.look]}
    {@const waiting = refusalNotice === notice && waitingId !== null ? store.order(waitingId) : null}
    {#key notice.text}
      <Notice layout={look.layout} color={look.color} live={look.live} icon={look.icon} text={notice.text} data-anim="notice-drop" data-testid="cart-notice">
        {#snippet trailing()}
          {#if waiting !== null}
            <TextLink label={O.payIt(euro(waiting.money.balanceCents))} color="red" onclick={() => { nav.showOrder(waiting.id); }} />
          {/if}
        {/snippet}
      </Notice>
    {/key}
  {/if}

  {#if empty}
    <div class="cart-screen__empty">
      <span class="cart-screen__empty-icon" aria-hidden="true"><Icon name="basket" alone /></span>
      <p class="cart-screen__empty-title">{O.cartEmpty}</p>
      <p class="cart-screen__empty-hint">{O.cartEmptyHint}</p>
      <Button label={O.seeMenu} color="navy" size="m" sound="small" onclick={() => { nav.showTab('menu'); }} />
    </div>
  {:else}
    {#if unpaid !== null && pendingMinutes !== null}
      <Notice layout="note" color="orange" text={O.statusPending(pendingMinutes)} data-testid="cart-pending" />
    {/if}

    <section class="cart-screen__lines" aria-label={O.cart} bind:this={linesBox}>
      {#each view.lines as lineView (lineView.line.id)}
        <div class="cart-screen__line" data-line-id={lineView.line.id} animate:lineMove out:lineOut>
          <CartLine
            ring={ringed?.kind === 'line' && ringed.lineId === lineView.line.id}
            view={lineView}
            cart={store.cart}
            refused={refusedAt?.lineId === lineView.line.id ? refusedAt.problem : null}
            max={lineMax(store.cart, lineView, store.entryOf)}
            locked={working || unpaid !== null}
            onquantity={(quantity: number) => {
              store.setQuantity(lineView.line.id, quantity);
            }}
            onfix={(change: LineFix) => {
              fix(lineView.line.id, lineView.line.menuEntryId, change);
            }}
          />
        </div>
      {/each}
    </section>

    <div class="cart-screen__summary" data-testid="cart-summary">
      <p class="cart-screen__total">
        <span class="cart-screen__total-label">{O.total}</span>
        <span class="cart-screen__total-amount"><RollingNumber value={euro(unpaid?.amountCents ?? view.totalCents)} size="m" /></span>
      </p>
      <p class="cart-screen__vat">{O.vatIncluded}</p>
      <SaleInfoLink
        onopen={() => {
          nav.openLegal();
        }}
      />
    </div>

    <section class="cart-screen__section" aria-labelledby="{uid}-handover" inert={working || unpaid !== null}>
      <SectionTitle id="{uid}-handover" label={O.handoverTitle} />
      <div use:tick={'.choice-cards__card'}>
        <ChoiceCards
          options={HANDOVER_CARDS}
          value={[handover]}
          labelledby="{uid}-handover"
          onchange={(ids: HandoverChoice[]) => {
            const choice = ids.at(-1);
            if (choice !== undefined) pickHandover(choice);
          }}
        />
      </div>
    </section>

    <section class="cart-screen__section" aria-labelledby="{uid}-where" inert={working || unpaid !== null}>
      <SectionTitle id="{uid}-where" label={O.whereTitle} />
      <DestinationLine
        bind:element={destinationLine}
        text={destinationText}
        empty={store.destination === null}
        ring={ringed?.kind === 'place'}
        onopen={() => {
          nav.openTablePicker();
        }}
      />
    </section>

    <section class="cart-screen__section" inert={working || unpaid !== null}>
      <TextField
        label={O.nameTitle}
        labelLook="caps"
        labelNote={O.nameOptional}
        placeholder={O.namePlaceholder}
        bind:value={name}
        maxlength={LIMITS.customerName}
        autocomplete="given-name"
        enterkeyhint="done"
        onchange={saveTexts}
      />
    </section>

    <section class="cart-screen__section" aria-labelledby="{uid}-pay">
      <SectionTitle id="{uid}-pay" label={bizumAlone ? O.bizumTitle : O.payTitle} />
      <div class="cart-screen__pay" use:tick={'.choice-cards__card'} inert={working}>
        {#if way.kind === 'bank'}
          <PayWhen
            picked={payNow ? 'now' : payment === 'atHandover' ? 'later' : null}
            bizum={way.bizum}
            minimumNote={unpaid === null && options.nowMinimumCents !== null ? O.amountTooLow(euro(options.nowMinimumCents)) : null}
            later={options.later && unpaid === null ? { note: options.laterBlock === null ? null : laterBlockText(options.laterBlock) } : null}
            {bizumAlone}
            labelledby="{uid}-pay"
            onpick={(when) => {
              pickPayment(when === 'now' ? 'payNow' : 'atHandover');
            }}
          >
            {#snippet under()}
              {#if bizumShown}<BizumPanel {form} busy={working} titled={!bizumAlone} onsubmit={() => void payOnBank()} />{/if}
            {/snippet}
          </PayWhen>
        {:else}
        {#if store.bankFallback && way.kind === 'stripe'}<BankFallback />{/if}
        <PayMethods
          wallets={flow.wallets}
          settled={walletsSettled(flow.wallets, flow.stripeState)}
          picked={unpaid !== null || payment === 'payNow' ? method : payment === 'atHandover' ? 'later' : null}
          minimumNote={unpaid === null && options.nowMinimumCents !== null ? O.amountTooLow(euro(options.nowMinimumCents)) : null}
          later={options.later && unpaid === null ? { note: options.laterBlock === null ? null : laterBlockText(options.laterBlock) } : null}
          now={options.now || unpaid !== null}
          labelledby="{uid}-pay"
          onpick={pickMethod}
        />
        {/if}
      </div>
      <PayTrouble text={payTroubleText(payNow && bank === null ? flow.stripeState : 'off', flow.failure)} />
      {#if showCard}
        <div inert={working}>
          <CardForm {flow} />
        </div>
      {/if}
    </section>
  {/if}
</div>

<style>
  @layer app {
    /* One column that never grows past the sheet: its children shrink (and wrap) instead of widening the page. */
    .cart-screen {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      padding-block-end: var(--space-4);
    }

    .cart-screen__lines {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    /* A thin rule between the lines (the user's (b): one row each, no whitespace to tell them apart). */
    .cart-screen__line + .cart-screen__line {
      border-block-start: 2px solid var(--color-divider);
    }

    .cart-screen__section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    /* Under the lines: the total (the sections' weight), «IVA inclòs» quieter under it (4 Dec, the user: "iva inclos, i
       preffer it has lower visual hyerarchy than the title total"), and «Qui ven i condicions». */
    .cart-screen__summary {
      display: grid;
      gap: 2px;
      padding-inline: var(--space-3);
    }

    .cart-screen__total {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-3);
      margin: 0;
    }

    .cart-screen__total-label {
      font-family: var(--font-body);
      font-size: 1.125rem;
      font-weight: 900;
    }

    .cart-screen__vat {
      margin: 0;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 700;
    }

    .cart-screen__summary :global(.sale-info) {
      justify-self: start;
      margin-inline-start: calc(-1 * var(--space-3));
    }

    .cart-screen__empty {
      display: grid;
      justify-items: center;
      gap: var(--space-2);
      padding-block: var(--space-6);
      text-align: center;
    }

    .cart-screen__empty-icon {
      display: grid;
      place-items: center;
      inline-size: 4.5rem;
      block-size: 4.5rem;
      border-radius: 50%;
      background: var(--color-surface-raised);
      color: var(--color-text-muted);
      font-size: 2rem;
    }

    .cart-screen__empty-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.5rem;
      font-weight: 900;
      text-transform: uppercase;
      text-wrap: balance;
    }

    .cart-screen__empty-hint {
      margin: 0 0 var(--space-2);
      color: var(--color-text-muted);
      font-weight: 700;
      text-wrap: pretty;
    }
  }
</style>
