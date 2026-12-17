<!-- Names to read out, one after another: each whole unless it's wider than its column, its dot never starting a line. -->
<script lang="ts">
  let { names }: { names: readonly string[] } = $props();
</script>

{#each names as name, i (i)}{' '}<span class="names__one">{name}{i < names.length - 1 ? '\u00a0·' : ''}</span>{/each}
