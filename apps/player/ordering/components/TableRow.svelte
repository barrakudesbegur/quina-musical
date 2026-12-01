<script lang="ts">
  // Ajustos's «La teva taula» row (UX.md § 4.9; D406): where the player is as its value (a table's label, a place typed
  // in cut with an ellipsis, at most 40 % of the row and less before «La teva taula» would wrap, or «Cap»), and a chevron; it opens the table map over Ajustos. Only while ordering is on
  // (Ajustos leaves it out otherwise). Ajustos's own row look (MenuView's `menu__row-button`). While the map covers
  // Ajustos the value waits, and as the map starts to leave it rolls to the new one (`table-saved`, 120 ms later).
  import { untrack } from 'svelte';
  import RollingText from '../../../../packages/ui/components/RollingText.svelte';
  import { drawerCover } from '../../components/drawer-cover.ts';
  import Icon from '../../components/Icon.svelte';
  import type { OrderingStore } from '../model.svelte.ts';
  import { SHELL_O as O } from '../strings-shell.ts';

  let { store, onopen }: { store: OrderingStore; onopen: () => void } = $props();

  /** `table-saved`: the roll starts this long after the map starts to leave. */
  const ROLL_DELAY_MS = 120;

  // The label comes from the event's list: read it once per visit if it isn't yet.
  $effect(() => {
    if (store.tables === null && store.tablesStatus === 'idle') void store.loadTables();
  });

  const destination = $derived(store.destination);
  const value = $derived(destination === null ? O.tableNone : destination.kind === 'place' ? destination.place : store.tableLabel);
  const cover = drawerCover();
  let held = untrack(() => value);
  /** The value shown: the new one only once nothing covers Ajustos (the map has started to leave). */
  const shown = $derived.by(() => {
    if (!cover.covered) held = value;
    return held;
  });
</script>

<li class="menu__row">
  <button type="button" class="menu__row-button" aria-haspopup="dialog" data-testid="table-row" onclick={onopen}>
    <Icon name="table" />
    <span class="menu__label table-row__label">{O.tableRow}</span>
    {#if shown !== null}<span class="menu__value table-row__value" data-testid="table-row-value"><RollingText value={shown} delay={ROLL_DELAY_MS} /></span>{/if}
    <span class="menu__chevron"><Icon name="chevron" /></span>
  </button>
</li>

<style>
  @layer app {
    /* A long typed place gives way first: the row's own words stay on one line at 360 px, and the place is cut. */
    .table-row__label {
      white-space: nowrap;
    }

    .table-row__value {
      flex: 0 1 auto;
      min-width: 0;
    }
  }
</style>
