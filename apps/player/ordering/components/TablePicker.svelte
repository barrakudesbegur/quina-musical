<script lang="ts">
  // The table map (UX.md § 4.9; D406; COMPONENTS.md › the table map): one drawer, stacked over Ajustos («La teva
  // taula») or over the bar drawer from the Cistella's destination line («On et trobem?», `context: 'delivery'`).
  // - The map: comandes's venue map (logic/venue-map.ts) drawn by the design system's MapPicker, one radio group. A tap
  //   (Space, Enter) on a table picks it: gold and stamped (`table-pick`), saved as the phone's destination at once, and
  //   300 ms later the drawer closes (`drawer-close`, silent: the app closes it); taps wait for it meanwhile. The arrows
  //   only move the focus; ↓ from the bottom row goes into «Un altre lloc».
  // - «Un altre lloc»: a plain text field (40 characters) with its check (`place-chosen`). Typing chooses it (any
  //   table's gold goes at once); the place saves as it's typed (logic/place-saver.ts: 300 ms after the last key, on
  //   leaving the field, and as the drawer leaves); Done or Enter closes the drawer. A table picked empties it.
  // - «Treu la taula» (Ajustos only): clears the table or the place; the drawer stays open. Its space is always kept: it
  //   fades in and out (opacity and visibility), so nothing ever moves.
  // - States: loading, error (with «Torna-ho a provar»), empty (no map, or no table on it); the field works in each.
  //   The map is read again when comandes says it changed (the store), and an open picker redraws in place, the gold
  //   staying on a table that's still there.
  import { untrack } from 'svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import MapPicker from '../../../../packages/ui/components/MapPicker.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Drawer from '../../components/Drawer.svelte';
  import { PLACE_MAX } from '../../logic/storage.ts';
  import { haptic, tick } from '../haptics.ts';
  import { PlaceSaver } from '../logic/place-saver.ts';
  import { venuePlan } from '../logic/venue-map.ts';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    store: OrderingStore;
    /** Where it was opened from: Ajustos's row, or the Cistella's destination line (no «Treu la taula» there). */
    context: 'settings' | 'delivery';
    onclose: () => void;
  }

  let { store, context, onclose }: Props = $props();

  /** The hold between a pick's stamp and the drawer leaving, so the eye sees the pick (`drawer-close`). */
  const PICK_HOLD_MS = 300;

  let open = $state(true);
  /** A table was picked: taps wait until the drawer has gone. */
  let leaving = $state(false);
  const initial = untrack(() => store.destination);
  let place = $state(initial?.kind === 'place' ? initial.place : '');
  /** The field was typed in since the picker opened: it holds the choice now, until a table is picked or cleared. */
  let typing = $state(false);
  let field: HTMLInputElement | HTMLTextAreaElement | undefined = $state();

  const plan = $derived(store.tables === null ? null : venuePlan(store.tables));
  const title = $derived(context === 'delivery' ? O.whereTitle : O.tablePickerTitle);
  /** The gold table: the saved one, unless typing has chosen the field. */
  const picked = $derived(typing || store.destination?.kind !== 'table' ? null : store.destination.tableId);
  const placeChosen = $derived(place.trim() !== '');
  const chosen = $derived(picked !== null || placeChosen);

  const saver = new PlaceSaver((text) => {
    store.savePlace(text);
  });

  $effect(() => {
    untrack(() => {
      store.openedPicker();
    });
    return () => {
      saver.flush();
    };
  });

  function pickTable(tableId: string): void {
    if (leaving) return;
    saver.cancel();
    place = '';
    typing = false;
    haptic('pick');
    store.setDestination({ kind: 'table', tableId });
    leaving = true;
    setTimeout(() => (open = false), PICK_HOLD_MS);
  }

  function typed(event: Event): void {
    typing = true;
    if (event.currentTarget instanceof HTMLInputElement) saver.typed(event.currentTarget.value);
  }

  function done(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    saver.flush();
    open = false;
  }

  /** «Treu la taula»: nothing chosen, nothing saved; the drawer stays open and the focus rests on it. */
  function clear(event: MouseEvent): void {
    saver.cancel();
    place = '';
    typing = false;
    store.setDestination(null);
    const sheet = event.currentTarget instanceof HTMLElement ? event.currentTarget.closest('dialog') : null;
    sheet?.focus({ preventScroll: true });
  }
</script>

<Drawer
  name="taula"
  {title}
  bind:open
  {onclose}
  onleaving={() => {
    saver.flush();
  }}
>
  <div class="table-picker" data-context={context} data-testid="table-picker">
    {#if store.tables === null}
      {#if store.tablesStatus === 'error'}
        <!-- As the menu's error: the Notice, and «Torna-ho a provar» under it. -->
        <div class="table-picker__error" data-testid="tables-error">
          <Notice layout="box" color="red" icon="warning" text={O.tablesError} live="assertive" />
          <Button color="navy" size="m" icon="reload" label={O.retry} onclick={() => void store.loadTables()} />
        </div>
      {:else}
        <Notice layout="note" text={O.tablesLoading} progress="dots" />
      {/if}
    {:else if plan === null}
      <p class="table-picker__empty">{O.tablesEmpty}</p>
    {:else}
      <div class="table-picker__map" use:tick={'.map-picker__piece'}>
        <MapPicker {plan} value={picked} label={title} locked={leaving} below={() => field ?? null} onpick={pickTable} />
      </div>
    {/if}
    <TextField
      label={O.placeOption}
      labelLook="caps"
      placeholder={O.placePlaceholder}
      bind:value={place}
      bind:element={field}
      check={placeChosen}
      maxlength={PLACE_MAX}
      autocomplete="off"
      enterkeyhint="done"
      spellcheck="false"
      oninput={typed}
      onblur={() => {
        saver.flush();
      }}
      onkeydown={done}
      data-testid="table-place"
    />
    {#if context === 'settings'}
      <TextLink
        class="table-picker__clear"
        label={O.tableClear}
        data-shown={chosen || undefined}
        onclick={clear}
        data-testid="table-clear"
      />
    {/if}
  </div>
</Drawer>

<style>
  @layer app {
    .table-picker {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      padding-block-end: var(--space-2);
    }

    .table-picker__error {
      display: grid;
      gap: var(--space-3);
    }

    .table-picker__empty {
      margin: 0;
      color: var(--color-text-soft);
      text-wrap: pretty;
    }

    /* «Treu la taula»: quiet, under the field. Its space is always kept: it fades in once something is chosen and out
       when nothing is (visibility takes it out of the Tab order and the accessibility tree), so nothing ever moves. */
    .table-picker :global(.table-picker__clear) {
      justify-self: start;
      margin-block-start: calc(-1 * var(--space-2));
      margin-inline-start: calc(-1 * var(--space-3));
      color: var(--color-text-soft);
      visibility: hidden;
      opacity: 0;
      transition:
        opacity 120ms var(--ease-out),
        visibility 0s linear 120ms;
    }

    .table-picker :global(.table-picker__clear[data-shown]) {
      visibility: visible;
      opacity: 1;
      transition:
        opacity 120ms var(--ease-out),
        visibility 0s;
    }
  }
</style>
