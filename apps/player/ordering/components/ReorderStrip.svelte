<script lang="ts">
  // «L'última: Cervesa · Repeteix» (UX.md § 3.3, § 4.3; ANIMATIONS.md › Ordering `reorder-strip`, `reorder`): this
  // phone's newest past order, its lines in one line (ellipsised) beside their stickers, and one tap that puts them
  // back in the cart as the menu has them now. Each line's sticker flies into the cart bar, 80 ms apart (at most four
  // flights), the bar bumping at each landing and `cartLand` once, at the last; a line no longer on sale is skipped
  // and says so («Alguna cosa ja no hi és.»). It drops in under the table chip as the menu opens.
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import { liftAway } from '../../../../packages/ui/motion/presence.ts';
  import type { Order } from '../../../../packages/comandes/index.ts';
  import { ORDER } from '../actions.ts';
  import { haptic, tick as iphoneTick } from '../haptics.ts';
  import { orderSummary } from '../logic/menu-rows.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import type { OrderingHost } from '../screens/types.ts';
  import { O } from '../strings.ts';
  import { cartBarOf } from './cart-bar.svelte.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  interface Props {
    store: OrderingStore;
    host: OrderingHost;
    order: Order;
  }

  let { store, host, order }: Props = $props();

  /** The stickers shown (and flown from); at most four fly. */
  const SHOWN = 3;
  const MAX_FLIGHTS = 4;
  const STAGGER_MS = 80;
  /** How long «Alguna cosa ja no hi és.» stays. */
  const PARTIAL_MS = 4000;

  const lines = $derived(order.lines.flatMap((line) => (line.kind === 'menuEntry' && line.removed === undefined ? [line] : [])));
  const summary = $derived(orderSummary(order));
  const stickers: HTMLSpanElement[] = $state([]);
  let partial = $state(false);
  let partialTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => () => {
    if (partialTimer !== null) clearTimeout(partialTimer);
  });

  function again(): void {
    const wasShown = cartBarOf(store).shown;
    const { added, skipped } = store.reorder(order.id);
    if (skipped > 0) {
      partial = true;
      if (partialTimer !== null) clearTimeout(partialTimer);
      partialTimer = setTimeout(() => {
        partial = false;
        partialTimer = null;
      }, PARTIAL_MS);
    }
    if (added === 0) return;
    haptic('add');
    const flights = Math.min(added, MAX_FLIGHTS);
    const link = cartBarOf(store);
    for (let i = 0; i < flights; i++) {
      const from = stickers[i % Math.max(1, Math.min(SHOWN, stickers.length))];
      const last = i === flights - 1;
      setTimeout(() => {
        if (from !== undefined) void link.fly(from, host, { cue: last, waitMs: wasShown ? 0 : 120 });
      }, i * STAGGER_MS);
    }
  }
</script>

<div class="reorder-strip" data-anim="reorder-strip" data-testid="reorder-strip">
  <span class="reorder-strip__stickers" aria-hidden="true">
    {#each lines.slice(0, SHOWN) as line, i (line.id)}
      <StickerImage src={stickerSrc(line.illustration)} size="xs" tilt={stickerTilt(line.id)} bind:element={stickers[i]} />
    {/each}
  </span>
  <span class="reorder-strip__words"><span class="reorder-strip__lead">{O.lastOrder}</span> <span class="reorder-strip__summary">{summary}</span></span>
  <span use:iphoneTick>
    <Button {...ORDER.reorder} aria-label="{O.reorder}: {summary}" onclick={again} />
  </span>
</div>
{#if partial}
  <div out:liftAway>
    <Notice layout="strip" color="slate" icon="warning" text={O.reorderPartial} data-anim="notice-drop" />
  </div>
{/if}

<style>
  @layer app {
    .reorder-strip {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
      border-radius: var(--radius-l, 16px);
      background: rgb(255 255 255 / 0.06);
      animation: reorder-strip-fade 220ms var(--ease-out) backwards;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .reorder-strip {
        animation-name: reorder-strip-drop;
      }
    }

    @keyframes reorder-strip-fade {
      from {
        opacity: 0;
      }
    }

    @keyframes reorder-strip-drop {
      from {
        opacity: 0;
        translate: 0 -8px;
      }
    }

    .reorder-strip__stickers {
      display: inline-flex;
    }

    .reorder-strip__stickers > :global(* + *) {
      margin-inline-start: -24px;
    }

    /* «L'última:» on its line, the lines under it in one line, ellipsised (UX.md § 4.3). */
    .reorder-strip__words {
      display: grid;
      min-width: 0;
      font-weight: 800;
      line-height: 1.25;
    }

    .reorder-strip__lead {
      color: var(--color-text-soft);
      font-size: 0.875rem;
    }

    .reorder-strip__summary {
      overflow: hidden;
      color: var(--color-text);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
