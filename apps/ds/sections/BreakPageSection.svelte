<!--
  The gallery's Break page (Q38, 3 Dec; apps/player/components/BreakPage.svelte): the phone in a Break, in Historial |
  Cartrons' place. In a 390 px phone's column: before Quina 4 with 3 minutes left (two cards play, one doesn't, folded),
  with under a minute, at its end («Ara»), before the Quina Especial with the cards opened, and with no cards (the
  empty state). The sponsors' stickers come 600 ms after the page, as in the app. Captions in English; the words are UI
  content. The motion (`break-page`, `break-minute`, `break-now`, `break-cards`) plays in the app (`?demo=break…`).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { SponsorLogo } from '../../../packages/ui/components/sponsor-types.ts';
  import BreakPage from '../../player/components/BreakPage.svelte';
  import type { BreakPage as BreakView } from '../../player/logic/break.ts';
  import type { SavedCard } from '../../player/logic/storage.ts';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();
  const noop = () => {};
  const NOW = Date.now();

  /** Sample logos of different shapes, drawn here as SVG (as the status sections' G4). */
  const logo = (w: number, h: number, fill: string, text: string): string =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="${h / 6}" fill="${fill}"/><text x="50%" y="58%" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="${h / 3}" fill="#fff">${text}</text></svg>`)}`;
  const SPONSORS: SponsorLogo[] = [
    { name: 'Forn del poble', logo: logo(300, 100, '#C45A00', 'FORN') },
    { name: 'Botiga d’esports', logo: logo(120, 120, '#2D8FC4', 'BE') },
    { name: 'Restaurant del port', logo: logo(100, 140, '#157140', 'RP') },
    { name: 'Barrakudes', logo: null },
    { name: 'Gelats', logo: logo(260, 120, '#C42F7A', 'GELATS') },
    { name: 'Cava', logo: logo(140, 140, '#7D4BC4', 'CAVA') },
    { name: 'Llibreria', logo: logo(320, 90, '#17132B', 'LLIBRES') },
  ];
  const card = (id: number, color: number, name: string | null = null): SavedCard => ({ id, color, name, addedAtMs: 0 });
  const NORMAL = { type: 'normal', name: 'Cartró normal', color: '#cfe8ff', star: false, amount: '10,50 €' };
  const ESPECIAL = { type: 'especial', name: 'Cartró especial', color: '#ffd9e8', star: true, amount: '5 €' };
  /** A 3-minute Break before Quina 4 whose end is `endInMs` away (its ring emptied as much). */
  const quina4 = (endInMs: number): BreakView => ({
    round: { number: 4, kind: 'normal', name: 'Quina 4' },
    intro: false,
    endAtMs: NOW + endInMs,
    sinceMs: NOW + endInMs - 3 * 60_000,
    price: NORMAL,
    playing: [card(123, 1, 'Àvia'), card(57, 2)],
    resting: [card(412, 3)],
    turn: null,
  });
  const ESPECIAL_PAGE: BreakView = {
    round: { number: 12, kind: 'special', name: 'Quina Especial' },
    intro: false,
    endAtMs: NOW + 9 * 60_000,
    sinceMs: NOW - 60_000,
    price: ESPECIAL,
    playing: [card(412, 3), card(405, 4)],
    resting: [card(123, 1, 'Àvia'), card(57, 2)],
    turn: null,
  };
  const NO_CARDS: BreakView = { ...quina4(2 * 60_000), playing: [], resting: [] };
  /** A later round's Intro (introLook 'break'): the presenters present the Quina del Desgraciat after its Break. */
  const INTRO_PAGE: BreakView = {
    round: { number: 5, kind: 'desgraciat', name: 'Quina del Desgraciat' },
    intro: true,
    endAtMs: null,
    sinceMs: null,
    price: NORMAL,
    playing: [card(123, 1, 'Àvia'), card(57, 2)],
    resting: [card(412, 3)],
    turn: null,
  };
</script>

<section class="ds-gallery__section" aria-labelledby="break-page">
  <h2 id="break-page">The Break page (Q38)</h2>
  <p class="ds-prose">
    In a Break the phone shows no Historial | Cartrons: this page takes their place under the header, the corners and the bottom
    slot staying where they are («+ Cartró» shows, as on Cartrons). «Descans» with the Break’s nino; the countdown card: the framed
    cyan Ring (E1), its arc emptying from the Break’s start to its end, with the minutes left, whole and rounded up as the projector’s and the console’s («Ara» at the end), «Següent»,
    the coming round’s name in Londrina and when it should start; the coming round’s card (D3 · MiniCard) and its price (E6 ·
    PriceTag), as the projector’s Break; the phone’s cards folded in a native disclosure (how many play; opened, which play and
    which don’t, as headers); the sponsors’ stickers (G4 · SponsorList, the centred flow). Nothing about the prizes. The page stays
    through a later round’s Intro, titled with that round instead of «Descans», with no countdown card.
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--break">
    {#snippet b1()}<div class="ds-break" style:--column="358px"><BreakPage page={quina4(150_000)} nowMs={NOW} sponsors={SPONSORS} onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('before Quina 4, 2:30 left of 3 minutes: «3 min», the arc most of the way round; two of the three cards play, folded', b1)}
    {#snippet b2()}<div class="ds-break" style:--column="358px"><BreakPage page={quina4(40_000)} nowMs={NOW} sponsors={SPONSORS} onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('under a minute: «1», never «<1», the arc nearly empty', b2)}
    {#snippet b3()}<div class="ds-break" style:--column="358px"><BreakPage page={quina4(-5_000)} nowMs={NOW} sponsors={SPONSORS} onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('the time is up: «Ara» (breathing in the app), no arc, «Comença ben aviat»', b3)}
    {#snippet b4()}<div class="ds-break" style:--column="328px"><BreakPage page={ESPECIAL_PAGE} nowMs={NOW} sponsors={SPONSORS} open onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('before the Quina Especial, 9 of a 10-minute Break left, in a 360 px phone’s column: the especial card with its star, its fixed price; the cards opened', b4)}
    {#snippet b5()}<div class="ds-break" style:--column="358px"><BreakPage page={NO_CARDS} nowMs={NOW} sponsors={SPONSORS} onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('no cards: the home’s empty state (D290) in the cards’ place', b5)}
    {#snippet b6()}<div class="ds-break" style:--column="328px"><BreakPage page={INTRO_PAGE} nowMs={NOW} sponsors={SPONSORS} onscan={noop} onwrite={noop} /></div>{/snippet}
    {@render cell('a later round’s Intro, in a 360 px phone’s column: the same page titled with the round introduced, not «Descans», and no countdown card (the header, not drawn here, says «Parlen els presentadors»)', b6)}
  </div>
</section>

<style>
  @layer app {
    .ds-gallery__grid--break {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
      align-items: start;
    }

    .ds-break {
      inline-size: min(100%, var(--column));
      justify-self: center;
      padding-top: var(--space-4);
    }
  }
</style>
