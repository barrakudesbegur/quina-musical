<!--
  The next song (PRIVATE: presenters only; the dashed frame marks it, and no «Següent» label is drawn: F16), with its
  cover. The seconds to its landing are in the now-playing ring's centre while the Spin runs (the user's F17, 29 Nov:
  not here), and nothing here says a Suspense is open: the ring shows it, its drum and its countdown (the questions
  page's Q30: no label repeats a state the play status shows).
  It folds away for presenters who don't want to know it (the user, 26 Dec 2026): the small switch in its corner folds
  the panel into a button with a record on it, at the right end of the row under it (`children`: the Pace; in a Line's
  Celebration, the winners' title), which takes the room over, and that button opens it again. The record is the same
  whatever the song (D690). It's one panel and one switch in both places, so
  the keyboard's focus and a screen reader's cursor stay on it, and one number, `--next-fold`, moves everything
  (console.css; ANIMATIONS.md › `next-fold`). Folded, the song is nowhere in the page. Kept on this device
  (ConsoleModel.nextHidden).
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import Panel from '../../../packages/ui/components/Panel.svelte';
  import SongTile from '../../../packages/ui/components/SongTile.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import StickerIcon from '../../../packages/ui/icons/StickerIcon.svelte';
  import { getConsole } from '../context.ts';
  import { landingCountdown } from '../logic/countdown.ts';
  import { nextFace, type NextFace } from '../logic/next-song.ts';
  import { S } from '../strings.ts';
  import { registerMorphRoot } from '../morph.ts';

  let { children }: { children?: Snippet } = $props();

  const model = getConsole();
  let dock = $state<HTMLElement | null>(null);
  let content = $state<HTMLElement | null>(null);
  $effect(() => {
    registerMorphRoot('next', content);
    return () => registerMorphRoot('next', null);
  });
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const face = $derived(nextFace(snap));
  const hidden = $derived(model.nextHidden);
  const landing = $derived(snap && model.online ? landingCountdown(snap, model.show.now) : null);
  const suspense = $derived(snap?.suspense != null);

  /** What the panel said when it was told to hide, until it has folded: a song that lands meanwhile never names the one
   *  after it here. */
  let leaving = $state.raw<NextFace | null>(null);
  const drawn = $derived(hidden ? leaving : face);
  let turns = 0;

  async function show(on: boolean): Promise<void> {
    const turn = ++turns;
    leaving = on ? null : face;
    model.setNextHidden(!on);
    await tick();
    // The fold is a CSS transition on the dock (none with reduced motion); turned back halfway, the last turn decides.
    await Promise.allSettled((dock?.getAnimations() ?? []).map((a) => a.finished));
    if (turn === turns) leaving = null;
  }
</script>

<div bind:this={dock} class="next-dock" data-empty={face === null || undefined} data-folded={hidden || undefined}>
  {#if face}
    <Panel fill="snow" border="dashed" shadow={false} class="next-song" data-testid="next-song" data-song-id={!hidden && face.kind === 'song' ? face.songId : ''} data-private="true" data-state={landing ? 'landing' : suspense ? 'suspense' : 'waiting'} aria-labelledby="{uid}-title">
      <!-- No visible «Següent» (the user's F16, 29 Nov): the dashed frame marks the next one; the heading names the
           region for a screen reader. -->
      <h2 class="visually-hidden" id="{uid}-title">{S.nextSong.title} ({S.nextSong.private})</h2>
      <div bind:this={content} class="next-song__content" aria-hidden={hidden || undefined}>
        {#if drawn?.kind === 'song'}
          <!-- The design system's SongTile, `compact` (D5): one line for a long title (#81). -->
          <SongTile layout="compact" class="next-song__tile" songId={drawn.songId} title={drawn.title} artist={drawn.artist} morph>
            {#snippet meta()}{#if drawn.kind === 'song' && drawn.pending}<p class="next-song__pending">{S.nextSong.decoding}</p>{/if}{/snippet}
          </SongTile>
        {:else if drawn}
          <p class="next-song__none">{drawn.kind === 'finaleOver' ? S.finale.nextDone : S.nextSong.none}</p>
        {/if}
      </div>
      <span class="next-song__disc" aria-hidden="true"><StickerIcon name="record" /></span>
      <Switch size="s" layout="track" icon="eye" class="next-song__switch" label={S.nextSong.show} checked={!hidden} data-testid="next-switch" onchange={(on) => void show(on)} />
    </Panel>
  {/if}
  {@render children?.()}
</div>
