<!--
  The Premis tab: this round's prizes and who gives them, as a table (PrizeList; the round the header names: in the Break the
  round after, F73; after the night the last one played; at the doors round 1),
  whether phones may see them yet with "Revelar premis" while they can't (GamePlan.prizeReveal), and the special
  round's rules when this round is the special one. The claim rules («Normes per cantar») are the printed cheat sheet's
  only (Admin's Xuleta, from the plan's cheatSheet.claimRules): the user's F34 took them off the tab.
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { prizeRevealOf, roundPrizes } from '../logic/show-data.ts';
  import { outOfPlayOf, roundOnScreen } from '@quina/protocol';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import PrizeList from './PrizeList.svelte';
  import { specialRoundRules } from '../../../packages/ui/night-sheet.ts';

  const model = getConsole();
  const snap = $derived(model.show.state);
  const round = $derived(snap ? (roundOnScreen(snap, model.plan)?.number ?? outOfPlayOf(snap, model.plan)?.previous ?? 1) : 1);
  const planned = $derived(roundPrizes(model.plan, round));
  /** The special round's rules, as the printed Xuleta has them (packages/ui/night-sheet.ts, D634). */
  const rules = $derived(specialRoundRules(model.plan));
  const special = $derived(planned.status === 'ok' && planned.prizes.kind === 'special');
  const reveal = $derived(prizeRevealOf(model.plan, model.show.state, round));
</script>

<div class="prizes-tab">
  <section class="prizes-tab__section">
    <div class="prizes-tab__head">
      <h3 class="panel__label">{S.cheatSheet.prizes(S.round(roundAt(model.plan, round), model.plan))}</h3>
      {#if reveal === 'revealed'}<p class="prizes-tab__reveal note" data-state="revealed"><Icon name="eye" /> {S.prizes.revealed}</p>{/if}
    </div>
    {#if reveal === 'secret'}
      <div class="prizes-tab__reveal" data-state="secret">
        <p class="badge badge--warning"><Icon name="lock" /> {S.prizes.secret}</p>
        <button type="button" class="action" data-anim="press" disabled={!model.can('revealPrizes')} onclick={() => model.act('revealPrizes', { round })}>
          <Icon name="eye" /><span>{S.prizes.reveal}</span>
        </button>
      </div>
    {/if}
    <PrizeList {round} />
  </section>

  {#if special && rules.length}
    <section class="prizes-tab__section">
      <h3 class="panel__label">{S.cheatSheet.specialRules}</h3>
      <ul class="rule-list">
        {#each rules as rule, i (i)}<li>{rule}</li>{/each}
      </ul>
    </section>
  {/if}
</div>
