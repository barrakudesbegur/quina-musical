<!--
  The console's playlist panel. The scene's music, quieter Background music and deliberate silence share one
  transport. A show Pause owns its own resume action. When Spotify is available, only the source needs a picker.
  A throw temporarily covers the playing track and hides the transport. Keep the artwork and controls stationary.
-->
<script lang="ts">
  import type { IntervalTrackInfo, ShowScene } from '@quina/protocol';
  import CelebrationMusic from './CelebrationMusic.svelte';
  import { songTitleOf } from '../logic/show-data.ts';
  import { fade } from 'svelte/transition';
  import { queueMotion } from '../spotify-motion.svelte.ts';
  import { motionMs } from '../logic/spotify-queue.ts';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { ICONS } from '../actions.ts';
  import MusicButton from './MusicButton.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { S } from '../strings.ts';
  import Cover from './Cover.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import ThrowChip from './ThrowChip.svelte';

  type Step = 'back' | 'skip';

  const model = getConsole();
  const uid = $props.id();
  const player = model.spotify;
  const sp = $derived(player.view);
  const music = $derived(model.show.state?.intervalMusic ?? null);
  const stopped = $derived(model.show.state?.musicStopped === true);
  const pause = $derived(model.show.flow.pause);
  const pausePlayer = $derived(pause?.music !== undefined);
  const scene = $derived(model.show.flow.scene);
  const background = $derived(music?.set === 'pausa');
  // Older Macs only accept intervalSet outside a show Pause.
  const controllable = $derived(pause ? pausePlayer : scene === 'interval' ||
    ((scene === 'before' || scene === 'after') && model.show.state?.musicStopped !== undefined));
  const localLabel = $derived(pausePlayer && (background || stopped) ? 'Posa música del descans' :
    stopped ? S.intervalMusic.start : !background ? S.intervalMusic.background :
    scene === 'before' ? S.intervalMusic.entrance : scene === 'after' ? S.intervalMusic.closing : S.intervalMusic.resume);
  const track = $derived(music?.track ?? null);
  const win = $derived(model.show.flow.pause ? null : model.show.flow.celebration);
  const songId = $derived(!win || win.music === 'victory' ? null : win.music === 'lastReveal' ? win.lastRevealId ?? win.winningSongId : win.winningSongId);
  const winTitle = $derived(songTitleOf(songId, model.show.state, model.catalog) ?? win?.track?.title ?? (win ? S.celebration.choices[win.music] : S.celebration.music));
  const winArtist = $derived(songId != null
    ? model.catalog?.songs.get(songId)?.artist ?? model.show.state?.landings.find((l) => l.songId === songId)?.artist
    : win?.track?.artist);
  const thrown = $derived(model.show.state?.throwSong ?? null);
  const playingThrow = $derived(thrown?.playing && !model.show.flow.pause ? thrown : null);
  const available = $derived(!!sp?.ready && sp.eligible && (!!music || pausePlayer) && !win);
  const selected = $derived(available && (player.switching || sp?.phase !== 'local') && !playingThrow);
  const canSilence = $derived(pause ? pausePlayer && (!stopped || selected) && model.can('intervalSet') :
    !stopped && model.can('panic') && (model.show.demo || model.show.state?.musicStopped !== undefined));
  function silence() {
    if (!canSilence) return;
    if (pause) model.act('intervalSet', { set: 'silent' });
    else model.act('panic');
  }
  let layout = $state<HTMLElement>();
  const rows = $derived(player.rows);
  const preview = $derived(rows.upcoming.slice(0, 2));
  queueMotion(() => selected ? layout : undefined, () => [rows.playing?.key, ...preview.map(row => row.key)]);
  const paused = $derived(sp?.phase === 'paused');
  const choices = $derived([
    { id: 'local', label: 'Local' },
    { id: 'spotify', label: 'Spotify', disabled: !!playingThrow },
  ]);
  // The engine reports a playlist change before the new title arrives. Keep the outgoing
  // artwork and metadata together, but let only the live track enable Previous and Next.
  const unknown = $derived(player.sourceUnknown && (pausePlayer || (!!music && !stopped)) && !playingThrow && !win);
  const local = $derived(!!music && !unknown && !selected && !playingThrow && !win);
  let outgoing = $state.raw<{ scene: ShowScene; track: IntervalTrackInfo } | null>(null);
  $effect(() => {
    if (!local) outgoing = null;
    else if (track) outgoing = { scene, track };
    else {
      // A stalled load must not leave the previous song on screen indefinitely.
      const timeout = setTimeout(() => outgoing = null, 2000);
      return () => clearTimeout(timeout);
    }
  });
  const displayed = $derived(unknown ? null : track ?? (local && outgoing?.scene === scene ? outgoing.track : null));

  /** The picture on show, and what it belongs to: a new one crossfades in (music-cover-swap). */
  const cover = $derived(
    playingThrow
      ? { key: `throw:${playingThrow.song}`, src: playingThrow.cover }
      : win ? { key: `win:${songId ?? winTitle}`, src: win.track?.cover ?? null }
      : { key: displayed ? `track:${displayed.sinceMs}` : 'none', src: displayed?.cover ?? null },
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

{#if music || win || stopped}
  <section class="panel now-playing interval-music" aria-labelledby="{uid}-title" data-song-id={songId ?? undefined} data-set={win ? 'celebration' : stopped ? 'silent' : music?.set} data-testid={win ? 'now-playing' : undefined} data-throw={thrown ? (playingThrow ? 'playing' : 'stopped') : undefined}>
    <div class="interval-music__layout" bind:this={layout} data-anim={selected ? 'spotify-queue' : undefined}>
      {#if selected}
        <span class="interval-music__covers" data-sp-key={rows.playing?.key} data-sp-now>
          <Cover songId={null} src={sp?.track?.cover} size="md" />
        </span>
      {:else}
        <span class="interval-music__covers" data-anim="music-cover-swap">
          {#key cover.key}
            <span class="interval-music__cover" in:fade={{ duration: motionMs(CONSOLE.coverSwapMs) }} out:fade={{ duration: motionMs(CONSOLE.coverSwapMs) }}>
              {#if !playingThrow && songId !== null}
                <Cover {songId} size="md" />
              {:else if cover.src}
                <Cover songId={null} src={cover.src} size="md" />
              {:else}
                <span class="cover cover--md cover--missing interval-music__tile" aria-hidden="true"><Icon name={stopped ? 'speaker-mute' : 'music'} alone /></span>
              {/if}
            </span>
          {/key}
        </span>
      {/if}
      <div class="now-playing__song interval-music__song">
        <h2 class="visually-hidden" id="{uid}-title">{S.intervalMusic.title}</h2>
        {#if selected && sp}
          <div class="sp-current">
            <div class="sp-heading" data-sp-key={rows.playing?.key} data-sp-now>
              <strong class="interval-music__line" data-sp-part="title">{sp.testing ? 'Prova de Spotify' : player.switching ? 'Preparant Spotify…' : sp.track?.title ?? 'Spotify'}</strong>
              <span class="interval-music__line" data-sp-part="artist">{player.switching ? 'Esperant el so de Spotify' : paused ? (sp.background && sp.backgroundVolume > 0 ? S.intervalMusic.backgroundPlaying : S.intervalMusic.spotifyStopped) : sp.track?.artist}</span>
            </div>
            <button type="button" aria-label="Veure la cua de Spotify" class="sp-preview" onclick={() => player.queueOpen = true}>
              {#each preview as row, i (row.key)}
                <span class="sp-row" class:second={i === 1} data-sp-key={row.key}>
                  <Cover songId={null} src={row.track.cover} size="sm" />
                  <span class="sp-copy">
                    <span class="interval-music__line" data-sp-part="title">{row.track.title}</span>
                    {#if row.track.artist}<span class="sp-artist interval-music__line" data-sp-part="artist">{row.track.artist}</span>{/if}
                  </span>
                </span>
              {:else}
                <span>{sp.queueProblem || 'Veure la cua'}</span>
              {/each}
            </button>
          </div>
        {:else if unknown}
          <p class="now-playing__name interval-music__line">Spotify</p>
          <p class="now-playing__artist interval-music__line">Sense resposta del Mac</p>
        {:else if playingThrow}
          <p class="now-playing__name interval-music__line">{playingThrow.title}</p>
          <p class="now-playing__artist interval-music__line"><ThrowChip song={playingThrow.song} />{playingThrow.artist ?? ''}</p>
        {:else if win}
          <p class="now-playing__name interval-music__line">{winTitle}</p>
          {#if winArtist}<p class="now-playing__artist interval-music__line">{winArtist}</p>{/if}
        {:else}
          <p class="now-playing__name interval-music__line" aria-busy={!stopped && !track}>
            {stopped ? S.intervalMusic.silent : displayed?.title ?? ''}
          </p>
          <div class="music-byline">
            <p class="now-playing__artist interval-music__line">{displayed?.artist ?? ''}</p>
            {#if background || (pausePlayer && music)}
              <span class="music-status interval-music__line">{background ? S.intervalMusic.backgroundPlaying : S.intervalMusic.sets.breaks}</span>
            {/if}
          </div>
        {/if}
      </div>
      <div class="interval-music__side">
        {#if win}
          <CelebrationMusic kind={win.kind} current={win.music} />
        {:else}
          {#if available}
            <SegmentedControl size="xs" label="Font de música" options={choices} disabled={!player.controllable}
              value={player.switching || sp?.phase !== 'local' ? 'spotify' : 'local'}
              onchange={(id) => player.request(id === 'spotify' ? 'play' : 'local')} />
          {/if}
          <div class="interval-music__steps">
            {#if selected}
              <IconButton {...ICONS.intervalBack} busy={player.stepping === 'previous'} disabled={!player.controllable || sp?.changing || sp?.phase !== 'live' || player.pending} onclick={() => player.request('previous')} />
              {#key [scene, sp?.phase, model.show.flow.pause?.sinceMs].join('/')}
                <MusicButton action={pausePlayer ? (paused ? 'Spotify' : 'Atura') : undefined} play={paused} label={paused ? S.intervalMusic.resumeSpotify : pausePlayer ? 'Atura Spotify' : S.intervalMusic.stopSpotify}
                  busy={player.switching} disabled={!player.controllable || player.switching || player.pending}
                  onsilence={canSilence ? silence : undefined} ontap={() => player.request(paused ? 'play' : 'pause')} />
              {/key}
              <IconButton {...ICONS.intervalSkip} busy={player.stepping === 'next'} disabled={!player.controllable || sp?.changing || sp?.phase !== 'live' || player.pending} onclick={() => player.request('next')} />
            {:else}
              <IconButton
                {...ICONS.intervalBack}
                busy={stepping === 'back'}
                data-testid="interval-back"
                disabled={unknown || !model.can('intervalBack') || track?.previous !== true || playingThrow !== null}
                onclick={() => step('back')}
              />
              {#if controllable && !playingThrow}
                {#key pause?.sinceMs ?? scene}
                  <MusicButton action={pausePlayer ? (background || stopped ? 'Descans' : 'De fons') : undefined} play={background || stopped} label={localLabel} onsilence={canSilence ? silence : undefined}
                    disabled={unknown || !model.can('intervalSet')}
                    ontap={() => model.act('intervalSet', { set: background || stopped ? 'breaks' : 'pausa' })} />
                {/key}
              {/if}
              <IconButton
                {...ICONS.intervalSkip}
                busy={stepping === 'skip'}
                data-testid="interval-skip"
                disabled={unknown || !model.can('intervalSkip') || !track || playingThrow !== null}
                onclick={() => step('skip')}
              />
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </section>
{/if}

<style>
  @layer app {
  .sp-current { display: grid; min-width: 0; gap: 2px; grid-template-columns: minmax(0,1fr); line-height: 1.1; }
  /* Leave the artwork's path open on the left. Long artists stay clear of the controls. */
  .sp-current { clip-path: inset(-100vh -3px -4px -100vw); }
  .sp-heading, .interval-music__covers { position: relative; }
  .sp-heading { display: grid; min-width: 0; gap: 2px; grid-template-columns: minmax(0,1fr); align-content: center; }
  .sp-copy { display: flex; min-width: 0; gap: .3em; }
  .sp-copy [data-sp-part="title"] { flex: none; max-width: 100%; }
  .sp-artist { font-weight: 500; opacity: .48; }
  .sp-artist::before { content: '· '; }
  .sp-current strong { font-size: 1.35rem; font-weight: 900; }
  .sp-heading > span { font-size: 1rem; font-weight: 750; color: var(--color-title); }
  .sp-preview { display: grid; grid-template-columns: minmax(0,1fr); gap: 2px; text-align: left; height: 44px; align-content: center;
    color: var(--color-text-muted); background: transparent; padding: 0; border: 0; cursor: pointer; font-size: .88rem; font-weight: 750; }
  .sp-preview > span { display: flex; min-width: 0; align-items: center; gap: 6px; }
  .sp-preview :global(.cover) { width: 20px; height: 20px; border-width: 1px; border-radius: 3px; }
  .sp-preview:hover { color: var(--color-title); }
  .music-status {
    font-size: var(--text-sm);
    font-weight: 800;
    color: var(--color-title);
  }
  @container (inline-size < 26rem) {
    .sp-current { grid-template-columns: minmax(0,1fr) minmax(0,1fr); column-gap: 8px; }
    .sp-preview .sp-row { grid-area: 1 / 1; flex-direction: column; align-items: flex-start; gap: 3px; }
    .sp-preview .sp-row > span { max-width: 100%; }
    .sp-preview .sp-row.second { align-self: start; padding-inline-start: 24px; }
    .sp-preview .sp-row.second > span { display: none; }
  }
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

  .interval-music__layout {
    position: relative;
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
    position: relative;
  }

  /* Keep the same two lines while a playlist loads, even without artist metadata. */
  .interval-music__song > .now-playing__name,
  .music-byline .now-playing__artist {
    min-block-size: 1lh;
    min-inline-size: 0;
  }

  .music-status {
    position: absolute;
    inset-inline: 0;
    inset-block-end: calc(100% + 2px);
    line-height: 1;
  }

  /* The column: the picker on top, ⏮ ⏭ on the bottom row whether a picker is there or not, the column as tall as the
     cover with the buttons' shadow under them */
  .interval-music__side {
    position: relative;
    display: flex;
    grid-area: side;
    flex-direction: column;
    justify-content: flex-end;
    gap: var(--music-gap);
    min-width: 0;
    height: calc(2 * var(--music-control) + var(--music-gap) + var(--music-drop));
    padding-bottom: var(--music-drop);
    box-sizing: border-box;
  }

  /* The same width for local music, Spotify and silence. */
  .interval-music__steps {
    display: flex;
    gap: var(--music-gap);
    min-inline-size: 11.125rem;
  }

  .interval-music__steps:has(:global(.music-control .mini-button)) {
    display: grid;
    grid-template-columns: minmax(44px, 1fr) 106px minmax(44px, 1fr);
    min-inline-size: 210px;
  }
  @container (inline-size < 22rem) {
    .interval-music__steps:has(:global(.music-control .mini-button)) {
      grid-template-columns: minmax(44px, 1fr) 80px minmax(44px, 1fr);
      min-inline-size: 184px;
    }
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
    .interval-music__layout:has(:global(.music-control .mini-button)) {
      --music-cover: clamp(56px, 100cqi - 196px, 99px);
    }
    .interval-music__layout {
      grid-template-areas: 'cover side' 'song song';
      grid-template-columns: auto minmax(0, 1fr);
      column-gap: var(--space-3);
    }

    /* Below the artwork, share the artist line so the countdown stays in place. */
    .music-byline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }

    .music-status {
      position: static;
      flex: none;
    }

    /* The picker fills the column; on the narrowest phone (360 px) its words keep room only with tighter options */
    .interval-music__side :global(.segmented) {
      --segment-pad-inline: var(--space-1);
    }

    .interval-music__steps {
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

  .interval-music[data-set='celebration'] .interval-music__song {
    max-block-size: var(--music-cover);
    overflow: hidden;
  }

  @container (inline-size < 34rem) {
    .interval-music[data-set='celebration'] .now-playing__name { font-size: var(--text-lg); }
  }

  /* A throw song's chip starts the artist's line (F48), in the line's height: the panel keeps its height */
  .interval-music__line > :global(.throw-chip) {
    margin-inline-end: 0.4em;
    vertical-align: middle;
  }
  }
</style>
