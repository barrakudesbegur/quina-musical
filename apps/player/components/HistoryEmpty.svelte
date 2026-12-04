<script lang="ts">
  // Historial before the round's first song, on a phone with cards (the user, 4 Dec, B3: "instead of showing «Encara no
  // ha sonat cap canco», use that space to teach the user what that screen will have … a svg with the drum, a short text
  // under it, and on the bottom, 2 arrows (like the ones to teach cards can be taped to expand) pointing to the info and
  // barra. and also a big add card button floating in the center."). Empty-state practice: say what will be here and
  // why it's empty now, in a few words, with one clear way forward (the add-card pill), and no blame. Centred in the
  // view's free space (empty-cards.css). The two arrows to «Info» and «Barra» float over the corners instead
  // (CornerNotes, drawn by HomeFloats), so they always land on them, whatever this view's height. No motion of its own.
  import Button from '../../../packages/ui/components/Button.svelte';
  import { PLAYER } from '../actions.ts';
  import { S } from '../strings.ts';
  import DrumArt from './DrumArt.svelte';

  let { onadd }: { onadd: () => void } = $props();
</script>

<div class="history-empty">
  <div class="history-empty__art"><DrumArt /></div>
  <p class="history-empty__text">{S.historyTeach}</p>
  <Button {...PLAYER.historyAdd} class="history-empty__add" aria-label={S.addCardLabel} aria-haspopup="dialog" onclick={onadd} />
</div>

<style>
  @layer app {
  .history-empty {
    display: grid;
    gap: var(--space-4);
    grid-template-rows: 1fr auto auto auto 1fr;
    justify-items: center;
    text-align: center;
  }

  .history-empty__art {
    grid-row: 2;
    /* as big as the view's room leaves beside the words and the pill (AraHome's --ara-room; the drawing is 0.625 as
       high as wide): small on a short phone, so the pill stays clear of the corner notes */
    width: clamp(5rem, (var(--ara-room, 30rem) - 10.5rem) * 1.6, 13rem);
  }

  .history-empty__text {
    grid-row: 3;
    max-width: 18rem;
    margin: 0;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-strong);
    line-height: 1.25;
    color: var(--color-text);
    text-wrap: balance;
  }

  .history-empty > :global(.history-empty__add) {
    grid-row: 4;
    width: auto;
    max-width: 100%;
  }
  }
</style>
