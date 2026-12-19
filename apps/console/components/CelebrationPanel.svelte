<!--
  The Celebration: what was won and by which cards, the music override, the winners' names and notes, and
  the way on for a Line (Next). After a Bingo the way on is the cluster's big button: «Passa al descans», in Següent's
  place (the user's F22, 29 Nov), or after the night's last round «Acabar la nit» (D364).
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { celebrationWinners } from '../logic/show-data.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';
  import SayNow from './SayNow.svelte';
  import WinnerSaveStatus from './WinnerSaveStatus.svelte';
  import WinnerForm from './WinnerForm.svelte';

  const model = getConsole();
  const snap = $derived(model.show.state);
  const flow = $derived(model.show.flow);
  const celebration = $derived(flow.celebration);
  const winners = $derived(celebrationWinners(flow.winners, celebration));
</script>

{#if celebration}
  <section class="panel celebration-panel" data-kind={celebration.kind} aria-labelledby="celebration-title">
    <header class="celebration-panel__head">
      <h2 class="panel__title celebration-panel__shout" id="celebration-title"><Icon name="star" />{S.check.kind[celebration.kind]}</h2>
      {#each celebration.cardIds as id (id)}<span class="winner-id">#{id}</span>{/each}
      <WinnerSaveStatus {winners} compact />
      <span class="winner-private" title={S.winnerForm.privacy}><Icon name="lock" /> Privat</span>
    </header>
    <div class="celebration-panel__winners" class:multiple={winners.length > 1}>
      {#each winners as w (w.claimId)}
        <WinnerForm winner={w} compact title={winners.length > 1 ? `#${w.cardId}` : null} />
      {/each}
    </div>
  </section>
{/if}

<!-- The night's last round: the goodbye is said here, before «Acabar la nit». -->
{#if celebration && snap?.lastRound && celebration.kind !== 'line'}
  <section class="panel celebration-goodbye" aria-label={S.after.title}><SayNow /></section>
{/if}
