<!-- A script block's lines (script-text.ts): numbered steps, or notes with a dot; the names in «» heavier. -->
<script lang="ts">
  import { lineParts } from '../logic/night-script.ts';
  import type { ScriptBlock } from '../script-text.ts';

  let { block }: { block: ScriptBlock } = $props();
</script>

<svelte:element this={block.kind === 'steps' ? 'ol' : 'ul'} class="script__lines" data-kind={block.kind}>
  {#each block.lines as line, i (i)}<li class="script__line"><span>{#each lineParts(line) as bit, k (k)}{#if bit.name}<strong class="script__name">{bit.text}</strong>{:else}{bit.text}{/if}{/each}</span></li>{/each}
</svelte:element>
