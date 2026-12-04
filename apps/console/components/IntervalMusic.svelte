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
  of the pool selector, not over it"), in the DS's busy look (held down, its three dots stepping, here in its icon's
  place) from the press until the new track takes over (its `sinceMs` changes), or CONSOLE.intervalSkipBusyMs at most.
  At the doors, while one of their voices plays (`voice`, a doors cue; the Consola-Veus-Redoble board's frame ②), the
  panel names it instead: the voice's tile, «Portes · 15 min», then the «Veu» chip starting the line with its progress
  («0:12 de 1:40») and the track it dipped («A sota, baixada: …»); «Salta la veu» (`voiceSkip`) in the skip's place,
  and the music comes back up. The doors panel (BeforePanel) has the next voice and its buttons.
  The cover crossfades when the track (or the throw song, or the voice) changes. Motion: ANIMATIONS.md ›
  break-set-pick, music-skip, music-cover-swap.
  Layout: the song keeps a usable width (12rem); where the picker and the skip don't fit beside it (the tablet's
  1180 × 820 and 1280 × 800), the two go together to a row of their own under the song, the skip still at the
  picker's right; on a narrow panel (a phone) that row runs under the cover too. Nothing in the panel moves while it
  plays: the skip's busy dots take its icon's room (its size never changes), and it keeps its place while a throw song
  hides it.
-->
<script lang="ts">
  import { fade } from 'svelte/transition';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { ACTIONS, BREAK_SET_OPTIONS } from '../actions.ts';
  import { isBreakSet } from '../logic/scene.ts';
  import { cueWhen, doorsVoicePlaying } from '../logic/doors-voices.ts';
  import { formatCountdown } from '../../../packages/rules/time.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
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
  /** A doors voice playing over the doors' music: the panel names it (the Consola-Veus-Redoble board). */
  const voice = $derived(model.show.state && model.show.flow.scene === 'before' ? doorsVoicePlaying(model.show.state, model.show.now) : null);
  /** The picture on show, and what it belongs to: a new one crossfades in (music-cover-swap). The voice's is its tile. */
  const cover = $derived(
    voice
      ? { key: `voice:${voice.cue}`, src: null }
      : playingThrow
        ? { key: `throw:${playingThrow.song}`, src: playingThrow.cover }
        : { key: track ? `track:${track.sinceMs}` : 'none', src: track?.cover ?? null },
  );

  /** «Salta la cançó» pressed: the track it skips (its start) and when; busy until another takes over. */
  let skipFrom = $state<{ sinceMs: number; atMs: number } | null>(null);
  const skipping = $derived(skipFrom !== null && track !== null && track.sinceMs === skipFrom.sinceMs && model.show.now - skipFrom.atMs < CONSOLE.intervalSkipBusyMs);

  function skip(): void {
    if (skipping || !track) return;
    if (model.act('intervalSkip')) skipFrom = { sinceMs: track.sinceMs, atMs: model.show.now };
  }
</script>

{#if music}
  <section class="panel now-playing interval-music" aria-labelledby="{uid}-title" data-set={music.set} data-voice={voice ? 'playing' : undefined} data-throw={!voice && thrown ? (thrown.playing ? 'playing' : 'stopped') : undefined}>
    <span class="interval-music__covers" data-anim="music-cover-swap">
      {#key cover.key}
        <span class="interval-music__cover" in:fade={{ duration: CONSOLE.coverSwapMs }} out:fade={{ duration: CONSOLE.coverSwapMs }}>
          {#if cover.src}
            <Cover songId={null} src={cover.src} size="md" />
          {:else}
            <span class="cover cover--md cover--missing interval-music__tile" aria-hidden="true"><Icon name={voice ? 'voice' : 'music'} alone /></span>
          {/if}
        </span>
      {/key}
    </span>
    <div class="interval-music__body">
      <div class="now-playing__song">
        <h2 class="visually-hidden" id="{uid}-title">{S.intervalMusic.title}</h2>
        {#if voice}
          <p class="now-playing__name interval-music__line" data-testid="voice-now">{S.voices.line(S.voices.when(cueWhen(voice.cue)))}</p>
          <p class="now-playing__artist interval-music__line">
            <Chip class="interval-music__chip" size="s" color="cyan" variant="solid" label={S.voices.chip} />
            <span class="interval-music__progress">{S.voices.progress(formatCountdown(voice.elapsedSec), voice.durationSec === null ? null : formatCountdown(voice.durationSec))}</span>
            · {track ? S.voices.under(track.title) : S.voices.underNone}
          </p>
        {:else if playingThrow}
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
        {#if voice}
          <!-- A doors voice: «Salta la veu» in the skip's place; the music comes back up -->
          <Button {...ACTIONS.voiceSkip} class="interval-music__skip" data-testid="voice-skip" disabled={!model.can('voiceSkip')} onclick={() => model.act('voiceSkip')} />
        {:else}
          <!-- Under a throw song it has nothing to skip: hidden, its place kept, so the row doesn't move -->
          <Button
            {...ACTIONS.intervalSkip}
            class="interval-music__skip"
            busy={skipping}
            data-testid="interval-skip"
            disabled={!model.can('intervalSkip') || !track || playingThrow !== null}
            onclick={skip}
          />
        {/if}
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

  /* The song and the side share a row while the song keeps 12rem; else the side goes to a row of its own under the
     song (the tablet's 1180 × 820, where the song had 90 px: «Trem…», F49; and 1280 × 800, where 10rem still cut
     «AL GOLPITO»), the skip still at the picker's right */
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
    min-width: 12rem;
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

  /* A throw song's chip starts the artist's line (F48), in the line's height: the panel keeps its height; so does a
     voice's «Veu» */
  .interval-music__line > :global(:is(.throw-chip, .interval-music__chip)) {
    margin-inline-end: 0.4em;
    vertical-align: middle;
  }

  .interval-music__progress {
    font-variant-numeric: tabular-nums;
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

  /* music-skip: busy, its three dots take the icon's place, as wide as it (button.css › .button__dots: three 1em dots
     and two 0.3em gaps, 3.6em), so a press never changes the button's size nor moves its words. After the words they
     widened it about 30 px, moving the picker and the title twice a skip, and pushed the phone's off its panel. */
  .interval-music__side :global(.interval-music__skip[aria-busy] .button__icon) {
    display: none;
  }

  .interval-music__side :global(.interval-music__skip .button__dots) {
    order: -1;
    font-size: calc(var(--button-icon-size) / 3.6);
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
