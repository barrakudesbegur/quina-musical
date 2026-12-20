<script lang="ts">
  import { onDestroy } from 'svelte';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';
  import Slider from '../../../packages/ui/components/Slider.svelte';
  import { spotifyDefaults, spotifyMax, type SpotifyLevel } from '../../show/night/spotify/types.ts';

  let { level = 'volume' }: { level?: SpotifyLevel } = $props();
  const player = getConsole().spotify;
  const control = $derived(player[level]);
  const label = $derived(level === 'volume' ? 'Spotify' : 'Música de fons local');
  const initial = $derived(spotifyDefaults[level]);
  onDestroy(() => control.flush());
</script>

<Slider disabled={!player.controllable} class="volume" {label} value={control.draft ?? player.view?.[level] ?? initial} defaultValue={initial} max={spotifyMax[level]}
  format={S.volumes.value} description={S.volumes.defaultValue(initial)}
  lessLabel={S.volumes.less(label)} moreLabel={S.volumes.more(label)}
  oninput={value => control.set(value)} onchange={() => control.flush()} />
