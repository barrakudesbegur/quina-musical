<script lang="ts">
  import Sheet from '../../../packages/ui/components/BottomDrawer.svelte';
  import { touchPress, touchRelease } from '../../../packages/ui/sounds/touch.ts';
  import Settings from './Settings.svelte';
  let {
    open = $bindable(false),
    spotCards = $bindable(false),
    reference = $bindable(''),
  }: { open: boolean; spotCards: boolean; reference: string } = $props();
  let sheet = $state<Sheet>();
  $effect(() => {
    if (open) touchRelease('drawerOpen');
  });
  function dismissed() {
    touchPress('drawerClose');
    spotCards = false;
    open = false;
  }
</script>

{#if open}
  <Sheet bind:this={sheet} onclose={dismissed} initialInput={spotCards}>
    <Settings bind:reference {spotCards} close={() => sheet?.close()} />
  </Sheet>
{/if}
