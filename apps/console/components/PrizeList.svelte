<!--
  A round's prizes as a plain table to read aloud (the user, 17 Dec 2026: "a simple bullet list/table with the sponsor and
  prize, so the presenters can read it easily"; it replaced the two tickets): who gives it, and the prize, a row each,
  in the organizers' order, none highlighted (D536). «Línia» and «Quina» are the table's two groups; the Quina del
  Desgraciat has one («L'últim dempeus») and no Line. A prize no sponsor gave is the club's, «Barrakudes», as on the
  phones' Premis. A prize's detail (what the «Lot de Nadal» holds) runs across the table under it. `thanks`: the
  money-only sponsors to thank in this round (logic/night-script.ts thanksFor), read out after the prizes.
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { thanksIn } from '../logic/night-script.ts';
  import { roundPrizes } from '../logic/show-data.ts';
  import { S } from '../strings.ts';
  import Names from './Names.svelte';

  let { round }: { round: number } = $props();

  const model = getConsole();
  const thanks = $derived(thanksIn(model.plan, round));
  const result = $derived(roundPrizes(model.plan, round));
</script>

{#if result.status === 'noPlan'}
  <p class="note note--warning" data-state="no-plan">{S.prizes.noPlan}</p>
{:else if result.status === 'noRound'}
  <p class="note note--warning" data-state="no-round">{S.prizes.noRound(S.round(roundAt(model.plan, result.number), model.plan))}</p>
{:else}
  <div class="prize-list" data-kind={result.prizes.kind} data-testid="prize-list">
    <table class="prize-table">
      <thead class="visually-hidden">
        <tr><th scope="col">{S.prizes.giver}</th><th scope="col">{S.prizes.prize}</th></tr>
      </thead>
      {#each result.prizes.bundles as { kind, prizes: bundle } (kind)}
        <tbody data-prize={kind}>
          <tr class="prize-table__kind"><th scope="rowgroup" colspan="2">{S.prizes.group[kind]}</th></tr>
          {#each bundle as prize, i (i)}
            <tr class="prize-table__row">
              <td class="prize-table__giver">{prize.sponsor ?? S.prizes.club}</td>
              <td class="prize-table__prize">{prize.title}</td>
            </tr>
            {#if prize.detail}<tr class="prize-table__more"><td colspan="2">{prize.detail}</td></tr>{/if}
          {:else}
            <tr class="prize-table__more"><td colspan="2">{S.prizes.none}</td></tr>
          {/each}
        </tbody>
      {/each}
    </table>
    {#if thanks.length}
      <section class="prize-list__thanks">
        <h3>{S.prizes.thanks}</h3>
        <Names names={thanks} />
      </section>
    {/if}
  </div>
{/if}
