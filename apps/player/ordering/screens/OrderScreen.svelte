<script lang="ts" module>
  /** An order placed this recently opens with its number rolling in (pay at handover: it came with the answer). */
  const FRESH_MS = 20_000;
  /** `paid-stamp`: the slam, then the hold, before it flies into the chip. */
  const STAMP_HOLD_MS = 1000;
  /** How often the order is read again while a bank's payment is under way. */
  const BANK_POLL_MS = 4000;
</script>

<script lang="ts">
  // One order (agent H; UX.md § 4.7, § 3.5–§ 3.8, § 3.11, § 9): the number on its paper disc (what the bar calls out),
  // the payment chip, the steps and the status line (`role="status"`), «Avisa'm» and «Activa el so», the lines and the
  // total, how it's handed over, and what can be done: «Cancel·la la comanda» until it's ready (a Dialog first; paid
  // on the phone, it's refunded), agent G's pay area (PayOrder) while it awaits payment (every card, «Efectiu» and «Datàfon» too:
  // the order then goes to the bar as any placed so), «Paga-la ara» once it's placed and left to pay (the same area,
  // folded until asked for; an order held until it's paid says what paying now changes), «Repeteix» / «Torna a
  // demanar», «Afegeix el cartró» (Q8: a link on the card's line). Each line shows its product's sticker (the
  // illustration it was ordered with), as the menu and «Ara»'s card do. It follows the stream as
  // it changes: the steps fill (`status-step`), a cancel stamps (`order-cancel`, at once when it's the player's, lifted
  // off if comandes refuses), the number rolls in as it comes (`order-number`), and a payment confirmed on this phone
  // slams «PAGADA» on and flies it into the chip (`paid-stamp`). While an open order shows, the screen stays on (Q7).
  // An order that comes in parts (comandes ADR 0010; UX.md § 4.7.1) groups its lines by stage while they differ: a
  // headline says the newest thing and a sub-line what's still to come, «La resta» and what's missing («Falta 1
  // Bikini», «Falten 3 productes») label the steps, a line moving to another section glides there (`part-move`: one keyed list, FLIP), a line handed over draws
  // its ✓ (`part-check`), the counts roll, and the cancel link gives way to who to ask.
  // Paying on Redsys (P6; § 7.5; logic/bank-pay.ts `bankView`): a Bizum request waits in the bank's app (BizumWait, inside
  // PayOrder, counting down), it lapsed or failed (a box, and the ways to pay again), or the bank's page sent the player
  // back and the payment is being confirmed, or is late (its reference). The stream doesn't carry payment tries, so the
  // page reads the order again every 4 s meanwhile; paid, it plays the same paid moment as Stripe's.
  import { untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { cubicIn, cubicOut } from 'svelte/easing';
  import { slide, type TransitionConfig } from 'svelte/transition';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import Dialog from '../../../../packages/ui/components/Dialog.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import NumberDisc from '../../../../packages/ui/components/NumberDisc.svelte';
  import RollingNumber from '../../../../packages/ui/components/RollingNumber.svelte';
  import Stamp from '../../../../packages/ui/components/Stamp.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import StatusSteps from '../../../../packages/ui/components/StatusSteps.svelte';
  import Switch from '../../../../packages/ui/components/Switch.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import { motionAllowed, motionToken } from '../../../../packages/ui/motion/allowed.ts';
  import { paidAfterWait, paysNow, type BankView } from '../logic/bank-pay.ts';
  import { cueStart } from '../../device/cue-wait.ts';
  import { keepScreenOn } from '../../device/screen.ts';
  import { ORDER } from '../actions.ts';
  import { Ticker } from '../clock.svelte.ts';
  import AdultsMark from '../components/AdultsMark.svelte';
  import PayOrder from '../components/PayOrder.svelte';
  import { reorderFrom } from '../components/reorder.ts';
  import { stickerSrc, stickerTilt } from '../components/sticker.ts';
  import { haptic } from '../haptics.ts';
  import { anyHandedOver, cardLineWithPlayer, type LineStage } from '../logic/line-progress.ts';
  import { handoverLine, orderActions, orderLines, orderSteps, orderTotal, paymentChip, stampOf, statusLine, statusSub, type LineView, type OrderContext } from '../logic/order-view.ts';
  import { firstTime } from '../logic/once.ts';
  import { isHeld, isOpen, owesPlaced, paidOffHold } from '../logic/orders.ts';
  import { partsView, type PartSection } from '../logic/parts-view.ts';
  import { pushFor } from '../push.svelte.ts';
  import { O } from '../strings.ts';
  import type { OrderScreenProps } from './types.ts';

  let { store, nav, host, footer: _footer, orderId }: OrderScreenProps = $props();

  const ticker = new Ticker();
  $effect(() => ticker.follow());

  /** A second at a time while the order waits for its payment: Bizum's time left, the bank's minute. */
  const second = new Ticker(1000);

  const push = $derived(pushFor(store));
  const order = $derived(store.order(orderId));
  const context: OrderContext = $derived({ cancelling: store.cancelling.has(orderId), paidHere: store.paidHere.has(orderId), nowMs: ticker.now });
  const awaiting = $derived(order?.status === 'awaitingPayment');
  /** Something to pay from here: awaiting its payment, or placed and left to pay. */
  const owing = $derived(awaiting || (order !== null && owesPlaced(order)));
  $effect(() => (owing ? second.follow() : undefined));
  /** Where the bank's payment stands (P6), or null: nothing to say, or paid. */
  const bankView = $derived(order === null || context.cancelling || context.paidHere ? null : store.bankViewOf(order, owing ? second.now : ticker.now));
  const steps = $derived(order === null ? null : orderSteps(order, context));
  const status = $derived(order === null ? null : statusLine(order, context));
  const sub = $derived(order === null ? null : statusSub(order, context));
  const held = $derived(order !== null && isHeld(order) && !context.paidHere && !context.cancelling);
  const chip = $derived(order === null ? null : paymentChip(order, { ...context, paying: paysNow(bankView) }));
  const stamp = $derived(order === null ? null : stampOf(order, context));
  const can = $derived(order === null ? null : orderActions(order, context, store.cardEntryIds));
  const lines = $derived(order === null ? [] : orderLines(order));
  const open = $derived(order !== null && isOpen(order) && !context.cancelling);
  /** The number; null (the «··» rolling) while a payment confirmed here waits for it; no disc while it's to pay. */
  const disc = $derived(order === null ? null : order.number === undefined ? (context.paidHere ? { value: null } : null) : { value: String(order.number) });
  /** Paid on the phone: the cancel's Dialog says it's refunded. */
  const paid = $derived(order !== null && (order.money.paidCents > 0 || context.paidHere));
  /** The lines grouped by stage while they differ (comandes ADR 0010), or null: the page as one block. */
  const parts = $derived(order === null || context.cancelling ? null : partsView(order, ticker.now, store.cardEntryIds));
  /** The card line «Afegeix el cartró» sits on (Q8): the first card in the player's hands, whole order or a part. */
  const addCardLineId = $derived(order === null || can?.addCard !== true ? null : (parts?.addCardLineId ?? cardLineWithPlayer(order, store.cardEntryIds)));
  /** «Avisa'm»'s switch: until the player has it on (then Ajustos keeps it), with a customer to follow. */
  const notifyRow = $derived(push.offer === 'switch' && push.canFollow() && !push.settled);
  /** The rows under the steps: «Avisa'm» (or how to get it), «Activa el so»; none once there's nothing to offer. */
  const rowsShown = $derived(can?.notify === true && (notifyRow || push.offer === 'install' || push.offer === 'blocked' || !host.soundsOn));
  /** Part of it is the player's and more is to come: no cancel, and who to ask instead. */
  const partWithPlayer = $derived(order !== null && open && anyHandedOver(order));

  /** One keyed list for both looks, so a line keeps its element as it moves between sections (`part-move`). */
  type Row =
    | { readonly kind: 'section'; readonly key: string; readonly section: PartSection }
    | { readonly kind: 'line'; readonly key: string; readonly line: LineView; readonly stage: LineStage | null; readonly at: string | null };
  const rows: readonly Row[] = $derived.by(() => {
    if (parts === null) return lines.map((line): Row => ({ kind: 'line', key: line.id, line, stage: null, at: null }));
    const grouped = parts.sections.flatMap((section): Row[] => [
      { kind: 'section', key: `section:${section.stage}`, section },
      ...section.lines.map((line): Row => ({ kind: 'line', key: line.id, line, stage: section.stage, at: line.at })),
    ]);
    return [...grouped, ...parts.removed.map((line): Row => ({ kind: 'line', key: line.id, line, stage: null, at: null }))];
  });

  /** The Dialog before cancelling. */
  let confirming = $state(false);
  /** A refused cancel's words (`notice-drop`, `role="alert"`). */
  let refusal = $state<string | null>(null);
  /** «Alguna cosa ja no hi és.» after a reorder that left something out. */
  let reorderNote = $state<string | null>(null);
  /** Bumped once to roll the number in. */
  let reveal = $state(0);
  /** The disc waits unseen for its reveal, which starts a frame after it's drawn (`order-number`). */
  let revealWaits = $state(false);
  /** «PAGADA ✓» on the page, before it flies into the chip. */
  let stamping = $state(false);

  // ---- the screen stays on while an open order shows (Q7's (a)) ------------------------------------------------------
  $effect(() => (open ? keepScreenOn() : undefined));

  // ---- «Avisa'm»: with notifications allowed, on by itself for an order on its way ---------------------------------
  $effect(() => {
    if (can?.notify === true) void push.auto();
  });

  // ---- `order-number`: once, as the number comes (or for an order just placed) --------------------------------------
  let hadNoNumber = untrack(() => store.bankReturns[orderId]?.outcome === 'ok');
  $effect(() => {
    if (order === null) return;
    if (order.number === undefined) {
      hadNoNumber = true;
      return;
    }
    if (!firstTime('reveal', orderId)) return;
    // Placed just now: an order switched to pay at the handover may have been made minutes ago.
    if (!hadNoNumber && Date.now() - Date.parse(order.placedAt ?? order.createdAt) >= FRESH_MS) return;
    // The reveal starts in the frame after the one the page (or the number) first shows in, and the disc stays unseen
    // until then: the Order page's first frame and the reveal's together were one 65 ms frame at 4x CPU (5 Dec).
    revealWaits = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        revealWaits = false;
        reveal += 1;
      }),
    );
  });

  // ---- `paid-stamp`: once, when this phone's payment is confirmed ---------------------------------------------------
  $effect(() => {
    if (context.paidHere && firstTime('paidStamp', orderId) && !host.reducedMotion) stamping = true;
  });

  // ---- held, then paid to a member: the paid moment (stamp, cue, buzz), as a payment on the phone ------------------
  let wasHeld = false;
  $effect(() => {
    const now = order;
    untrack(() => {
      if (now === null) return;
      if (paidOffHold(wasHeld, now) && !store.paidHere.has(orderId)) {
        store.paymentSucceeded(orderId);
        host.cue('paid');
        haptic('paid');
      }
      wasHeld = isHeld(now);
    });
  });

  // ---- paying on Redsys: the order read again while the bank works, and how it ends --------------------------------
  const bankKind = $derived(bankView?.kind ?? null);
  /** The bank can still answer by itself: read the order again until it does. */
  const bankWorking = $derived(bankKind === 'waiting' || bankKind === 'lapsed' || bankKind === 'confirming' || bankKind === 'late');
  $effect(() => {
    if (!bankWorking) return;
    const id = orderId;
    const read = (): void => {
      if (!document.hidden) void store.refreshOrder(id);
    };
    const timer = setInterval(read, BANK_POLL_MS);
    // Back from the bank's app: at once.
    document.addEventListener('visibilitychange', read);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  });

  /** What the bank's payment was a moment ago; back from its page with `ok`, it may be paid already. */
  let bankBefore: BankView | null = untrack(() => (store.bankReturns[orderId]?.outcome === 'ok' ? { kind: 'confirming' } : null));
  $effect(() => {
    const view = bankView;
    const now = order;
    untrack(() => {
      const before = bankBefore;
      bankBefore = view;
      if (now !== null && view === null && !store.paidHere.has(orderId) && paidAfterWait(before, now)) {
        store.paymentSucceeded(orderId);
        store.forgetReturn(orderId);
        host.cue('paid');
        haptic('paid');
        return;
      }
      if (view === null || view.kind === before?.kind) return;
      if (view.kind === 'failed') haptic('refused');
      else if (view.kind === 'lapsed') haptic('warning');
    });
  });

  /**
   * «Com pagues?» on any open order that still owes (18 Dec, comandes 142fbdc; PayOrder): the Cistella's cards, what they
   * said picked, changeable until it's paid. High on the page (right after the status) while it awaits its payment, is
   * held, or a payment tried has something to say; else below the steps' rows («Avisa'm», «Activa el so»), the bar
   * preparing it anyway. Not while the bank's payment is being confirmed.
   */
  const payShown = $derived(
    order !== null && !context.paidHere && !context.cancelling && bankKind !== 'confirming' && bankKind !== 'late' && (can?.pay === true || owesPlaced(order)),
  );
  const payHigh = $derived(awaiting || held || bankView !== null);
  /** The bank's box: while the order awaits its payment, with the cards on one placed already, or confirming. */
  const bankShown = $derived(bankView !== null && bankView.kind !== 'waiting' && (awaiting || payShown || bankView.kind === 'confirming' || bankView.kind === 'late'));
  const stillWaits = $derived(awaiting ? O.payStillWaits : O.payPlacedStill);

  /** «Paga-la ara» opens and folds as «No m'arriba» does (`bizum-help`). */

  function payOpening(node: Element): TransitionConfig {
    return motionAllowed(node) ? slide(node, { duration: 220, easing: cubicOut }) : { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }

  /** What the page's status says for the bank's payment (its box draws it; a screen reader hears it once, here). */
  const bankStatus = $derived.by((): string | null => {
    switch (bankKind) {
      case null:
        return null;
      case 'waiting':
        return `${O.bizumAccept}. ${O.bizumAcceptHow}`;
      case 'lapsed':
        return `${O.bizumLapsed} ${stillWaits}`;
      case 'failed':
        return `${O.payFailedTitle} ${stillWaits}`;
      case 'confirming':
        return O.confirming;
      case 'late':
        return `${O.lateTitle} ${O.lateDetail}`;
      default:
        return bankKind satisfies never;
    }
  });

  /** The stamp holds, then shrinks and flies into the chip's place (a FLIP), where the chip appears. */
  function flyToChip(node: HTMLElement): () => void {
    const timer = setTimeout(() => {
      const target = node.closest('.order-page')?.querySelector('.order-page__chip');
      if (!motionAllowed(node) || !(target instanceof HTMLElement)) {
        stamping = false;
        return;
      }
      const from = node.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = Math.max(0.2, to.width / Math.max(1, from.width));
      const flight = node.animate([{ translate: '0 0', scale: '1' }, { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: scale.toFixed(3) }], {
        duration: 320,
        easing: motionToken(node, '--ease-out', 'ease-out'),
        fill: 'forwards',
      });
      flight.onfinish = () => (stamping = false);
    }, STAMP_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }

  // ---- the bar's cancel, or an expiry, while the page shows: its sound and its buzz, after the game's quiet ---------
  $effect(() =>
    store.onOrderChange(({ order: next, previous }) => {
      if (next.id !== orderId || previous === null || !isOpen(previous)) return;
      const gone = next.status === 'expired' || (next.status === 'cancelled' && next.cancellation?.by !== 'customer');
      if (!gone) return;
      // The bar's cancel is a low double knock; an expiry the fall's notes (UX.md § 5.3).
      const expired = next.status === 'expired';
      host.cue(expired ? 'orderExpired' : 'orderGone');
      const now = Date.now();
      const at = cueStart(now, 180, host.quietWindows(), now + 1000);
      if (at !== null) setTimeout(() => { haptic(expired ? 'expired' : 'gone'); }, at - now);
    }),
  );

  // ---- cancelling ----------------------------------------------------------------------------------------------------
  function askCancel(): void {
    refusal = null;
    confirming = true;
  }

  async function confirmCancel(): Promise<void> {
    confirming = false;
    haptic('cancelled');
    const result = await store.cancelOrder(orderId);
    if (result.ok) return;
    haptic('refused');
    switch (result.refusal) {
      case 'ready':
        refusal = O.cancelRefused;
        return;
      case 'needsBar':
        refusal = O.cancelNeedsBar;
        return;
      case 'partlyHandedOver':
        refusal = O.cancelPartlyHandedOver;
        return;
      case 'notSent':
        refusal = O.notSent;
        return;
      case 'failed':
        refusal = O.failed;
        return;
      default:
        result.refusal satisfies never;
    }
  }

  function reorder(): void {
    reorderNote = reorderFrom(store, nav, host, orderId);
  }

  /** A refused cancel lifts the stamp off (scale 1 → 1.3, fading); reduced motion fades it. */
  function lift(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return { duration: 200, easing: cubicIn, css: (t) => `opacity: ${t.toFixed(3)}; scale: ${(1 + 0.3 * (1 - t)).toFixed(3)}` };
  }

  /** The veil comes over a stopped order (0 → 50 %, 200 ms; 160 ms with reduced motion). */
  function veil(node: Element): TransitionConfig {
    return { duration: motionAllowed(node) ? 200 : 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }

  /**
   * `part-move`: a line glides to its new section and the others make room (320 ms, FLIP); reduced motion, at once. Only
   * between two real layouts of a sheet at rest: a FLIP reads the line's box on the screen before and after, so a box
   * read while the drawer was still closed (no size) or growing out of its corner or the pill (scaled), dragged, or
   * while a page slides in, isn't where the line was, and the lines flew in from off the screen as the drawer opened
   * (the user, 4 Dec: "the list items move from outside the screen, it is glitched"). Then they're simply in place.
   */
  function partMove(node: Element, rects: { from: DOMRect; to: DOMRect }): ReturnType<typeof flip> {
    const sheet = node.closest('.sheet');
    const atRest = sheet === null || (sheet.hasAttribute('data-settled') && !sheet.hasAttribute('data-dragging') && sheet.getAttribute('data-state') !== 'closing');
    const sliding = node.closest('.page-stack[data-moving]') !== null;
    const sameSize = rects.from.width > 0 && Math.abs(rects.from.width - rects.to.width) < 1 && Math.abs(rects.from.height - rects.to.height) < 1;
    if (host.reducedMotion || !atRest || sliding || !sameSize) return { duration: 0 };
    return flip(node, rects, { duration: 320, easing: cubicOut });
  }

  /** «Avisa'm» on and agreed: the row goes, a beat after the switch shows it on (the switch lives in Ajustos now). */
  function rowAway(node: Element): TransitionConfig {
    if (!motionAllowed(node)) return { delay: 900, duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return slide(node, { delay: 900, duration: 260, easing: cubicOut });
  }

  /** A section's header comes and goes with a fade (200 ms; 160 ms with reduced motion); a line never fades. */
  function rowFade(node: Element): TransitionConfig {
    if (!node.classList.contains('order-page__section')) return { duration: 0 };
    return { duration: motionAllowed(node) ? 200 : 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }

  /** `part-check`: the ✓ draws as the line lands in «Ja ho tens» (240 ms after the move's 280 ms); reduced, a fade. */
  function drawCheck(node: SVGPathElement): TransitionConfig {
    if (!motionAllowed(node)) return { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
    return { delay: 280, duration: 240, easing: cubicOut, css: (t) => `stroke-dashoffset: ${(1 - t).toFixed(3)}` };
  }

  /**
   * `part-headline`: the new words fade in where they go (200 ms; reduced, 160 ms) while the old ones fade out over them,
   * taken out of the flow at once (`swapOut`), so the page's height changes once, never twice in a row.
   */
  function swap(node: Element): TransitionConfig {
    return { duration: motionAllowed(node) ? 200 : 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }

  function swapOut(node: HTMLElement): TransitionConfig {
    // Out of the flow at once, as inline styles: `position` can't be animated, so a keyframe would never apply it.
    Object.assign(node.style, { position: 'absolute', insetInline: '0', top: '0' });
    return { duration: motionAllowed(node) ? 200 : 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }
</script>

<div class="order-page" data-testid="order-page" data-status={order?.status} data-stopped={stamp !== null || undefined}>
  {#if refusal}
    <Notice class="order-page__refusal" layout="box" color="red" icon="warning" text={refusal} live="assertive" data-anim="notice-drop" />
  {/if}
  {#if order === null}
    {#if store.ordersStatus === 'loading'}
      <Notice layout="note" text={O.ordersLoading} progress="dots" />
    {:else}
      <p class="order-page__missing">{O.orderMissing}</p>
    {/if}
  {:else}
    <section class="order-page__state">
      {#if disc}
        <p class="order-page__kicker">{O.orderNumberLabel}</p>
        <div class="order-page__number" data-waiting={revealWaits || undefined}><NumberDisc value={disc.value} size="xl" {reveal} /></div>
      {/if}
      <div class="order-page__chip" data-waiting={stamping || undefined}>
        {#if chip}<Chip label={chip.label} color={chip.color} variant="solid" icon={chip.color === 'green' ? 'check' : null} />{/if}
      </div>
      {#if stamping}
        <div class="order-page__paid" {@attach flyToChip} data-anim="paid-stamp"><Stamp label={O.paidStamp} color="green" icon="check" /></div>
      {/if}
      {#if steps}
        {#if parts}
          <!-- Kept (unseen) while the page is in parts and nothing is the player's yet, so its arrival moves nothing. What's
               missing takes the steps' colour (orange while the rest is made, green once it's ready or on its way). -->
          <div class="order-page__rest" data-testid={parts.missing === null ? undefined : 'order-rest'} data-empty={parts.missing === null || undefined} aria-hidden={parts.missing === null || undefined}>
            <span class="section-title">{O.partsRest}</span>
            {#key parts.missing}<span class="order-page__missing-chip" in:swap><Chip label={parts.missing ?? O.partsMissingOne('')} color={steps.look.color} variant="subtle" size="s" /></span>{/key}
          </div>
        {/if}
        <StatusSteps class="order-page__steps" steps={steps.steps} current={steps.current} color={steps.look.color} pattern={steps.look.pattern ?? 'none'} doneLabel={O.stepDone} />
      {/if}
      <p class={['order-page__status', awaiting && bankStatus !== null && 'visually-hidden']} role="status" data-testid="order-status" data-parts={parts?.status ? true : undefined}>
        {#if !awaiting && bankShown && bankStatus !== null}<span class="visually-hidden">{bankStatus}</span>{/if}
        {#if awaiting && bankStatus !== null}
          {bankStatus}
        {:else if parts?.status}
          <span class="order-page__swap order-page__headline" data-testid="order-headline">
            {#key parts.status.headline}<span in:swap out:swapOut>{parts.status.headline}</span>{/key}
          </span>
          <span class="order-page__swap order-page__sub" data-testid="order-sub">
            {#key parts.status.sub}<span in:swap out:swapOut>{parts.status.sub}</span>{/key}
          </span>
        {:else if status}{#key status}<span class="order-page__status-text">{status}</span>{/key}{#if sub !== null}<span class="order-page__status-sub" data-testid="order-status-sub">{sub}</span>{/if}{/if}
      </p>
      {#if bankShown && bankView !== null && bankView.kind !== 'waiting'}
        {#key bankView.kind}
          <div class="order-page__bank" data-testid="bank-{bankView.kind}">
            {#if bankView.kind === 'confirming'}
              <Notice layout="note" color="slate" progress="dots" live="off" text={O.confirming} data-anim="notice-drop" />
            {:else if bankView.kind === 'late'}
              <Notice layout="box" color="orange" icon="clock" live="off" text={O.lateTitle} sub={O.lateDetail} data-anim="notice-drop" />
              {#if bankView.ref !== null}<p class="order-page__bank-ref">{O.bankRef(bankView.ref)}</p>{/if}
            {:else if bankView.kind === 'lapsed'}
              <Notice layout="box" color="orange" icon="clock" live="off" text={O.bizumLapsed} sub={stillWaits} data-anim="notice-drop" />
            {:else}
              <Notice layout="box" color="red" icon="warning" live="off" text={O.payFailedTitle} sub={stillWaits} data-anim="notice-drop" />
            {/if}
          </div>
        {/key}
      {/if}
      {#if stamp}
        <div class="order-page__veil" aria-hidden="true" transition:veil></div>
        <div class="order-page__stamp" data-anim="order-cancel" out:lift><Stamp label={stamp.label} color={stamp.color} tilt={-8} /></div>
      {/if}
    </section>

    {#if payShown && payHigh}
      <!-- Awaiting payment, held, or a payment tried has something to say: the cards high on the page. -->
      <div class="order-page__pay" data-testid="order-pay" transition:payOpening><PayOrder {store} {host} {order} view={bankView} nowMs={second.now} onlegal={nav.openLegal} /></div>
    {/if}

    {#if rowsShown}
      <div class="order-page__rows" out:rowAway|global>
        <!-- «Avisa'm» until the player has it on: then its row goes and Ajustos keeps the switch (the user, 4 Dec). -->
        {#if notifyRow}
          <div out:rowAway>
            <Switch
              checked={push.on}
              label={O.notify}
              icon="bell"
              note={push.failed ? O.notifyFailed : push.on ? O.notifyOn : O.notifySub}
              data-testid="notify"
              onchange={(on: boolean) => void push.set(on)}
            />
          </div>
        {:else if push.offer === 'install'}
          <Button color="navy" variant="soft" size="m" icon="bell" label={O.notifyInstall} onclick={host.openInstall} />
        {:else if push.offer === 'blocked'}
          <Notice layout="note" color="slate" icon="bell" text={O.notifyBlocked} live="off" />
        {/if}
        {#if !host.soundsOn}
          <Switch checked={false} label={O.soundOn} icon="speaker-loud" note={O.soundOnSub} data-testid="sound-on" onchange={host.toggleSounds} />
        {/if}
      </div>
    {/if}

    {#if payShown && !payHigh}
      <!-- The bar prepares it anyway: the cards after the steps' rows. -->
      <div class="order-page__pay" data-testid="order-pay" transition:payOpening><PayOrder {store} {host} {order} view={bankView} nowMs={second.now} onlegal={nav.openLegal} /></div>
    {/if}

    <section class="order-page__lines" aria-labelledby="order-lines-{orderId}">
      <SectionTitle id="order-lines-{orderId}" label={O.whatYouOrdered} />
      <ul class="order-page__list" data-testid="order-lines" data-parts={parts !== null || undefined}>
        {#each rows as row (row.key)}
          <li
            class={row.kind === 'section' ? 'order-page__section' : 'order-page__line'}
            data-stage={row.kind === 'section' ? row.section.stage : (row.stage ?? undefined)}
            data-removed={(row.kind === 'line' && row.line.removed) || undefined}
            data-testid={row.kind === 'section' ? `order-section-${row.section.stage}` : undefined}
            animate:partMove
            in:rowFade
            out:rowFade
          >
            {#if row.kind === 'section'}
              {@const units = String(row.section.units)}
              <SectionTitle level={4} class="order-page__section-title" aria-label={O.sectionLabel(row.section.title, row.section.units)} label="{row.section.title} ·">
                {#snippet trailing()}<span class="order-page__section-count" aria-hidden="true"><RollingNumber value={units} font="body" size="s" /></span>{/snippet}
              </SectionTitle>
            {:else}
              {@const line = row.line}
              <!-- The product's sticker (decorative: the name is beside it); with the player, faded under a drawn ✓. -->
              <span class="order-page__sticker">
                <StickerImage src={stickerSrc(line.illustration)} size="xs" tilt={stickerTilt(line.id)} loading="eager" />
                {#if row.stage === 'withYou'}
                  <svg class="order-page__check" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8.5 6.5 12 13 4.5" pathLength="1" in:drawCheck /></svg>
                {/if}
              </span>
              <span class="order-page__line-text">
                <span class="order-page__line-title">
                  <span class="order-page__line-name">{line.text}</span>
                  {#if line.alcohol}<AdultsMark />{/if}
                </span>
                {#if line.quiet}<span class="order-page__line-quiet">{line.quiet}</span>{/if}
                {#if line.note}<span class="order-page__line-picks">{line.note}</span>{/if}
                {#if line.removedNote}<span class="order-page__line-picks">{line.removedNote}</span>{/if}
                {#if row.at}<span class="order-page__line-at">{row.at}</span>{/if}
              </span>
              <span class="order-page__amount">{line.amount}</span>
              {#if addCardLineId === line.id}
                <div class="order-page__line-action"><TextLink class="order-page__add-card" label={O.addTheCard} aria-haspopup="dialog" data-testid="add-card" onclick={host.openCardScan} /></div>
              {/if}
            {/if}
          </li>
        {/each}
        <li class="order-page__line order-page__line--total">
          <span>{O.orderTotal}</span>
          <span class="order-page__amount">{orderTotal(order)}</span>
        </li>
      </ul>
      <p class="order-page__handover">{handoverLine(order)}</p>
    </section>

    {#if can && can.reorder !== null}
      <div class="order-page__buttons">
        <Button {...ORDER[can.reorder]} onclick={reorder} />
        {#if reorderNote}<p class="order-page__note" role="status">{reorderNote}</p>{/if}
      </div>
    {/if}

    {#if can?.cancel}
      <div class="order-page__cancel">
        <TextLink color="red" label={O.cancelOrder} data-testid="cancel-order" onclick={askCancel} />
        <p class="order-page__note">{O.cancelHint}</p>
      </div>
    {:else if partWithPlayer && refusal === null}
      <p class="order-page__note" data-testid="cancel-gone">{O.cancelPartlyHandedOver}</p>
    {/if}

    <Dialog
      bind:open={confirming}
      fill="paper"
      title={order.number === undefined ? O.cancelTitlePending : O.cancelTitle(order.number)}
      body={paid ? O.cancelPaidNote : null}
      data-testid="cancel-dialog"
    >
      {#snippet actions()}
        <Button {...ORDER.cancelNo} autofocus onclick={() => (confirming = false)} />
        <Button {...ORDER.cancelYes} data-testid="cancel-yes" onclick={() => void confirmCancel()} />
      {/snippet}
    </Dialog>
  {/if}
</div>

<style>
  @layer app {
  .order-page {
    display: grid;
    gap: var(--space-4);
    padding-block: var(--space-3) var(--space-6);
  }

  .order-page__state {
    position: relative;
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-lg);
  }

  /* Small labels in the text face (the user, 3 Dec: "londrina should not be used in small texts"); Londrina stays for the
     number and the titles. */
  .order-page__kicker,
  .order-page__number {
    display: grid;
    justify-items: center;
    width: 100%;
  }

  /* Unseen for the one frame before its reveal starts (`order-number`). */
  .order-page__number[data-waiting] {
    visibility: hidden;
  }

  .order-page__chip {
    min-height: 1.75rem;
  }

  .order-page__chip[data-waiting] {
    opacity: 0;
  }

  .order-page__chip:not([data-waiting]) {
    transition: opacity 160ms var(--ease-out);
  }

  .order-page__paid {
    position: absolute;
    inset-inline: 0;
    top: 40%;
    z-index: 2;
    display: grid;
    justify-items: center;
    pointer-events: none;
  }

  .order-page__paid :global(.stamp) {
    --stamp-font: 2.5rem;
  }

  :global(.order-page__steps) {
    width: 100%;
  }

  /* Where the bank's payment stands: its box as wide as the page, the reference quiet under it. */
  .order-page__bank {
    display: grid;
    gap: var(--space-2);
    justify-items: center;
    width: 100%;
  }

  .order-page__bank-ref {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .order-page__status {
    min-height: 1.5em;
    margin: 0;
    font-size: var(--text-lg, 1.125rem);
    font-weight: var(--font-weight-strong);
    text-align: center;
    text-wrap: balance;
  }

  /* The quieter line under it: the minutes left to pay, or what happens once it's paid. */
  .order-page__status-sub {
    display: block;
    margin-block-start: var(--space-1);
    color: var(--color-text-soft);
    font-size: var(--text-md, 1rem);
    font-weight: var(--font-weight-normal, 600);
  }

  .order-page__status-text {
    display: inline-block;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .order-page__status-text {
      animation: player-rise-in 300ms var(--ease-out) both;
    }
  }

  /* A stopped order: the slate veil at half, the stamp over the middle. */
  .order-page__veil {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in oklab, var(--color-slate, #5b6577) 50%, transparent);
    pointer-events: none;
  }

  .order-page__stamp {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  .order-page__stamp :global(.stamp) {
    --stamp-font: 2.25rem;
  }

  .order-page__rows,
  .order-page__buttons,
  .order-page__cancel {
    display: grid;
    gap: var(--space-2);
  }

  .order-page__cancel {
    justify-items: start;
  }

  /* The link's words line up with the note under it (TextLink's own inset pulled back), as «Afegeix el cartró». */
  .order-page__cancel :global(.text-link) {
    margin-inline-start: calc(-1 * var(--space-3));
  }

  .order-page__lines {
    display: grid;
    gap: var(--space-2);
  }

  .order-page__list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* A line: its sticker, the name (with «+18»), the picks and the time it came, the amount; «Afegeix el cartró» under. */
  .order-page__line {
    display: grid;
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--space-3);
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--color-line-soft, rgb(255 255 255 / 0.12));
  }

  .order-page__line[data-removed] .order-page__line-name,
  .order-page__line[data-removed] .order-page__amount {
    text-decoration: line-through;
    color: var(--color-text-soft);
  }

  .order-page__line--total {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    border-block-end: 0;
    font-weight: var(--font-weight-strong);
  }

  /* The sticker's box, with the ✓ on its corner once the line is the player's. */
  .order-page__sticker {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: 2.5rem;
    block-size: 2.5rem;
  }

  .order-page__sticker :global(.sticker-image) {
    transition: opacity 160ms var(--ease-out);
  }

  .order-page__line:is([data-stage='withYou'], [data-removed]) .order-page__sticker :global(.sticker-image) {
    opacity: 0.55;
  }

  .order-page__line-text {
    display: grid;
    min-width: 0;
  }

  /* The name and, on an alcohol line, the menu's «18» mark (AdultsMark) beside it on the first line (not struck
     through with a removed line's name). The mark never drops to a line of its own: the name wraps inside its own
     box, as a last resort, and the mark stays beside its first line. */
  .order-page__line-title {
    display: flex;
    align-items: first baseline;
    column-gap: var(--space-2);
    min-width: 0;
  }

  .order-page__line-name {
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .order-page__line-title :global(.chip) {
    flex: none;
  }

  /* What the name doesn't say, quiet on a smaller second line: the picks («Fanta Taronja»), a card's price label
     («Des de la Quina 4»); only when there is one. */
  .order-page__line-quiet {
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.25;
    color: var(--color-text-soft);
    text-wrap: pretty;
  }

  .order-page__line-picks,
  .order-page__handover,
  .order-page__note,
  .order-page__missing {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text-soft);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .order-page__amount {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  /* ---- an order in parts (UX.md § 4.7.1) ------------------------------------------------------------------------ */
  /* «La resta» and what's missing over the steps. */
  .order-page__rest {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    width: 100%;
  }

  .order-page__missing-chip {
    display: inline-flex;
  }

  .order-page__rest[data-empty] {
    visibility: hidden;
  }

  /* The headline and its sub-line, each crossfading in its own cell (`part-headline`). */
  .order-page__status[data-parts] {
    display: grid;
    gap: var(--space-1);
    width: 100%;
  }

  /* The outgoing words leave the flow (`swapOut`) and fade over the incoming ones, in the same box. */
  .order-page__swap {
    position: relative;
    display: block;
    text-wrap: balance;
  }

  .order-page__swap > :global(*) {
    display: block;
  }

  /* Two lines kept for the sub-line, its usual length at 360 px: a shorter or longer one doesn't move the page. */
  .order-page__sub {
    min-block-size: calc(2 * 1.35em);
    line-height: 1.35;
    font-size: var(--text-md, 1rem);
    font-weight: var(--font-weight-normal, 600);
    color: var(--color-text-soft);
  }

  /* The sections: a header per stage, the count rolling (`total-tick`), the lines under it. */
  .order-page__section {
    padding-block: var(--space-3) var(--space-1);
  }

  .order-page__section:first-child {
    padding-block-start: 0;
  }

  /* A stage's header is a SectionTitle (as every section title: fix round, 4 Dec), its count rolling after it as its
     trailing piece (SectionTitle spaces it). */
  /* The stage's colour as a dot before its name (never alone: the name says it). */
  .order-page__section :global(.order-page__section-title)::before {
    content: '';
    flex: none;
    align-self: center;
    width: 0.6em;
    height: 0.6em;
    border-radius: 50%;
    background: var(--stage-color, var(--color-slate));
  }

  .order-page__section[data-stage='onItsWay'],
  .order-page__section[data-stage='ready'] {
    --stage-color: var(--color-green);
  }

  .order-page__section[data-stage='making'] {
    --stage-color: var(--color-orange);
  }

  .order-page__section-count {
    display: inline-flex;
  }

  /* «Ja ho tens»: muted, its ✓ drawn (`part-check`), the time it came. */
  .order-page__line .order-page__line-name,
  .order-page__line .order-page__amount {
    transition: color 160ms var(--ease-out);
  }

  .order-page__line[data-stage='withYou'] .order-page__line-name,
  .order-page__line[data-stage='withYou'] .order-page__amount {
    color: var(--color-text-soft);
  }

  /* The ✓ on a small green disc at the sticker's bottom right, the same inset from both edges: «Ara»'s card's mark. */
  .order-page__check {
    position: absolute;
    right: -2px;
    bottom: -2px;
    box-sizing: border-box;
    width: 20px;
    height: 20px;
    padding: 3px;
    border: 2px solid var(--color-ink);
    border-radius: 50%;
    background: var(--color-green);
    overflow: visible;
  }

  .order-page__check path {
    fill: none;
    stroke: var(--color-snow, #fff);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
  }

  .order-page__line-at {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-soft);
  }

  /* «Afegeix el cartró», a link under the card line's name: its words line up with the name (TextLink's own inset
     pulled back), on a hit area a little lower than the floor's so the line stays tidy. */
  .order-page__line-action {
    grid-column: 2 / -1;
    display: flex;
  }

  .order-page__line-action :global(.order-page__add-card) {
    min-height: 2.25rem;
    margin-inline-start: calc(-1 * var(--space-3));
  }
  }
</style>
