<script lang="ts">
  import { FADER_SCALE, MUTE, faderDb } from '../logic/volumes.ts';
  import { volumePercent } from '@quina/protocol';
  import { onDestroy } from 'svelte';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';
  import Slider from '../../../packages/ui/components/Slider.svelte';
  import { spotifyDefaults, spotifyMax, type SpotifyLevel } from '../../show/night/spotify/types.ts';

  let { level = 'volume' }: { level?: SpotifyLevel } = $props();
  const player = getConsole().spotify;
  const control = $derived(player[level]);
  const label = $derived(level === 'volume' ? 'Spotify' : 'Ajust local');
  // The Spotify receiver uses linear gain. The local filler uses the mixer taper.
  const db = (v: number) => level === 'volume' && v > 0 ? Math.max(MUTE + 1, Math.round(20 * Math.log10(v / 100))) : faderDb(v);
  const initial = $derived(db(spotifyDefaults[level]));
  const percent = (v: number) => v <= MUTE ? 0 : level === 'volume' ? 100 * 10 ** (v / 20) : volumePercent(v);
  onDestroy(() => control.flush());
</script>

<Slider disabled={!player.controllable} class="volume" {label} min={MUTE} scale={FADER_SCALE}
  hint={level === 'volume' ? S.volumes.spotify : S.volumes.spotifyBackground}
  value={db(control.draft ?? player.view?.[level] ?? spotifyDefaults[level])} defaultValue={initial} max={db(spotifyMax[level])}
  format={S.volumes.value} description={S.volumes.defaultValue(initial)}
  lessLabel={S.volumes.less(label)} moreLabel={S.volumes.more(label)}
  oninput={value => control.set(percent(value))} onchange={() => control.flush()} />
