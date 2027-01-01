<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';

  let { code, recovery, saved }: { code: string; recovery?: string | null; saved?: boolean } = $props();
  let output: HTMLOutputElement;
  let manual = $state(false);
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout>;
  onDestroy(() => clearTimeout(timer));

  async function copy() {
    clearTimeout(timer);
    copied = false;
    try {
      await navigator.clipboard.writeText(recovery ?? code);
      manual = false;
      copied = true;
      timer = setTimeout(() => (copied = false), 2000);
    } catch {
      // The LAN console can run over plain HTTP. Select the full line for the browser's own Copy action.
      manual = true;
      await tick();
      if (output?.isConnected) window.getSelection()?.selectAllChildren(output);
    }
  }
</script>

<div id="code" tabindex="-1" class="hrow code">
  <div class="code-value">
    <span>{saved ? 'Últim codi desat' : 'Codi de recuperació'}</span>
    <output bind:this={output} aria-live="off" class="reveal">{manual ? recovery ?? code : code}</output>
    <span role="status">{copied ? 'Copiat' : manual ? 'Copia el text seleccionat.' : ''}</span>
  </div>
  <IconButton size="s" color="snow" icon={copied ? 'check' : 'copy'} label="Copia el codi de recuperació" tooltip onclick={copy} />
</div>
