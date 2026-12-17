<script lang="ts">
  // The phone after the night (scene `after`), in place of the home: only the sponsors (the user, 5 Dec: "Remove the
  // end-of-night summary on the player app. he should simply see the sponsors when it ends"). «Gràcies als
  // col·laboradors» and every sponsor's sticker in the Break's centred flow (D343 (b)); a tap opens one larger. No drum,
  // no Historial | Cartrons, no «+ Cartró», no prizes or winners (they stay in Info › Premis). The garland, the header
  // and the corners stay. The stickers drift up by themselves in an endless list the player can scroll and fling either
  // way (the user, 17 Dec; SponsorLoop, ANIMATIONS.md › `logo-drift`), passing under the header and the title, which stay
  // where they are; with reduced motion, the plain list, and the whole page scrolls. Motion: the page fades in as the
  // Break's page does (`break-page`).
  import { onMount } from 'svelte';
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import SponsorLoop from '../../../packages/ui/components/SponsorLoop.svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import { S } from '../strings.ts';

  let {
    sponsors,
    reduced = false,
    covered = false,
  }: {
    sponsors: readonly SponsorLogo[];
    /** The phone's reduced motion (or Data Saver): no drift and no loop. */
    reduced?: boolean;
    /** A drawer covers the page: the drift waits. */
    covered?: boolean;
  } = $props();
  const uid = $props.id();
  let root: HTMLElement | undefined = $state();
  let title: HTMLElement | undefined = $state();
  /** Where the title ends, px from the top of the screen: the stickers fade out under it. */
  let titleEnd = $state(0);

  // The page starts at its top; nothing floats over it (no «+ Cartró», no card hint, no corner notes).
  onMount(() => {
    root?.closest<HTMLElement>('.player__scroll')?.scrollTo({ top: 0, behavior: 'instant' });
    homeUi.addShare = 0;
    homeUi.following = false;
    homeUi.hint = null;
    homeUi.pick = null;
    homeUi.notes = false;
  });

  // The page takes the height its header and any notice leave it, so it is resized whenever one of them moves the title.
  $effect(() => {
    if (!root || !title || reduced) return;
    const page = root;
    const words = title;
    const observer = new ResizeObserver(() => {
      const box = page.closest('.player__scroll');
      titleEnd = words.getBoundingClientRect().bottom - (box?.getBoundingClientRect().top ?? 0) + (box?.scrollTop ?? 0);
    });
    observer.observe(page);
    observer.observe(words);
    return () => observer.disconnect();
  });
</script>

<section class="end" data-endless={!reduced || undefined} bind:this={root} aria-labelledby="{uid}-title" data-testid="end-page" style:--end-title-end="{titleEnd}px">
  <h2 class="end__title" id="{uid}-title" bind:this={title}>{S.thanksSponsors}</h2>
  {#if sponsors.length && reduced}
    <SponsorList {sponsors} label={S.thanksSponsors} layout="grid" />
  {:else if sponsors.length && titleEnd > 0}
    <SponsorLoop {sponsors} label={S.thanksSponsors} drift={PLAYER_CONFIG.endLogos} still={covered} />
  {/if}
</section>
