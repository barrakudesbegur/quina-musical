<script lang="ts">
  // The empty Historial's two corner notes (the user, 4 Dec, B3: "on the bottom, 2 arrows (like the ones to teach cards
  // can be taped to expand) pointing to the info and barra"): the tiles' handwritten Scribble, «Horari i premis» curving
  // down to the «Info» disc and «Demana a la barra» to «Barra», only while that corner shows (this Game orders from the
  // bar). Fixed over the corners, so they always land on them; HomeFloats shows them while Historial teaches what it will
  // hold (HistoryEmpty), with Historial's share of the screen. Notes, never controls: no taps, no focus. Motion: the
  // Scribble's (ANIMATIONS.md `tile-scribble`), drawn each time they come in.
  import Scribble from '../../../packages/ui/components/Scribble.svelte';
  import { S } from '../strings.ts';

  let { bar, color = 'gold', share = 1 }: { bar: boolean; color?: 'gold' | 'ink'; /** How much they show (0 … 1). */ share?: number } = $props();
</script>

<div class="corner-notes" style:--corner-notes={share}>
  <Scribble class="corner-notes__note" words={S.hintInfo} point="down-left" {color} data-anim="tile-scribble" />
  {#if bar}<Scribble class="corner-notes__note" words={S.hintBar} point="down-right" {color} data-anim="tile-scribble" />{/if}
</div>

<style>
  @layer app {
  /* Their arrows' tips land just above the corners' discs, over their stickers (the disc's arc is about 5.75rem high
     there: half of its 14rem less its 0.75rem drop, lower off the corner). The empty Historial keeps this much room
     clear above the corners (AraHome's room, `NOTES_ROOM_REM`). */
  .corner-notes {
    position: fixed;
    z-index: 5;
    inset-inline: 0;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 6rem);
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    /* the corners sit on the column's corners (D212: a phone-wide column on a wide screen) */
    padding-inline: calc(max(0px, (100% - var(--player-column, 100%)) / 2) + 1.25rem);
    pointer-events: none;
    opacity: var(--corner-notes, 1);
  }

  .corner-notes > :global(.corner-notes__note) {
    --scribble-size: 1.375rem;
    max-width: calc(50% - 0.25rem);
  }

  .corner-notes > :global(.corner-notes__note[data-point='down-right']) {
    margin-left: auto;
  }
  }
</style>
