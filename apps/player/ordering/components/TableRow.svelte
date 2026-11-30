<script lang="ts">
  // Ajustos's «La teva taula» row (UX.md § 4.9; D406): the table's label as its value («🌵», or «Cap»), and a chevron;
  // it opens the table picker over Ajustos, where the player changes it or picks «Cap taula». Only while ordering is
  // on (Ajustos leaves it out otherwise). Ajustos's own row look (MenuView's `menu__row-button`).
  import Icon from '../../components/Icon.svelte';
  import type { OrderingStore } from '../model.svelte.ts';
  import { SHELL_O as O } from '../strings-shell.ts';

  let { store, onopen }: { store: OrderingStore; onopen: () => void } = $props();

  // The label comes from the event's list: read it once per visit if it isn't yet.
  $effect(() => {
    if (store.tables === null && store.tablesStatus === 'idle') void store.loadTables();
  });

  const value = $derived(store.tableId === null ? O.tableNone : store.tableLabel);
</script>

<li class="menu__row">
  <button type="button" class="menu__row-button" aria-haspopup="dialog" data-testid="table-row" onclick={onopen}>
    <Icon name="table" />
    <span class="menu__label">{O.tableRow}</span>
    {#if value !== null}<span class="menu__value">{value}</span>{/if}
    <span class="menu__chevron"><Icon name="chevron" /></span>
  </button>
</li>
