<script lang="ts">
  // The phone after the night (scene `after`), in place of the home: only the sponsors (the user, 5 Dec: "Remove the
  // end-of-night summary on the player app. he should simply see the sponsors when it ends"). «Gràcies als
  // col·laboradors» and every sponsor's sticker in the Break's centred grid (D343 (b)); a tap opens one larger
  // (SponsorList). No drum, no Historial | Cartrons, no «+ Cartró», no prizes or winners (they stay in Info › Premis).
  // The garland, the header and the corners stay. Motion: the page fades in as the Break's page does (`break-page`).
  import { onMount } from 'svelte';
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import { S } from '../strings.ts';

  let { sponsors }: { sponsors: readonly SponsorLogo[] } = $props();
  const uid = $props.id();
  let root: HTMLElement | undefined = $state();

  // The page starts at its top; nothing floats over it (no «+ Cartró», no card hint, no corner notes).
  onMount(() => {
    root?.closest<HTMLElement>('.player__scroll')?.scrollTo({ top: 0, behavior: 'instant' });
    homeUi.addShare = 0;
    homeUi.following = false;
    homeUi.hint = null;
    homeUi.pick = null;
    homeUi.notes = false;
  });
</script>

<section class="end" bind:this={root} aria-labelledby="{uid}-title" data-testid="end-page">
  <h2 class="end__title" id="{uid}-title">{S.thanksSponsors}</h2>
  {#if sponsors.length}<SponsorList {sponsors} label={S.thanksSponsors} layout="grid" />{/if}
</section>
