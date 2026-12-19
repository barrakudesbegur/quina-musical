<script lang="ts">
  import { queueMotion } from '../spotify-motion.svelte.ts';
  import { getConsole } from '../context.ts';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import ListRow from '../../../packages/ui/components/ListRow.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import Cover from './Cover.svelte';
  const player = getConsole().spotify;
  const view = $derived(player.view);
  const rows = $derived(player.rows);
  let queue = $state<HTMLElement>();
  queueMotion(() => player.queueOpen ? queue : undefined, () => [rows.playing?.key, ...rows.upcoming.map(row => row.key)]);
  // Keep the dialog centred in the same spot as short queues drain. Reset
  // on close, and always allow a resized viewport to constrain the list.
  const length = $derived(rows.upcoming.length);
  $effect.pre(() => {
    if (!queue) return;
    if (!player.queueOpen || !length) queue.style.removeProperty('--queue-height');
    else if (queue.clientHeight) queue.style.setProperty('--queue-height', queue.clientHeight + 'px');
  });
  $effect(() => {
    if (!player.queueOpen) return;
    const refresh = () => { void player.request('queue'); };
    const timer = setInterval(refresh, 8000);
    queueMicrotask(refresh);
    return () => clearInterval(timer);
  });
</script>

<Dialog bind:open={player.queueOpen} title="Cua de Spotify" dismiss="any" role="dialog" size="m">
  {#if view}
    {#if view.context}<h4 class="menu-group__field">{view.context}</h4>{/if}
    <div class="sp-queue" bind:this={queue} data-anim="spotify-queue">
      {#if view.track}
        {@const current = view.track}
        <div class="sp-now" data-sp-key={rows.playing?.key} data-sp-now>
          <ListRow title={current.title} sub={current.artist}>
            {#snippet leading()}<Cover songId={null} src={current.cover} size="sm" />{/snippet}
            {#snippet trailing()}<Chip size="s" color={view.phase === 'live' ? 'green' : 'grey'}
              label={view.changing ? 'Canviant…' : view.phase === 'live' ? 'Ara sona' : 'Fora de l’aire'} />{/snippet}
          </ListRow>
        </div>
      {/if}
      {#if !view.queue.length}
        <Notice text={view.queueProblem || (view.changing ? 'Actualitzant la cua…' : 'No hi ha cançons a la cua.')} />
      {:else}
        <div class="sp-list" role="list" aria-label="A continuació">
          {#each rows.upcoming as row, i (row.key)}
            <div role="listitem" data-sp-key={row.key}>
              <ListRow title={row.track.title} sub={[row.track.artist, row.track.album].filter(Boolean).join(' · ')}>
                {#snippet leading()}<span class="sp-leading"><span class="sp-number">{i+1}</span><Cover songId={null} src={row.track.cover} size="sm" /></span>{/snippet}
              </ListRow>
            </div>
          {/each}
        </div>
      {/if}
    </div>
    {#if view.queue.length}<p class="note">{view.queueProblem ? 'No s’ha pogut actualitzar la cua.' : 'Canvia l’ordre des de Spotify.'}</p>{/if}
  {/if}
  {#snippet actions()}<MiniButton label="Tanca" onclick={() => player.queueOpen = false} />{/snippet}
</Dialog>

<style>
  @layer app {
    .sp-queue { position: relative; min-height: min(60dvh, var(--queue-height, 0px)); max-height: 60dvh; overflow: auto; overflow-anchor: none; }
    .sp-now { position: sticky; top: 0; background: var(--dialog-bg); z-index: 1; }
    .sp-list :global(.list-row__words) { position: relative; }
    .sp-queue :global(.list-row__title), .sp-queue :global(.list-row__sub) {
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sp-queue + .note { margin-block-start: var(--space-2); }
    .sp-leading { display: flex; align-items: center; gap: var(--space-2); }
    .sp-number { width: 2ch; font-weight: bold; }
  }
</style>
