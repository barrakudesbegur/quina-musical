<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { PLAYER, PLAYER_LINKS } from '../actions.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { S } from '../strings.ts';

  let { app, children }: { app: PlayerApp; children: Snippet } = $props();
  let phase = $state<'waiting' | 'ask' | 'saving' | 'result' | 'done'>('waiting');

  // Share the install prompt's spot. A dismissal leaves it clear for the rest of the break.
  $effect(() => {
    if (phase === 'waiting' && app.canShowSongNotice) {
      phase = 'ask';
      app.noteSongNotice();
    } else if (phase !== 'waiting' && (app.songNoticeBlocked || app.scene !== 'interval' || (phase === 'ask' && !app.songs.canSuggest))) {
      phase = 'done';
    }
  });

  async function enable(): Promise<void> {
    if (phase !== 'ask') return;
    if (!app.songs.canSuggest) {
      phase = 'done';
      return;
    }
    phase = 'saving';
    // Subscribe in the tap itself, using the same song-only path as Ajustos.
    await app.songs.set(true, app.data.cards);
    if (phase === 'saving') phase = 'result';
  }
</script>

{#if phase === 'waiting' || app.scene !== 'interval'}
  {@render children()}
{:else if phase !== 'done'}
  <div class="song-notice">
    {#if phase !== 'result'}
      <p>{S.songNotice}</p>
      <div class="song-notice__actions">
        <Button {...PLAYER.enableSongNotices} busy={phase === 'saving'} onclick={enable} />
        <TextLink {...PLAYER_LINKS.later} disabled={phase === 'saving'} onclick={() => (phase = 'done')} />
      </div>
    {/if}
    <p role="status" class:visually-hidden={phase !== 'result'}>
      {#if phase === 'result'}
        <Icon name={app.songs.on ? 'check' : 'bell'} />
        {app.songs.on ? S.songNoticeEnabled : app.songs.offer === 'blocked' ? S.noticesBlocked : S.songNoticeFailed}
      {/if}
    </p>
  </div>
{/if}

<style>
  @layer app {
  .song-notice {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-lg);
    color: var(--color-text);
    background: var(--color-bg-deep);
    font-weight: var(--font-weight-strong);
    text-wrap: pretty;
  }

  p {
    margin: 0;
  }

  p[role='status'] {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  p :global(.icon) {
    flex: none;
    color: var(--color-accent);
  }

  .song-notice__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
  }
  }
</style>
