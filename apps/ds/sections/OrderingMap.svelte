<!--
  The gallery's «Comandes · the table map» section (apps/player/ordering/COMPONENTS.md › the table map; UX.md § 4.9):
  B14 MapPicker on the Quina's venue map (the comandes mock's: five long tables of five, «Premis» and «Escenari» across
  the top, «Barra» along the bottom), live: tap a table (`table-pick`), use the arrows (they only move the focus; ↓ from
  the bottom row enters the field), type in «Un altre lloc» (B9 TextField's `check`: `place-chosen`), and «Treu la
  taula» (its space always kept). Then the picker's states (loading, error, empty), a band whose label is too long for
  its half (the icons go, then an ellipsis), a point, an area, a round and a turned table, the long free-text label, a
  narrow box (the plan scrolls sideways rather than shrink a table under 44 px), E9 RollingText (`table-saved`) and the
  Cistella's destination line. Captions are English with GLOSSARY.md's terms; the specimens' words are UI content, so
  Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import MapPicker from '../../../packages/ui/components/MapPicker.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import RollingText from '../../../packages/ui/components/RollingText.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import type { Plan, PlanPiece } from '../../../packages/ui/components/map-plan.ts';
  import DestinationLine from '../../player/ordering/components/DestinationLine.svelte';
  import { O } from '../../player/ordering/strings.ts';
  import './ordering.css';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // ---- the Quina's venue map (the mock's geometry, map units) -----------------------------------------------------
  const COLUMNS = ['A', 'B', 'C', 'D', 'E'];
  const piece = (column: number, row: number, over: Partial<PlanPiece> = {}): PlanPiece => {
    const label = `${COLUMNS[column] ?? '?'}${String(row + 1)}`;
    return { id: label, label, name: O.tableName(label), shape: 'rect', x: 40 + 70 * column, y: 90 + 52 * row, width: 56, height: 52, rotation: 0, ...over };
  };
  const QUINA: Plan = {
    width: 360,
    height: 388,
    pieces: COLUMNS.flatMap((_, column) => [0, 1, 2, 3, 4].map((row) => piece(column, row))),
    marks: [
      { id: 'premis', label: 'Premis', icon: 'gift', x: 92, y: 28, width: 168, height: 40 },
      { id: 'escenari', label: 'Escenari', icon: 'music', x: 268, y: 28, width: 168, height: 40 },
      { id: 'barra', label: 'Barra', icon: 'glass', x: 180, y: 360, width: 344, height: 40 },
    ],
    areas: [],
  };

  let picked = $state<string | null>('B3');
  let place = $state('');
  let typing = $state(false);
  let field: HTMLInputElement | HTMLTextAreaElement | undefined = $state();
  const gold = $derived(typing ? null : picked);
  const chosen = $derived(gold !== null || place.trim() !== '');

  // ---- edge cases -------------------------------------------------------------------------------------------------
  /** A half band too narrow for its words and both icons: the icons go first, then the words end in an ellipsis. */
  const LONG_BANDS: Plan = {
    width: 360,
    height: 150,
    pieces: [piece(0, 0, { id: 'x', label: 'A1', y: 110 }), piece(4, 0, { id: 'y', label: 'E1', y: 110 })],
    marks: [
      { id: 'a', label: 'Premis de la quina', icon: 'gift', x: 92, y: 28, width: 168, height: 40 },
      { id: 'b', label: 'Escenari i equip de so', icon: 'music', x: 268, y: 28, width: 168, height: 40 },
      { id: 'c', label: 'Entrada', icon: 'map-pin', x: 180, y: 110, width: null, height: null },
    ],
    areas: [],
  };
  /** An area, a round table, a turned one, and the long free-text label on a long table. */
  const SHAPES: Plan = {
    width: 360,
    height: 300,
    pieces: [
      piece(0, 0, { id: 'l1', label: 'Taula dels avis', x: 70, y: 70, width: 80, height: 60 }),
      piece(0, 1, { id: 'l2', label: 'C2', x: 70, y: 130, width: 80, height: 60 }),
      piece(0, 2, { id: 'l3', label: 'C3', x: 70, y: 190, width: 80, height: 60 }),
      piece(1, 0, { id: 'r1', label: '🎄 7', shape: 'round', x: 220, y: 90, width: 70, height: 70 }),
      piece(2, 0, { id: 't1', label: '9', x: 290, y: 220, width: 80, height: 50, rotation: 30 }),
    ],
    marks: [],
    areas: [{ id: 'carpa', label: 'Carpa', x: 16, y: 24, width: 200, height: 260 }],
  };
  let shapePicked = $state<string | null>('l1');
  let bandPicked = $state<string | null>(null);

  // ---- RollingText and the destination line ----------------------------------------------------------------------
  const ROW_VALUES = ['Cap', 'B3', 'Al costat de l’escenari, vora la porta', 'Taula dels avis'];
  let rowAt = $state(0);
  const LINES = [O.pickWhere, O.atTable('B3'), 'Al costat de l’escenari, vora la porta'];
  let lineAt = $state(1);
  let lineRing = $state(false);
  /** The line under «A la barra» (D499): «Si no vens, te la portem …». */
  let linePickup = $state(false);
  function ring(): void {
    lineRing = true;
    setTimeout(() => (lineRing = false), 1000);
  }
</script>

<section class="ds-gallery__section ds-ordering" aria-labelledby="comandes-map">
  <h2 id="comandes-map">Comandes · the table map</h2>
  <p class="ds-prose">
    «La teva taula» and «On t’ho portem?» (apps/player/ordering/components/TablePicker.svelte) are built from these:
    B14 MapPicker drawing comandes’s venue map, B9 TextField with its check, a quiet TextLink, and E9 RollingText for
    the value behind the drawer. Tap, type and use the arrows: everything below is live.
  </p>

  <h3>B14 · MapPicker, the Quina’s venue: five long tables of five</h3>
  <div class="ds-gallery__grid ds-gallery__grid--wide">
    {#snippet m1()}
      <div class="ds-ordering__stack ds-ordering-map__picker">
        <MapPicker
          plan={QUINA}
          value={gold}
          label={O.tablePickerTitle}
          below={() => field ?? null}
          onpick={(id) => {
            picked = id;
            place = '';
            typing = false;
          }}
        />
        <TextField
          label={O.placeOption}
          placeholder={O.placePlaceholder}
          bind:value={place}
          bind:element={field}
          check={place.trim() !== ''}
          maxlength={40}
          autocomplete="off"
          enterkeyhint="done"
          oninput={() => (typing = true)}
        />
        <TextLink
          class="ds-ordering-map__clear"
          label={O.tableClear}
          data-shown={chosen || undefined}
          onclick={() => {
            picked = null;
            place = '';
            typing = false;
          }}
        />
      </div>
    {/snippet}
    {@render cell('the map (one radio group: a tap, Space or Enter picks; the arrows only move the focus, ↓ from the bottom row enters the field), «Un altre lloc» with its check (typing takes any table’s gold away), «Treu la taula» fading in and out in a space always kept', m1)}
    {#snippet m2()}
      <div class="ds-ordering__stack ds-ordering-map__picker">
        <Notice layout="note" text={O.tablesLoading} progress="dots" />
        <TextField label={O.placeOption} placeholder={O.placePlaceholder} check={false} />
      </div>
    {/snippet}
    {@render cell('loading: the field already works under it', m2)}
    {#snippet m3()}
      <div class="ds-ordering__stack ds-ordering-map__picker">
        <Notice layout="box" color="red" icon="warning" text={O.tablesError} live="off" />
        <Button color="navy" size="m" icon="reload" label={O.retry} />
        <TextField label={O.placeOption} placeholder={O.placePlaceholder} check={false} />
      </div>
    {/snippet}
    {@render cell('error, with «Torna-ho a provar»', m3)}
    {#snippet m4()}
      <div class="ds-ordering__stack ds-ordering-map__picker">
        <p class="ds-ordering-map__empty">{O.tablesEmpty}</p>
        <TextField label={O.placeOption} placeholder={O.placePlaceholder} value="vora la porta" check={true} />
      </div>
    {/snippet}
    {@render cell('empty (no map yet, or no table on it), the field holding a place: its check marked', m4)}
  </div>

  <h3>B14 · the edge cases: long landmark labels, a point, an area, shapes, a long table label, a narrow box</h3>
  <div class="ds-gallery__grid ds-gallery__grid--wide">
    {#snippet e1()}<MapPicker plan={LONG_BANDS} value={bandPicked} label="Bandes" onpick={(id) => (bandPicked = id)} />{/snippet}
    {@render cell('half bands with long labels: the icons go first, then the words end in an ellipsis, never over the icons or out of the band; «Entrada» has no size, so it’s a small label at its point', e1)}
    {#snippet e2()}<MapPicker plan={SHAPES} value={shapePicked} label="Formes" onpick={(id) => (shapePicked = id)} />{/snippet}
    {@render cell('an area (a faint dashed rectangle, its label in a corner, never tapped), a round table, a turned one standing alone, and a free-text label on a long table (13 px, three lines at most; its full name for screen readers)', e2)}
    {#snippet e3()}<div class="ds-ordering-map__narrow"><MapPicker plan={QUINA} value="C4" label="Estret" /></div>{/snippet}
    {@render cell('a box too narrow (220 px): the plan keeps every table’s rectangle at 44 px or more and scrolls sideways', e3)}
  </div>

  <h3>E9 · RollingText (table-saved) and the Cistella’s destination line</h3>
  <div class="ds-gallery__grid">
    {#snippet r1()}
      <div class="ds-ordering__stack">
        <p class="ds-ordering-map__row"><span>{O.tableRow}</span><span class="ds-ordering-map__value"><RollingText value={ROW_VALUES[rowAt % ROW_VALUES.length] ?? ''} delay={120} /></span></p>
        <Button color="grey" size="xs" label="Canvia el valor" onclick={() => rowAt++} />
      </div>
    {/snippet}
    {@render cell('one line: the old value rises out as the new one rises in (260 ms, 120 ms after the drawer starts to leave); a long place ends in an ellipsis', r1)}
    {#snippet r2()}
      <div class="ds-ordering__stack">
        <DestinationLine text={LINES[lineAt % LINES.length] ?? ''} kicker={linePickup && lineAt % LINES.length !== 0 ? O.ifNotComing : null} empty={lineAt % LINES.length === 0} ring={lineRing} onopen={() => lineAt++} />
        <div class="ds-ordering__buttons">
          <Button color="grey" size="xs" label="Canvia" onclick={() => lineAt++} />
          <Button color="grey" size="xs" label="Digues on ets (anella)" onclick={ring} />
          <Button color="grey" size="xs" label={linePickup ? 'Te la portem' : 'A la barra'} onclick={() => (linePickup = !linePickup)} />
        </div>
      </div>
    {/snippet}
    {@render cell('the location line (map-pin): a table, a typed place (two lines at most; the box always keeps two lines, so nothing under it moves), or «Tria on ets ›»; the missing pick’s red ring; under «A la barra», where a member brings it if the player doesn’t come (D499)', r2)}
    {#snippet r3()}
      <div class="ds-ordering__stack">
        <DestinationLine text={O.atTable('B3')} kicker={O.ifNotComing} label={O.ifNotComingTable('B3')} empty={false} ring={false} onopen={() => {}} />
        <DestinationLine text="Al costat de l’escenari, vora la porta" kicker={O.ifNotComing} label={O.ifNotComingPlace('Al costat de l’escenari, vora la porta')} empty={false} ring={false} onopen={() => {}} />
      </div>
    {/snippet}
    {@render cell('under «A la barra» (D499: every order says where the player is): «Si no vens, te la portem» quiet over the table or the typed place, named with the whole sentence; the line moves to the card picked (destination-move: «A la barra» glides by its height as it fades in there, 220 ms), so the page keeps its length', r3)}
  </div>
</section>

<style>
  @layer app {
    .ds-ordering-map__picker {
      justify-items: stretch;
      inline-size: 100%;
    }

    .ds-ordering-map__picker :global(.ds-ordering-map__clear) {
      justify-self: start;
      color: var(--color-text-soft);
      visibility: hidden;
      opacity: 0;
      transition:
        opacity 120ms var(--ease-out),
        visibility 0s linear 120ms;
    }

    .ds-ordering-map__picker :global(.ds-ordering-map__clear[data-shown]) {
      visibility: visible;
      opacity: 1;
      transition:
        opacity 120ms var(--ease-out),
        visibility 0s;
    }

    .ds-ordering-map__empty {
      margin: 0;
      color: var(--color-text-soft);
      text-wrap: pretty;
    }

    .ds-ordering-map__narrow {
      inline-size: 220px;
      max-inline-size: 100%;
    }

    .ds-ordering-map__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      inline-size: 100%;
      margin: 0;
      font-weight: 900;
    }

    .ds-ordering-map__value {
      display: grid;
      max-inline-size: 40%;
      color: var(--color-text-soft);
    }
  }
</style>
