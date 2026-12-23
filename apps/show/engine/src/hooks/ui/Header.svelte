<script lang="ts">
  import type { EditorSession } from '../session.svelte.ts';

  let { session }: { session: EditorSession } = $props();
  const row = $derived(session.rows.find((r) => r.id === session.opening) ?? session.open?.row);
  const { saver } = $derived(session);
  const words = { saved: 'Saved', saving: 'Saving…', waiting: 'Saved here, waiting for the cloud', failed: 'Not saved' } as const;
</script>

<header>
  <h1>{row?.title ?? 'Hooks'}</h1>
  <p class="by">{row?.artist ?? ''}</p>
  <p class="message" role="status">{session.error ?? session.message}</p>
  <p class="save {saver.state}" role="status" title={saver.why}>
    {words[saver.state]}
    {#if saver.state === 'failed'}<button onclick={saver.retry}>Retry</button>{/if}
  </p>
  <button class="tool" onclick={session.undo} disabled={!session.canUndo} title="Undo (⌘Z)" aria-label="Undo">
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6.5 3 3 6.5 6.5 10M3.5 6.5H10a3.5 3.5 0 0 1 0 7H7" /></svg>
  </button>
  <button class="tool" onclick={session.redo} disabled={!session.canRedo} title="Redo (⇧⌘Z)" aria-label="Redo">
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M9.5 3 13 6.5 9.5 10M12.5 6.5H6a3.5 3.5 0 0 0 0 7h3" /></svg>
  </button>
</header>
