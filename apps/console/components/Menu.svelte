<script lang="ts">
  import type { WarningTarget } from '../logic/warnings.ts';
  import Sheet from '../../../packages/ui/components/BottomDrawer.svelte';
  import { touchPress, touchRelease } from '../../../packages/ui/sounds/touch.ts';
  import Settings from './Settings.svelte';
  let {
    open = $bindable(false),
    destination = $bindable(null),
    reference = $bindable(''),
  }: { open: boolean; destination: WarningTarget | null; reference: string } = $props();
  let sheet = $state<Sheet>();
  $effect(() => {
    if (open) touchRelease('drawerOpen');
  });
  function dismissed() {
    touchPress('drawerClose');
    destination = null;
    open = false;
  }
</script>

{#if open}
  <Sheet bind:this={sheet} onclose={dismissed} initialInput={destination === 'entered'}>
    <Settings bind:reference {destination} close={() => sheet?.close()} />
  </Sheet>
{/if}
