<script lang="ts">
  import Button from '../../../packages/ui/components/Button.svelte';
  import { getConsole } from '../context.ts';
  import { hasPlayed, songStatus } from '../logic/upcoming.ts';
  import { S } from '../strings.ts';

  let { cardId, claim = false }: { cardId: number; claim?: boolean } = $props();
  const model = getConsole();
  const words = S.lineIssue;
  const book = $derived(model.show.state?.lineIssues);
  const issue = $derived(book?.entries.find(entry => entry.cardId === cardId));
  const enabled = $derived(model.can('setLineIssue'));
  let correcting = $state<string | null>(null);
  // A tablet opened late may lack earlier songs. The show checks the selected row against its full history.
  const rows = $derived.by(() => {
    const songs = model.roundSongs;
    const card = model.roundCards.find(c => c.id === cardId);
    if (!claim || !songs || !card) return [];
    return card.lines.flatMap((row, i) => row.every(id => {
      const status = songStatus(songs, id);
      return hasPlayed(status) || status.state === 'unknown';
    }) ? [i] : []);
  });

  function send(action: 'now' | 'paper' | 'clear', row?: number) {
    if (!book) return;
    model.act('setLineIssue', { revision: book.revision, cardId, action, ...(row !== undefined ? { row } : {}) });
    correcting = null;
  }
</script>

{#if book && (issue || !claim || rows.length)}
  <div class="line-issue" class:lookup={!claim} data-private="true" data-testid="line-issue">
    {#if issue}
      <div class="line-issue__status" role="status">
        <strong>{#if claim}#{cardId} · {/if}{issue.paper ? words.paper : words.after(issue.position)}</strong>
        {#if issue.changed}<span>{words.changed}</span>{/if}
        {#if issue.excluded.length}<span>{words.excluded(S.cerca.rows(issue.excluded.map(i => i + 1)))}</span>{/if}
        {#if claim && issue.blocked}<span>{words.blocked}</span>{/if}
      </div>
      {#if !claim}
        {#if correcting === book.revision}
          <Button size="xs" color="red" variant="soft" label="Esborra" aria-label={words.clear} disabled={!enabled} onclick={() => send('clear')} />
          <Button size="xs" variant="plain" label={words.cancel} onclick={() => (correcting = null)} />
        {:else}
          <Button size="xs" variant="plain" label={words.correct} disabled={!enabled} onclick={() => (correcting = book?.revision ?? null)} />
        {/if}
      {/if}
    {:else if !claim}
      <Button size="xs" color="cyan" variant="soft" label={words.now} disabled={!enabled} onclick={() => send('now')} />
    {:else if model.reviewingIssue === cardId}
      <fieldset>
        <legend>{words.verify(cardId)}</legend>
        {#each rows as row (row)}
          <Button size="xs" color="cyan" label={words.row(row + 1)} disabled={!enabled} onclick={() => send('paper', row)} />
        {/each}
        <Button size="xs" variant="plain" label={words.cancel} onclick={() => (model.reviewingIssue = null)} />
      </fieldset>
    {:else}
      <Button size="xs" variant="soft" label={words.ask(cardId)} disabled={!enabled} onclick={() => (model.reviewingIssue = cardId)} />
    {/if}
  </div>
{/if}

<style>
  @layer app {
    .line-issue,
    fieldset {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    .line-issue.lookup {
      display: contents;
    }

    .lookup .line-issue__status {
      order: 1;
      gap: 2px;
      line-height: 1.1;
      inline-size: 100%;
      font-size: var(--text-sm);
    }

    .line-issue :global(.button:is([data-variant='soft'], [data-variant='plain'])) {
      --button-pad-inline: var(--space-1);
      --button-label-size: 1.375rem;
    }

    fieldset {
      border: 0;
      min-inline-size: 0;
      padding: 0;
      margin: 0;
    }

    legend {
      padding: 0;
      margin-block-end: var(--space-2);
    }

    .line-issue__status {
      display: grid;
      gap: var(--space-1);
    }

    .line-issue :global(.button) {
      --button-min-height: 48px;
    }
  }
</style>
