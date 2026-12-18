<!--
  The phone's Info drawer pieces (the user, 4 Dec 2026): its «Horari | Premis» tabs, Horari's «Previsió en directe» (TabPanels over the SegmentedControl,
  as InfoDrawer draws them: the clock and the trophy), B16 TitleRule, the title that is also a separator (every colour,
  both sizes, a long label in a narrow column), and the Premis page's bundle (apps/player/components/PrizeBundle.svelte):
  one list in the organizers' order, none highlighted, each prize beside its giver (Barrakudes's own round orange
  sticker for the club's, a sponsor's name plate while it has no file), won by someone else (nothing says so), by one of
  the phone's cards, and locked. Captions in English; the words are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import TitleRule from '../../../packages/ui/components/TitleRule.svelte';
  import type { ChipColor } from '../../../packages/ui/components/control-types.ts';
  import PrizeBundle from '../../player/components/PrizeBundle.svelte';
  import ScheduleLive from '../../player/components/ScheduleLive.svelte';
  import TabPanels from '../../player/ordering/components/TabPanels.svelte';
  import { SHELL_O } from '../../player/ordering/strings-shell.ts';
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
  /** Info's tabs, as InfoDrawer gives them. */
  const INFO_TABS = [
    { id: 'horari', label: SHELL_O.infoTabs.horari, icon: 'clock' },
    { id: 'premis', label: SHELL_O.infoTabs.premis, icon: 'trophy' },
  ] as const;
  type InfoTabId = (typeof INFO_TABS)[number]['id'];
  let onSchedule = $state<InfoTabId>('horari');
  /** «Previsió en directe», live: the forecast "moves" every 5 s here, so the dot rings out again. */
  let forecastMoves = $state(0);
  $effect(() => {
    const timer = setInterval(() => (forecastMoves += 1), 5000);
    return () => clearInterval(timer);
  });
  let onPrizes = $state<InfoTabId>('premis');
  const COLORS: { color: ChipColor; label: string }[] = [
    { color: 'gold', label: 'Línia' },
    { color: 'orange', label: 'Quina' },
    { color: 'green', label: 'Dempeus' },
  ];
</script>

<section class="ds-gallery__section" aria-labelledby="info-drawer">
  <h2 id="info-drawer">Info’s tabs, B16 · TitleRule, and the Premis page’s bundle</h2>
  <p class="ds-prose">
    The «Info» corner opens one drawer with «Horari | Premis» as tabs (TabPanels: the SegmentedControl in tabs mode, the
    clock and the trophy before the words, sticking to the top of the drawer as its views scroll under them); a change
    turns the page (<code>info-tab</code>: the new view slides 24 px in from the side of the tab chosen).
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--info">
    {#snippet tabsPanel(id: InfoTabId)}<p class="ds-info__panel">{id === 'horari' ? 'Les quines de la nit, amb la seva hora.' : 'Els premis de cada quina.'}</p>{/snippet}
    {#snippet schedule()}
      <div class="ds-info__column ds-info__sheet">
        <TabPanels tabs={INFO_TABS} value={onSchedule} onchange={(tab) => (onSchedule = tab)} label={SHELL_O.infoTabsLabel} idPrefix="ds-info-a" panel={tabsPanel} />
      </div>
    {/snippet}
    {@render cell('on Horari (tap Premis: the page turns)', schedule)}
    {#snippet prizes()}
      <div class="ds-info__column ds-info__sheet">
        <TabPanels tabs={INFO_TABS} value={onPrizes} onchange={(tab) => (onPrizes = tab)} label={SHELL_O.infoTabsLabel} idPrefix="ds-info-b" panel={tabsPanel} />
      </div>
    {/snippet}
    {@render cell('on Premis', prizes)}
  </div>
  <p class="ds-prose">
    Over Horari’s rows while some are «~» forecasts (the user, 18 Dec 2026: «discreetly indicate that the schedule
    prediction updates in real time»): «Previsió en directe», muted Nunito at <code>--text-xs</code> after a 10 px green
    dot with its edge. Information, not a control: no frame, no press, never announced. The dot rings out once as it
    shows and each time a «~» time moves (<code>forecast-ping</code>, 1.2 s); with reduced motion it stays still.
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--info">
    {#snippet live()}
      <div class="ds-info__column ds-info__sheet schedule"><ScheduleLive forecastKey={String(forecastMoves)} /></div>
    {/snippet}
    {@render cell('live: the forecast moves every 5 s here, and the dot rings out', live)}
  </div>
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
    {@render cell('a bundle: the club’s sticker (its headline prize and its «Lot de Nadal», the small things in one prize), sponsors’ name plates (no file), a long title, a detail', bundle)}
    {#snippet won()}<div class="ds-info__column"><PrizeBundle line={line('line', QUINA.slice(0, 2), true)} /></div>{/snippet}
    {@render cell('won by someone else: nothing says so (5 Dec: «Ja té guanyador» went)', won)}
    {#snippet mine()}<div class="ds-info__column"><PrizeBundle line={line('line', QUINA.slice(0, 2), true, [57])} mine={MINE} /></div>{/snippet}
    {@render cell('won by one of the phone’s cards: its mark, highlighted', mine)}
    {#snippet locked()}<div class="ds-info__column"><PrizeBundle line={line('bingo', [], true, [57])} mine={MINE} locked /></div>{/snippet}
    {@render cell('a locked round one of the phone’s cards won before its reveal: the title and «Guanyat amb el teu cartró», no prizes', locked)}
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

    /* The drawer's ground behind the tabs (they paint the same colour as they stick: no seam). */
    .ds-info__sheet {
      box-sizing: border-box;
      padding: var(--space-2) var(--space-4) var(--space-4);
      border-radius: var(--radius-xl);
      background: var(--sheet-bg, var(--color-bg));
    }

    .ds-info__panel {
      margin: 0;
      color: var(--color-text);
      text-wrap: pretty;
    }
  }
</style>
