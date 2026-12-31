<script lang="ts">
  import { formatCardRanges, parseCardRanges, supportedCards, type LiveCards } from '@quina/protocol';

  let { ranges, live, typeOf, standing }: {
    ranges: string;
    live: LiveCards;
    typeOf: (id: number) => string | undefined;
    standing: boolean;
  } = $props();

  const numbers = (ids: number[]) => formatCardRanges(ids).replaceAll('-', '‑') || '—';
  const active = $derived(parseCardRanges(ranges));
  const groups = $derived.by(() => {
    const byType = new Map<string, number[]>([['normal', []], ['especial', []]]);
    for (const id of active) {
      const type = typeOf(id) ?? '';
      if (!byType.has(type)) byType.set(type, []);
      byType.get(type)!.push(id);
    }
    return [...byType].map(([type, ids]) => ({
      type,
      label: type === 'normal' ? 'Normals' : type === 'especial' ? 'Especials' : type || 'Sense tipus',
      count: ids.length,
      ranges: numbers(ids),
    }));
  });
  const exceptions = $derived.by(() => {
    const seen = new Set(live.seen);
    const known = new Set([...active, ...live.excluded]);
    const waiting = live.seen.filter(id => !known.has(id));
    const supported = new Set(standing ? supportedCards(live.seen, live.excluded, typeOf) : []);
    return [
      { label: 'Pendents', ids: waiting.filter(id => !supported.has(id)) },
      { label: 'Després del Desgraciat', ids: waiting.filter(id => supported.has(id)) },
      { label: 'Només a mà', ids: active.filter(id => !seen.has(id)) },
      { label: 'Exclosos', ids: live.excluded },
    ].filter(group => group.ids.length);
  });
  const count = $derived(exceptions.reduce((total, group) => total + group.ids.length, 0));
  // Keep both counts above the controls even with hundreds of non-contiguous numbers.
  const long = $derived(groups.some(group => group.ranges.length > 48));
</script>

<div class="live-card-list">
  {#if long}
    {#each groups as group (group.type)}
      <details>
        <summary>{group.label} ({group.count})</summary>
        <div class="numbers">{group.ranges}</div>
      </details>
    {/each}
  {:else}
    <dl aria-label="Cartrons en joc">
      {#each groups as group (group.type)}
        <dt>{group.label} ({group.count})</dt>
        <dd>{group.ranges}</dd>
      {/each}
    </dl>
  {/if}
  {#if count}
    <details>
      <summary>{count === 1 ? '1 excepció' : count + ' excepcions'}</summary>
      <dl>
        {#each exceptions as group (group.label)}
          <dt>{group.label}</dt>
          <dd>{numbers(group.ids)}</dd>
        {/each}
      </dl>
    </details>
  {/if}
</div>

<style>
  @layer components {
    .live-card-list {
      font-size: 0.875rem;
      line-height: 1.4;
      font-weight: 800;
      margin-block: 8px 12px;
      color: var(--color-text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
      gap: 4px 12px;
      margin: 0;
      overflow-wrap: anywhere;
    }

    .numbers, details dl {
      max-block-size: 7lh;
      overflow: auto;
      color: var(--color-text);
      overflow-wrap: anywhere;
    }

    dd {
      margin: 0;
      color: var(--color-text);
    }

    summary {
      cursor: pointer;
      min-block-size: 44px;
      padding-block: 12px;
    }
  }
</style>
