<script lang="ts">
  import Button from '../../../packages/ui/components/Button.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { PLAYER, PLAYER_LINKS } from '../actions.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { S } from '../strings.ts';

  let { app }: { app: PlayerApp } = $props();
  const uid = $props.id();
  let phase = $state<'new' | 'seen' | 'saving' | 'result' | 'dismissed'>('new');
  let panel = $state<HTMLElement>();
  const asking = $derived((phase === 'seen' || (phase === 'new' && !app.data.songNoticeSeen)) &&
    !app.hidden && homeUi.openCard === null && app.songs.canSuggest);

  // The card-turn instruction can fill a small phone. Only count the offer once it has actually
  // rested in view, clear of the garland and the floating corner buttons. A tap counts immediately.
  $effect(() => {
    if (!panel || !asking || phase !== 'new') return;
    const root = panel.closest('.player__scroll');
    if (!root) return;
    const style = getComputedStyle(root);
    let timer: ReturnType<typeof setTimeout>;
    const observer = new IntersectionObserver(entries => {
      clearTimeout(timer);
      if (entries.at(-1)!.intersectionRatio >= 0.9) {
        timer = setTimeout(() => {
          if (panel?.isConnected && asking && !document.hidden && phase === 'new') {
            phase = 'seen';
            app.noteSongNotice();
          }
        }, 600);
      }
    }, { root, rootMargin: `-${style.paddingTop} 0px -${style.paddingBottom} 0px`, threshold: 0.9 });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  });

  async function enable(): Promise<void> {
    if (!asking || !app.songs.canSuggest) return;
    phase = 'saving';
    // Subscribe within the gesture, before any asynchronous work. Order alerts have their own switch.
    const activation = app.songs.set(true, app.data.cards);
    app.noteSongNotice();
    await activation;
    phase = 'result';
  }

  function dismiss(): void {
    phase = 'dismissed';
    app.noteSongNotice();
  }
</script>

{#if asking || phase === 'saving' || phase === 'result'}
  <div class="song-notice" bind:this={panel}>
    <p role="status">
      {#if phase === 'result'}
        <Icon name={app.songs.on ? 'check' : 'bell'} />
        {app.songs.on ? S.songNoticeEnabled : app.songs.offer === 'blocked' ? S.noticesBlocked : S.songNoticeFailed}
      {/if}
    </p>
    {#if phase !== 'result'}
      <p id={uid}>{S.songNotice}</p>
      <div class="song-notice__actions">
        <Button {...PLAYER.enableSongNotices} aria-describedby={uid} busy={phase === 'saving'} disabled={phase === 'saving'} onclick={enable} />
        <TextLink {...PLAYER_LINKS.later} disabled={phase === 'saving'} onclick={dismiss} />
      </div>
    {/if}
  </div>
{/if}

<style>
  @layer app {
    .song-notice {
      padding: var(--space-3);
      border-radius: var(--radius-lg);
      color: var(--color-text);
      background: var(--color-bg-deep);
      font-size: var(--text-md);
      font-weight: var(--font-weight-body);
      line-height: 1.25;
      text-wrap: balance;
    }

    :global(.ara__top) > .song-notice {
      margin-top: var(--space-4);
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
      gap: var(--space-3);
      margin-top: var(--space-1);
    }
  }
</style>
