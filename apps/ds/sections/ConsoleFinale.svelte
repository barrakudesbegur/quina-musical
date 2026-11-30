<!--
  The gallery's F2 · the finale's Dempeus row (console density only): the console's own FinaleStage, with the demo
  fixtures' Desgraciat finale (packages/ui/fixtures/states.ts: eight finalists on stage, «Love Story» takes out three,
  then the 22nd song leaves #57). Each specimen gets a ConsoleModel stand-in (ConsoleStub.svelte) with that state, so
  «Editar» and «Al revés» work here and change nothing else. Captions in English (GLOSSARY.md).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { FinaleInfo } from '@quina/protocol';
  import { flowOf } from '../../../packages/ui/flow.ts';
  import { FIXTURES, type FullState } from '../../../packages/ui/fixtures/states.ts';
  import FinaleStage from '../../console/components/FinaleStage.svelte';
  import FinaleButton from '../../console/components/FinaleButton.svelte';
  import ConsoleStub from './ConsoleStub.svelte';

  const now = Date.now();

  /** A finale fixture's state, with the console's own finale switches («Editar», «Al revés») working on the stand-in. */
  function stub(fixture: string, { editing = false, reversed = false } = {}) {
    const script = FIXTURES[fixture]?.(now);
    if (!script) throw new Error(`ds: no fixture ${fixture}`);
    const state = script.state as FullState;
    const model = $state({
      show: { state, flow: flowOf(state), now, demo: true },
      catalog: null,
      finaleEditing: editing,
      finaleReversed: reversed,
      can: () => true,
      openFinalePad: () => {},
      removeFinalist: () => {},
      setFinaleReversed(on: boolean) {
        model.finaleReversed = on;
      },
    });
    return { model, finale: state.finale as FinaleInfo };
  }

  const ROWS = [
    { caption: 'eight finalists, three fallen at «Love Story»: faded at their places with a ✗ until the next Spin; five standing', ...stub('finaleFallen') },
    { caption: '«Editar» on: a × on each one standing, «+ Afegir» beside it (D-h’s xs buttons)', ...stub('finaleFallen', { editing: true }) },
    { caption: '«Al revés» on: the row the other way round', ...stub('finaleFallen', { reversed: true }) },
    { caption: 'the winner, #57: the party nino, the count in gold; no «Editar» any more', ...stub('finaleCelebration') },
  ];
</script>

{#snippet cell(caption: string, body: Snippet)}
  <figure class="ds-gallery__cell">
    <div class="ds-gallery__stage" lang="ca">{@render body()}</div>
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="s-f-start">
  <h2 id="s-f-start">«Final a l'escenari» (the Desgraciat round's claim slot)</h2>
  <p class="ds-prose">
    Two sizes only (F75, 30 Nov): the usual one while more than 10 stand, then grown in one step as it becomes the
    recommended action, its slot ringed in gold with the «Recomanat» tag, its words bigger on two lines; the podium icon
    keeps its usual size. Each in a slot as tall as the tablet’s top row.
  </p>
  <div class="ds-gallery__grid ds-f-start__grid">
    {#snippet n()}<div class="thumb-cluster__slot ds-f-start__slot" data-size="normal"><FinaleButton size="normal" standing={11} /></div>{/snippet}
    {@render cell('11 standing: the usual size', n)}
    {#snippet l()}<div class="thumb-cluster__slot ds-f-start__slot" data-size="large" data-ring="gold"><FinaleButton size="large" standing={10} /></div>{/snippet}
    {@render cell('10 standing: grown, recommended (the gold ring is the slot’s, R1)', l)}
  </div>
</section>

<section class="ds-gallery__section" aria-labelledby="s-f3">
  <h2 id="s-f3">F2 · The finale's Dempeus row (console)</h2>
  <p class="ds-prose">
    The Dempeus tab once the finale is on (D187): the count, «Editar» and «Al revés», then a nino per finalist on its card
    number’s plate (finalists are card numbers, never names). The demo fixtures’ Desgraciat finale.
  </p>
  <div class="ds-gallery__grid ds-f3__grid">
    {#each ROWS as row (row.caption)}
      {#snippet b()}<div class="ds-f3__tab"><ConsoleStub model={row.model}><FinaleStage finale={row.finale} /></ConsoleStub></div>{/snippet}
      {@render cell(row.caption, b)}
    {/each}
  </div>
</section>

<style>
  @layer app {
  .ds-f-start__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr));
  }

  /* The tablet's claim slot: 84 px tall as usual, 212 px grown (console.css › data-finale) */
  .ds-f-start__slot {
    display: flex;
    height: 5.25rem;
    --ring-drop: 5px;
    --ds-radius: var(--radius-lg);
  }

  .ds-f-start__slot[data-size='large'] {
    height: 13.25rem;
  }

  .ds-f-start__slot > :global(*) {
    flex: 1;
  }

  .ds-f3__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 40rem), 1fr));
  }

  /* The tab's panel behind the row, as in the Dempeus tab */
  .ds-f3__tab {
    padding: var(--space-3);
    border: var(--line-width-bold) solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }
  }
</style>
