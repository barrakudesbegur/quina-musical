<script lang="ts">
  let { names }: { names: readonly string[] } = $props();
</script>

<ul class="sponsor-names">
  {#each names as name, i (i)}<li>{name}</li>{/each}
</ul>
