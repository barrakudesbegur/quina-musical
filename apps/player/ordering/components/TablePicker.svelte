<script lang="ts">
  // «La teva taula» (UX.md § 4.9; D406): the event's tables to pick from, grouped by area in comandes's order, with
  // «Cap taula» last. A drawer stacked over Ajustos (its table row) or the bar drawer (the Cistella's «Canviar taula»).
  // A pick saves at once and closes the picker (`drawer-close`); the row or the chip that opened it shows the new label.
  // States: loading, error (with «Torna-ho a provar»), empty; offline it shows the list read earlier in the visit.
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import RadioCard from '../../../../packages/ui/components/RadioCard.svelte';
  import RadioCardGroup from '../../../../packages/ui/components/RadioCardGroup.svelte';
  import Drawer from '../../components/Drawer.svelte';
  import { tableGroups } from '../logic/table.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    store: OrderingStore;
    onclose: () => void;
  }

  let { store, onclose }: Props = $props();

  let open = $state(true);
  const groups = $derived(store.tables === null ? [] : tableGroups(store.tables));
  const uid = $props.id();

  $effect(() => {
    if (store.tables === null && store.tablesStatus !== 'loading') void store.loadTables();
  });

  function pick(tableId: string | null): void {
    store.setTable(tableId);
    open = false;
  }
</script>

<Drawer name="taula" title={O.tablePickerTitle} bind:open {onclose}>
  <p class="table-picker__hint">{O.tablePickerHint}</p>
  {#if store.tables === null}
    {#if store.tablesStatus === 'error'}
      <Notice layout="box" color="red" text={O.tablesError} live="assertive">
        {#snippet trailing()}<Button color="navy" size="s" label={O.retry} onclick={() => void store.loadTables()} />{/snippet}
      </Notice>
    {:else}
      <Notice layout="note" text={O.tablesLoading} progress="dots" />
    {/if}
  {:else if groups.length === 0}
    <p class="table-picker__empty">{O.tablesEmpty}</p>
  {:else}
    <!-- One radio group for every table (one Tab stop, the arrows across the areas), each area under its heading. -->
    <RadioCardGroup label={O.tablePickerTitle}>
      {#each groups as group, i (group.area?.id ?? '')}
        {#if group.area !== null}
          <h3 class="table-picker__heading" id="{uid}-area-{i}">{group.area.label}</h3>
        {/if}
        {#each group.tables as table (table.id)}
          <RadioCard label={table.label} checked={store.tableId === table.id} onchange={() => { pick(table.id); }} />
        {/each}
      {/each}
      <RadioCard label={O.tableNoneOption} checked={store.tableId === null} onchange={() => { pick(null); }} />
    </RadioCardGroup>
  {/if}
</Drawer>

<style>
  @layer app {
  .table-picker__hint,
  .table-picker__empty {
    margin: 0;
    color: var(--color-text-soft);
    text-wrap: pretty;
  }

  .table-picker__heading {
    margin: var(--space-3) 0 0;
    font-family: var(--font-display);
    font-size: var(--player-text-small, 0.9375rem);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-soft);
    text-wrap: balance;
  }
  }
</style>
