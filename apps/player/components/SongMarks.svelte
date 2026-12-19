<script lang="ts">
  import { untrack } from 'svelte';
  import { nearby } from '../device/nearby.ts';
  import { markName } from '../logic/marks-identity.ts';
  import { songMarkers } from '../logic/markers.ts';
  import { S } from '../strings.ts';
  import CardMark from './CardMark.svelte';

  let { identities, strip = false, initial = true, beatStyle }: {
    identities: readonly number[];
    strip?: boolean;
    initial?: boolean;
    beatStyle: { period: string; delay: string } | null;
  } = $props();

  let near = $state(untrack(() => initial));
  const layout = $derived(songMarkers(identities.length, strip));
  const pulse = $derived(near ? beatStyle : null);
</script>

<span
  use:nearby={(visible) => (near = visible)}
  class="song-marks {strip ? 'reel__marks' : 'song-list__marks'}"
  role="img"
  aria-label={S.onCards(identities.map((n) => S.markLabel(markName(n))))}
  style:width="{layout.width}px"
  style:height="{layout.height}px"
  style:--mark-size="{layout.size}px"
  data-beat={pulse ? '' : undefined}
  style:--beat-period={pulse?.period}
  style:--beat-delay={pulse?.delay}
>
  {#if near}
    {#each identities as identity, i (i)}
      <span class="song-marks__icon {strip ? 'reel__mark' : 'song-list__mark'}" data-bob style:left="{layout.spots[i]?.left}px" style:top="{layout.spots[i]?.top}px">
        <CardMark {identity} decorative />
      </span>
    {/each}
  {/if}
</span>
