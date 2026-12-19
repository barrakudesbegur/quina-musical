<!--
  The playlist of the breaks, Pausa or the end while it plays (its «Ara sona» names the region, undrawn: F16) (state.intervalMusic): in the Interval,
  while a round is introduced and shuffled, after the Game, and in play until the first Spin. It opens the left column
  (D196), drawn like NowPlaying (the Consola-Llancament-Tempesta board): the track's cover (F23; the music tile when it
  has none), its title and its artist, each on one line, cut with an ellipsis (the user's F49, 30 Nov: no line saying
  which music and which track any more), and the set's ⏮ and ⏭ (the engine hands over on the next downbeat).
  The volumes are in the menu (VolumeSliders, D139).
  While a throw song plays over it («Llançament» or «Tempesta», D138, D151), the panel names that song, with its chip
  starting the artist's line (in that line's height, so the panel doesn't grow) and its cover (F48: Flying Free's,
  `throwSong.cover`); when it ends or a tap stops it, the track underneath shows again. ⏮ and ⏭ have nothing to step
  through then: hidden, their place kept.
  In a break (the Interval scene), a picker of which set plays (D228, `intervalSet`): «Descans | Pausa», the
  SegmentedControl (B2, BREAK_SET_OPTIONS) showing the engine's `intervalMusic.set`; each break starts on the breaks' own.
  ⏮ «Cançó anterior» and ⏭ «Cançó següent» (5 Dec 2026, the user: "add a prev song button? it would have no lavel, just
  the icon, and it disables when there's no prev song. it does a transition, as clicking next does. I want the next
  button to also be just an icon"): IconButtons (`intervalBack`, `intervalSkip`); ⏮ is disabled while the state says no
  track came before (`track.previous`: the first of the set's run). The pressed one shows IconButton's busy look (held
  down, its three dots in its icon's place) from the press until the new track takes over (its `sinceMs` changes), or
  CONSOLE.intervalSkipBusyMs at most; presses of either meanwhile do nothing. The cover crossfades when the track (or the
  throw song) changes. Motion: ANIMATIONS.md › break-set-pick, music-skip, music-cover-swap.
  Layout (5 Dec 2026, the user: "move the song pool selector to the right of the panel, make the selector smaller ...
  and put the prev & next buttons under the selector using same width. cover song height should be the same as
  [selector + next] button height so the panel looks well aligned"): the cover, the song, and a column on the right:
  the picker (size xs: its whole track the console's floor), and under it ⏮ ⏭ side by side, together exactly its width.
  The cover is as tall as that column (the picker, the gap, a button and its hard shadow), so the panel's top and bottom
  edges line up. At the doors and on the end screen there's no picker: the column keeps the buttons on its bottom row,
  at the cover's foot. Where the song would get less than 12rem beside them (a phone), it goes to a row of its own
  under the cover and the column, which then takes the rest of the panel's width. Nothing in the panel moves while it
  plays: the busy dots take an icon's room.
-->
<script lang="ts">
  import CelebrationMusic from './CelebrationMusic.svelte';
  import { songTitleOf } from '../logic/show-data.ts';
  import { fade } from 'svelte/transition';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { BREAK_SET_OPTIONS, ICONS } from '../actions.ts';
  import { isBreakSet } from '../logic/scene.ts';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { S } from '../strings.ts';
  import Cover from './Cover.svelte';
  import Icon from './Icon.svelte';
  import ThrowChip from './ThrowChip.svelte';

  type Step = 'back' | 'skip';

  const model = getConsole();
  const uid = $props.id();
  const music = $derived(model.show.state?.intervalMusic ?? null);
  const track = $derived(music?.track ?? null);
  const win = $derived(model.show.flow.pause ? null : model.show.flow.celebration);
  const songId = $derived(!win || win.music === 'victory' ? null : win.music === 'lastReveal' ? win.lastRevealId ?? win.winningSongId : win.winningSongId);
  const winTitle = $derived(songTitleOf(songId, model.show.state, model.catalog) ?? win?.track?.title ?? S.celebration.music);
  const winArtist = $derived(songId != null
    ? model.catalog?.songs.get(songId)?.artist ?? model.show.state?.landings.find((l) => l.songId === songId)?.artist
    : win?.track?.artist);
  const thrown = $derived(model.show.state?.throwSong ?? null);
  const playingThrow = $derived(thrown?.playing ? thrown : null);
  /** The Descans' picker: in a break, while one of its two sets plays. */
  const pickable = $derived(model.show.flow.scene === 'interval' && music !== null && isBreakSet(music.set));
  /** The picture on show, and what it belongs to: a new one crossfades in (music-cover-swap). */
  const cover = $derived(
    playingThrow
      ? { key: `throw:${playingThrow.song}`, src: playingThrow.cover }
      : win ? { key: `win:${songId ?? winTitle}`, src: win.track?.cover ?? null }
      : { key: track ? `track:${track.sinceMs}` : 'none', src: track?.cover ?? null },
  );

  /** ⏮ or ⏭ pressed: which, the track it leaves (its start) and when; busy until another takes over. */
  let stepFrom = $state<{ step: Step; sinceMs: number; atMs: number } | null>(null);
  const stepping = $derived(
    stepFrom !== null && track !== null && track.sinceMs === stepFrom.sinceMs && model.show.now - stepFrom.atMs < CONSOLE.intervalSkipBusyMs ? stepFrom.step : null,
  );

  function step(to: Step): void {
    if (stepping || !track) return;
    if (model.act(to === 'back' ? 'intervalBack' : 'intervalSkip')) stepFrom = { step: to, sinceMs: track.sinceMs, atMs: model.show.now };
  }
</script>

{#if music || win}
  <section class="panel now-playing interval-music" aria-labelledby="{uid}-title" data-song-id={songId ?? undefined} data-set={win ? 'celebration' : music?.set} data-testid={win ? 'now-playing' : undefined} data-throw={thrown ? (thrown.playing ? 'playing' : 'stopped') : undefined}>
    <div class="interval-music__layout">
      <span class="interval-music__covers" data-anim="music-cover-swap">
        {#key cover.key}
          <span class="interval-music__cover" in:fade={{ duration: CONSOLE.coverSwapMs }} out:fade={{ duration: CONSOLE.coverSwapMs }}>
            {#if !playingThrow && songId !== null}
              <Cover {songId} size="md" />
            {:else if cover.src}
              <Cover songId={null} src={cover.src} size="md" />
            {:else}
              <span class="cover cover--md cover--missing interval-music__tile" aria-hidden="true"><Icon name="music" alone /></span>
            {/if}
          </span>
        {/key}
      </span>
      <div class="now-playing__song interval-music__song">
        <h2 class="visually-hidden" id="{uid}-title">{S.intervalMusic.title}</h2>
        {#if playingThrow}
          <p class="now-playing__name interval-music__line">{playingThrow.title}</p>
          <p class="now-playing__artist interval-music__line"><ThrowChip song={playingThrow.song} />{playingThrow.artist ?? ''}</p>
        {:else if win}
          <p class="now-playing__name interval-music__line">{winTitle}</p>
          {#if winArtist}<p class="now-playing__artist interval-music__line">{winArtist}</p>{/if}
        {:else if track}
          <p class="now-playing__name interval-music__line">{track.title}</p>
          {#if track.artist}<p class="now-playing__artist interval-music__line">{track.artist}</p>{/if}
        {:else}
          <p class="interval-music__waiting">{S.intervalMusic.waiting}</p>
        {/if}
      </div>
      <div class="interval-music__side" data-picker={pickable || undefined}>
        {#if win}
          <CelebrationMusic kind={win.kind} current={win.music} />
        {:else if music}
        {#if pickable && isBreakSet(music.set)}
          <SegmentedControl
            size="xs"
            label={S.intervalMusic.pick}
            options={BREAK_SET_OPTIONS}
            value={music.set}
            disabled={!model.can('intervalSet')}
            data-testid="break-set"
            onchange={(set) => model.act('intervalSet', { set })}
          />
        {/if}
        <div class="interval-music__steps">
          <IconButton
            {...ICONS.intervalBack}
            busy={stepping === 'back'}
            data-testid="interval-back"
            disabled={!model.can('intervalBack') || track?.previous !== true || playingThrow !== null}
            onclick={() => step('back')}
          />
          <IconButton
            {...ICONS.intervalSkip}
            busy={stepping === 'skip'}
            data-testid="interval-skip"
            disabled={!model.can('intervalSkip') || !track || playingThrow !== null}
            onclick={() => step('skip')}
          />
        </div>
        {/if}
      </div>
    </div>
  </section>
{/if}

<style>
  @layer app {
  /* The panel is the container: on a narrow one the song goes under the cover and the column (below) */
  .interval-music {
    container-type: inline-size;
    /* The picker's and each button's height (SegmentedControl xs, IconButton s: the console's floor), the gap between
       them, and the buttons' hard shadow, which the cover reaches down to */
    --music-control: var(--tap-dense, 44px);
    --music-gap: var(--space-2);
    --music-drop: 3px;
    --music-cover: calc(2 * var(--music-control) + var(--music-gap) + var(--music-drop));
  }

  .interval-music[data-set='celebration'] {
    --music-cover: max(7.5rem, calc(3 * var(--tap-dense, 44px)));
  }

  .interval-music__layout {
    display: grid;
    flex: 1 1 auto;
    grid-template-areas: 'cover song side';
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: var(--space-3) var(--space-4);
    min-width: 0;
  }

  /* The covers on one spot, as tall as the column: the old one fades out as the new one fades in (music-cover-swap). */
  .interval-music__covers {
    display: grid;
    grid-area: cover;
    align-self: start;
  }

  .interval-music__covers > .interval-music__cover {
    grid-area: 1 / 1;
  }

  .interval-music__covers :global(.cover) {
    width: var(--music-cover);
    height: var(--music-cover);
  }

  .interval-music__song {
    grid-area: song;
    align-self: center;
  }

  /* The column: the picker on top, ⏮ ⏭ on the bottom row whether a picker is there or not, the column as tall as the
     cover with the buttons' shadow under them */
  .interval-music__side {
    display: flex;
    grid-area: side;
    flex-direction: column;
    justify-content: flex-end;
    gap: var(--music-gap);
    min-width: 0;
    height: var(--music-cover);
    padding-bottom: var(--music-drop);
    box-sizing: border-box;
  }

  /* ⏮ ⏭ in two equal halves of the column's width (IconButton's `stretch`), their shadow the panel's drop. With no picker
     (the doors, the end) the column is as wide as the Break's picker (178 px, «Descans | Pausa» at xs), so they keep their
     size from scene to scene. */
  .interval-music__steps {
    display: flex;
    gap: var(--music-gap);
  }

  .interval-music__side:not([data-picker]) > .interval-music__steps {
    min-inline-size: 11.125rem;
  }

  .interval-music__steps :global(.icon-button) {
    --ds-drop: var(--music-drop);
  }

  /* Under a throw song: hidden, their place kept */
  .interval-music[data-throw='playing'] .interval-music__steps {
    visibility: hidden;
  }

  /* A song with less than about 12rem beside the cover (99 px) and the column (178 px) (a phone): it takes a row of its
     own under them, and the column the rest of the panel's width beside the cover */
  @container (inline-size < 26rem) {
    .interval-music__layout {
      grid-template-areas: 'cover side' 'song song';
      grid-template-columns: auto minmax(0, 1fr);
      column-gap: var(--space-3);
    }

    /* The picker fills the column; on the narrowest phone (360 px) its words keep room only with tighter options */
    .interval-music__side :global(.segmented) {
      --segment-pad-inline: var(--space-1);
    }

    .interval-music__side:not([data-picker]) > .interval-music__steps {
      min-inline-size: 0;
    }
  }

  /* F49: the title and the artist on one line each, cut with an ellipsis */
  .interval-music__line {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow-wrap: normal;
  }

  .interval-music[data-set='celebration'] .interval-music__line {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }

  @container (inline-size < 34rem) {
    .interval-music[data-set='celebration'] .now-playing__name { font-size: var(--text-lg); }
  }

  /* A throw song's chip starts the artist's line (F48), in the line's height: the panel keeps its height */
  .interval-music__line > :global(.throw-chip) {
    margin-inline-end: 0.4em;
    vertical-align: middle;
  }

  .interval-music__waiting {
    font-size: var(--text-sm);
    font-weight: 800;
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  }
</style>
