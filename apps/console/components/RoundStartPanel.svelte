<!--
  A round's intro, once introduced (before its Shuffle): the round's prizes to announce. «Barreja» (the Shuffle) is the
  cluster's big button, in Següent's place (the user's F2, 29 Nov: ThumbCluster, logic/cluster-layout.ts). The Shuffle
  and the wait for the first song after it have no panel of their own: they look like the play screen (F60).
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import PrizeList from './PrizeList.svelte';

  const model = getConsole();
  const uid = $props.id();
  const flow = $derived(model.show.flow);
  const round = $derived(flow.intro?.round ?? flow.shuffle?.round ?? model.show.state?.round.number ?? 1);
  // The intro's kind when the plan lacks the round.
  const name = $derived(S.round(roundAt(model.plan, round, flow.intro?.round === round ? flow.intro.kind : undefined), model.plan));
</script>

<section class="panel round-start" aria-labelledby="{uid}-title">
  <h2 class="panel__title" id="{uid}-title">{name}</h2>
  <h3 class="panel__subtitle">{S.roundStart.announce}</h3>
  <PrizeList {round} />

</section>
