<!--
  The gallery's empty states: no cards (D290, D688, the phone's home; apps/player/components/EmptyCards.svelte), the
  handwritten «Afegeix els teus cartrons» with an arrow to each of the two floating pills, «Escanejar el QR» (orange, l, the QR) and «Escriure el número» (navy, s,
  «#»), in the phone's column, in a 320 px phone's (one line, one arrow) and in a Break's row; and Historial before its
  first song on a phone with cards (B3, HistoryEmpty): the drum drawn as a sticker, one line, the big add-card pill; and
  its two corner notes (CornerNotes), with and without «Barra», on the night and on the your-song gold. Captions in English; the words
  are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import EmptyCards from '../../player/components/EmptyCards.svelte';
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import { PLAYER_CORNERS } from '../../player/actions.ts';
  import CornerNotes from '../../player/components/CornerNotes.svelte';
  import HistoryEmpty from '../../player/components/HistoryEmpty.svelte';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();
  const noop = () => {};
</script>

<section class="ds-gallery__section" aria-labelledby="empty-cards">
  <h2 id="empty-cards">Empty states: no cards (D290, D688), Historial before its first song (B3)</h2>
  <p class="ds-prose">
    A phone with no cards: no banner, a handwritten note and two floating pills, centred in the view's free space under the
    switch (Cartrons always; Historial while no song is listed). The note is the Scribble's marker, never the pills'
    lettering: people tapped the title when it had it. An arrow goes to each pill. The QR is the main one; the floating
    «+ Cartró» doesn't show meanwhile. The arrows draw themselves on (tile-scribble).
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--empty">
    {#snippet e1()}<div class="ds-gallery__column" style:--column="358px"><EmptyCards onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('a 390 px phone’s column (358 px): two lines, an arrow to each pill', e1)}
    {#snippet e2()}<div class="ds-gallery__column" style:--column="288px"><EmptyCards onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('a 320 px phone’s column (288 px): no room beside the pills, so one line and one arrow', e2)}
    {#snippet e3()}<div class="ds-gallery__column" style:--column="358px"><EmptyCards compact onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('compact, beside a Break’s countdown and sponsors: the pills in a row, an arrow on each side of the words', e3)}
  </div>

  <h3>Historial before its first song, with cards (B3, the user, 4 Dec)</h3>
  <p class="ds-prose">
    In place of «Encara no ha sonat cap cançó»: what the view will hold (the drum drawn as a sticker, one line), one way
    forward (the big floating add-card pill, orange, l) and two handwritten notes (CornerNotes) fixed just above the corner
    buttons, pointing down at them: «Horari i premis» at «Info», «Demana a la barra» at «Barra» only while that corner shows;
    they come and go with Historial's share of a swipe. Centred in the view's free space above the notes, which the home
    measures for each view (the home's B1: it never jumps as a swipe ends). It never runs under the notes or the corners,
    at any phone size: the drum takes what the room leaves above the words and the pill (none on a short phone); with no
    room for the words and the pill above the notes, the notes go; with no room for the words, the pill shows alone (the
    words stay for screen readers). With no cards
    and nothing sounded, the no-cards state above shows once for both views, under the switch, still while they slide.
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--empty">
    {#snippet h1()}<div class="ds-gallery__column ds-gallery__room" style:--column="358px"><HistoryEmpty onadd={noop} /></div>{/snippet}
    {@render cell('a 390 px phone’s column: the drum, one line, the big add-card pill (orange, l)', h1)}
    {#snippet h2()}<div class="ds-gallery__column ds-gallery__room" style:--column="288px"><HistoryEmpty onadd={noop} /></div>{/snippet}
    {@render cell('a 320 px phone’s column (288 px): the words wrap, the pill keeps one line', h2)}
    {#snippet h3()}<div class="ds-gallery__phone-foot"><CornerNotes bar /><CornerButton {...PLAYER_CORNERS.info} /><CornerButton {...PLAYER_CORNERS.bar} /></div>{/snippet}
    {@render cell('its corner notes, fixed over the corners: «Info» and «Barra» (ordering on)', h3)}
    {#snippet h4()}<div class="ds-gallery__phone-foot"><CornerNotes bar={false} /><CornerButton {...PLAYER_CORNERS.info} /></div>{/snippet}
    {@render cell('no ordering this Game: «Info» only', h4)}
    {#snippet h5()}<div class="ds-gallery__phone-foot" data-ground="gold"><CornerNotes bar color="ink" /><CornerButton {...PLAYER_CORNERS.info}/><CornerButton {...PLAYER_CORNERS.bar} /></div>{/snippet}
    {@render cell('on the your-song gold: ink notes', h5)}
  </div>
</section>

<style>
  @layer app {
    .ds-gallery__grid--empty {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
    }

    .ds-gallery__column {
      inline-size: min(100%, var(--column));
      justify-self: center;
    }

    /* The view's free space on a 390 × 844 phone under the welcome and the switch. */
    .ds-gallery__room {
      display: grid;
      min-block-size: 30rem;
      padding-block: var(--space-2);
      border-radius: var(--radius-lg);
      background: var(--color-night);
    }

    /* A phone's bottom, 390 px wide: a containing block for the fixed notes and corners. */
    .ds-gallery__phone-foot {
      position: relative;
      contain: layout paint;
      inline-size: min(100%, 390px);
      block-size: 16rem;
      justify-self: center;
      border-radius: var(--radius-lg);
      background: var(--color-night);
    }

    .ds-gallery__phone-foot[data-ground='gold'] {
      background: linear-gradient(var(--color-gold-light), #ff9d1a);
    }
  }
</style>
