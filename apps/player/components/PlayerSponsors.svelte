<script lang="ts">
  import SponsorList from '../../../packages/ui/components/SponsorList.svelte';
  import SponsorLoop from '../../../packages/ui/components/SponsorLoop.svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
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

  // Draw once per sponsor per visit. A new copy of the plan or a switch to reduced motion
  // keeps the same neighbours. The event's plan and the order of prizes stay untouched.
  const ranks = new Map<string, number>();
  function rank({ name, logo }: SponsorLogo): number {
    const key = `${name}|${logo}`;
    const value = ranks.get(key) ?? Math.random();
    ranks.set(key, value);
    return value;
  }
  const ordered = $derived([...sponsors].sort((a, b) => rank(a) - rank(b)));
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
  .player-sponsors {
    position: relative;
    height: clamp(13rem, 36dvh, 24rem);
    mask-image: linear-gradient(transparent, black 1rem, black calc(100% - 1rem), transparent);
  }
</style>
