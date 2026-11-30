<!--
  The prizes to announce for a round, and nothing else (the user's F53, F57, 30 Nov: no title, no other words): its
  Line and Quina tickets (PrizeList). The same panel in the Break, for the round to come under the Break's time (F50),
  and at that round's intro, before its Shuffle, where it takes the whole column (F58: no tabs there); the round's name
  is the header's (F67). «Barreja» is the cluster's big button (F2). The Shuffle and the wait for the first song after it
  have no panel of their own: they look like the play screen (F60).
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import PrizeList from './PrizeList.svelte';
  import type { RoundKind } from '@quina/protocol';

  /** The round, and its kind when the plan lacks it (the intro's). */
  let { round, kind }: { round: number; kind?: RoundKind } = $props();

  const model = getConsole();
</script>

<section class="panel round-prizes" aria-label={S.interval.prizes(S.round(roundAt(model.plan, round, kind), model.plan))} data-testid="round-prizes">
  <PrizeList {round} />
</section>
