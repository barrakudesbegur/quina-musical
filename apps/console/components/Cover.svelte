<!-- A song's cover on the console, or a music track's (`src`, F23): the design system's Cover (D4), sized by the
     console's sm / md / lg classes (a music note on navy when there is none or it fails). -->
<script lang="ts">
  import Cover from '../../../packages/ui/components/Cover.svelte';

  let { songId, src = null, size = 'md', morph }: { songId: number | null; src?: string | null; size?: 'sm' | 'md' | 'lg'; morph?: string } = $props();
</script>

<Cover {songId} {src} class="cover--{size}" morph={morph ?? null} />
