<script lang="ts">
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import SponsorLoop from '../../../packages/ui/components/SponsorLoop.svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
  import { seededOrder } from '../../../packages/ui/components/sticker-wall.ts';
  import { PLAYER_CONFIG } from '../config.ts';

  let {
    sponsors,
    label,
    reduced,
    covered,
    fullscreen = false,
  }: {
    sponsors: readonly SponsorLogo[];
    label: string;
    reduced: boolean;
    covered: boolean;
    fullscreen?: boolean;
  } = $props();

  // One shuffle per visit, stable across feed refreshes and motion preference changes.
  const seed = String(Math.random());
  const ordered = $derived(seededOrder(sponsors, seed));
</script>

{#snippet loop()}
  <SponsorLoop sponsors={ordered} {label} drift={PLAYER_CONFIG.endLogos} still={covered} />
{/snippet}

{#if reduced}
  <SponsorList sponsors={ordered} {label} />
{:else if fullscreen}
  {@render loop()}
{:else}
  <div class="player-sponsors">{@render loop()}</div>
{/if}

<style>
  @layer app {
    .player-sponsors {
      position: relative;
      flex-grow: 1;
      /* Keep a usable area above the controls even when the page itself has to scroll. */
      min-block-size: calc(13rem + var(--home-fade-bottom, 0px));
      mask-image: linear-gradient(transparent, black 1rem);
    }

    .player-sponsors > :global(.sponsor-loop) {
      --sponsor-loop-bottom: var(--home-fade-bottom, 0px);
    }
  }
</style>
