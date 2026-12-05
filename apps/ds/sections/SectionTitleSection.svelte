<!--
  B17 · SectionTitle (the fix round of 4 Dec 2026: «Un altre lloc», «Condicions de venda» and «Com et cridem?» didn't
  look like the Cistella's section titles): one look for every section title of a page, as a heading, as TextField's
  caps label (the same class), with a quiet note, with something trailing, and a long label in a narrow column. Captions
  in English; the words are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import SectionTitle from '../../../packages/ui/components/SectionTitle.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();
  let name = $state('');
  let place = $state('');
</script>

<section class="ds-gallery__section" aria-labelledby="section-title">
  <h2 id="section-title">B17 · SectionTitle</h2>
  <p class="ds-prose">
    A page’s section title: small capitals in the text face (never Londrina at this size), tracked, in the soft text
    colour, balanced. Props: <code>label</code>, <code>note</code> (quiet words after it, plain case),
    <code>level</code> (h2–h4, h3 by default), <code>trailing</code> (a snippet on the same line, a word space after the
    words, wrapping under them when the line is full). A field whose label
    reads as a section title is TextField’s <code>labelLook="caps"</code>, which wears the same class. A drawer’s own big
    title is the sheet’s, not this.
  </p>
  <div class="ds-gallery__grid">
    {#snippet plain()}<div class="ds-section-title__stack"><SectionTitle label="Com t’ho donem?" /><SectionTitle label="Condicions de venda" level={4} /></div>{/snippet}
    {@render cell('a heading: h3 (the Cistella’s «Com t’ho donem?»), h4 (the legal texts’ «Condicions de venda»)', plain)}
    {#snippet withNote()}<SectionTitle label="Alcohol" note="tria’n 1" />{/snippet}
    {@render cell('with its note («· tria’n 1»: a product group’s rule)', withNote)}
    {#snippet trailing()}
      <SectionTitle label="Amb què?" note="tria’n 1">
        {#snippet trailing()}<span class="ds-section-title__missing">Tria’n un primer</span>{/snippet}
      </SectionTitle>
    {/snippet}
    {@render cell('with something trailing (a group missing its pick: «Tria’n un primer»): a word space after the words, spaced by the title itself', trailing)}
    {#snippet trailingNarrow()}
      <div style:inline-size="11rem">
        <SectionTitle label="Amb què?" note="tria’n 1">
          {#snippet trailing()}<span class="ds-section-title__missing">Tria’n un primer</span>{/snippet}
        </SectionTitle>
      </div>
    {/snippet}
    {@render cell('trailing in a 176 px column: it wraps under the words', trailingNarrow)}
    {#snippet field()}<TextField label="Com et cridem?" labelLook="caps" labelNote="opcional" placeholder="El teu nom" bind:value={name} />{/snippet}
    {@render cell('TextField’s caps label: the same class, still the input’s <label>', field)}
    {#snippet field2()}<TextField label="Un altre lloc" labelLook="caps" placeholder="Per exemple: vora la porta" bind:value={place} />{/snippet}
    {@render cell('the table map’s «Un altre lloc»', field2)}
    {#snippet narrow()}<div style:inline-size="11rem"><SectionTitle label="Quan vulguis, comanda una altra cosa" /></div>{/snippet}
    {@render cell('a long label in a 176 px column: it wraps, balanced', narrow)}
  </div>
</section>

<style>
  @layer app {
    .ds-section-title__stack {
      display: grid;
      gap: var(--space-3);
    }

    .ds-section-title__missing {
      color: var(--color-red-bright);
      font-size: 0.9375rem;
      letter-spacing: 0;
      text-transform: none;
    }
  }
</style>
