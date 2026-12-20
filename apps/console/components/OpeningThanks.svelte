<script lang="ts">
  import { S } from '../strings.ts';
  import Names from './Names.svelte';

  let { names }: { names: readonly string[] } = $props();
</script>

{#if names.length}
  <section class="opening-thanks">
    <h3 class="script__title">{S.prizes.openingThanks}</h3>
    <Names {names} />
  </section>
{/if}
