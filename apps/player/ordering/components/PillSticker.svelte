<script lang="ts">
  // The live order pill's leading piece (UX.md § 5.2; logic/pill.ts): the line's sticker (the menu's own art) on a paper
  // disc, in a status ring with one segment per line still to come: solid green for ready or on its way, running
  // orange dashes for being made (OrderCard's and CardCell's look), uniform gaps between them. Handed over, the
  // sticker fades under a green ✓; cancelled, under a slate ✕. Its size is its box's (`--pill-sticker-disc`, 64 px by
  // default): the home's pill scales it (a 25 → 47 px sticker in the alert's grow), the drawers' banner draws it at 48.
  // Decorative: the pill's or the banner's words say all of it.
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import StickerImage from '../../../../packages/ui/components/StickerImage.svelte';
  import type { PillView, RingSegment } from '../logic/pill.ts';
  import { stickerSrc, stickerTilt } from './sticker.ts';

  let { view }: { view: Pick<PillView, 'sticker' | 'stickerKey' | 'ring' | 'mark'> } = $props();

  /** The ring's radius in the 60-unit box: inside the disc's ink outline, outside the sticker. */
  const R = 26;

  /** An arc of the ring, clockwise from the top (`from`, `to`: shares of the circle). */
  function arc(segment: RingSegment): string {
    const point = (share: number): string => {
      const angle = share * 2 * Math.PI - Math.PI / 2;
      return `${(30 + R * Math.cos(angle)).toFixed(2)} ${(30 + R * Math.sin(angle)).toFixed(2)}`;
    };
    const large = segment.to - segment.from > 0.5 ? 1 : 0;
    return `M ${point(segment.from)} A ${String(R)} ${String(R)} 0 ${String(large)} 1 ${point(segment.to)}`;
  }
</script>

<span class="pill-sticker" data-mark={view.mark ?? undefined} aria-hidden="true">
  <StickerImage src={stickerSrc(view.sticker)} size="xs" tilt={stickerTilt(view.stickerKey)} loading="eager" class="pill-sticker__art" />
  {#if view.ring.length > 0}
    <svg class="pill-sticker__ring" viewBox="0 0 60 60" focusable="false">
      {#each view.ring as segment, i (i)}
        {#if segment.from === 0 && segment.to === 1}
          <circle cx="30" cy="30" r={R} data-stage={segment.stage} />
        {:else}
          <path d={arc(segment)} data-stage={segment.stage} />
        {/if}
      {/each}
    </svg>
  {/if}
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

  /* The sticker: three quarters of the disc (47 px in the alert's 64 px disc, 25 px in the compact pill), inside the
     ring. */
  .pill-sticker :global(.pill-sticker__art) {
    --sticker-image-size: calc(var(--pill-sticker-disc) * 0.74);
    --sticker-image-drop: 1px;
    --sticker-image-blur: 2px;
    grid-area: 1 / 1;
    transition: opacity 300ms var(--ease-out);
  }

  .pill-sticker[data-mark] :global(.pill-sticker__art) {
    opacity: 0.4;
  }

  .pill-sticker__ring {
    position: absolute;
    inset: -2px;
    width: calc(100% + 4px);
    height: calc(100% + 4px);
    overflow: visible;
    pointer-events: none;
  }

  .pill-sticker__ring :is(circle, path) {
    fill: none;
    stroke-width: 3.5;
    stroke-linecap: butt;
  }

  .pill-sticker__ring [data-stage='done'] {
    stroke: var(--color-green);
  }

  /* Being made: CardCell's running orange dashes (`corner-live`), still under reduced motion. */
  .pill-sticker__ring [data-stage='making'] {
    stroke: var(--color-orange);
    stroke-dasharray: 5 3.5;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.player[data-motion='full']) .pill-sticker__ring [data-stage='making'] {
      animation: pill-sticker-run 1.6s linear infinite;
    }
  }

  @keyframes pill-sticker-run {
    to {
      stroke-dashoffset: -8.5;
    }
  }

  /* ✓ (handed over) or ✕ (cancelled) over the faded sticker: a disc over half the paper's, centred, its icon bold. */
  .pill-sticker__mark {
    grid-area: 1 / 1;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: calc(var(--pill-sticker-disc) * 0.56);
    height: calc(var(--pill-sticker-disc) * 0.56);
    border: 3px solid var(--color-ink);
    border-radius: 50%;
    background: var(--color-green);
    color: var(--color-snow);
    font-size: calc(var(--pill-sticker-disc) * 0.34);
  }

  .pill-sticker[data-mark='close'] .pill-sticker__mark {
    background: var(--color-slate);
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
