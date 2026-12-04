<script lang="ts">
  // The live order pill's leading piece (UX.md § 5.2; logic/pill.ts): the line's sticker (the menu's own art) on a paper
  // disc. Handed over, a solid green disc with a white ✓ takes its place; cancelled or expired, a red one with a ✕ (no
  // see-through overlay since 4 Dec). The order's progress is the pill's
  // own fill and its panning stripes (the user, 4 Dec: "the animated crcle on the product image is a good idea, but i
  // dont like execution"), so the disc has no ring. Its size is its box's (`--pill-sticker-disc`, 64 px by default): the
  // pill scales it (a 33 → 47 px sticker in the alert's grow). Decorative: the pill's words say all of it.
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import type { PillView } from '../logic/pill.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  let { view }: { view: Pick<PillView, 'sticker' | 'stickerKey' | 'mark'> } = $props();
</script>

<span class="pill-sticker" data-mark={view.mark ?? undefined} aria-hidden="true">
  <StickerImage src={stickerSrc(view.sticker)} size="xs" tilt={stickerTilt(view.stickerKey)} loading="eager" class="pill-sticker__art" />
  {#if view.mark}
    <span class="pill-sticker__mark"><Icon name={view.mark} alone /></span>
  {/if}
</span>

<style>
  @layer app {
  .pill-sticker {
    --pill-sticker-disc: 64px;
    position: relative;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: var(--pill-sticker-disc);
    height: var(--pill-sticker-disc);
    border: 2px solid var(--color-ink);
    border-radius: 50%;
    background: var(--color-snow);
  }

  /* The sticker: three quarters of the disc (47 px in the alert's 64 px disc, 33 px in the compact pill). */
  .pill-sticker :global(.pill-sticker__art) {
    --sticker-image-size: calc(var(--pill-sticker-disc) * 0.74);
    --sticker-image-drop: 1px;
    --sticker-image-blur: 2px;
    grid-area: 1 / 1;
  }

  /* ✓ (all of it handed over) or ✕ (cancelled, expired): the icon takes the sticker's place in a solid disc, the
     paper disc's own size and ink outline, with its 3D edge (R2): green with a white ✓, the error red with a white ✕
     (a ✗'s colour everywhere, U175). No see-through layer over the sticker any more (the user, 4 Dec: "i dont like how
     it looks because it has transparency"); a badge on the sticker's corner was the other look tried, too small to read
     at the compact pill's 44 px. */
  .pill-sticker[data-mark] :global(.pill-sticker__art) {
    visibility: hidden;
  }

  .pill-sticker__mark {
    position: absolute;
    inset: -2px;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    border: 2px solid var(--color-ink);
    border-radius: 50%;
    background: var(--color-green);
    box-shadow: inset 0 calc(var(--pill-sticker-disc) * -0.07) 0 var(--color-green-edge);
    color: var(--color-snow);
    font-size: calc(var(--pill-sticker-disc) * 0.5);
  }

  .pill-sticker[data-mark='close'] .pill-sticker__mark {
    background: var(--color-red);
    box-shadow: inset 0 calc(var(--pill-sticker-disc) * -0.07) 0 var(--color-red-edge);
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .pill-sticker__mark {
      animation: pill-sticker-stamp 260ms var(--ease-bounce) backwards;
    }
  }

  /* The mark stamps once as it comes. */
  @keyframes pill-sticker-stamp {
    from {
      scale: 2;
      rotate: -12deg;
      opacity: 0;
    }
  }
  }
</style>
