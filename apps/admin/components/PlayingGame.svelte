<!-- Which Game plays, as the cloud has it (served from the cloud only; read only): D633, Q15: the Mac app's start sheet
     picks, continues and takes over a Game; D634, Q21 b: a resume code is typed there too, never here. The current Game's
     code shows (on demand) only while a round is in play (Q36: none between rounds). -->
<script lang="ts">
  import { formatResumeToken } from '@quina/protocol';
  import type { FetchLike } from '../../../packages/ui/data/cloud-plan.ts';
  import { formatClock } from '../../../packages/rules/time.ts';
  import { fetchGames, type CloudGame } from '../data/cloud-games.ts';
  import { S } from '../strings.ts';

  const uid = $props.id();
  const fetchImpl: FetchLike = (input, init) => fetch(input, { ...init, credentials: 'same-origin' });
  let games = $state.raw<CloudGame[] | null>(null);
  let gamesError = $state(false);
  let revealed = $state(false);
  const playing = $derived(games?.find((g) => g.current) ?? null);

  async function loadGames(): Promise<void> {
    gamesError = false;
    const r = await fetchGames(fetchImpl);
    if (r.ok) games = r.games;
    else gamesError = true;
  }

  $effect(() => {
    void loadGames();
  });
</script>

<section class="panel surface playing-game" aria-labelledby="{uid}-title">
  <h2 class="panel__title" id="{uid}-title">{S.night.cloudTitle}</h2>
  <p class="panel__help">{S.night.cloudHelp}</p>
  {#if gamesError}
    <p class="notice notice--warn">{S.night.cloudError}</p>
  {:else if games === null}
    <p class="panel__help">{S.night.cloudLoading}</p>
  {:else if !playing}
    <p class="panel__help">{S.night.cloudNone}</p>
  {:else}
    <div class="playing-game__game">
      <span class="playing-game__id">{playing.gameId}</span>
      <span class="panel__help">{S.night.cloudGame(playing.rounds, formatClock(playing.lastAtMs))}</span>
      {#if playing.resumePoint}
        <button type="button" onclick={() => (revealed = !revealed)}>{revealed ? S.night.seedHide : S.night.seedReveal}</button>
        {#if revealed}
          <output class="playing-game__code">{formatResumeToken(playing.resumePoint)}</output>
          <p class="panel__help">{S.night.seedNote}</p>
        {/if}
      {:else}
        <p class="panel__help">{S.night.seedNone}</p>
      {/if}
    </div>
  {/if}
</section>

<style>
  @layer app {
  .playing-game__code {
    display: block;
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: var(--text-lg);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.05em;
    user-select: all;
  }
  .playing-game__game {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    border: var(--line-width) solid var(--color-line);
    border-radius: var(--radius-md);
  }
  .playing-game__id {
    font-weight: var(--font-weight-strong);
  }
  }
</style>
