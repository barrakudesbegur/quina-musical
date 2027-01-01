<!--
  Now playing: the cover, title and artist, and the ring that shows what happens next (NowRing, from
  logic/now-ring.ts): the auto-advance countdown, a Spin, a Suspense, "press Següent", or why the show waits.
  No chip under the artist says that state again (the questions page's Q30, the user's note: "Remove the chip. the play
  status already shows that it is in parlem. Do the same for other states that are already in the play status"): the
  ring shows every one, and a Hold's time is in its button's corner. No line names
  who started the last Spin (the user's F15, 29 Nov: it was useless, and read «automàtic» for their own presses). While Hold music (or a failed Check's error music)
  plays instead of the song, the panel names that music instead: its fail song by its name and cover once the room hears it
  (F77), else by its kind. While a throw song plays with no song and no playlist
  under it (at the doors, D138: IntervalMusic names it when a playlist plays), the panel names the throw song, with its
  chip over the title and its cover (F48), as IntervalMusic does in a break. «Ara sona» isn't drawn (F16): it only names the region.
-->
<script lang="ts">
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { nowRing } from '../logic/now-ring.ts';
  import { holdMusicNamed, musicBed, soloThrow } from '../logic/now-line.ts';
  import { S } from '../strings.ts';
  import SongTile from '../../../packages/ui/components/SongTile.svelte';
  import Ring from '../../../packages/ui/components/Ring.svelte';
  import NowRing from './NowRing.svelte';
  import ThrowChip from './ThrowChip.svelte';
  import { registerMorphRoot } from '../morph.ts';

  const model = getConsole();
  let root = $state<HTMLElement | null>(null);
  $effect(() => {
    registerMorphRoot('now', root);
    return () => registerMorphRoot('now', null);
  });
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const ring = $derived(snap ? nowRing({ state: snap, flow: model.show.flow, nowMs: model.show.now, lastSec: CONSOLE.ringLastSec }) : null);
  /** The music playing instead of the song, if any. */
  const music = $derived(!ring?.holdMusic ? null : ring.state === 'checkFailed' ? 'error' : ring.state === 'paused' ? 'pause' : 'hold');
  /** That music's fail song by its name and cover once the room hears it (F77); until then by its kind. */
  const named = $derived(snap ? holdMusicNamed(snap, music) : null);
  /** A throw song playing on its own (no song, no music instead, no playlist under it: IntervalMusic names that one). */
  const thrown = $derived(snap ? soloThrow(snap, music) : null);
  /** A Celebration's own music once its song has gone, in its Celebration or still playing after it (a cancelled Spin
   *  brings it back, D367): the Winning song (named as the song), or the victory track (by its name and cover once
   *  the engine says which; until then «Música de celebració»). In a round's Shuffle, the intro's track, which plays on. */
  const bed = $derived(snap && !music ? musicBed(snap, model.catalog) : null);
  const song = $derived(snap?.current ?? (bed?.kind === 'song' || bed?.kind === 'playlist' ? bed : null));
</script>

{#if snap && ring}
  {@const name = music ? (named?.title ?? (music === 'error' ? S.nowPlaying.errorMusic : music === 'pause' ? S.intervalMusic.sets.pausa : S.nowPlaying.holdMusic)) : bed?.kind === 'music' ? S.celebration.music : (song?.title ?? thrown?.title ?? S.nowPlaying.nothing)}
  <section bind:this={root} class="panel now-playing" data-testid="now-playing" data-song-id={snap.current?.songId ?? ''} data-state={snap.status} data-ring-state={ring.state} aria-labelledby="{uid}-title">
    <!-- The design system's SongTile, `feature` (D5): a long title stops at two lines (#81). Hold or error music shows
         the note on its tile instead of a cover. -->
    <SongTile
      layout="feature"
      class="now-playing__tile"
      songId={music || !song || !('songId' in song) ? null : song.songId}
      cover={named ? named.cover : bed?.kind === 'playlist' ? bed.cover : (thrown?.cover ?? null)}
      title={name}
      artist={music ? (named?.artist ?? null) : (song?.artist ?? thrown?.artist ?? null)}
      morph={!music && snap.current !== null}
      data-music={music ?? undefined}
      data-throw={thrown ? 'playing' : undefined}
    >
      {#snippet head()}
        <!-- No visible «Ara sona» (the user's F16, 29 Nov): the heading only names the region for a screen reader; a
             throw song's chip still shows. -->
        {#if thrown}
          <h2 class="panel__label" id="{uid}-title"><span class="visually-hidden">{S.nowPlaying.title}</span><ThrowChip song={thrown.song} /></h2>
        {:else}
          <h2 class="visually-hidden" id="{uid}-title">{S.nowPlaying.title}</h2>
        {/if}
      {/snippet}
      {#snippet trailing()}
        <div class="now-playing__ring">
          {#if model.stale}
            <Ring arc="none" color="slate" face="number" value="–" label={S.offline.timer} />
          {:else}
            <NowRing view={ring} />
          {/if}
        </div>
      {/snippet}
    </SongTile>
  </section>
{/if}
