<script lang="ts" module>
  /** The sticker icons, by their drawing. */
  export type StickerIconName = 'gift' | 'alarm-clock' | 'glass-straw' | 'record';
</script>

<script lang="ts">
  // The sticker icons (H1 `sticker` style; style B, the user's pick, D87): flat shapes with a white sticker border, like
  // the card marks and the ninos, named by their drawing. The gift (option C: a cyan box, a pink ribbon, a tall lid) and
  // the alarm clock, the corner buttons' (A5). Board "Component · botons de cantonada: estils". The glass with a straw
  // and a lemon slice (ordering's Q2 (a), apps/player/ordering/COMPONENTS.md): the «Barra» corner's. The record (the
  // console's hidden next song, 26 Dec 2026): a vinyl disc, ink itself, so its white border needs no ink line round it;
  // its gleam is a pair of arcs, so a turn shows. The art's ink lines
  // are the icon family's (H1: the stem of the label beside it, sticker.css › .sticker-icon__art). Decorative.
  import './sticker.css';

  let { name }: { name: StickerIconName } = $props();
  // A bell: a dome on its flat base, tilted off the clock's shoulder. The sticker border follows the dome itself, so
  // its gap is even all round (#28).
  const BELL = 'M-6.2 1.5A6.2 6.2 0 0 1 6.2 1.5Z';
  const BELLS = ['translate(12.5 14.5) rotate(-38)', 'translate(35.5 14.5) rotate(38)'];
  const LEGS = 'M15 39l-3.5 5M33 39l3.5 5';
  const BOX = 'M9 22h30v17.5a2.5 2.5 0 0 1-2.5 2.5h-25A2.5 2.5 0 0 1 9 39.5Z';
  // A tumbler a little narrower at its foot, the drink in its lower two-thirds, a bent straw out of it (behind the
  // glass, so only what rises above the rim shows), and a lemon slice on the rim's left.
  const GLASS = 'M12.5 16h23l-2.6 25.4a2.6 2.6 0 0 1-2.6 2.4H17.7a2.6 2.6 0 0 1-2.6-2.4Z';
  const DRINK = 'M13.1 22h21.8l-2 19.4a2.6 2.6 0 0 1-2.6 2.4H17.7a2.6 2.6 0 0 1-2.6-2.4Z';
  const STRAW = 'M28.6 24L31.2 8.4L38 4.6';
  const LEMON = { cx: 12.6, cy: 15.2, r: 6.4 };
  // The light on two of the record's grooves (radius 19 and 14.5), top right and, the other way round, bottom left.
  const GLEAM =
    'M29.9 5.9A19 19 0 0 1 41.6 16.9M29.9 10.8A14.5 14.5 0 0 1 36.8 17.2M18.1 42.1A19 19 0 0 1 6.4 31.1M18.1 37.2A14.5 14.5 0 0 1 11.2 30.8';
</script>

<svg class="sticker-icon sticker-icon--{name}" viewBox="-2 -2 52 52" aria-hidden="true" focusable="false">
  {#if name === 'gift'}
    {#snippet gift()}
      <rect x="9" y="22" width="30" height="20" rx="2.5" /><rect x="6.5" y="14" width="35" height="9.5" rx="2.5" />
      <path d="M24 14c-4-7.5-11.5-6.5-10.4-2.2c.9 3.2 6.2 3.3 10.4 2.2zM24 14c4-7.5 11.5-6.5 10.4-2.2c-.9 3.2-6.2 3.3-10.4 2.2z" />
    {/snippet}
    <!-- The sticker's border: the silhouette in thick ink, then in white over it. -->
    <g class="sticker-icon__outline">{@render gift()}</g>
    <g class="sticker-icon__sticker">{@render gift()}</g>
    <g class="sticker-icon__art">
      <!-- The box's fill, its shaded top band, then its outline over both: the band stays inside the ink (#26). -->
      <path class="sticker-icon__box" d={BOX} />
      <path class="sticker-icon__shade" d="M9 22h30v5H9Z" />
      <path class="sticker-icon__edge" d={BOX} />
      <path class="sticker-icon__ribbon" d="M21.5 22h5v20h-5Z" />
      <path class="sticker-icon__lid" d="M6.5 16.5a2.5 2.5 0 0 1 2.5-2.5h30a2.5 2.5 0 0 1 2.5 2.5v4.5a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-2.5-2.5Z" />
      <path class="sticker-icon__ribbon" d="M21.2 14h5.6v9.5h-5.6Z" />
      <path class="sticker-icon__ribbon" d="M24 14c-4-7.5-11.5-6.5-10.4-2.2c.9 3.2 6.2 3.3 10.4 2.2zM24 14c4-7.5 11.5-6.5 10.4-2.2c-.9 3.2-6.2 3.3-10.4 2.2z" />
      <path class="sticker-icon__shine" d="M12.5 29v8M10 17.4h6" />
    </g>
  {:else if name === 'alarm-clock'}
    {#snippet clock()}
      <circle cx="24" cy="27" r="14" />
      {#each BELLS as transform (transform)}<path {transform} d={BELL} />{/each}
      <!-- The legs are lines: their border is drawn wider, so it clears them as far as it clears the body (#28). -->
      <path class="sticker-icon__legs" d={LEGS} />
    {/snippet}
    <g class="sticker-icon__outline">{@render clock()}</g>
    <g class="sticker-icon__sticker">{@render clock()}</g>
    <g class="sticker-icon__art">
      <path class="sticker-icon__leg" d={LEGS} />
      {#each BELLS as transform (transform)}<path class="sticker-icon__bell" {transform} d={BELL} />{/each}
      <circle class="sticker-icon__body" cx="24" cy="27" r="14" />
      <circle class="sticker-icon__face" cx="24" cy="27" r="10.2" />
      <path class="sticker-icon__hand" d="M24 19v1.9M32 27h-1.9M24 35v-1.9M16 27h1.9M24 27l-4.7-2.7M24 27l6.6-3.8" />
      <circle class="sticker-icon__pin" cx="24" cy="27" r="1.4" />
      <path class="sticker-icon__shine" d="M13.4 21.6a11.6 11.6 0 0 1 4.4-5" />
    </g>
  {:else if name === 'record'}
    <g class="sticker-icon__sticker"><circle cx="24" cy="24" r="22.6" /></g>
    <g class="sticker-icon__art">
      <circle class="sticker-icon__disc" cx="24" cy="24" r="22.6" />
      <circle class="sticker-icon__groove" cx="24" cy="24" r="19" />
      <circle class="sticker-icon__groove" cx="24" cy="24" r="14.5" />
      <path class="sticker-icon__gleam" d={GLEAM} />
      <circle class="sticker-icon__label" cx="24" cy="24" r="9.5" />
      <circle class="sticker-icon__hole" cx="24" cy="24" r="2.3" />
    </g>
  {:else}
    {#snippet glass()}
      <path d={GLASS} />
      <circle cx={LEMON.cx} cy={LEMON.cy} r={LEMON.r} />
      <!-- The straw is a line: its border is drawn wider, so it clears it as far as it clears the glass (#28). -->
      <path class="sticker-icon__straw-border" d={STRAW} />
    {/snippet}
    <g class="sticker-icon__outline">{@render glass()}</g>
    <g class="sticker-icon__sticker">{@render glass()}</g>
    <g class="sticker-icon__art">
      <path class="sticker-icon__straw-ink" d={STRAW} />
      <path class="sticker-icon__straw" d={STRAW} />
      <!-- The glass's fill, the drink and its surface, then the glass's outline over them (as the gift's box, #26). -->
      <path class="sticker-icon__glass" d={GLASS} />
      <path class="sticker-icon__drink" d={DRINK} />
      <path class="sticker-icon__surface" d="M13.1 22h21.8l-.3 3.2H13.4Z" />
      <path class="sticker-icon__edge" d={GLASS} />
      <path class="sticker-icon__shine" d="M16.4 27.5v11" />
      <circle class="sticker-icon__lemon" cx={LEMON.cx} cy={LEMON.cy} r={LEMON.r} />
      <circle class="sticker-icon__pulp" cx={LEMON.cx} cy={LEMON.cy} r={LEMON.r - 2.2} />
      <path class="sticker-icon__segments" d="M{LEMON.cx} {LEMON.cy}v-4.2M{LEMON.cx} {LEMON.cy}l3.6 2.1M{LEMON.cx} {LEMON.cy}l-3.6 2.1" />
    </g>
  {/if}
</svg>
