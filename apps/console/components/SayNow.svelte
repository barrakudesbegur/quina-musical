<!--
  What to say at this moment, in the left column (the user, 17 Dec 2026: "on the left panel we have moments where it is
  empty so it has a guio of what to say"): the block of «Guió de la nit» that this moment needs (logic/night-script.ts
  sayMoment), in the same words (script-text.ts). Nothing at a moment with nothing of its own to say. Read, never pressed.
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { nightFacts, sayMoment } from '../logic/night-script.ts';
  import { sayNow } from '../script-text.ts';
  import ScriptLines from './ScriptLines.svelte';

  const model = getConsole();
  const moment = $derived(sayMoment(model.show.state, model.show.flow, model.plan));
  const block = $derived(moment ? sayNow(moment, nightFacts(model.plan), model.plan) : null);
</script>

{#if block}
  <section class="say" data-testid="say-now">
    <h3 class="script__title">{block.title}</h3>
    <ScriptLines {block} />
  </section>
{/if}
