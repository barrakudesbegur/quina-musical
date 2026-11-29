<!--
  Round start: the round's prizes to announce. «Barreja» (the Shuffle) is the cluster's big button, in Següent's place
  (the user's F2, 29 Nov: ThumbCluster, logic/cluster-layout.ts), so this panel shows only the Shuffle's countdown and
  then that the first song is next. The Shuffle's round is the one introduced (`newRound` with no fields); once it is
  drawn, Next plays the first song after the animation.
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { shuffleCountdown } from '../logic/countdown.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import PrizeList from './PrizeList.svelte';

  const model = getConsole();
  const uid = $props.id();
  const flow = $derived(model.show.flow);
  const round = $derived(flow.intro?.round ?? flow.shuffle?.round ?? model.show.state?.round.number ?? 1);
  // The intro's kind when the plan lacks the round.
  const name = $derived(S.round(roundAt(model.plan, round, flow.intro?.round === round ? flow.intro.kind : undefined), model.plan));
  const shuffling = $derived(shuffleCountdown(flow.shuffle, model.show.now));
</script>

<section class="panel round-start" data-state={model.scene.introduced ? 'introduced' : shuffling ? 'shuffling' : 'shuffled'} aria-labelledby="{uid}-title">
  <h2 class="panel__title" id="{uid}-title">{name}</h2>
  <h3 class="panel__subtitle">{S.roundStart.announce}</h3>
  <PrizeList {round} />

  <!-- Introduced: nothing more here; «Barreja» is the cluster's big button (F2). -->
  {#if shuffling}
    <p class="round-start__shuffling" role="timer">{S.roundStart.shuffling(shuffling.secondsLeft)}</p>
  {:else if !model.scene.introduced}
    <p class="note">{S.roundStart.shuffled}</p>
  {/if}
</section>
