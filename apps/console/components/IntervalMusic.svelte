<!--
  The playlist of the breaks, Pausa or the end while it plays (its «Ara sona» names the region, undrawn: F16) (state.intervalMusic): in the Interval,
  while a round is introduced and shuffled, after the Game, and in play until the first Spin. It opens the left column
  (D196), drawn like NowPlaying (the Consola-Llancament-Tempesta board): the track's cover (F23; the music tile when it
  has none), its title and its artist, each on one line, cut with an ellipsis (the user's F49, 30 Nov: no line saying
  which music and which track any more), and «Salta la cançó» (the engine hands over on the next downbeat).
  The volumes are in the menu (VolumeSliders, D139).
  While a throw song plays over it («Llançament» or «Tempesta», D138, D151), the panel names that song, with its chip
  starting the artist's line (in that line's height, so the panel doesn't grow) and its cover (F48: Flying Free's,
  `throwSong.cover`); when it ends or a tap stops it, the track underneath shows again.
  In a break (the Interval scene), a picker of which set plays (D228, `intervalSet`): «Descans | Pausa», the
  SegmentedControl (B2, BREAK_SET_OPTIONS, size s) showing the engine's `intervalMusic.set`; each break starts on the
  breaks' own. «Salta la cançó» is a plain button at its right (F49: "salta canco can be just a button, and at the right
  of the pool selector, not over it"), in the DS's busy look (held down, its three dots stepping) from the press until
  the new track takes over (its `sinceMs` changes), or CONSOLE.intervalSkipBusyMs at most. The cover crossfades when the
  track (or the throw song) changes. Motion: ANIMATIONS.md › break-set-pick, music-skip, music-cover-swap.
  Layout: the song keeps a usable width (10rem); where the picker and the skip don't fit beside it (the tablet's
  1180 × 820), the two go together to a row of their own under the song, the skip still at the picker's right; on a
  narrow panel (a phone) that row runs under the cover too. Nothing in the panel moves while it plays: the skip keeps
  its busy dots' room (not on a phone, which has none to spare), and its place while a throw song hides it.
-->
<script lang="ts">
  import { fade } from 'svelte/transition';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { ACTIONS, BREAK_SET_OPTIONS } from '../actions.ts';
  import { isBreakSet } from '../logic/scene.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { S } from '../strings.ts';
  import Cover from './Cover.svelte';
  import Icon from './Icon.svelte';
  import ThrowChip from './ThrowChip.svelte';

  const model = getConsole();
  const uid = $props.id();
  const music = $derived(model.show.state?.intervalMusic ?? null);
  const track = $derived(music?.track ?? null);
  const thrown = $derived(model.show.state?.throwSong ?? null);
  const playingThrow = $derived(thrown?.playing ? thrown : null);
  /** The Descans' picker: in a break, while one of its two sets plays. */
  const pickable = $derived(model.show.flow.scene === 'interval' && music !== null && isBreakSet(music.set));
  /** The picture on show, and what it belongs to: a new one crossfades in (music-cover-swap). */
  const cover = $derived(playingThrow ? { key: `throw:${playingThrow.song}`, src: playingThrow.cover } : { key: track ? `track:${track.sinceMs}` : 'none', src: track?.cover ?? null });

  /** «Salta la cançó» pressed: the track it skips (its start) and when; busy until another takes over. */
  let skipFrom = $state<{ sinceMs: number; atMs: number } | null>(null);
  const skipping = $derived(skipFrom !== null && track !== null && track.sinceMs === skipFrom.sinceMs && model.show.now - skipFrom.atMs < CONSOLE.intervalSkipBusyMs);

  function skip(): void {
    if (skipping || !track) return;
    if (model.act('intervalSkip')) skipFrom = { sinceMs: track.sinceMs, atMs: model.show.now };
  }
</script>

{#if music}
  <section class="panel now-playing interval-music" aria-labelledby="{uid}-title" data-set={music.set} data-throw={thrown ? (thrown.playing ? 'playing' : 'stopped') : undefined}>
    <span class="interval-music__covers" data-anim="music-cover-swap">
      {#key cover.key}
        <span class="interval-music__cover" in:fade={{ duration: CONSOLE.coverSwapMs }} out:fade={{ duration: CONSOLE.coverSwapMs }}>
          {#if cover.src}
            <Cover songId={null} src={cover.src} size="md" />
          {:else}
            <span class="cover cover--md cover--missing interval-music__tile" aria-hidden="true"><Icon name="music" alone /></span>
          {/if}
        </span>
      {/key}
    </span>
    <div class="interval-music__body">
      <div class="now-playing__song">
        <h2 class="visually-hidden" id="{uid}-title">{S.intervalMusic.title}</h2>
        {#if playingThrow}
          <p class="now-playing__name interval-music__line">{playingThrow.title}</p>
          <p class="now-playing__artist interval-music__line"><ThrowChip song={playingThrow.song} />{playingThrow.artist ?? ''}</p>
        {:else if track}
          <p class="now-playing__name interval-music__line">{track.title}</p>
          {#if track.artist}<p class="now-playing__artist interval-music__line">{track.artist}</p>{/if}
        {:else}
          <p class="interval-music__waiting">{S.intervalMusic.waiting}</p>
        {/if}
      </div>
      <div class="interval-music__side">
        {#if pickable && isBreakSet(music.set)}
          <SegmentedControl
            size="s"
            label={S.intervalMusic.pick}
            options={BREAK_SET_OPTIONS}
            value={music.set}
            disabled={!model.can('intervalSet')}
            data-testid="break-set"
            onchange={(set) => model.act('intervalSet', { set })}
          />
        {/if}
        <!-- Under a throw song it has nothing to skip: hidden, its place kept, so the row doesn't move -->
        <Button
          {...ACTIONS.intervalSkip}
          class="interval-music__skip"
          busy={skipping}
          data-testid="interval-skip"
          disabled={!model.can('intervalSkip') || !track || playingThrow !== null}
          onclick={skip}
        />
      </div>
    </div>
  </section>
{/if}

<style>
  @layer app {
  /* A container: on a narrow panel (a phone) the body's two parts go into the panel's own rows (below) */
  .interval-music {
    flex-wrap: wrap;
    container-type: inline-size;
  }

  /* The covers on one spot: the old one fades out as the new one fades in (music-cover-swap). */
  .interval-music__covers {
    display: grid;
    flex: none;
  }

  .interval-music__covers > .interval-music__cover {
    grid-area: 1 / 1;
  }

  /* The song and the side share a row while the song keeps 10rem; else the side goes to a row of its own under the
     song (the tablet's 1180 × 820, where the song had 90 px: «Trem…», F49), the skip still at the picker's right */
  .interval-music__body {
    display: flex;
    flex: 1 1 0;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    min-width: 0;
  }

  .interval-music .now-playing__song {
    flex: 1 1 0;
    min-width: 10rem;
  }

  /* A phone: under the song, beside the cover, the side has no room; it takes the panel's width under both */
  @container (inline-size < 30rem) {
    .interval-music__body {
      display: contents;
    }
  }

  /* F49: the title and the artist on one line each, cut with an ellipsis */
  .interval-music__line {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow-wrap: normal;
  }

  /* A throw song's chip starts the artist's line (F48), in the line's height: the panel keeps its height */
  .interval-music__line > :global(.throw-chip) {
    margin-inline-end: 0.4em;
  }

  /* The picker, then «Salta la cançó» at its right (F49), always on one row */
  .interval-music__side {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
  }

  /* As tall as the picker beside it, its words the picker's size (an xs soft Button's label is 0.62 of this) */
  .interval-music__side :global(.interval-music__skip) {
    --button-label-size: 1.45rem;
    --button-icon-size: 1.125rem;
  }

  /* music-skip: the busy dots' room stays while it isn't busy, so a press never widens it (it moved the picker and the
     title about 30 px, twice a skip). The room is the dots' own box (packages/ui/components/button.css › .button__dots:
     three 1em dots and two 0.3em gaps at 0.3 of the label size), after the head's gap as theirs. */
  .interval-music__side :global(.interval-music__skip:not([aria-busy]) .button__head)::after {
    content: '';
    flex: none;
    inline-size: 3.6em;
    font-size: calc(var(--button-label-size) * 0.3);
  }

  /* A phone has no room for it (the picker and the skip already fill the panel): there the dots still widen it */
  @container (inline-size < 30rem) {
    .interval-music__side :global(.interval-music__skip:not([aria-busy]) .button__head)::after {
      content: none;
    }
  }

  /* Under a throw song: hidden, its place kept */
  .interval-music[data-throw='playing'] .interval-music__side :global(.interval-music__skip) {
    visibility: hidden;
  }

  .interval-music__waiting {
    font-size: var(--text-sm);
    font-weight: 800;
    color: var(--color-text-muted);
  }
  }
</style>
