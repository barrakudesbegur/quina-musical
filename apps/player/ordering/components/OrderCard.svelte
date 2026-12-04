<script lang="ts">
  // An open order, big (UX.md § 4.6's «Ara»; COMPONENTS.md OrderCard): «Número de comanda» with the payment chip, the
  // number on its paper disc (what the bar calls out), the steps, the status line and the lines in one row with ›. A tap
  // anywhere on the card opens its Order page; the row's button is the card's one control (its click bubbles to the
  // card), named «Comanda 23: La barra ja la prepara. Obre-la». The steps follow the stream (`status-step`). An order
  // in parts (comandes ADR 0010; UX.md § 4.6) says its newest part as the status («Llest: Birra»), shows a row of its
  // lines' stickers each with where it is (✓ yours, → on its way, a bell ready, the running orange dashes being made),
  // and the page's sub-line under it («T’ho portaran. Es prepara: Bikini.»); its row still lists the lines and opens it.
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import NumberDisc from '../../../../packages/ui/components/NumberDisc.svelte';
  import Panel from '../../../../packages/ui/components/Panel.svelte';
  import StatusSteps from '../../../../packages/ui/components/StatusSteps.svelte';
  import type { Order } from '../../../../packages/comandes/index.ts';
  import { orderProgress } from '../logic/line-progress.ts';
  import { lineSummary, orderSteps, orderTitle, paymentChip, statusLine, type OrderContext } from '../logic/order-view.ts';
  import { partsView } from '../logic/parts-view.ts';
  import { O } from '../strings.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  interface Props {
    order: Order;
    context: OrderContext;
    onopen: () => void;
  }

  let { order, context, onopen }: Props = $props();

  const steps = $derived(orderSteps(order, context));
  const chip = $derived(paymentChip(order, context));
  const parts = $derived(context.cancelling ? null : partsView(order, context.nowMs, []));
  const status = $derived(parts?.status?.headline ?? statusLine(order, context));
  /** An order in parts: what's still to come, under its headline. */
  const sub = $derived(parts?.status?.sub ?? null);
  /** The lines' stickers with where each is, while the order is in parts. */
  const stickers = $derived(
    parts === null
      ? []
      : orderProgress(order)
          .lines.filter((line) => line.state !== 'removed')
          .map((line) => ({ id: line.lineId, src: stickerSrc(line.line.kind === 'menuEntry' ? line.line.illustration : null), stage: line.state })),
  );
  const title = $derived(orderTitle(order));
  /** The number, «··» while a payment confirmed on this phone waits for it; no disc while it's still to pay. */
  const disc = $derived(order.number === undefined ? (context.paidHere ? { value: null } : null) : { value: String(order.number) });
</script>

<Panel class="order-card" padding="m" data-testid="order-card" data-status={order.status} onclick={onopen}>
  <div class="order-card__head">
    <p class="order-card__kicker">{disc === null ? title : O.orderNumberLabel}</p>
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
  {#if sub}
    {#key sub}<p class="order-card__sub" data-testid="order-card-sub">{sub}</p>{/key}
  {/if}
  {#if stickers.length > 0}
    <ul class="order-card__parts" aria-hidden="true" data-testid="order-card-parts">
      {#each stickers as sticker (sticker.id)}
        <li class="order-card__part" data-stage={sticker.stage}>
          <StickerImage src={sticker.src} size="xs" tilt={stickerTilt(sticker.id)} loading="eager" />
          {#if sticker.stage === 'making'}
            <svg class="order-card__running" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="22.5" pathLength="100" /></svg>
          {:else}
            <span class="order-card__mark"><Icon name={sticker.stage === 'withYou' ? 'check' : sticker.stage === 'onItsWay' ? 'chevron-right' : 'bell'} alone /></span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <Button
    class="order-card__open"
    color="navy"
    variant="plain"
    size="s"
    icon="chevron-right"
    label={lineSummary(order)}
    aria-label={O.orderCardLabel(title, sub === null ? (status ?? '') : `${status ?? ''}. ${sub}`)}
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

  /* «Número de comanda»: a small label in the text face (the user, 3 Dec); Londrina stays for the number. */
  .order-card__kicker {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--text-sm);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.06em;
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

  /* An order in parts: what's still to come, and its lines' stickers, each with where it is. */
  .order-card__sub {
    margin: calc(-1 * var(--space-1)) 0 0;
    font-size: var(--text-sm);
    color: var(--color-text-soft);
    text-wrap: pretty;
  }

  .order-card__parts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-3);
    margin: 0;
    padding: var(--space-1) 0 0;
    list-style: none;
  }

  .order-card__part {
    position: relative;
    display: grid;
    place-items: center;
    padding: 4px;
  }

  .order-card__part[data-stage='withYou'] :global(.sticker-image) {
    opacity: 0.55;
  }

  /* Where it is: a small green disc at the sticker's bottom right, the same inset from both edges. */
  .order-card__mark {
    position: absolute;
    right: -2px;
    bottom: -2px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 2px solid var(--color-ink);
    border-radius: 50%;
    background: var(--color-green);
    color: var(--color-snow, #fff);
    font-size: 12px;
  }

  /* Being made: CardCell's running orange dashes round it (`corner-live`), still under reduced motion. */
  .order-card__running {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .order-card__running circle {
    fill: none;
    stroke: var(--color-orange);
    stroke-width: 3;
    stroke-dasharray: 6 4;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .order-card__running circle {
      animation: order-card-run 1.6s linear infinite;
    }
  }

  @keyframes order-card-run {
    to {
      stroke-dashoffset: -10;
    }
  }
  }
</style>
