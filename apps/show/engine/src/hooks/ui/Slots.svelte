<script lang="ts">
  // The hooks' slots, always all there: a digit fills an empty one or plays from a full one, and one dragged onto another
  // changes places with it.
  import { lookOf } from '../looks.ts';
  import type { EditorSession } from '../session.svelte.ts';
  import type { SlotId } from '../slots.ts';
  import { clockText } from '../view.ts';
  import SlotIcon from './SlotIcon.svelte';

  let { session }: { session: EditorSession } = $props();
  let from = $state<SlotId | null>(null);
  let over = $state<SlotId | null>(null);
  const where = $derived(session.selection?.kind === 'mark' ? 'at the mark' : 'here');

  function dropOn(slot: SlotId): void {
    if (from) session.swap(from, slot);
    from = over = null;
  }
</script>

<div class="slots" role="group" aria-label="Hooks">
  {#each session.slots as slot, i (slot)}
    {@const look = lookOf(slot)}
    {@const hook = session.hooks.get(slot)}
    <button class="slot" class:empty={!hook} class:provisional={hook?.provisional} class:over={over === slot && from !== slot}
      class:selected={session.selection?.kind === 'hook' && session.selection.slot === slot} style:--c={look.color}
      draggable={hook != null} onclick={() => session.pressSlot(i + 1)}
      ondragstart={() => (from = slot)} ondragend={() => (from = over = null)}
      ondragover={(e) => { if (from) { e.preventDefault(); over = slot; } }} ondragleave={() => { if (over === slot) over = null; }}
      ondrop={(e) => { e.preventDefault(); dropOn(slot); }}>
      <span class="name"><SlotIcon {slot} hollow={!hook || hook.provisional} size={16} />{look.name}{#if i < 9}<kbd>{i + 1}</kbd>{/if}</span>
      {#if hook}
        <span class="where"><strong>{clockText(hook.sec, 2)}</strong> <span class:suggested={hook.leadInSec == null} title={hook.leadInSec == null ? 'Suggested: nobody has set it' : null}>lead-in {session.leadInOf(hook).toFixed(1)} s</span></span>
        {#if hook.what || hook.provisional}<span class="note" title={hook.what}>{hook.what ?? 'Computer’s pick'}</span>{/if}
      {:else}
        <span class="where">Press {i + 1} to add it {where}</span>
      {/if}
    </button>
  {/each}
</div>
