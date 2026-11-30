<!--
  The projector's own SongTile and Ring, as the stage draws them (/ds/?density=projector): the last three's tiles
  (apps/stage/render/parts.ts SongTile, `.stage-tile`: F62's bigger title and artist, fitted to one line or two at the
  floor, D344) at the row's tile widths on the narrowest and a wide screen, a long title, a single long word and a missing
  cover among them; and the Break's countdown, the bare Ring (ring-dom.ts, `.interval__ring`) at F69's × 1.31, its
  minutes and «ARA». The stage's CSS for them is lifted from stage.css (stage-garland.ts). Captions in English.
-->
<script lang="ts">
  import { SongTile } from '../../stage/render/parts.ts';
  import { RingElement } from '../../../packages/ui/components/ring-dom.ts';
  import { FIXTURE_SONGS } from '../../../packages/ui/fixtures/states.ts';
  import { STAGE_ROOT_CLASS } from '../stage-garland.ts';

  /** The row's tile at 4:3 (1440 px box: 425 px) and at 16:9 (1920 px box: 585 px). */
  const WIDTHS = [425, 585] as const;
  const SONGS = [
    { songId: 7, note: 'short' },
    { songId: 1, note: 'long: one line, shrunk, or two at the floor' },
    { songId: 60, note: 'one long word: under the floor at 4:3, never broken' },
    { songId: 9999, title: 'Busco un centro de gravedad permanente', artist: 'Franco Battiato', note: 'the longest of 2026, its cover missing: the words take its column' },
  ];
  const songOf = (s: (typeof SONGS)[number]) => ({ songId: s.songId, atMs: 0, title: s.title ?? FIXTURE_SONGS[s.songId]?.[0] ?? null, artist: s.artist ?? FIXTURE_SONGS[s.songId]?.[1] ?? null });

  function tile(song: (typeof SONGS)[number]) {
    return (node: HTMLElement) => {
      const t = new SongTile('div');
      node.append(t.root);
      t.set(songOf(song));
      return () => t.root.remove();
    };
  }

  function ring(value: string, unit: string, progress: number, now = false) {
    return (node: HTMLElement) => {
      const r = new RingElement('cyan', 'interval__ring');
      r.setProgress(progress);
      r.setValue(value, unit);
      if (now) r.root.dataset.now = '';
      node.append(r.root);
      return () => r.root.remove();
    };
  }
</script>

<section class="ds-gallery__section" aria-labelledby="s-d5p">
  <h2 id="s-d5p">D5 · SongTile and E1 · Ring on the projector</h2>
  <p class="ds-prose">
    The last three's tiles as the stage draws them (F62): the title from 36 px down to 32, the artist from 26 down to 23, then two
    balanced lines at the floor, never «…» (D344's rule); a missing cover gives its column to the words. The pushed-out tile leaves to the
    right with the row's slide (F71, ANIMATIONS.md <code>spin</code>).
  </p>
  {#each WIDTHS as width (width)}
    <h3>The row's tile at {width} px ({width === 425 ? '4:3, the narrowest' : '16:9'})</h3>
    <div class="ds-gallery__grid ds-pt__grid {STAGE_ROOT_CLASS}">
      {#each SONGS as song (song.songId)}
        <figure class="ds-pt__cell" style:inline-size="{width}px">
          <div {@attach tile(song)}></div>
          <figcaption>{song.note}</figcaption>
        </figure>
      {/each}
    </div>
  {/each}
  <h3>The Break's countdown (F69: × 1.31, 440 px)</h3>
  <div class="ds-gallery__grid ds-pt__grid {STAGE_ROOT_CLASS}">
    <figure class="ds-pt__cell"><div {@attach ring('3', 'min', 0.6)}></div><figcaption>minutes: 223 px</figcaption></figure>
    <figure class="ds-pt__cell"><div {@attach ring('Ara', '', 0, true)}></div><figcaption>«ARA» at the end: 147 px, breathing</figcaption></figure>
  </div>
</section>

<style>
  @layer app {
  .ds-pt__grid {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: var(--space-6);
  }

  .ds-pt__cell {
    margin: 0;
    max-inline-size: 100%;
    overflow-x: auto;
  }

  .ds-pt__cell figcaption {
    margin-block-start: var(--space-2);
    font-size: var(--text-sm);
  }
  }
</style>
