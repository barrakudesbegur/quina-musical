<script lang="ts">
  // The songs, each with how far it is: ○ untouched, ◐ marked, ● its best hook is the user's.
  import type { EditorSession } from '../session.svelte.ts';

  let { session }: { session: EditorSession } = $props();
  const current = $derived(session.opening ?? session.open?.row.id);
  const words = { todo: 'untouched', marked: 'marked', done: 'done', out: '' } as const;
  let list = $state<HTMLElement>();

  $effect(() => {
    list?.querySelector(`[data-song="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  });
</script>

<nav class="songs" aria-label="Songs">
  <p class="count"><strong>{session.done}</strong> of {session.rows.length} done</p>
  <ul bind:this={list}>
    {#each session.rows as row (row.id)}
      {@const status = session.statuses.get(row.id) ?? 'todo'}
      <li>
        <button data-song={row.id} class="song" class:current={row.id === current} aria-current={row.id === current} onclick={() => session.openSong(row.id)}>
          <span class="status {status}" role="img" aria-label={words[status]} title={words[status]}></span>
          <span class="title">{row.title}</span>
          <span class="artist">{row.artist}</span>
        </button>
      </li>
    {/each}
  </ul>
</nav>
