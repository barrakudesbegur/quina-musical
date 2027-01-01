<script lang="ts">
  // Cartrons: the player's cards that count in this round as grids, then the others as their headers alone, three to a
  // row (D289). With 2+ playing cards they collapse into tiles that open the card (CardTiles, §8 Y2 option A); in the
  // Desgraciat round those tiles are its small view (StandTiles: each card's nino, the standing ones first and the fallen
  // under «Asseguts», the latest first; the user's pick of 18 Dec). With one, the full card shows, as before. The cards
  // simply scroll (the stacking scroll waits for the user). «+ Cartró» floats over the home (AraHome, D218); with no cards
  // the view shows the empty state instead (EmptyCards, D290). Expanded tiles also open the editor. Outside the
  // Desgraciat round cards never reorder: people find their card by its place.
  // `end` is the list's last spot, where «+ Cartró» used to be: kept for «Instal·la l'app» (D221, the PWA's work stream
  // W): AraHome passes InstallPrompt, which shows only while the phone can install.
  import { tick, untrack, type Snippet } from 'svelte';
  import type { PlayerApp } from '../model.svelte.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { standUpPlace } from '../logic/desgraciat.ts';
  import { S } from '../strings.ts';
  import CardTile from '../../../packages/ui/components/CardTile.svelte';
  import { homeEmpty } from '../logic/empty-cards.ts';
  import EmptyCards from './EmptyCards.svelte';
  import CardPanel from './CardPanel.svelte';
  import CardTiles from './CardTiles.svelte';
  import Swatch from './Swatch.svelte';
  import StandTiles from './StandTiles.svelte';

  let { app, active = true, end }: { app: PlayerApp; /** The view is the one shown (AraHome). */ active?: boolean; end?: Snippet } = $props();
  // The card just added (or the pad's "Veure'l") is ringed in gold, and scrolled to at once (no motion) once this view
  // is the one shown (after the home has set the view's own scroll, so the card wins).
  let section: HTMLElement | undefined = $state();
  // The song playing now (#74): the latest landing, while the round plays (not during a Check or a pause).
  const playingSong = $derived(app.scene === 'play' && !app.paused ? (app.latest?.songId ?? null) : null);
  /** No cards: «Afegeix els teus cartrons» here, or, before anything has sounded, once for both views (AraHome draws it). */
  const empty = $derived(homeEmpty('cartrons', app.data.cards.length, app.round?.landings.length ?? 0));
  // Saving or removing unmounts the editor directly. Restore focus in the live card, or
  // at the same place in the list if the original card was renumbered or removed.
  $effect(() => {
    const editor = app.drawers[0];
    if (!active || editor?.kind !== 'rename') return;
    const index = untrack(() => app.playingViews.findIndex(v => v.saved.id === editor.cardId));
    return () => {
      void tick().then(() => {
        // WebKit can give focus back to the dialog itself after a tap, instead of its link.
        if (!section || app.drawers.length || !document.activeElement?.matches('body, .card-pop')) return;
        const tiles = section.querySelectorAll<HTMLElement>('.card-tile:not([data-compact])');
        const target = section.querySelector<HTMLElement>('.card-pop__edit')
          ?? tiles[Math.min(index, tiles.length - 1)]
          ?? document.getElementById('ara-view-cartrons');
        target?.focus({ preventScroll: true });
      });
    };
  });
  $effect(() => {
    if (app.highlightCard === null || !active) return;
    const raf = requestAnimationFrame(() => section?.querySelector('[data-highlight]')?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(raf);
  });
</script>

<section class="cards" bind:this={section} data-empty={empty === 'addCards' ? empty : undefined}>
  <h2 class="cards__heading">{S.cardsTitle}</h2>
  {#if empty === 'addCards'}
    <EmptyCards onscan={() => app.open({ kind: 'pad', scan: true })} onwrite={() => app.open({ kind: 'pad' })} />
  {:else if empty === null}
    {#if app.tiles && app.desgraciat}
      <StandTiles {app} />
    {:else if app.tiles}
      <CardTiles {app} {active} />
    {:else}
      <ul class="cards__list">
        {#each app.playingViews as view, i (view.saved.id)}
          <li class="cards__item" data-card-id={view.saved.id} data-highlight={app.highlightCard === view.saved.id ? 'true' : undefined}>
            <CardPanel
              {view}
              catalog={app.catalog}
              catalogFailed={app.catalogFailed}
              fresh={app.freshMarks}
              stagger={i * PLAYER_CONFIG.markStaggerMs}
              fall={app.falls.get(view.saved.id) ?? null}
              standUp={standUpPlace(i, app.standUp)}
              playing={playingSong}
            />
          </li>
        {/each}
      </ul>
    {/if}
    {#if app.restingViews.length}
      <section class="cards__resting">
        <h3 class="cards__subheading">{S.notPlaying}</h3>
        <ul class="cards__resting-tiles">
          {#each app.restingViews as view (view.saved.id)}
            <li class="cards__resting-tile" data-card-id={view.saved.id}>
              <CardTile
                compact
                identity={view.saved.color}
                label={S.tileLabel(view.saved)}
                glow={app.highlightCard === view.saved.id ? 'gold' : null}
                role="group"
                aria-label={S.tileName(view.saved)}
              >
                {#snippet mark()}<Swatch color={view.saved.color} />{/snippet}
              </CardTile>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if end}<div class="cards__end">{@render end()}</div>{/if}
  {/if}
</section>
