<!--
  The gallery's card colours (the phone page): every effect drawn from a card's identity colour (--card-color-N), on
  all ten side by side, on the ground it sits on in the app. The white card (8), the black one (9) and the corn (1) are
  the hard ones: an effect that takes the colour as it is melts into a white or black ground. What an effect draws on
  top of the colour, round it or as its pale comes from the per-identity tokens (tokens.css › A followed card's
  identity: --card-effect-N, --card-glow-N, --card-tint-N, --card-line-N). Captions in English; words on the pieces
  are UI content.
-->
<script lang="ts">
  import type { TileCell } from '../../../packages/ui/components/CardTile.svelte';
  import CardTile from '../../../packages/ui/components/CardTile.svelte';
  import PlayerCard from '../../../packages/ui/components/PlayerCard.svelte';
  import CardMark from '../../player/components/CardMark.svelte';
  import '../../player/components/tiles.css';
  import '../../player/pad.css';
  import './card-colors.css';

  const IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
  const NAMES = ['Àvia', '#57', 'Tieta', 'Pare', 'Germà', 'Jo', '#412', 'Cosina', 'Avi', 'Cosins'];
  const TILT = [-9, 6, -3, 12, -12, 4, 9, -6, 2, -14, 7, -1];
  const map = (pattern: string): TileCell[] => [...pattern].map((c) => ({ marked: c !== '0', ring: c === 'P' }));
  const GROUNDS = [
    { ground: 'night', caption: 'the night sky (the home, the drum’s strip)' },
    { ground: 'panel', caption: 'a panel (the Break’s cards, a drawer’s sheet)' },
    { ground: 'paper', caption: 'paper (a card’s cells, Premis)' },
    { ground: 'gold', caption: 'the gold of «your song»' },
  ] as const;
</script>

{#snippet chip(identity: number)}<span class="swatch"><CardMark {identity} decorative /></span>{/snippet}
{#snippet kernel(identity: number, i: number)}<span class="card-tile__mark" style:--tilt="{TILT[i]}deg"><span class="card-tile__bob" data-bob><CardMark {identity} decorative /></span></span>{/snippet}

<section class="ds-gallery__section ds-colors" aria-labelledby="card-colors">
  <h2 id="card-colors">Card colours: every effect on all ten</h2>
  <p class="ds-prose">
    A followed card's colour, <code>--card-color-N</code>, is drawn as it is only where it fills its own piece (a header band, a
    mark). What an effect draws over it, round it or as a pale of it takes the identity's own token, so the white card (8), the black
    one (9) and the corn (1) stay visible on every ground: <code>--card-effect-N</code> (stripes and rays over the colour: white, ink on
    the white card), <code>--card-glow-N</code> (a ring, a glow or an edge on the night sky: the colour, a light one for the black card),
    <code>--card-tint-N</code> (a ring or a pale on paper or white: the colour, a warm grey for the white card) and
    <code>--card-line-N</code> (a mark's outline: ink, paper for the black card).
  </p>

  <h3>The tile holding the song playing now (CardTile: the header's stripes, its own glow, the marked cells' pale)</h3>
  <ul class="ds-colors__row" data-effect="tile-playing" data-ground="night">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--tile">
        <CardTile identity={id} label={NAMES[id - 1]} cells={map('1001P1001110')} count={1} countLabel="En falta 1" countColor="orange" stripes glow="own" aria-label={NAMES[id - 1]}>
          {#snippet mark()}{@render chip(id)}{/snippet}{#snippet cellMark(i)}{@render kernel(id, i)}{/snippet}
        </CardTile>
      </li>
    {/each}
  </ul>

  <h3>The same on the gold of «your song» (the landed song is on one of the phone's cards, so the tile holding it glows there)</h3>
  <ul class="ds-colors__row" data-effect="tile-playing-gold" data-ground="gold">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--tile">
        <CardTile identity={id} label={NAMES[id - 1]} cells={map('1001P1001110')} count={1} countLabel="En falta 1" countColor="orange" stripes glow="own" aria-label={NAMES[id - 1]}>
          {#snippet mark()}{@render chip(id)}{/snippet}{#snippet cellMark(i)}{@render kernel(id, i)}{/snippet}
        </CardTile>
      </li>
    {/each}
  </ul>

  <h3>The tile counting (the paper pill, the marked cells' pale)</h3>
  <ul class="ds-colors__row" data-effect="tile-counting" data-ground="night">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--tile">
        <CardTile identity={id} label={NAMES[id - 1]} cells={map('011010110100')} count={2} countLabel="En falten 2" aria-label={NAMES[id - 1]}>
          {#snippet mark()}{@render chip(id)}{/snippet}{#snippet cellMark(i)}{@render kernel(id, i)}{/snippet}
        </CardTile>
      </li>
    {/each}
  </ul>

  <h3>Resting cards (the header alone), on the night and on a panel (the Break)</h3>
  {#each ['night', 'panel'] as const as ground (ground)}
    <ul class="ds-colors__row" data-effect="tile-resting-{ground}" data-ground={ground}>
      {#each IDS as id (id)}
        <li class="ds-colors__item ds-colors__item--resting">
          <CardTile compact identity={id} label={NAMES[id - 1]} role="group" aria-label={NAMES[id - 1]}>{#snippet mark()}{@render chip(id)}{/snippet}</CardTile>
        </li>
      {/each}
    </ul>
  {/each}

  <h3>The full card's header holding the song playing now (PlayerCard: the orange count and its dashes)</h3>
  <ul class="ds-colors__row" data-effect="card-header" data-ground="night">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--card">
        <PlayerCard identity={id} name={NAMES[id - 1]} number="#{100 + id}" compact showRemaining remaining={2} remainingLabel="En falten 2" countColor="orange" countRing="running">
          {#snippet mark()}{@render chip(id)}{/snippet}
        </PlayerCard>
      </li>
    {/each}
  </ul>

  <h3>The full card's own glow (PlayerCard glow) and the standing card's green glow</h3>
  <ul class="ds-colors__row" data-effect="card-glow" data-ground="night">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--card">
        <PlayerCard identity={id} name={NAMES[id - 1]} number="#{100 + id}" compact glow="gold" showRemaining remaining={3} remainingLabel="En falten 3">
          {#snippet mark()}{@render chip(id)}{/snippet}
        </PlayerCard>
      </li>
    {/each}
  </ul>
  <ul class="ds-colors__row" data-effect="card-standing" data-ground="night">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--card">
        <PlayerCard identity={id} name={NAMES[id - 1]} number="#{100 + id}" compact glow="green" data-stand="standing">
          {#snippet mark()}{@render chip(id)}{/snippet}
        </PlayerCard>
      </li>
    {/each}
  </ul>

  <h3>The pad's saved card (pad-saved: the mark on a paper disc ringed in its colour), on the pad's sheet</h3>
  <ul class="ds-colors__row" data-effect="pad-saved" data-ground="panel">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--disc" data-identity={id}>
        <span class="pad-saved__disc" aria-hidden="true"><span class="pad-saved__mark"><CardMark identity={id} decorative /></span></span>
      </li>
    {/each}
  </ul>

  <h3>Ajustos › Els meus cartrons: a row picked up (card-reorder: its colour down its left edge)</h3>
  <ul class="ds-colors__row" data-effect="menu-drag" data-ground="panel">
    {#each IDS as id (id)}
      <li class="ds-colors__item ds-colors__item--menu">
        <div class="menu__card" data-dragging="true" data-identity={id}>
          <span class="menu__card-mark"><CardMark identity={id} decorative /></span>
          <span class="menu__card-name">{NAMES[id - 1]}</span>
        </div>
      </li>
    {/each}
  </ul>

  <h3>The marks (CardMark) on every ground: the drum’s strip, Premis, the toasts, «your song»’s particles</h3>
  {#each GROUNDS as g (g.ground)}
    <ul class="ds-colors__row" data-effect="marks-{g.ground}" data-ground={g.ground} aria-label={g.caption}>
      {#each IDS as id (id)}
        <li class="ds-colors__item ds-colors__item--mark"><CardMark identity={id} decorative /></li>
      {/each}
    </ul>
  {/each}
</section>
