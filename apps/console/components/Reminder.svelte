<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Reminder } from '../attention.svelte.ts';
  import Icon from '../../../packages/ui/icons/Icon.svelte';

  let { issue, title, children }: { issue: Reminder; title: string; children?: Snippet } = $props();
</script>

{#if issue.reason}
  <div class="reminder" class:muted={issue.muted}>
    <div class="reminder-head">
      <Icon name={issue.muted ? 'bell' : 'warning'} />
      <span>{issue.muted ? 'Avís silenciat' : title}</span>
      <button type="button" aria-expanded={!issue.muted} onclick={() => issue.toggle()}
        aria-label={(issue.muted ? 'Torna a mostrar l’avís' : 'Silencia l’avís') + ' · ' + title}>
        {issue.muted ? 'Mostra' : 'Entès'}
      </button>
    </div>
    {#if !issue.muted && children}{@render children()}{/if}
  </div>
{/if}
