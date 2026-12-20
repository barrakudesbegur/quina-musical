<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import type { Reminder } from '../attention.svelte.ts';
  import Icon from '../../../packages/ui/icons/Icon.svelte';

  let { issue, children }: { issue: Reminder; children?: Snippet } = $props();
  const title = $derived(issue.title);

  async function toggle(event: MouseEvent) {
    // Removing the last shortcut shrinks the sticky strip. Keep the same action
    // under the user's finger instead of moving a different setting into reach.
    const button = event.currentTarget as HTMLButtonElement;
    const list = button.closest<HTMLElement>('.workarea');
    const before = button.getBoundingClientRect().top;
    issue.toggle();
    await tick();
    if (list && button.isConnected) list.scrollTop += button.getBoundingClientRect().top - before;
  }
</script>

{#if issue.reason}
  <div class="reminder" class:muted={issue.muted} data-level={issue.urgent ? 'urgent' : 'warning'}>
    <div class="reminder-head">
      <Icon name={issue.muted ? 'bell' : 'warning'} />
      <span>{issue.muted ? 'Avís silenciat' : title}</span>
      <button type="button" aria-expanded={children ? !issue.muted : undefined} onclick={toggle}
        aria-label={(issue.muted ? 'Mostra l’avís' : 'Entès · Silencia l’avís') + ' · ' + title}>
        {issue.muted ? 'Mostra' : 'Entès'}
      </button>
    </div>
    {#if !issue.muted && children}{@render children()}{/if}
  </div>
{/if}
