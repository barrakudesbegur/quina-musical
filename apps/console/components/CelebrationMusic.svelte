<script lang="ts">
  import { CELEBRATION_CHOICES, type CelebrationMusic, type WinKind } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';

  let { kind, current, menu = false }: { kind: WinKind; current?: CelebrationMusic; menu?: boolean } = $props();
  const model = getConsole();
  const field = $derived(kind === 'line' ? 'lineMusic' : 'bingoMusic');
  const selected = $derived(current ?? model.show.state?.game[field] ?? (kind === 'line' ? 'winningSong' : 'victory'));
  const label = $derived(S.celebration.music + ' · ' + S.check.kind[kind]);
  const options = $derived(CELEBRATION_CHOICES.filter((choice) => kind !== 'standing' || choice !== 'lastReveal')
    .map((id) => ({ id, label: S.celebration.short[id] })));
  const pick = (choice: typeof CELEBRATION_CHOICES[number]) => model.act('setGame', { [field]: choice });
</script>

<div class="win-music" data-menu={menu || undefined} role="group" aria-label={label}>
  {#each options as option (option.id)}
    <button type="button" aria-pressed={option.id === selected} disabled={!model.can('setGame')}
      title={S.celebration.choices[option.id]} onclick={() => pick(option.id)}>
      {option.label}
    </button>
  {/each}
</div>

<style>
  @layer app {
  .win-music {
    display: grid;
    grid-auto-rows: minmax(0, 1fr);
    block-size: 100%;
    border: var(--line-width) solid var(--color-ink);
    border-radius: var(--radius-md);
    background: var(--color-ink);
    box-shadow: 0 3px var(--color-ink);
    gap: 1px;
    overflow: clip;
  }
  .win-music[data-menu] { block-size: 6rem; }
  button {
    min-block-size: 0;
    border-radius: 0;
    background: var(--color-snow);
    color: var(--color-ink);
    border: 0;
    font: inherit;
    font-size: var(--text-xs);
    font-weight: var(--font-weight-strong);
    padding: 0 var(--space-2);
    cursor: pointer;
    touch-action: manipulation;
  }
  button[aria-pressed='true'] { background: var(--color-gold); }
  button:focus-visible { outline: 3px solid currentColor; outline-offset: -4px; }
  }
</style>
