<!--
  The next song (PRIVATE: presenters only; the dashed frame marks it, and no «Següent» label is drawn: F16), with its cover, and while a transition
  runs the seconds to its landing, big, so a presenter can say it on the hit.
-->
<script lang="ts">
  import Panel from '../../../packages/ui/components/Panel.svelte';
  import { getConsole } from '../context.ts';
  import { landingCountdown, suspenseCountdown } from '../logic/countdown.ts';
  import { S } from '../strings.ts';
  import { registerMorphRoot } from '../morph.ts';
  import SongTile from '../../../packages/ui/components/SongTile.svelte';

  const model = getConsole();
  let root = $state<HTMLElement | null>(null);
  $effect(() => {
    registerMorphRoot('next', root);
    return () => registerMorphRoot('next', null);
  });
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const next = $derived(snap?.next ?? null);
  const landing = $derived(snap ? landingCountdown(snap, model.show.now) : null);
  const suspense = $derived(snap ? suspenseCountdown(snap, model.show.now) : null);
  /** The finale has its winner: no more songs land (D180), so the next one isn't shown. */
  const finaleOver = $derived(snap?.finale?.winner != null);
  /** The round in play has played its whole Queue («Final de la cua»). */
  const queueOver = $derived(snap != null && snap.queue.length > 0 && snap.queue.position >= snap.queue.length - 1 && (snap.scene === 'play' || snap.scene === 'check'));
</script>

<!-- Nothing to show before a round's Queue exists: the engine names no song at the doors, a round's intro (its Queue comes
     at the Shuffle), a break or a round's end (2.5). -->
{#if snap && (next || queueOver || finaleOver)}
  <Panel bind:element={root} fill="snow" border="dashed" shadow={false} class="next-song" data-testid="next-song" data-song-id={next?.songId ?? ''} data-private="true" data-state={landing ? 'landing' : suspense ? 'suspense' : 'waiting'} aria-labelledby="{uid}-title">
    {#if next && !finaleOver}
      <!-- The design system's SongTile, `compact` (D5): one line for a long title (#81). -->
      <SongTile layout="compact" class="next-song__tile" songId={next.songId} title={next.title} artist={next.artist} morph>
        {#snippet head()}<!-- No visible «Següent» (the user's F16, 29 Nov): the dashed frame marks the next one; the
             heading names the region for a screen reader. --><h2 class="visually-hidden" id="{uid}-title">{S.nextSong.title} ({S.nextSong.private})</h2>{/snippet}
        {#snippet meta()}{#if snap.pending === 'next'}<p class="next-song__pending">{S.nextSong.decoding}</p>{/if}{/snippet}
        {#snippet trailing()}
          {#if landing}
            <p class="next-song__landing" role="timer" aria-label={S.nextSong.landsIn(landing.secondsLeft)}>
              <span class="next-song__seconds" aria-hidden="true">{S.nextSong.seconds(landing.secondsLeft)}</span>
              <span class="next-song__to-land" aria-hidden="true">{S.nextSong.toLand}</span>
            </p>
          {:else if suspense}
            <p class="next-song__landing next-song__landing--suspense">{S.nextSong.suspenseOpen}</p>
          {/if}
        {/snippet}
      </SongTile>
    {:else}
      <div class="next-song__song">
        <h2 class="visually-hidden" id="{uid}-title">{S.nextSong.title} ({S.nextSong.private})</h2>
        <p class="next-song__none">{finaleOver ? S.finale.nextDone : S.nextSong.none}</p>
      </div>
    {/if}
  </Panel>
{/if}
