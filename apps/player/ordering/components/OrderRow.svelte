<script lang="ts">
  // One order in the Comandes tab (UX.md § 4.6; COMPONENTS.md OrderRow; logic/order-row.ts says what it shows): one tap
  // target to its Order page, never a button inside a button (the user, 5 Dec 2026: "it may not need to look like a
  // button … because the comanda itself is already a button"). Its number on the paper disc (NumberDisc s), its state
  // as a label in the live order pill's words and colours (a Chip: information, never tappable), one short line of what
  // to do or what's next, its lines' stickers (three, then «+2»), and ›. `look`: `card`, an open order in «Ara», a
  // raised card on the press resource (R4: it sinks and springs back, the small touch sound and buzz); `flat`, an order
  // that's over in «Abans», a quiet row on the sheet whose words sink a little when pressed, muted when it stopped
  // early. The row's name is the whole sentence («Comanda 23: En marxa. La barra la prepara. Obre-la»). A new state
  // rises its label and line into place (`order-row-state`).
  import Chip from '../../../../packages/ui/components/Chip.svelte';
  import NumberDisc from '../../../../packages/ui/components/NumberDisc.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { riseIn } from '../../../../packages/ui/motion/presence.ts';
  import type { OrderRowView } from '../logic/order-row.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  interface Props {
    view: OrderRowView;
    look: 'card' | 'flat';
    onopen: () => void;
    'data-testid'?: string;
  }

  let { view, look, onopen, 'data-testid': testid }: Props = $props();
</script>

<button
  type="button"
  class="order-row"
  class:ds-pushable={look === 'card'}
  data-look={look}
  data-stopped={view.stopped || undefined}
  data-touch="small"
  data-testid={testid}
  aria-label={view.label}
  onclick={onopen}
>
  <span class="order-row__face" class:ds-piece={look === 'card'}>
    <span class="order-row__disc"><NumberDisc value={view.disc.value} color={view.disc.color} icon={view.disc.icon} size="s" /></span>
    <span class="order-row__text">
      <!-- One element in the {#key}: its `in:` is the key block's own, so it plays on a change and never as the list
           first shows (a transition inside an {#if} in here would be that block's, created with the key's). -->
      {#key `${view.state.label}|${view.hint ?? ''}`}
        <span class="order-row__words" data-anim="order-row-state" in:riseIn>
          <span class="order-row__state" data-testid="order-row-state">
            <Chip label={view.state.label} color={view.state.color} variant={view.state.solid ? 'solid' : 'subtle'} size="s" icon={view.state.icon} />
          </span>
          {#if view.hint}<span class="order-row__hint" data-testid="order-row-hint">{view.hint}</span>{/if}
        </span>
      {/key}
      {#if view.stickers.length > 0}
        <span class="order-row__stickers" data-testid="order-row-stickers">
          {#each view.stickers as sticker (sticker.lineId)}
            <span class="order-row__sticker"><StickerImage src={stickerSrc(sticker.illustration)} size="xs" tilt={stickerTilt(sticker.lineId)} loading="eager" /></span>
          {/each}
          {#if view.more > 0}<span class="order-row__more">+{view.more}</span>{/if}
        </span>
      {/if}
    </span>
    <span class="order-row__chevron"><Icon name="chevron-right" /></span>
  </span>
</button>

<style>
  @layer app {
    .order-row {
      --ds-radius: var(--radius-lg);
      --ds-border: var(--line-width);
      --ds-drop: 4px;
      --ds-edge: 5px;
      --ds-shine: 3px;
      inline-size: 100%;
      min-inline-size: 0;
      color: var(--color-text);
      text-align: start;
    }

    /* The flat row: no face of its own; the words sink a little while pressed (R4's travel, without a piece). */
    .order-row[data-look='flat'] {
      display: block;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      font: inherit;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }

    .order-row[data-look='flat']:active {
      transform: none;
      box-shadow: none;
    }

    .order-row[data-look='flat']:focus-visible {
      outline-offset: 4px;
    }

    /* The face: the disc, the words, ›. The card's is Panel's surface with its own darker edge (RadioCard's tokens);
       its 3D edge is paint over the bottom, not room: the content is centred on the whole face. */
    .order-row__face {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--space-3);
      box-sizing: border-box;
      min-block-size: 4.5rem;
    }

    .order-row[data-look='card'] .order-row__face {
      padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
      --ds-edge-color: rgb(10 14 38 / 0.32);
      background: var(--color-surface);
    }

    .order-row[data-look='flat'] .order-row__face {
      padding-block: var(--space-2);
    }

    .order-row[data-stopped] .order-row__face > :not(.order-row__chevron) {
      opacity: 0.72;
    }

    @media (prefers-reduced-motion: no-preference) {
      :global(.player[data-motion='full']) .order-row[data-look='flat'] .order-row__face {
        transition: translate var(--dur-press-up) var(--ease-bounce);
      }

      :global(.player[data-motion='full']) .order-row[data-look='flat']:active .order-row__face {
        translate: 0 2px;
        transition-duration: var(--dur-press);
        transition-timing-function: var(--ease-out);
      }
    }

    .order-row__disc {
      display: grid;
      align-self: start;
    }

    .order-row__text {
      display: grid;
      justify-items: start;
      align-content: center;
      gap: var(--space-1);
      min-inline-size: 0;
    }

    .order-row__words {
      display: grid;
      justify-items: start;
      gap: var(--space-1);
      min-inline-size: 0;
    }

    .order-row__state {
      display: flex;
      max-inline-size: 100%;
    }

    .order-row__hint {
      color: var(--color-text-soft);
      font-size: var(--text-md);
      font-weight: var(--font-weight-strong);
      line-height: 1.25;
      text-wrap: pretty;
      overflow-wrap: anywhere;
    }

    /* The lines' stickers, a little apart as in a hand-placed list, then «+2»: decorative (the Order page names them). */
    .order-row__stickers {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      margin-block-start: 2px;
    }

    .order-row__sticker {
      display: inline-grid;
    }

    .order-row__sticker :global(.sticker-image) {
      --sticker-image-size: 2rem;
    }

    .order-row__more {
      color: var(--color-text-soft);
      font-size: var(--text-sm);
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .order-row__chevron {
      display: inline-grid;
      color: var(--color-text-soft);
    }

    .order-row__chevron :global(.icon) {
      inline-size: 1.25rem;
      block-size: 1.25rem;
    }
  }
</style>
