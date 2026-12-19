<script lang="ts">
  import { CELEBRATION_CHOICES, type CelebrationMusic, type WinKind } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';

  let { kind, current, menu = false }: { kind: WinKind; current?: CelebrationMusic; menu?: boolean } = $props();
  const model = getConsole();
  const field = $derived(kind === 'line' ? 'lineMusic' : 'bingoMusic');
  const selected = $derived(current ?? model.show.state?.game[field] ?? (kind === 'line' ? 'winningSong' : 'victory'));
</script>

<div class="win-music" class:win-music--menu={menu} role="group" aria-label={S.celebration.music + ' · ' + S.check.kind[kind]}>
  {#each CELEBRATION_CHOICES as choice (choice)}
    {#if kind !== 'standing' || choice !== 'lastReveal'}
      <button type="button" aria-pressed={choice === selected} disabled={!model.can('setGame')}
        onclick={() => model.act('setGame', { [field]: choice })}>
        {S.celebration.choices[choice]}
      </button>
    {/if}
  {/each}
</div>

<style>
  @layer app {
  .win-music {
    display: grid;
    grid-auto-rows: 1fr;
    block-size: 100%;
    border: var(--line-width) solid var(--color-ink);
    border-radius: var(--radius-md);
    background: var(--color-ink);
    box-shadow: 0 3px var(--color-ink);
    gap: 1px;
    overflow: clip;
  }
  .win-music--menu { block-size: auto; grid-auto-rows: minmax(2.5rem, auto); }
  button {
    min-block-size: 0;
    border-radius: 0;
    background: var(--color-snow);
    color: var(--color-ink);
    border: 0;
    font: inherit;
    font-size: var(--text-sm);
    font-weight: var(--font-weight-strong);
    padding: 0 var(--space-3);
    cursor: pointer;
    touch-action: manipulation;
  }
  button[aria-pressed='true'] { background: var(--color-gold); }
  button:focus-visible { outline: 3px solid currentColor; outline-offset: -4px; }
  }
</style>
