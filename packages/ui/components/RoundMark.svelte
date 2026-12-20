<script lang="ts">
  import type { RoundKind } from '@quina/protocol';
  import Icon from '../icons/Icon.svelte';

  let { kind }: { kind: RoundKind } = $props();
</script>

{#if kind !== 'normal'}
  <span class="round-mark" data-kind={kind} aria-hidden="true">
    <Icon name={kind === 'special' ? 'star-solid' : 'sad-face'} />
  </span>
{/if}

<style>
  @layer components {
    .round-mark {
      display: inline-grid;
      place-items: center;
      flex: none;
      vertical-align: middle;
    }
    .round-mark :global(.icon) {
      width: 1.25em;
      height: 1.25em;
    }
    .round-mark[data-kind='special'] {
      color: var(--round-star, var(--color-accent));
    }
  }
</style>
