<!-- The show's status. Starting and ending the Game are no longer here (D633): the console starts the rounds (Q16), and
     the Mac app picks and ends the Game (Q15). -->
<script lang="ts">
  import type { ShowStore } from '../../../packages/ui/client/show.svelte.ts';
  import { CA } from '../../../packages/ui/i18n/ca.ts';
  import type { GamePlan } from '../../../packages/ui/plan.ts';
  import { gameRound } from '../logic/game-round.ts';
  import { S } from '../strings.ts';

  let { show, plan }: { show: ShowStore; plan: GamePlan | null } = $props();

  const snapshot = $derived(show.state);
  const scene = $derived(show.flow.scene);
  /** The round in play, else the round to come (F73). */
  const named = $derived(snapshot ? gameRound(snapshot, plan) : null);
</script>

<section class="panel surface game-status" aria-labelledby="game-status-title" data-scene={scene}>
  <h2 class="panel__title" id="game-status-title">{S.night.statusTitle}</h2>
  {#if snapshot}
    <dl class="game-status__facts">
      <div><dt>{S.night.scene}</dt><dd>{CA.scene[scene]}</dd></div>
      <div><dt>{S.night.status}</dt><dd>{S.night.statusNames[snapshot.status]}</dd></div>
      <div>
        <dt>{named?.coming ? S.night.nextRound : S.night.round}</dt>
        <dd>{named?.round ? S.round(named.round, plan) : '—'}</dd>
      </div>
      {#if show.flow.pause}<div><dt>{CA.pause}</dt><dd>✓</dd></div>{/if}
    </dl>
  {:else}
    <p class="panel__help">{S.night.noState}</p>
  {/if}
  <p class="panel__help">{S.night.whoRuns}</p>
</section>

<style>
  @layer app {
  .game-status__facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
    margin: 0;
  }
  .game-status__facts dt {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }
  .game-status__facts dd {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-strong);
  }
  }
</style>
