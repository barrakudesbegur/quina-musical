<script lang="ts">
  // The drawers' order banner (UX.md § 5.2): an order is ready (or on its way) while a drawer covers the home, so the
  // top drawer says it under its title (the Sheet's `banner` slot). Information, not a button (the user, 3 Dec: "this
  // is a alert/banner not a clickable button"), drawn by the design system's Notice (E4): a subtle green box, one even
  // outline (5 Dec, the user: "the banner has different border colors on each side. it looks as if it was a unstyled
  // html button … that banner needs to be redesigned to have vetter information hyerarchy and layout"). Its order's
  // number on a green NumberDisc first; then the one thing to do or to expect, big («Passa a la barra i digues el 23»,
  // «Arriba a la taula B3»); what it's about quieter under it («Llest: Estrelles i Patates Ruedas»); and one action,
  // the text link «Veure ›» (named «Veure la comanda 23»), which closes the drawers over it and opens the bar drawer on
  // that order. The banner itself takes no taps and no focus, and isn't a live region (the app's status region
  // speaks). It never mounts on that order's own page (store.viewing). Its words: logic/pill.ts bannerView.
  import NumberDisc from '../../../../packages/ui/components/NumberDisc.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import type { BannerView } from '../logic/pill.ts';
  import { SHELL_O as O } from '../strings-shell.ts';

  let { banner, onopen }: { banner: BannerView; onopen: () => void } = $props();
</script>

<Notice layout="box" color={banner.color} fill="subtle" live="off" text={banner.text} sub={banner.sub} class="order-banner" data-testid="order-banner">
  {#snippet leading()}<NumberDisc value={banner.number} color={banner.color} size="s" />{/snippet}
  {#snippet trailing()}<TextLink class="order-banner__see" color="green" label="{O.bannerSeeShort} ›" aria-label={banner.link} onclick={onopen} />{/snippet}
</Notice>

<style>
  @layer app {
    /* The thing to do is the banner's headline: a step bigger than a box's text. */
    :global(.order-banner) {
      --notice-text: var(--text-lg);
      --notice-gap: var(--space-3);
      padding-inline-end: var(--space-1);
      line-height: 1.15;
    }

    /* The link keeps the floor's hit height; its words stay on one line, in the colour's dark text shade. */
    :global(.order-banner .order-banner__see) {
      --palette-fg: var(--palette-edge);
      flex: none;
      white-space: nowrap;
      padding-inline: var(--space-2);
    }
  }
</style>
