<!--
  The phone's Info drawer pieces (the user, 4 Dec 2026): B16 TitleRule, the title that is also a separator (every colour,
  both sizes, a long label in a narrow column), and the Premis page's bundle (apps/player/components/PrizeBundle.svelte):
  one list in the organizers' order, none highlighted, each prize beside its giver (Barrakudes's logo for the club's own,
  a sponsor's name plate while it has no file), won by someone, won by one of the phone's cards, and locked. Captions in
  English; the words are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import TitleRule from '../../../packages/ui/components/TitleRule.svelte';
  import type { ChipColor } from '../../../packages/ui/components/control-types.ts';
  import PrizeBundle from '../../player/components/PrizeBundle.svelte';
  import type { SavedCard } from '../../player/logic/storage.ts';
  import type { PrizeItem, PrizeLine } from '../../player/logic/view.ts';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  const club = (title: string, detail: string | null = null): PrizeItem => ({ title, detail, sponsor: null, club: true, logo: null });
  const sponsored = (title: string, sponsor: string): PrizeItem => ({ title, detail: null, sponsor, club: false, logo: null });
  const QUINA: PrizeItem[] = [
    club('Televisor'),
    sponsored('Sopar per a dues persones', 'Restaurant del Port'),
    sponsored("Circuit d'aigües al spa per a dues persones amb esmorzar inclòs", 'Hotel amb un nom molt i molt llarg'),
    club('Lot de Nadal', 'Torrons, neules, cava, xocolata, fuet i una samarreta de Barrakudes'),
  ];
  const line = (kind: PrizeLine['kind'], items: PrizeItem[], won = false, ownCardIds: number[] = []): PrizeLine => ({
    kind,
    headline: items.slice(0, 1),
    others: items.slice(1),
    items,
    won,
    ownCardIds,
  });
  const MINE: SavedCard[] = [{ id: 57, color: 3, name: null, addedAtMs: 0 }];
  const COLORS: { color: ChipColor; label: string }[] = [
    { color: 'gold', label: 'Línia' },
    { color: 'orange', label: 'Quina' },
    { color: 'green', label: 'Dempeus' },
  ];
</script>

<section class="ds-gallery__section" aria-labelledby="info-drawer">
  <h2 id="info-drawer">B16 · TitleRule, and the Premis page’s bundle</h2>
  <p class="ds-prose">
    TitleRule is a section’s title and its separator at once: full width, the label in a pill of its colour, a rule of the
    same colour out to each edge. Props: <code>color</code> (a palette), <code>size</code> (m, l), <code>level</code> (h2–h4).
    Under it, a bundle lists every prize in the order the organizers set in Admin (↑ ↓), each beside its giver.
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--info">
    {#snippet rules()}
      <div class="ds-info__stack">
        {#each COLORS as c (c.color)}<TitleRule label={c.label} color={c.color} />{/each}
        <TitleRule label="Quina" color="orange" size="l" />
      </div>
    {/snippet}
    {@render cell('colours (gold, orange, green) at m, and orange at l', rules)}
    {#snippet narrow()}
      <div class="ds-info__stack" style:inline-size="12rem"><TitleRule label="Últim cartró dempeus" color="green" /></div>
    {/snippet}
    {@render cell('a long label in a 192 px column: it wraps, balanced; the rules keep 16 px each', narrow)}
    {#snippet bundle()}<div class="ds-info__column"><PrizeBundle line={line('bingo', QUINA)} /></div>{/snippet}
    {@render cell('a bundle: the club’s logo, sponsors’ name plates (no file), a long title, a detail', bundle)}
    {#snippet won()}<div class="ds-info__column"><PrizeBundle line={line('line', QUINA.slice(0, 2), true)} /></div>{/snippet}
    {@render cell('won by someone: «Ja té guanyador» under the title', won)}
    {#snippet mine()}<div class="ds-info__column"><PrizeBundle line={line('line', QUINA.slice(0, 2), true, [57])} mine={MINE} /></div>{/snippet}
    {@render cell('won by one of the phone’s cards: its mark, highlighted', mine)}
    {#snippet locked()}<div class="ds-info__column"><PrizeBundle line={line('bingo', [], true)} locked /></div>{/snippet}
    {@render cell('a locked round won before its reveal: the title and «Ja té guanyador», no prizes', locked)}
  </div>
</section>

<style>
  @layer app {
    .ds-gallery__grid--info {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
    }

    .ds-info__stack {
      display: grid;
      gap: var(--space-4);
    }

    .ds-info__column {
      inline-size: min(100%, 358px);
      justify-self: center;
    }
  }
</style>
