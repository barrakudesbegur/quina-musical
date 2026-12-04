<script lang="ts">
  // The drawers' order banner (UX.md § 5.2): an order is ready (or on its way) while a drawer covers the home, so the
  // top drawer says it under its title (the Sheet's `banner` slot). Information, not a button (the user, 3 Dec: "this
  // is a alert/banner not a clickable button"): flat, a Notice's look (no 3D edge, no press), tinted green with a green
  // leading edge; the line's sticker on its paper disc, «Comanda 23 · Llest: Birra», the sub-line in the soft colour,
  // and one action at its end, the text link «Veure ›» (named «Veure la comanda 23»), which closes the drawers over it
  // and opens the bar drawer on that order. The banner itself takes no taps and no focus, and isn't a live region (the
  // app's status region speaks). It never mounts on that order's own page (store.viewing). Its words: logic/pill.ts
  // bannerView.
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import type { BannerView } from '../logic/pill.ts';
  import { SHELL_O as O } from '../strings-shell.ts';
  import PillSticker from './PillSticker.svelte';

  let { banner, onopen }: { banner: BannerView; onopen: () => void } = $props();
</script>

<div class="order-banner" data-color="green" data-testid="order-banner">
  <span class="order-banner__sticker"><PillSticker view={banner.view} /></span>
  <span class="order-banner__words">
    <span class="order-banner__title">{banner.title}</span>
    <span class="order-banner__sub">{banner.sub}</span>
  </span>
  <TextLink class="order-banner__see" color="green" label="{O.bannerSeeShort} ›" aria-label={banner.link} onclick={onopen} />
</div>

<style>
  @layer app {
  /* A Notice's subtle fill (E4): the palette's tint, an outline in its dark edge, and a 4 px leading edge in the colour
     itself; no drop, no 3D edge, no press. */
  .order-banner {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-1) var(--space-2) var(--space-3);
    border: var(--line-width) solid var(--palette-edge);
    border-inline-start-width: 4px;
    border-inline-start-color: var(--palette-solid);
    border-radius: var(--radius-md);
    background: var(--palette-subtle, var(--color-snow));
    color: var(--color-ink);
  }

  .order-banner__sticker {
    display: grid;
  }

  /* A 40 px sticker on its 54 px disc. */
  .order-banner__sticker :global(.pill-sticker) {
    --pill-sticker-disc: 3.375rem;
  }

  .order-banner__words {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .order-banner__title {
    font-size: var(--text-md);
    font-weight: var(--font-weight-strong);
    line-height: 1.15;
    text-wrap: balance;
  }

  .order-banner__sub {
    font-size: var(--text-sm);
    font-weight: 700;
    line-height: 1.2;
    color: var(--palette-fg-paper, var(--color-ink));
    text-wrap: pretty;
  }

  /* The link keeps the floor's hit height; its words stay on one line. */
  .order-banner :global(.order-banner__see) {
    --palette-fg: var(--palette-edge);
    white-space: nowrap;
    padding-inline: var(--space-2);
  }
  }
</style>
